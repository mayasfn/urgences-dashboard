// colorScale.ts
import { extent } from "d3-array";
import { scaleSequential, scaleQuantile } from "d3-scale";
import {
  interpolateTurbo,
  interpolateInferno,
  interpolatePlasma,
  interpolateViridis,interpolateOrRd,interpolateYlOrRd,
  schemeYlOrRd,
  interpolateBuPu,
  interpolatePurples,
} from "d3-scale-chromatic";

export type ScaleMode = "sequential" | "quantile";
type InterpName = "Turbo" | "Inferno" | "Plasma" | "Viridis"| "OrRd" | "Purples" | "BuPu" | "YlOrRd";
function pickInterpolator(name: InterpName) {
  switch (name) {
    case "Inferno": return interpolateInferno;
    case "Plasma":  return interpolatePlasma;
    case "Viridis": return interpolateViridis;
    case "Turbo": return interpolateTurbo;
    case 'OrRd': return interpolateOrRd;
    case 'BuPu': return interpolateBuPu;
    case "YlOrRd": return interpolateYlOrRd;
    case 'Purples': return interpolatePurples;
    default:        return interpolateTurbo;
  }
}
export type RegionApi = Record<
  string,
  { passages: number; color?: string } // color from API ignored
>;

export type BuiltScale = {
  color: (v: number) => string;
  mode: ScaleMode;
  paletteName: string;
  domain: [number, number];
  bins: Array<[number, number]>;
  thresholds?: number[];
};

// Small helper
const isFiniteNumber = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);

export function buildScaleFromApi(
  api: RegionApi,
  opts?: {
    mode?: ScaleMode;
    bins?: number;
    treatZeroAsNoData?: boolean;
        domain?: [number, number];  
    clamp?: boolean;       
    palette?: "Turbo" | "YlOrRd" | "Inferno" | "Plasma" | "Viridis"| "OrRd" | "Purples" | "BuPu" ;
  }
): BuiltScale {
  const mode = opts?.mode ?? "quantile";
  const binsCount = Math.max(3, Math.min(opts?.bins ?? 7, 9));
  const paletteChoice = opts?.palette ?? (mode === "sequential" ? "Turbo" : "YlOrRd");

  const values = Object.values(api)
    .map(x => Number(x.passages))
    .filter(v => Number.isFinite(v));

  // Fallback early when no data
  if (values.length === 0) {
    const fallbackColor = () => "#cccccc";
    return {
      color: fallbackColor,
      mode,
      paletteName: paletteChoice,
      domain: [0, 1],
      bins: [],
      thresholds: undefined,
    };
  }

  const ex = extent(values);
  const dMinIn = isFiniteNumber(ex[0]) ? ex[0] : 0;
  const dMaxIn = isFiniteNumber(ex[1]) ? ex[1] : 1;
  const [minIn, maxIn] = opts?.domain ?? [dMinIn, dMaxIn];

  // If degenerate, widen slightly
  const span = maxIn - minIn;
  const dMin = span === 0 ? minIn - 0.5 : minIn;
  const dMax = span === 0 ? maxIn + 0.5 : maxIn;

  if (mode === "sequential") {
    const interpolator = pickInterpolator((opts?.palette as any) ?? "Turbo");
    const seq = scaleSequential(interpolator).domain([dMin,dMax]);
    if (opts?.clamp) (seq as any).clamp?.(true); // d3 v7 supports scale.clamp(true)
    const color = (v: number) =>
      opts?.treatZeroAsNoData && v === 0 ? "#cccccc" : seq(v);
    // Equal-width bins for legend
    const bins: Array<[number, number]> = [];
    for (let i = 0; i < binsCount; i++) {
      const a = dMin + (i / binsCount) * (dMax - dMin);
      const b = dMin + ((i + 1) / binsCount) * (dMax - dMin);
      bins.push([a, b]);
    }

    return { color, mode, paletteName: (opts?.palette ?? "Turbo") as string, domain: [dMin, dMax], bins };

  }

  // Quantile mode
  const palette =
    schemeYlOrRd[binsCount] ?? schemeYlOrRd[schemeYlOrRd.length - 1];

  const q = scaleQuantile<string>().domain(values).range(palette);
  const thresholds = q.quantiles(); // length = binsCount - 1

  const all = [dMin, ...thresholds, dMax];
  const bins: Array<[number, number]> = [];
  for (let i = 0; i < all.length - 1; i++) {
    const a = isFiniteNumber(all[i]) ? all[i] : dMin;
    const b = isFiniteNumber(all[i + 1]) ? all[i + 1] : dMax;
    bins.push([a, b]);
  }

  const color = (v: number) =>
    opts?.treatZeroAsNoData && v === 0 ? "#cccccc" : q(v);

  return {
    color,
    mode,
    paletteName: paletteChoice, 
    domain: [dMin, dMax],
    bins,
    thresholds,
  };
}
