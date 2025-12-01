// components/SunburstByAgeMotifs.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactECharts from "echarts-for-react";

type MotifTree = Record<string, Record<string, Record<string, number>>>;

type Props = {
  regions?: string[];                 // if empty => collapse Region level (Age -> Motif)
  API_BASE?: string;                  // default http://localhost:8000
  height?: number | string;           // default 420
  showLegend?: boolean;               // default true
  legendWidth?: number;               // px, default 180
  decimals?: number;                  // tooltip decimals, default 1
};

const DEFAULT_API = "http://localhost:8000";
const DEFAULT_FR_LABEL = "France (toutes régions)";

export const MOTIF_ORDER = [
  "Traumatisme",
  "Infections Respiratoires Aigues Ira",
  "Pneumopathie",
  "Covid 19",
  "Grippe",
  "Pathologies Orl",
  "Bronchite",
  "Allergie",
  "Gastro Enterite Aigue",
  "Asthme",
];

export const MOTIF_COLORS: Record<string, string> = {
  "Traumatisme":                       "#642915",
  "Infections Respiratoires Aigues Ira":"#c7522a",
  "Pneumopathie":                      "#db836b",
  "Covid 19":                          "#e0a278",
  "Grippe":                            "#e5c185",
  "Pathologies Orl":                   "#fbf2c4",
  "Bronchite":                         "#74a892",
  "Allergie":                          "#008585",
  "Gastro Enterite Aigue":             "#5b0f0f",
  "Asthme":                            "#d36f2b",
};

const DEFAULT_MOTIF_COLOR = "#9aa3b2";
const motifColor = (name: string) => MOTIF_COLORS[name] ?? DEFAULT_MOTIF_COLOR;
const motifIdx = (name: string) => {
  const i = MOTIF_ORDER.indexOf(name);
  return i === -1 ? Number.POSITIVE_INFINITY : i;
};

/* ── Age ring colors (only 00–04 & 65+ forced; others default theme) ──────── */
const AGE_COLOR_OVERRIDES: Record<string, string> = {
  "00-04 ans": "#d9a391", // soft apricot
  "15-64ans" : "#967f77",
  "05-14 ans": "#b58c7d",
  "65+":       "#947266", // muted warm brown
};
function ageColor(label: string): string | undefined {
  return AGE_COLOR_OVERRIDES[label];
}

/* ── Types for ECharts nodes ──────────────────────────────────────────────── */
type ENode = {
  name: string;
  value?: number;
  itemStyle?: { color?: string };
  children?: ENode[];
};

/* ── Helpers for age ordering ─────────────────────────────────────────────── */
function ageSortKey(label: string): number {
  const m = label.match(/(\d{1,3})\s*-\s*(\d{1,3})/);
  if (m) return parseInt(m[1], 10);
  const m2 = label.match(/(\d{1,3})\s*\+$/);
  if (m2) return parseInt(m2[1], 10);
  return 999;
}

/* ── Build the hierarchy with fixed motif order & colors ──────────────────── */
function buildHierarchy(
  data: MotifTree,
  scopeRegions?: string[]
): { nodes: ENode[]; collapsed: boolean; motifTotals: Record<string, number> } {
  const out: ENode[] = [];
  const totals: Record<string, number> = {};
  const collapseRegionLevel = !scopeRegions || scopeRegions.length === 0;

  for (const age of Object.keys(data)) {
    const perRegion = data[age] || {};
    const presentRegions = Object.keys(perRegion);

    const regionsToUse =
      scopeRegions && scopeRegions.length
        ? scopeRegions.filter((r) => perRegion[r] != null)
        : presentRegions;

    if (collapseRegionLevel) {
      // Prefer national; else simple average across present regions
      let motifs: Record<string, number> | null = perRegion[DEFAULT_FR_LABEL] ?? null;
      if (!motifs) {
        const acc: Record<string, number> = {};
        let count = 0;
        for (const reg of presentRegions) {
          const m = perRegion[reg];
          if (!m) continue;
          for (const [k, v] of Object.entries(m)) {
            acc[k] = (acc[k] ?? 0) + (Number(v) || 0);
          }
          count++;
        }
        motifs = count > 0
          ? Object.fromEntries(Object.entries(acc).map(([k, s]) => [k, s / count]))
          : {};
      }

      // FIXED order by MOTIF_ORDER
      const motifNodes: ENode[] = Object.entries(motifs || {})
        .sort((a, b) => motifIdx(a[0]) - motifIdx(b[0]))
        .map(([motif, val]) => {
          const v = Number(val) || 0;
          totals[motif] = (totals[motif] ?? 0) + v;
          return { name: motif, value: v, itemStyle: { color: motifColor(motif) } };
        });

      const ageVal = motifNodes.reduce((s, n) => s + (n.value || 0), 0);
      out.push({
        name: age,
        value: ageVal,
        itemStyle: { color: ageColor(age) }, // only 00–04 & 65+ forced
        children: motifNodes,
      });
    } else {
      // With regions: Age -> Region -> Motif
      const regionNodes: ENode[] = regionsToUse.map((reg) => {
        const motifs = perRegion[reg] || {};
        const motifNodes: ENode[] = Object.entries(motifs)
          .sort((a, b) => motifIdx(a[0]) - motifIdx(b[0])) // FIXED order here too
          .map(([motif, val]) => {
            const v = Number(val) || 0;
            totals[motif] = (totals[motif] ?? 0) + v;
            return { name: motif, value: v, itemStyle: { color: motifColor(motif) } };
          });
        const regVal = motifNodes.reduce((s, n) => s + (n.value || 0), 0);
        return { name: reg, value: regVal, children: motifNodes };
      });

      const ageVal = regionNodes.reduce((s, n) => s + (n.value || 0), 0);
      out.push({
        name: age,
        value: ageVal,
        itemStyle: { color: ageColor(age) },
        children: regionNodes,
      });
    }
  }

  // Age rings sorted chronologically
  out.sort((a, b) => ageSortKey(a.name) - ageSortKey(b.name));
  return { nodes: out, collapsed: collapseRegionLevel, motifTotals: totals };
}

const SunburstByAgeMotifs: React.FC<Props> = ({
  regions,
  API_BASE = DEFAULT_API,
  height = 420,
  showLegend = true,
  legendWidth = 180,
  decimals = 1,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setErr] = useState<string | null>(null);
  const [motifPercents, setMotifPercents] = useState<MotifTree>({});

  // fetch
  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    (async () => {
      try {
        setLoading(true);
        setErr(null);
        const body: any = {};
        if (regions && regions.length) body.regions = regions;

        const res = await fetch(`${API_BASE}/motifs_percentage_by_age_region`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });

        let json: MotifTree | null = null;
        if (res.ok) {
          json = (await res.json()) as MotifTree;
        } else {
          const alt = await fetch(`${API_BASE}/motifs_percentage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          });
          if (!alt.ok) throw new Error(`HTTP ${res.status} / fallback ${alt.status}`);
          json = (await alt.json()) as any; // fallback shape might differ; tolerated
        }

        if (!aborted) setMotifPercents(json ?? {});
      } catch (e: any) {
        if (!aborted) setErr(e?.message ?? String(e));
      } finally {
        if (!aborted) setLoading(false);
      }
    })();

    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [API_BASE, JSON.stringify(regions || [])]);

  const { nodes: seriesData, collapsed, motifTotals } = useMemo(
    () => buildHierarchy(motifPercents, regions && regions.length ? regions : undefined),
    [motifPercents, regions]
  );

  // Legend: present motifs in the EXACT canonical order
  const legendData = useMemo(() => {
    const present = new Set(Object.keys(motifTotals));
    return MOTIF_ORDER.filter((m) => present.has(m)).map((name) => ({
      name,
      color: motifColor(name),
    }));
  }, [motifTotals]);

  const wrapRef = useRef<HTMLDivElement>(null);

  const option = useMemo(() => {
    const levelsCollapsed = [
      {}, // root
      {
        r0: "0%",
        r: "45%",
        label: { show: true, rotate: 0, fontSize: 14, overflow: "truncate", color: "#000" },
        itemStyle: { borderWidth: 2 },
        emphasis: { label: { show: false } },
      },
      {
        r0: "45%",
        r: "85%",
        label: { show: false },
        itemStyle: { borderWidth: 1 },
        emphasis: { label: { show: false } },
      },
    ];

    const levelsWithRegion = [
      {}, // root
      {
        r0: "0%",
        r: "30%",
        label: { show: true, rotate: 0, fontSize: 12, overflow: "truncate", color: "#000" },
        itemStyle: { borderWidth: 2 },
        emphasis: { label: { show: false } },
      },
      { r0: "30%", r: "60%", label: { show: false }, itemStyle: { borderWidth: 1 }, emphasis: { label: { show: false } } },
      { r0: "60%", r: "85%", label: { show: false }, itemStyle: { borderWidth: 1 }, emphasis: { label: { show: false } } },
    ];

    return {
      tooltip: {
        trigger: "item",
        confine: true,
        formatter: (p: any) => {
          const isLeaf = !p?.data?.children;
          if (!isLeaf) return ""; // tooltip only for motif slices
          const name = p?.name ?? "";
          const val = Number(p?.value ?? 0);
          return `<div style="white-space:nowrap"><b>${name}</b><br/>${val.toFixed(decimals)}%</div>`;
        },
        textStyle: { color: "#000" },
      },
      series: [
        {
          type: "sunburst",
          sort: null,                 // keep our manual ordering
          radius: [0, "85%"],
          nodeClick: "rootToNode",
          label: { show: false },
          emphasis: { focus: "ancestor", label: { show: false } },
          levels: collapsed ? levelsCollapsed : levelsWithRegion,
          data: seriesData,
        },
      ],
    };
  }, [seriesData, collapsed, decimals]);

  if (loading) return <div style={{ padding: 8 }}>Chargement…</div>;
  if (error) return <div style={{ color: "crimson", padding: 8 }}>Erreur: {error}</div>;

  const gridCols = showLegend ? `1fr ${legendWidth}px` : "1fr";

  return (
    <div
      ref={wrapRef}
      style={{
        width: "100%",
        height,
        display: "grid",
        gridTemplateColumns: gridCols,
        gap: 12,
        alignItems: "stretch",
      }}
    >
      <div style={{ width: "100%", height: "100%" }}>
        <ReactECharts option={option} style={{ width: "100%", height: "100%" }} />
      </div>

      {showLegend && (
        <div style={{ overflowY: "auto", paddingRight: 4 }}>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {legendData.map((d) => (
              <li key={d.name} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }} title={d.name}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    background: d.color,
                    borderRadius: 3,
                    display: "inline-block",
                    flex: "0 0 12px",
                  }}
                />
                <span style={{ fontSize: 13, lineHeight: 1.1 }}>{d.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default SunburstByAgeMotifs;
