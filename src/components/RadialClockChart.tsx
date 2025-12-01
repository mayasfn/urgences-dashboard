import React, { useEffect, useMemo, useState } from "react";
import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

type Anchor = { hour: number; patients: number; staff: number };
type StaffType = "medical" | "paramedical" | "both";
const API_BASE = "http://localhost:8000";

interface RadialClockChartProps {
  staffType?: StaffType;  
  stepMinutes?: number;  
  selectedRegions?: string[];
  height?: number;
  showLegend?: boolean;
    regions?: string[];

  onStaffTypeChange?: (s: StaffType) => void; 
}

/** Linear interpolation */
const lerp = (x0: number, y0: number, x1: number, y1: number, x: number) =>
  y0 + (y1 - y0) * ((x - x0) / (x1 - x0));

/** Build dense 0..24h series from 4 anchors. Patients = linear; Staff = stepped by shift. */
function buildClockData(anchors: Anchor[], stepMinutes = 30) {
  if (!anchors?.length) return [];
  const sorted = [...anchors].sort((a, b) => a.hour - b.hour);
  const [A0, A1, A2, A3] = sorted; // expected hours: 8, 18, 22, 32 (32 = 08:00 next day)
  const baseHour = A0.hour;

  const hours: number[] = [];
  for (let h = 0; h < 24; h += stepMinutes / 60) hours.push(Number(h.toFixed(6)));

  const patientsAt = (h: number) => {
    const H = h < baseHour ? h + 24 : h;
    if (H <= A0.hour) return A0.patients;
    if (H <= A1.hour) return lerp(A0.hour, A0.patients, A1.hour, A1.patients, H);
    if (H <= A2.hour) return lerp(A1.hour, A1.patients, A2.hour, A2.patients, H);
    if (H <= A3.hour) return lerp(A2.hour, A2.patients, A3.hour, A3.patients, H);
    return A3.patients;
  };

  const staffAt = (h: number) => {
    if (h >= A0.hour && h < A1.hour) return A0.staff;
    if (h >= A1.hour && h < A2.hour) return A1.staff;
    return A2.staff;
  };

  const pad = (n: number) => String(n).padStart(2, "0");
  const toLabel = (h: number, base = baseHour) =>
    `${pad(Math.floor(h))}:${pad(Math.round((h % 1) * 60))}${h < base ? " (+1j)" : ""}`;

  return hours.map((h) => ({
    label: toLabel(h),
    hour: h,
    patients: Number(patientsAt(h).toFixed(2)),
    staff: Number(staffAt(h).toFixed(2)),
    nextDay: h < baseHour,
  }));
}

const isAbortError = (e: unknown) => (e as any)?.name === "AbortError";

const STAFF_BLUE = "#7ca0e2";

const RadialClockChart: React.FC<RadialClockChartProps> = ({
  regions: regionsProp,             
  selectedRegions: legacySelected,    
  staffType = "both",
  stepMinutes = 30,
  height = 360,
  showLegend = true,
  onStaffTypeChange,
}) => {
  const [anchors, setAnchors] = useState<Anchor[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const regions = useMemo(
    () => regionsProp ?? legacySelected ?? [],
    [regionsProp, legacySelected]
  );

  const [chipStaffType, setChipStaffType] = useState<StaffType>(staffType);
  useEffect(() => {
    setChipStaffType(staffType);
  }, [staffType]);

  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();

    (async () => {
      try {
        setLoading(true);
        setErr(null);

        const body: any = { staff_type: chipStaffType };
        if (regions.length) body.lib_region = regions;   // <— ici

        const res = await fetch(`${API_BASE}/patients_staff`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const json: { patients: number[]; medical_staff: number[]; time: string[] } = await res.json();
        if (aborted) return;

        const hours = [8, 18, 22, 32];
        const a: Anchor[] = hours.map((h, i) => ({
          hour: h,
          patients: Number(json.patients?.[i] ?? 0),
          staff: Number(json.medical_staff?.[i] ?? 0),
        }));

        setAnchors(a);
      } catch (e: any) {
        if (!isAbortError(e)) setErr(e?.message ?? String(e));
      } finally {
        if (!aborted) setLoading(false);
      }
    })();

    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, [JSON.stringify(regions), chipStaffType]);  

  const data = useMemo(() => (anchors ? buildClockData(anchors, stepMinutes) : []), [anchors, stepMinutes]);

  const selectChip = (type: StaffType) => {
    const next = type === chipStaffType ? "both" : type; // clicking same chip toggles off
    setChipStaffType(next);
    onStaffTypeChange?.(next);
  };

  const Chip: React.FC<{
    active: boolean;
    label: string;
    onClick: () => void;
    onClear: () => void;
  }> = ({ active, label, onClick, onClear }) => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 10px",
        borderRadius: 999,
        border: `1px solid ${STAFF_BLUE}`,
        background: active ? STAFF_BLUE : "transparent",
        color: active ? "#ffffff" : STAFF_BLUE,
        fontSize: 12,
        fontWeight: 600,
        lineHeight: 1,
        boxShadow: active ? "0 2px 8px rgba(0,0,0,0.12)" : "none",
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      <span>{label}</span>
      {active && (
        <span
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          aria-label="Clear filter"
          title="Effacer le filtre"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 16,
            height: 16,
            borderRadius: 999,
            background: "rgba(255,255,255,0.85)",
            color: STAFF_BLUE,
            fontWeight: 800,
            fontSize: 12,
            lineHeight: "12px",
          }}
        >
          ×
        </span>
      )}
    </button>
  );

  return (
    <div style={{ width: "100%", height, position: "relative" }}>
      {/* Chip filters (top-right) */}
      <div
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          display: "flex",
          gap: 8,
          zIndex: 2, // above loading/error overlays
        }}
      >
        <Chip
          active={chipStaffType === "medical"}
          label="Médical"
          onClick={() => selectChip("medical")}
          onClear={() => selectChip("both")}
        />
        <Chip
          active={chipStaffType === "paramedical"}
          label="Paramédical"
          onClick={() => selectChip("paramedical")}
          onClear={() => selectChip("both")}
        />
      </div>

      {loading && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            fontSize: 14,
            pointerEvents: "none",
            zIndex: 1,
          }}
        >
          Chargement…
        </div>
      )}
      {err && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            color: "#b00020",
            fontSize: 13,
            padding: 12,
            textAlign: "center",
            zIndex: 1,
          }}
        >
          Erreur: {err}
        </div>
      )}

      <ResponsiveContainer width="100%" height="100%">
        <RadarChart
          data={data}
          cx="50%"
          cy="50%"
          outerRadius="80%"
          startAngle={90}
          endAngle={-270}
        >
          <PolarGrid />
          <PolarAngleAxis
            type="number"
            dataKey="hour"
            domain={[0, 24]}
            tickFormatter={(v: number) =>
              (
                {
                  0: "0",
                  1: "•",
                  2: "•",
                  3: "3",
                  4: "•",
                  5: "•",
                  6: "6",
                  7: "•",
                  8: "•",
                  9: "9",
                  10: "•",
                  11: "•",
                  12: "12",
                  13: "•",
                  14: "•",
                  15: "15",
                  16: "•",
                  17: "•",
                  18: "18",
                  19: "•",
                  20: "•",
                  21: "21",
                  22: "•",
                  23: "•",
                } as Record<number, string>
              )[v] ?? ""
            }
            tick={{ fontSize: 12, fontWeight: 600 }}
          />
          <PolarRadiusAxis angle={90} tick={{ fontSize: 12 }} />

          <Radar
            name="Personnel (disponible)"
            dataKey="staff"
            stroke={STAFF_BLUE}
            fill={STAFF_BLUE}
            fillOpacity={0.25}
            dot={false}
            isAnimationActive={false}
          />
          <Radar
            name="Patients (passages)"
            dataKey="patients"
            stroke="#f37e7e"
            fill="#f37e7e"
            fillOpacity={0.15}
            dot={false}
            isAnimationActive={false}
          />

          <Tooltip
            formatter={(value: any, name: string) => [value as number, name]}
            labelFormatter={(_, payload) => {
              const p = payload?.[0]?.payload as any;
              return p?.label ?? "";
            }}
          />
          {showLegend && <Legend />}
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default RadialClockChart;
