import React, { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, GeoJSON, useMap } from "react-leaflet";
import type { Layer } from "leaflet";
import type {
  FeatureCollection,
  Feature,
  Geometry,
  GeometryCollection,
} from "geojson";
import MotifsPie from "./MotifsPie";
import { Legend } from "./Legend";
import { buildScaleFromApi, type BuiltScale } from "./colorScale";

type Datum = { passages: number; color?: string; dep_name?: string };
type MotifPercentages = Record<string, number>;

const API_BASE = "http://localhost:8000";

const FR_BOUNDS: [[number, number], [number, number]] = [
  [41.0, -5.5],
  [51.5, 10.5],
];

// ───────────────────────── Utils ─────────────────────────
const norm = (s: string) =>
  s
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-’'`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const isAbortError = (e: unknown) =>
  e instanceof DOMException && e.name === "AbortError";

/**
 * Compute Leaflet bounds from a GeoJSON FeatureCollection.
 * NOTE: GeoJSON coords are [lon, lat]; Leaflet bounds expect [lat, lon].
 */
function computeFeatureCollectionBounds(
  gj: FeatureCollection<Geometry, any> | null
): [[number, number], [number, number]] | undefined {
  if (!gj || !gj.features || gj.features.length === 0) return undefined;

  let minLat = Infinity,
    minLon = Infinity,
    maxLat = -Infinity,
    maxLon = -Infinity;

  const scan = (coords: any): void => {
    if (!coords) return;
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      const lon = coords[0] as number;
      const lat = coords[1] as number;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        if (lat < minLat) minLat = lat;
        if (lon < minLon) minLon = lon;
        if (lat > maxLat) maxLat = lat;
        if (lon > maxLon) maxLon = lon;
      }
      return;
    }
    for (const c of coords as any[]) scan(c);
  };

  for (const f of gj.features) {
    const g = f?.geometry;
    if (!g) continue;

    if (g.type === "GeometryCollection") {
      for (const gg of (g as GeometryCollection).geometries) {
        const anyG = gg as any;
        if (anyG?.coordinates) scan(anyG.coordinates);
      }
    } else {
      const anyG = g as any;
      if (anyG?.coordinates) scan(anyG.coordinates);
    }
  }

  if (
    !Number.isFinite(minLat) ||
    !Number.isFinite(minLon) ||
    !Number.isFinite(maxLat) ||
    !Number.isFinite(maxLon)
  ) {
    return undefined;
  }

  return [
    [minLat, minLon],
    [maxLat, maxLon],
  ];
}

function buildRegionDictionaries(
  regionsGj: FeatureCollection<Geometry, any> | null
) {
  const codeToName: Record<string, string> = {};
  const nameToCode: Record<string, string> = {};
  (regionsGj?.features || []).forEach((f: any) => {
    const p = f?.properties || {};
    const code = String(p.code || p.insee || p.id || p.REG || "");
    const name = String(p.nom || p.name || "");
    if (code && name) {
      codeToName[code] = name;
      nameToCode[norm(name)] = code;
    }
  });
  return { codeToName, nameToCode };
}

function buildDeptNameToCode(
  deptsGj: FeatureCollection<Geometry, any> | null
) {
  const nameToCode: Record<string, string> = {};
  (deptsGj?.features || []).forEach((f: any) => {
    const p = f?.properties || {};
    const code = String(p.code || p.code_insee || p.id || p.DEP || "");
    const name = String(p.nom || p.name || "");
    if (code && name) nameToCode[norm(name)] = code;
  });
  return nameToCode;
}

const FitToBounds: React.FC<{
  bounds?: [[number, number], [number, number]];
}> = ({ bounds }) => {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds as any, { padding: [24, 24] });
    else map.fitBounds(FR_BOUNDS as any, { padding: [24, 24] });
  }, [map, bounds]);
  return null;
};

// ───────────────────── Props ─────────────────────
type Props = {
  /**
   * API-ready age groups, e.g. ["00-04 ans", "05-14 ans", "15-64ans", "65+"]
   * If empty/undefined => no age filter is sent to API.
   */
  ageGroups?: string[];
};

// ───────────────────── Component ─────────────────────
const LeafletFranceMaps: React.FC<Props> = ({ ageGroups }) => {
  const ageGroupsParam = useMemo<string[] | undefined>(() => {
    if (!ageGroups || ageGroups.length === 0) return undefined;
    return ageGroups;
  }, [ageGroups]);

  // Data from APIs
  const [regionData, setRegionData] = useState<Record<string, Datum>>({});
  const [departmentData, setDepartmentData] = useState<Record<string, Datum>>({});

  // Motifs
  const [motifPercents, setMotifPercents] = useState<MotifPercentages>({});
  const [loadingMotifs, setLoadingMotifs] = useState(false);
  const [motifsError, setMotifsError] = useState<string | null>(null);

  // Selections (displayed by name)
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const toggleRegion = (name: string) =>
    setSelectedRegions((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  const toggleDept = (name: string) =>
    setSelectedDepts((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );

  // Default target regions = Ile de france
  const TARGET_DEFAULT_REGIONS = ["Île-de-France"];
  const targetRegions = useMemo(
    () => (selectedRegions.length ? selectedRegions : TARGET_DEFAULT_REGIONS),
    [selectedRegions]
  );

  // Base GeoJSONs
  const [regionsGeoJSON, setRegionsGeoJSON] =
    useState<FeatureCollection<Geometry, any> | null>(null);
  const [deptsGeoJSONRaw, setDeptsGeoJSONRaw] =
    useState<FeatureCollection<Geometry, any> | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/regions.geojson");
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const rg = (await r.json()) as FeatureCollection<Geometry, any>;
        if (alive) setRegionsGeoJSON(rg);
      } catch (e) {
        console.error("Failed to load /regions.geojson", e);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await fetch("/departements.geojson");
        if (!d.ok) throw new Error(`HTTP ${d.status}`);
        const dg = (await d.json()) as FeatureCollection<Geometry, any>;
        if (alive) setDeptsGeoJSONRaw(dg);
      } catch (e) {
        console.error("Failed to load /departements.geojson", e);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Dictionaries (for name<->code aliasing)
  const regionDicts = useMemo(() => buildRegionDictionaries(regionsGeoJSON), [regionsGeoJSON]);
  const deptNameToCode = useMemo(() => buildDeptNameToCode(deptsGeoJSONRaw), [deptsGeoJSONRaw]);

  // ───────────── API calls ─────────────

  // debounce helper
  function useDebounce<T>(value: T, delay = 200): T {
    const [v, setV] = React.useState(value);
    useEffect(() => {
      const id = setTimeout(() => setV(value), delay);
      return () => clearTimeout(id);
    }, [value, delay]);
    return v;
  }
  const debouncedSelectedRegions = useDebounce(selectedRegions, 200);

  // Regions data
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    (async () => {
      try {
        const body: any = {};
        if (debouncedSelectedRegions.length > 0) body.regions = debouncedSelectedRegions;
        if (ageGroupsParam && ageGroupsParam.length > 0) body.age_groups = ageGroupsParam;

        console.log("[regions_passages] REQ body =", body);

        const res = await fetch(`${API_BASE}/regions_passages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const json = (await res.json()) as Record<string, Datum>;
        console.log("[regions_passages] RAW =", json);

        if (!aborted) {
          const normalized: Record<string, Datum> = {};
          for (const [k, v] of Object.entries(json ?? {})) {
            const nk = norm(k);
            normalized[k] = v;
            normalized[nk] = v;
            const code = regionDicts.nameToCode[nk];
            if (code) normalized[code] = v;
          }
          setRegionData(normalized);
        }
      } catch (e) {
        if (!isAbortError(e)) console.error("regions_passages failed:", e);
      }
    })();
    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [
    JSON.stringify(debouncedSelectedRegions),
    regionDicts.nameToCode,
    JSON.stringify(ageGroupsParam), 
  ]);

  // Departments data (depends on targetRegions)
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    (async () => {
      try {
        const body: any = { regions: targetRegions };
        if (ageGroupsParam && ageGroupsParam.length > 0) body.age_groups = ageGroupsParam;

        const res = await fetch(`${API_BASE}/departements_passages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as Record<
          string,
          Record<string, { dep_name: string; passages: number; color?: string }>
        >;

        if (!aborted) {
          const normalized: Record<string, Datum> = {};
          for (const [, depMap] of Object.entries(json ?? {})) {
            for (const [depCode, rec] of Object.entries(depMap || {})) {
              const depName = rec.dep_name ?? "";
              const d: Datum = { passages: rec.passages, color: rec.color, dep_name: depName };
              const depNameNorm = norm(depName);
              normalized[depCode] = d;                 // by code
              if (depNameNorm) normalized[depNameNorm] = d; // by normalized name
            }
          }
          setDepartmentData(normalized);
        }
      } catch (e) {
        if (!isAbortError(e)) console.error("departements_passages failed:", e);
      }
    })();
    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [JSON.stringify(targetRegions), JSON.stringify(ageGroupsParam)]);

  // Motifs depends on selected regions/departments (union) AND age filter
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    (async () => {
      try {
        setLoadingMotifs(true);
        setMotifsError(null);
        const body: any = {};
        if (selectedRegions.length) body.regions = selectedRegions;
        if (selectedDepts.length) body.departments = selectedDepts;
        if (ageGroupsParam && ageGroupsParam.length > 0) body.age_groups = ageGroupsParam;

        const res = await fetch(`${API_BASE}/motifs_percentage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as MotifPercentages;
        if (!aborted) setMotifPercents(json ?? {});
      } catch (e: any) {
        if (!isAbortError(e)) setMotifsError(e?.message ?? String(e));
      } finally {
        if (!aborted) setLoadingMotifs(false);
      }
    })();
    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [
    JSON.stringify(selectedRegions),
    JSON.stringify(selectedDepts),
    JSON.stringify(ageGroupsParam),
  ]);

  // ───────────── Lookups ─────────────
  const regionNameIndex = useMemo(() => {
    const idx: Record<string, Datum> = {};
    for (const k of Object.keys(regionData)) idx[norm(k)] = regionData[k];
    return idx;
  }, [regionData]);

  const deptNameIndex = useMemo(() => {
    const idx: Record<string, Datum> = {};
    for (const k of Object.keys(departmentData)) idx[norm(k)] = departmentData[k];
    return idx;
  }, [departmentData]);

  const getRegionDatum = (props: any): Datum | undefined => {
    const code = props?.code || props?.insee || props?.id || props?.REG;
    if (code && regionData[code]) return regionData[code];
    const nm = props?.nom || props?.name;
    if (nm) return regionNameIndex[norm(nm)];
    return undefined;
  };

  const getDeptDatum = (props: any): Datum | undefined => {
    const code = props?.code || props?.code_insee || props?.id || props?.DEP;
    if (code && departmentData[code]) return departmentData[code];
    const nm = props?.nom || props?.name;
    if (nm) return deptNameIndex[norm(nm)];
    return undefined;
  };

  // Helper: does this dept feature have data from the API?
  const deptHasDatum = (props: any): boolean => {
    const code = props?.code || props?.code_insee || props?.id || props?.DEP;
    if (code && departmentData[code]) return true;
    const nm = props?.nom || props?.name;
    if (nm && deptNameIndex[norm(nm)]) return true;
    return false;
  };

  function paddedDomain(values: number[], padRatio = 0.08): [number, number] | undefined {
    const xs = values.filter((v) => Number.isFinite(v));
    if (xs.length === 0) return undefined;

    let lo = Math.min(...xs);
    let hi = Math.max(...xs);

    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return undefined;

    // If degenerate or extremely small range, widen a bit
    if (hi === lo) {
      const bump = Math.max(1, Math.abs(hi) * 0.05);
      return [Math.max(0, lo - bump), hi + bump];
    }

    const span = hi - lo;
    const pad = span * padRatio;
    lo = Math.max(0, lo - pad);
    hi = hi + pad;
    return [lo, hi];
  }

  // ───────────── Filter depts by API data ─────────────
  const deptsGeoJSON_Filtered = useMemo<
    FeatureCollection<Geometry, any> | null
  >(() => {
    if (!deptsGeoJSONRaw) return null;
    const features = (deptsGeoJSONRaw.features as Feature<Geometry, any>[])
      .filter((f) => deptHasDatum(f?.properties || {}));
    return { type: "FeatureCollection", features };
  }, [deptsGeoJSONRaw, departmentData, deptNameIndex]);

  const deptsBounds_Filtered = useMemo(
    () =>
      deptsGeoJSON_Filtered
        ? computeFeatureCollectionBounds(deptsGeoJSON_Filtered)
        : undefined,
    [deptsGeoJSON_Filtered]
  );

  // ───────────── Color scales  ─────────────
  const regionDomain = useMemo<[number, number] | undefined>(() => {
    if (!ageGroupsParam || ageGroupsParam.length === 0) return [16000, 23000];

    // With age filters: derive from current region data and pad
    const vals = Object.values(regionData)
      .map((d) => Number(d?.passages))
      .filter((v) => Number.isFinite(v));
    return paddedDomain(vals) ?? [16000, 23000];
  }, [regionData, JSON.stringify(ageGroupsParam)]);

  const depDomain = useMemo<[number, number] | undefined>(() => {
    if (!ageGroupsParam || ageGroupsParam.length === 0) return [23000, 35000];

    const vals = Object.values(departmentData)
      .map((d) => Number(d?.passages))
      .filter((v) => Number.isFinite(v));
    return paddedDomain(vals) ?? [23000, 35000];
  }, [departmentData, JSON.stringify(ageGroupsParam)]);

  const regionScale = useMemo(() => buildScaleFromApi(
    Object.fromEntries(Object.entries(regionData).map(([k, v]) => [k, { passages: v?.passages ?? 0 }])),
    {
      mode: "sequential",
      bins: 7,
      treatZeroAsNoData: true,
      palette: "OrRd",
      domain: regionDomain,   // <<— use computed (or fixed) domain
      clamp: true
    }
  ), [regionData, regionDomain]);

  const depScale = useMemo(() => buildScaleFromApi(
    Object.fromEntries(Object.entries(departmentData).map(([k, v]) => [k, { passages: v?.passages ?? 0 }])),
    {
      mode: "sequential",
      bins: 7,
      treatZeroAsNoData: true,
      palette: "OrRd",
      domain: depDomain       // <<— use computed (or fixed) domain
    }
  ), [departmentData, depDomain]);

  // ───────────── Styles ─────────────
  const regionStyleFn = useMemo(
    () => (feature: any) => {
      const props = feature?.properties ?? {};
      const data = getRegionDatum(props);
      const name = props.nom || props.name;
      const isSelected = selectedRegions.includes(name);
      const v = Number(data?.passages ?? NaN);
      const fill = Number.isFinite(v) ? regionScale.color(v) : "#eeeeee";
      return {
        color: isSelected ? "#333" : "#fff",
        weight: isSelected ? 2 : 1,
        fillColor: fill,
        fillOpacity: isSelected ? 0.75 : 0.6,
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [regionData, selectedRegions, regionScale]
  );

  const deptStyleFn = useMemo(
    () => (feature: any) => {
      const props = feature?.properties ?? {};
      const data = getDeptDatum(props);
      const name = props.nom || props.name;
      const isSelected = selectedDepts.includes(name);
      const v = Number(data?.passages ?? NaN);
      const fill = Number.isFinite(v) ? depScale.color(v) : "#eeeeee";
      return {
        color: isSelected ? "#333" : "#fff",
        weight: isSelected ? 2 : 1,
        fillColor: fill,
        fillOpacity: isSelected ? 0.75 : 0.6,
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [departmentData, selectedDepts, depScale]
  );

  // Force GeoJSON re-render when data changes
  const regionDataKey = useMemo(() => {
    const entries = Object.values(regionData);
    const sum = entries.reduce((acc, d) => acc + (d?.passages ?? 0), 0);
    return `r-${entries.length}-${sum}`;
  }, [regionData]);

  const deptDataKey = useMemo(() => {
    const entries = Object.values(departmentData);
    const sum = entries.reduce((acc, d) => acc + (d?.passages ?? 0), 0);
    return `d-${entries.length}-${sum}`;
  }, [departmentData]);

  // ───────────── Interactive handlers ─────────────
  const mkOnEachRegion = () => (feature: any, layer: Layer) => {
    const props: any = feature?.properties || {};
    const displayName: string = props.nom || props.name || "Inconnu";
    (layer as any).bindTooltip("", {
      sticky: true,
      direction: "top",
      opacity: 0.95,
      className: "leaflet-tooltip-own",
    });
    const refreshTooltip = () => {
      const data = getRegionDatum(props);
      const passages = data ? data.passages : 0;
      (layer as any).setTooltipContent(
        `<div style="white-space:nowrap">${displayName}: ${passages} passages</div>`
      );
    };
    layer.on("mouseover", () => {
      refreshTooltip();
      (layer as any).setStyle({ fillOpacity: 0.85 });
    });
    layer.on("mousemove", refreshTooltip);
    layer.on("mouseout", () => {
      const base = regionStyleFn(feature);
      (layer as any).setStyle({ fillOpacity: base.fillOpacity });
    });
    layer.on("click", () => toggleRegion(displayName));
    layer.on("keypress", (e: any) => {
      const key = e?.originalEvent?.key;
      if (key === "Enter" || key === " ") toggleRegion(displayName);
    });
  };

  const mkOnEachDept = () => (feature: any, layer: Layer) => {
    const props: any = feature?.properties || {};
    const displayName: string = props.nom || props.name || "Inconnu";
    (layer as any).bindTooltip("", {
      sticky: true,
      direction: "top",
      opacity: 0.95,
      className: "leaflet-tooltip-own",
    });
    const refreshTooltip = () => {
      const data = getDeptDatum(props);
      const passages = data ? data.passages : 0;
      (layer as any).setTooltipContent(
        `<div style="white-space:nowrap">${displayName}: ${passages} passages</div>`
      );
    };
    layer.on("mouseover", () => {
      refreshTooltip();
      (layer as any).setStyle({ fillOpacity: 0.85 });
    });
    layer.on("mousemove", refreshTooltip);
    layer.on("mouseout", () => {
      const base = deptStyleFn(feature);
      (layer as any).setStyle({ fillOpacity: base.fillOpacity });
    });
    layer.on("click", () => toggleDept(displayName));
    layer.on("keypress", (e: any) => {
      const key = e?.originalEvent?.key;
      if (key === "Enter" || key === " ") toggleDept(displayName);
    });
  };

  return (
    <div style={{ padding: 20, display: "flex", gap: 20 }}>
      {/* Left: Regions map */}
      <div
        style={{
          flex: 1,
          background: "#fff",
          boxShadow: "0 4px 8px rgba(0,0,0,0.1)",
          borderRadius: 8,
          display: "flex",
          flexDirection: "column",
          position: "relative",
        }}
      >
        {/* chips */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "10px 12px" }}>
          <strong style={{ marginRight: 8 }}>Régions:</strong>
          {selectedRegions.map((r) => (
            <button
              key={r}
              onClick={() => toggleRegion(r)}
              style={{ border: "1px solid #ddd", borderRadius: 999, padding: "4px 10px", background: "#f7f7f7" }}
              title="Retirer"
            >
              {r} ×
            </button>
          ))}
          {selectedRegions.length > 0 && (
            <button
              onClick={() => setSelectedRegions([])}
              style={{ marginLeft: "auto", border: "none", background: "transparent", color: "#0072B2" }}
            >
              Tout effacer
            </button>
          )}
        </div>

        {/* region card */}
        <div style={{ position: "relative", flex: 1, minHeight: 420 }}>
          <MapContainer style={{ height: "100%", width: "100%" }} zoom={6} minZoom={4} maxZoom={12} scrollWheelZoom>
            <FitToBounds />
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
            {regionsGeoJSON && (
              <GeoJSON
                key={regionDataKey}
                data={regionsGeoJSON}
                style={regionStyleFn as any}
                onEachFeature={mkOnEachRegion()}
              />
            )}
          </MapContainer>
        </div>

        {/* Legend for regions (reflects real scale, palette, thresholds) */}
        <div style={{ position: "absolute", right: 12, bottom: 12 }}>
          <Legend built={regionScale} title="Taux de passage" />
        </div>
      </div>

      {/* Right: Departments (filtered by API result) + Motifs */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 20 }}>
        <div
          style={{
            background: "#fff",
            boxShadow: "0 4px 8px rgba(0,0,0,0.1)",
            borderRadius: 8,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            position: "relative",
          }}
        >
          {/* chips */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "10px 12px" }}>
            <strong style={{ marginRight: 8 }}>
              Départements ({targetRegions.join(" + ")}):
            </strong>
            {selectedDepts.map((d) => (
              <button
                key={d}
                onClick={() => toggleDept(d)}
                style={{ border: "1px solid #ddd", borderRadius: 999, padding: "4px 10px", background: "#f7f7f7" }}
                title="Retirer"
              >
                {d} ×
              </button>
            ))}
            {selectedDepts.length > 0 && (
              <button
                onClick={() => setSelectedDepts([])}
                style={{ marginLeft: "auto", border: "none", background: "transparent", color: "#0072B2" }}
              >
                Tout effacer
              </button>
            )}
          </div>

          <div style={{ position: "relative", minHeight: 300 }}>
            <MapContainer style={{ height: "100%", width: "100%" }} zoom={7} minZoom={5} maxZoom={12} scrollWheelZoom>
              <FitToBounds bounds={deptsBounds_Filtered} />
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
              {deptsGeoJSON_Filtered && (
                <GeoJSON
                  key={deptDataKey}
                  data={deptsGeoJSON_Filtered}
                  style={deptStyleFn as any}
                  onEachFeature={mkOnEachDept()}
                />
              )}
            </MapContainer>
          </div>

          {/* Legend for departments */}
          <div style={{ position: "absolute", right: 12, bottom: 12 }}>
            <Legend built={depScale} title="Taux de passage" />
          </div>
        </div>

        <div style={{ background: "#fff", boxShadow: "0 4px 8px rgba(0, 0, 0, 0.1)", padding: 20, borderRadius: 8 }}>
          <h3>Répartition des motifs de passages aux urgences</h3>
          {loadingMotifs && <div>Chargement…</div>}
          {motifsError && <div style={{ color: "#b00" }}>Erreur: {motifsError}</div>}
          {!loadingMotifs && !motifsError && Object.keys(motifPercents).length === 0 && <div>Aucune donnée.</div>}
          {!loadingMotifs && !motifsError && Object.keys(motifPercents).length > 0 && (
            <MotifsPie percentages={motifPercents} />
          )}
        </div>
      </div>
    </div>
  );
};

export default LeafletFranceMaps;
