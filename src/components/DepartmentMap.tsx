import React, { useEffect, useMemo, useRef, useState } from "react";
import { ComposableMap, Geographies, Geography, ZoomableGroup } from "react-simple-maps";
import { geoCentroid } from "d3-geo";

type DeptDatum = { value: number; color: string };
type DeptData = Record<string, DeptDatum>; // key by dept code ("69") or name ("Rhône")

interface DepartmentMapProps {
  /** INSEE region code, e.g. "84" for Auvergne-Rhône-Alpes */
  regionCode: string;
  /** For title/aria only */
  regionName?: string;

  deptData?: DeptData;

  departementsGeoUrl?: string; // default: "/departements.geojson"
  regionsGeoUrl?: string;      // default: "/regions.geojson"

  /** Linking callbacks */
  onDeptHover?: (payload: { name: string; code: string; value: number }) => void;
  onDeptLeave?: () => void;
  onDeptClick?: (payload: { name: string; code: string; value: number }) => void;

  height?: number;
}

function pickProp(obj: any, keys: string[]) {
  for (const k of keys) if (obj?.[k] !== undefined) return obj[k];
  return undefined;
}

const DepartmentMap: React.FC<DepartmentMapProps> = ({
  regionCode,
  regionName,
  deptData = {},
  departementsGeoUrl = "/departements.geojson",
  regionsGeoUrl = "/regions.geojson",
  onDeptHover,
  onDeptLeave,
  onDeptClick,
  height = 520
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [deptsGeo, setDeptsGeo] = useState<any>(null);
  const [regionsGeo, setRegionsGeo] = useState<any>(null);

  // Tooltip state (cursor-following)
  const [tip, setTip] = useState({ text: "", x: 0, y: 0, visible: false });

  // View state (auto-center/zoom on region)
  const [center, setCenter] = useState<[number, number]>([2.5, 46.5]);
  const [zoom, setZoom] = useState(4.5);

  // Load geojson once
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [dRes, rRes] = await Promise.allSettled([
        fetch(departementsGeoUrl),
        fetch(regionsGeoUrl)
      ]);

      if (mounted) {
        if (dRes.status === "fulfilled") {
          const json = await dRes.value.json();
          setDeptsGeo(json);
        }
        if (rRes.status === "fulfilled") {
          const json = await rRes.value.json();
          setRegionsGeo(json);
        }
      }
    })();
    return () => { mounted = false; };
  }, [departementsGeoUrl, regionsGeoUrl]);

  // Compute which departments belong to regionCode
  const filteredDepts = useMemo(() => {
    if (!deptsGeo) return [];
    return deptsGeo.features.filter((f: any) => {
      const codeRegion = pickProp(f.properties, [
        "code_region", "region_code", "codeReg", "code_reg"
      ]);
      return String(codeRegion) === String(regionCode);
    });
  }, [deptsGeo, regionCode]);

  // Recentre/zoom: prefer region centroid from regions file; fallback to avg of dept centroids
  useEffect(() => {
    if (!regionCode) return;
    // Try regions file
    if (regionsGeo) {
      const regionFeature = regionsGeo.features.find((f: any) => {
        const code = pickProp(f.properties, ["code", "code_insee", "code_reg"]);
        return String(code) === String(regionCode);
      });
      if (regionFeature) {
        const [lon, lat] = geoCentroid(regionFeature);
        setCenter([lon, lat]);
        setZoom(5.2);
        return;
      }
    }
    if (filteredDepts.length) {
      let sx = 0, sy = 0;
      filteredDepts.forEach((f: any) => {
        const [lon, lat] = geoCentroid(f);
        sx += lon; sy += lat;
      });
      setCenter([sx / filteredDepts.length, sy / filteredDepts.length]);
      setZoom(5.2);
    }
  }, [regionsGeo, filteredDepts, regionCode]);

  const moveTooltip: React.MouseEventHandler<SVGPathElement> = (e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ox = 12, oy = 12;
    const x = Math.min(e.clientX - rect.left + ox, rect.width - 10);
    const y = Math.min(e.clientY - rect.top + oy, rect.height - 10);
    setTip((t) => ({ ...t, x, y }));
  };

  if (!deptsGeo) {
    return (
      <div style={{ height, display: "grid", placeItems: "center", color: "#777" }}>
        Chargement de la carte des départements…
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{ position: "relative", height, width: "100%" }}
      aria-label={regionName ? `Carte des départements — ${regionName}` : "Carte des départements"}
    >
      {/* Floating tooltip */}
      {tip.visible && (
        <div
          style={{
            position: "absolute",
            left: tip.x,
            top: tip.y,
            transform: "translate(0, 0)",
            background: "#fff",
            padding: "6px 10px",
            borderRadius: 6,
            border: "1px solid #ddd",
            boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
            fontSize: 12,
            pointerEvents: "none",
            whiteSpace: "nowrap",
            zIndex: 10
          }}
        >
          {tip.text}
        </div>
      )}

      <ComposableMap
        projection="geoMercator"
        projectionConfig={{ center, scale: 2000 }}
        style={{ height: "100%", width: "100%" }}
      >
        <ZoomableGroup center={center} zoom={zoom}>
          <Geographies geography={{ type: "FeatureCollection", features: filteredDepts }}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const props = geo.properties as any;
                const deptName = pickProp(props, ["nom", "name"]) || "—";
                const deptCode = String(pickProp(props, ["code", "code_insee"]) ?? "");
                const d = deptData[deptCode] || deptData[deptName];

                const value = d?.value ?? 0;
                const fill = d?.color ?? "#e8eff5";

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={fill}
                    stroke="#FFF"
                    onMouseEnter={() => {
                      setTip((t) => ({
                        ...t,
                        text: `${deptName} (${deptCode}) — ${value} passages`,
                        visible: true
                      }));
                      onDeptHover?.({ name: deptName, code: deptCode, value });
                    }}
                    onMouseMove={moveTooltip}
                    onMouseLeave={() => {
                      setTip((t) => ({ ...t, visible: false }));
                      onDeptLeave?.();
                    }}
                    onClick={() => onDeptClick?.({ name: deptName, code: deptCode, value })}
                    tabIndex={0}
                    role="button"
                    aria-label={`Département ${deptName}`}
                    style={{
                      default: { outline: "none", cursor: "pointer" },
                      hover: { outline: "none", opacity: 0.9, cursor: "pointer" },
                      pressed: { outline: "none" }
                    }}
                  />
                );
              })
            }
          </Geographies>
        </ZoomableGroup>
      </ComposableMap>
    </div>
  );
};

export default DepartmentMap;
