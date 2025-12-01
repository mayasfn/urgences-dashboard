// components/MotifPieChart.tsx
import React, { useMemo, useRef, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { PieLabelRenderProps } from "recharts/types/polar/Pie";

type Percentages = Record<string, number>;

interface MotifPieChartProps {
  percentages: Percentages;                  // { motif: percentage }
  title?: string;
  height?: number;                           // default 320
  showLegend?: boolean;                      // default true
  legendWidth?: number;                      // px, default 180
  motifColors?: Record<string, string>;      // optional fixed color per motif
  decimals?: number;                         // default 1
}

const PALETTE =  [
  "#642915", // dark mahogany 
  "#c7522a", // deep brown-red
  "#db836b", // brick red
  "#e0a278", // strong red
  "#e5c185", // warm tomato
  "#fbf2c4", // soft red-orange
  "#74a892", // light orange

"#008585", // pale peach
];

const renderSliceLabel = (p: PieLabelRenderProps) => {
  const pct = typeof p.percent === "number" && Number.isFinite(p.percent) ? p.percent : 0;
  return `${Math.round(pct * 100)}%`;
};


const MotifPieChart: React.FC<MotifPieChartProps> = ({
  percentages,
  height = 320,
  showLegend = true,
  legendWidth = 180,
  motifColors,
  decimals = 1,
}) => {
  const data = useMemo(
    () =>
      Object.entries(percentages)
        .map(([name, value]) => ({ name, value: Number(value) || 0 }))
        .sort((a, b) => b.value - a.value),
    [percentages]
  );

  const colorFor = (name: string, idx: number) =>
    motifColors?.[name] ?? PALETTE[idx % PALETTE.length];

  // Mouse-follow tooltip position
  const wrapRef = useRef<HTMLDivElement>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const onMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    setMouse({ x: e.clientX - r.left + 12, y: e.clientY - r.top + 12 }); // 12px offset
  };

  const Legend = () => (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {data.map((d, i) => (
        <li key={d.name} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
          <span
            style={{
              width: 12, height: 12, background: colorFor(d.name, i),
              borderRadius: 3, display: "inline-block", flex: "0 0 12px",
            }}
          />
          <span style={{ fontSize: 13 }}>{d.name}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div
      ref={wrapRef}
      onMouseMove={onMove}
      style={{
        width: "100%",
        height,
        display: "grid",
        gridTemplateColumns: showLegend ? `1fr ${legendWidth}px` : "1fr",
        gap: 12,
        alignItems: "center",
      }}
    >
      <div style={{ width: "100%", height: "100%" }}>
        <ResponsiveContainer width="100%" height="90%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              outerRadius="80%"
              isAnimationActive
              labelLine={false}
              label={renderSliceLabel}   // <-- typed label (percent is known)
            >
              {data.map((entry, i) => (
                <Cell key={entry.name} fill={colorFor(entry.name, i)} />
              ))}
            </Pie>

<Tooltip
  position={mouse ?? undefined}
  offset={0}
  content={({ active, payload }) => {
    if (!active || !payload?.length) return null;

    const item = payload[0];
    const motifName = String(item.name ?? (item.payload as any)?.name ?? "");
    const pct = Number(item.value ?? (item.payload as any)?.value ?? 0);

    return (
      <div
        style={{
          background: "#fff",
          padding: "6px 10px",
          borderRadius: 6,
          border: "1px solid #ddd",
          boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
          pointerEvents: "none",
          whiteSpace: "nowrap",
          fontSize: 12,
          color: "#000", // ensure black text
        }}
      >
        <strong style={{ display: "block", marginBottom: 2 }}>{motifName}</strong>
        <div>{pct.toFixed(decimals)}%</div>
      </div>
    );
  }}
/>

          </PieChart>
        </ResponsiveContainer>
      </div>

      {showLegend && <div><Legend /></div>}
    </div>
  );
};

export default MotifPieChart;
