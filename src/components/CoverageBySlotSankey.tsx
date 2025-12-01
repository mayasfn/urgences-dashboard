import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip, Legend,
  ResponsiveContainer, CartesianGrid, Brush, ReferenceLine
} from "recharts";

const API_BASE = import.meta.env?.VITE_API_BASE ?? "http://localhost:8000";

type CR = { fte: number; rate: string };
type CoverageSummary = {
  covered_journee: CR; uncovered_journee: CR; total_journee: number;
  covered_soiree: CR; uncovered_soiree: CR; total_soiree: number;
  covered_we_journee: CR; uncovered_we_journee: CR; total_we_journee: number;
  covered_we_soiree: CR; uncovered_we_soiree: CR; total_we_soiree: number;
  covered_nuit_profonde: CR; uncovered_nuit_profonde: CR; total_nuit_profonde: number;
};

type Props = {
  regions?: string[];
  departments?: string[];
  height?: number;
  /** "absolute" = FTE; "percent" = rescaled to 100 per slot */
  mode?: "absolute" | "percent";
};

const SLOT_ORDER = [
  { key: "journee", label: "Journée Semaine 8-18h" },
  { key: "soiree", label: "Soirée semaine 18-22h" },
  { key: "nuit_profonde", label: "Nuit profonde   Semaine (22h-8h)" },
  { key: "we_journee", label: "WE journée" },
  { key: "we_soiree", label: "WE soirée" },
] as const;

const COLORS = {
  blue: "#7ca0e2",                   // covered bar
  black: "#111827",                  // axes/labels
  red: "#f37e7e",                    // gap bar
  redFill: "rgba(239, 68, 68, 0.28)"
};

function isAbortError(e: unknown) {
  return (e as any)?.name === "AbortError" || String(e).includes("aborted");
}

export default function CoverageBySlotBars({
  regions,
  departments,
  height = 420,
  mode = "absolute",
}: Props) {
  const [summary, setSummary] = useState<CoverageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);

  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();
    (async () => {
      try {
        setLoading(true); setErr(null);
        const body: Record<string, any> = {};
        if (regions?.length) body.regions = regions;
        if (departments?.length) body.departments = departments;

        const res = await fetch(`${API_BASE}/postes_couverts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as CoverageSummary;
        if (aborted) return;
        setSummary(json);
      } catch (e: any) {
        if (!isAbortError(e)) setErr(e?.message ?? String(e));
      } finally {
        if (!aborted) setLoading(false);
      }
    })();
    return () => { aborted = true; ctrl.abort(); };
  }, [regions, departments]);

  const rows = useMemo(() => {
    if (!summary) return [];
    const map: Record<string, { cov: CR; unc: CR; total: number }> = {
      journee: { cov: summary.covered_journee, unc: summary.uncovered_journee, total: summary.total_journee },
      soiree: { cov: summary.covered_soiree, unc: summary.uncovered_soiree, total: summary.total_soiree },
      nuit_profonde: { cov: summary.covered_nuit_profonde, unc: summary.uncovered_nuit_profonde, total: summary.total_nuit_profonde },
      we_journee: { cov: summary.covered_we_journee, unc: summary.uncovered_we_journee, total: summary.total_we_journee },
      we_soiree: { cov: summary.covered_we_soiree, unc: summary.uncovered_we_soiree, total: summary.total_we_soiree },
    };

    return SLOT_ORDER.map(({ key, label }) => {
      const rec = map[key];
      const covered = rec?.cov?.fte ?? 0;
      const total = rec?.total ?? (covered + (rec?.unc?.fte ?? 0));
      const gapAbs = Math.max(0, total - covered); // uncovered
      if (mode === "percent") {
        const t = total || 1;
        return {
          slot: label,
          covered: (covered / t) * 100,
          gap: (gapAbs / t) * 100,
          totalPct: 100,
          _raw: {
            covered, uncovered: gapAbs, total,
            rate_cov: rec?.cov?.rate, rate_unc: rec?.unc?.rate
          }
        };
      }
      return {
        slot: label,
        covered,
        gap: gapAbs,
        total,
        _raw: {
          covered, uncovered: gapAbs, total,
          rate_cov: rec?.cov?.rate, rate_unc: rec?.unc?.rate
        }
      };
    });
  }, [summary, mode]);

  const yFormatter = useCallback(
    (v: number) => (mode === "percent" ? `${v}%` : `${Math.round(v)}`),
    [mode]
  );

  const TooltipContent = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    const row = payload[0]?.payload;
    const raw = row?._raw;
    const fmt = (val: number) => (mode === "percent" ? `${val.toFixed(1)}%` : `${Math.round(val)} FTE`);
    return (
      <div style={{ background: "white", padding: 8, border: "1px solid #ccc" }}>
        <div><strong>{label}</strong></div>
        <div style={{ color: COLORS.black }}>
          Total: <strong>{mode === "percent" ? "100%" : fmt(raw.total)}</strong>
        </div>
        <div style={{ color: COLORS.blue }}>
          Couvert: <strong>{mode === "percent" ? fmt(row.covered) : fmt(raw.covered)}</strong>
          {raw?.rate_cov ? ` (${raw.rate_cov})` : ""}
        </div>
        <div style={{ color: COLORS.red }}>
          Non couvert: <strong>{mode === "percent" ? fmt(row.gap) : fmt(raw.uncovered)}</strong>
          {raw?.rate_unc ? ` (${raw.rate_unc})` : ""}
        </div>
      </div>
    );
  };

  const onChartClick = (e: any) => {
    const label = e?.activeLabel as string | undefined;
    if (label) setSelectedSlot(label);
  };

  const selected = useMemo(() => rows.find(r => r.slot === selectedSlot), [rows, selectedSlot]);

  // Helper for multi-line X ticks
  function WrappedTick({ x, y, payload, maxLineLen = 16 }: any) {
    const value: string = payload?.value ?? "";
    const trySeparators = [" — ", " (", " semaine", " Soirée", " Journée"];
    let parts: string[] | null = null;
    for (const sep of trySeparators) {
      const idx = value.indexOf(sep);
      if (idx > 0) {
        parts = [value.slice(0, idx), value.slice(idx + sep.length)];
        break;
      }
    }
    if (!parts) {
      const mid = Math.floor(value.length / 2);
      const left = value.lastIndexOf(" ", mid);
      const right = value.indexOf(" ", mid + 1);
      const splitAt = left > 0 ? left : right > 0 ? right : -1;
      parts = splitAt > 0 ? [value.slice(0, splitAt), value.slice(splitAt + 1)] : [value];
    }
    const hardWrap = (s: string) =>
      s.length > maxLineLen ? [s.slice(0, maxLineLen), s.slice(maxLineLen)] : [s];
    const lines = parts.flatMap(hardWrap);

    return (
      <g transform={`translate(${x},${y})`}>
        <text dy={16} textAnchor="middle" style={{ fontSize: 12 }}>
          {lines.map((line, i) => (
            <tspan key={i} x={0} dy={i === 0 ? 0 : 14}>
              {line}
            </tspan>
          ))}
        </text>
      </g>
    );
  }

  if (loading && !summary) return <div style={{ padding: 12 }}>Chargement…</div>;
  if (err) return <div style={{ padding: 12, color: "#b00020" }}>Erreur: {err}</div>;
  if (!summary) return null;

  return (
    <div style={{ width: "100%", display: "grid", gap: 12 }}>
      {/* MAIN: stacked bars (covered + gap). Click a bar to drill down. */}
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          <BarChart
            data={rows}
            onClick={onChartClick}
            margin={{ top: 12, right: 20, left: 0, bottom: 44 }}
          >
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="slot"
              interval={0}
              tick={<WrappedTick maxLineLen={16} />}
              height={50}
              padding={{ left: 10, right: 10 }}
            />
            <YAxis tickFormatter={yFormatter} domain={mode === "percent" ? [0, 100] : ["auto", "auto"]} />
            <ReTooltip content={<TooltipContent />} />
            <Legend />

            {/* Reference at 100% when in percent mode */}
            {mode === "percent" && (
              <ReferenceLine y={100} stroke={COLORS.black} strokeDasharray="3 3" />
            )}

            {/* Stacked bars: covered + gap = total */}
            <Bar dataKey="covered" name="Couvert" stackId="1" fill={COLORS.blue} />
            <Bar dataKey="gap" name="Non couvert" stackId="1" fill={COLORS.red} />

            <Brush dataKey="slot" height={20} travellerWidth={10} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* DRILLDOWN: appears when a slot is clicked */}
      {selected && (
        <div
          style={{
            border: "1px solid #e5e7eb",
            borderRadius: 12,
            padding: 12,
            display: "grid",
            gridTemplateColumns: "260px 1fr",
            alignItems: "center",
            gap: 12
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 16 }}>{selected.slot} — Détail</div>
          <button
            onClick={() => setSelectedSlot(null)}
            style={{
              justifySelf: "end",
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid #ddd",
              background: "#fff",
              cursor: "pointer"
            }}
            aria-label="Fermer le détail"
          >
            Fermer
          </button>

          {/* Numbers */}
          <div style={{ fontSize: 14, lineHeight: 1.6 }}>
            <div><strong>Total:</strong> {Math.round(selected._raw.total)} FTE</div>
            <div>
              <span style={{ color: COLORS.blue, fontWeight: 600 }}>Couvert:</span>{" "}
              {Math.round(selected._raw.covered)} FTE {selected._raw.rate_cov ? `(${selected._raw.rate_cov})` : ""}
            </div>
            <div>
              <span style={{ color: COLORS.red, fontWeight: 600 }}>Non couvert:</span>{" "}
              {Math.round(selected._raw.uncovered)} FTE {selected._raw.rate_unc ? `(${selected._raw.rate_unc})` : ""}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
