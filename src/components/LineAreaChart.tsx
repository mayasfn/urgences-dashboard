import * as React from "react";
import { LineChart } from "@mui/x-charts/LineChart";

interface SeriesItem {
  id: string;
  data: number[];
  area: boolean;
  color: string;
  areaColor?: string;
}

export default function LineAreaChart() {
  const [series, setSeries] = React.useState<SeriesItem[]>([]);

  // Build a single 24h+ sequence: 08:00 → 18:00 → 22:00 → 08:00 (next day)
  const base = React.useMemo(() => new Date(2024, 0, 1, 8, 0, 0), []);
  const times = React.useMemo(
    () => [
      new Date(base),                                 // D 08:00
      new Date(base.getFullYear(), base.getMonth(), base.getDate(), 18, 0), // D 18:00
      new Date(base.getFullYear(), base.getMonth(), base.getDate(), 22, 0), // D 22:00
      new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 8, 0), // D+1 08:00
    ],
    [base]
  );

  // Simple time label; adds (+1j) when midnight crossed 
  const timeLabel = (d: Date) => {
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const nextDay = d.getDate() !== base.getDate();
    return `${hh}:${mm}${nextDay ? " (+1j)" : ""}`;
  };

  React.useEffect(() => {
    const dummyData = {
      patients: [13.59, 22.77, 22.13, 13.12],
      medical_staff: [10.6, 12.54, 9.53, 10.17],
    };
    setSeries([
      { id: "patients", data: dummyData.patients, area: true, color: "rgba(243,126,126,0.9)", areaColor: "rgba(243,126,126,0.3)" },
      { id: "medical_staff", data: dummyData.medical_staff, area: true, color: "rgba(124,160,226,0.9)", areaColor: "rgba(124,160,226,0.5)" },
    ]);
  }, []);

  if (series.length === 0) return <div>Loading...</div>;

  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column" }}>
      <LineChart
        xAxis={[
          {
            data: times, 
            scaleType: "time",
            valueFormatter: (v) => timeLabel(v as Date),
          },
        ]}
        series={series}
        height={400}
      />
    </div>
  );
}
