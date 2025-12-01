// src/components/Legend.tsx
import * as React from "react";
import type { BuiltScale } from "./colorScale";

const isFiniteNumber = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);

export function Legend({
  title,
  built,
  zIndex = 9999
}: { title: string; built: BuiltScale; zIndex?: number }) {
  const { bins, domain, color, mode, paletteName, thresholds } = built;

  const hasDomain =
    Array.isArray(domain) && domain.length === 2 &&
    isFiniteNumber(domain[0]) && isFiniteNumber(domain[1]);

  const hasBins = Array.isArray(bins) && bins.length > 0 &&
    bins.every(pair => Array.isArray(pair) && pair.length === 2 &&
      isFiniteNumber(pair[0]) && isFiniteNumber(pair[1]));

  return (
    <div style={{
      position: "absolute", right: 12, bottom: 12, zIndex,
      background: "rgba(255,255,255,0.95)", borderRadius: 10, padding: 10,
      boxShadow: "0 6px 24px rgba(0,0,0,0.14)", width: 150, fontFamily: "system-ui, Inter, sans-serif"
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 2 }}>{title}</div>

      {/* If we don't have bins yet, show a placeholder bar */}
      <div style={{
        display: "grid", gridTemplateColumns: `repeat(${hasBins ? bins.length : 1}, 1fr)`,
        height: 14, borderRadius: 7, overflow: "hidden", marginBottom: 2,
        outline: "1px solid rgba(0,0,0,0.08)"
      }}>
        {hasBins ? bins.map(([a, b], i) => (
          <div
            key={i}
            title={`${a.toLocaleString()} – ${b.toLocaleString()}`}
            style={{ background: `linear-gradient(90deg, ${color(a)}, ${color(b)})` }}
          />
        )) : (
          <div title="No data" style={{ background: "#e5e5e5" }} />
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
        <span>{hasDomain ? domain[0].toLocaleString() : "—"}</span>
        <span>{hasDomain ? domain[1].toLocaleString() : "—"}</span>
      </div>

      {thresholds && thresholds.length > 0 && hasDomain && (
        <div style={{ marginTop: 2 }}>
          <div style={{ fontSize: 11, marginBottom: 2, color: "#333" }}>Seuils (quantiles):</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
            {thresholds
              .filter(isFiniteNumber)
              .map((t, i) => (
                <code key={i} style={{ background: "rgba(0,0,0,0.05)", padding: "2px 6px", borderRadius: 6 }}>
                  {t.toLocaleString()}
                </code>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
