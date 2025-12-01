import React, { useEffect, useMemo, useState } from "react";
import RadialClockChart from "./components/RadialClockChart";
import "leaflet/dist/leaflet.css";
import LeafletFranceMap from "./components/LeafletFranceMap";
import CoverageBySlotSankey from "./components/CoverageBySlotSankey";
import SunburstByAgeMotifs from "./components/SunburstByAgeMotifs";

interface RegionData {
  [key: string]: {
    passages: number;
    color: string;
  };
}

const API_BASE = "http://localhost:8000";

// France métropolitaine + Corse (13 régions)
const ALL_REGIONS = [
  "Auvergne Rhône-Alpes",
  "Bourgogne Franche Comté",
  "Bretagne",
  "Centre Val de Loire",
  "Corse",
  "Grand Est",
  "Hauts de France",
  "Île de France",
  "Normandie",
  "Nouvelle-Aquitaine",
  "Occitanie",
  "Pays de la Loire",
  "Provence-Alpes-Côte d’Azur",
];

// lightweight multi-select with typeahead (no external libs)
const RegionsAutocompleteMulti: React.FC<{
  value: string[];
  onChange: (next: string[]) => void;
}> = ({ value, onChange }) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const remaining = useMemo(
    () =>
      ALL_REGIONS.filter(
        (r) =>
          !value.includes(r) &&
          r.toLowerCase().includes(query.trim().toLowerCase())
      ),
    [value, query]
  );

  const add = (name: string) => {
    if (!value.includes(name)) onChange([...value, name]);
    setQuery("");
    setOpen(false);
  };

  const remove = (name: string) => onChange(value.filter((x) => x !== name));

  return (
    <div
      style={{
        border: "1px solid #eee",
        borderRadius: 12,
        padding: 12,
        boxShadow: "0 8px 18px rgba(0,0,0,0.08)",
        background: "#fff",
        width: "min(1000px, 95%)",
        margin: "0 auto",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <strong>Régions:</strong>

        {/* Chips */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", minHeight: 34 }}>
          {value.map((r) => (
            <button
              key={r}
              onClick={() => remove(r)}
              style={{
                border: "1px solid #ddd",
                borderRadius: 999,
                padding: "6px 10px",
                background: "#f8f8f8",
                cursor: "pointer",
              }}
              title="Retirer"
            >
              {r} ×
            </button>
          ))}
        </div>

        {/* Spacer pushes search + reset to the right side when space is tight */}
        <div style={{ flex: 1 }} />

        {/* Typeahead input */}
        <div style={{ position: "relative", minWidth: 260 }}>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Ajouter une région…"
            style={{
              width: "90%",
              border: "1px solid #ddd",
              borderRadius: 10,
              padding: "8px 10px",
              outline: "none",
            }}
          />
          {open && remaining.length > 0 && (
            <div
              style={{
                position: "absolute",
                top: "110%",
                left: 0,
                right: 0,
                background: "#fff",
                border: "1px solid #eee",
                borderRadius: 10,
                boxShadow: "0 8px 18px rgba(0,0,0,0.08)",
                maxHeight: 240,
                overflow: "auto",
                zIndex: 5,
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              {remaining.map((opt) => (
                <div
                  key={opt}
                  onClick={() => add(opt)}
                  style={{ padding: "8px 10px", cursor: "pointer" }}
                  onMouseEnter={(e) => ((e.currentTarget.style.backgroundColor = "#f6f6f6"))}
                  onMouseLeave={(e) => ((e.currentTarget.style.backgroundColor = "transparent"))}
                >
                  {opt}
                </div>
              ))}
            </div>
          )}
        </div>

        {value.length > 0 && (
          <button
            onClick={() => onChange([])}
            style={{
              marginLeft: 8,
              border: "none",
              background: "transparent",
              color: "#0072B2",
              cursor: "pointer",
              position: "relative",
              zIndex: 10,
              whiteSpace: "nowrap",
            }}
          >
            Réinitialiser
          </button>
        )}
      </div>
    </div>
  );
};

// --- Age-group UI list + UI→API mapping ---
const AGE_GROUPS_UI = ["00-04 ans", "05-14 ans", "15-64 ans", "65+"] as const;

// Only "15-64 ans" differs in the DB key (no space → "15-64ans")
const uiToApiAge = (g: string) => (g === "15-64 ans" ? "15-64ans" : g);

// --- Lightweight multi-select for AGE GROUPS (chips, no search) ---
const AgeGroupsMulti: React.FC<{
  value: string[];
  onChange: (next: string[]) => void;
}> = ({ value, onChange }) => {
  const toggle = (name: string) => {
    if (value.includes(name)) onChange(value.filter((x) => x !== name));
    else onChange([...value, name]);
  };

  const allSelected = value.length === AGE_GROUPS_UI.length;

  return (
    <div
      style={{
        border: "1px solid #eee",
        borderRadius: 12,
        padding: 12,
        boxShadow: "0 8px 18px rgba(0,0,0,0.08)",
        background: "#fff",
        width: "min(1000px, 95%)",
        margin: "0 auto",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <strong>Tranches d’âge&nbsp;:</strong>

        {/* Chips */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", minHeight: 34 }}>
          {AGE_GROUPS_UI.map((g) => {
            const active = value.includes(g);
            return (
              <button
                key={g}
                onClick={() => toggle(g)}
                style={{
                  border: active ? "1px solid #2564eb" : "1px solid #ddd",
                  borderRadius: 999,
                  padding: "6px 10px",
                  background: active ? "rgba(37, 100, 235, 0.10)" : "#f8f8f8",
                  cursor: "pointer",
                }}
                title={active ? "Retirer" : "Ajouter"}
              >
                {g} {active ? "×" : ""}
              </button>
            );
          })}
        </div>

        {/* Spacer */}
        <div style={{ flex: 1 }} />

        {/* Actions */}
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={() => onChange(allSelected ? [] : [...AGE_GROUPS_UI])}
            style={{
              border: "none",
              background: "transparent",
              color: "#0072B2",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {allSelected ? "Tout désélectionner" : "Tout sélectionner"}
          </button>

          {value.length > 0 && (
            <button
              onClick={() => onChange([])}
              style={{
                border: "none",
                background: "transparent",
                color: "#0072B2",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>
    </div>
  );
};


const App: React.FC = () => {
  const [data, setData] = useState<RegionData>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [chartRegions, setChartRegions] = useState<string[]>([]);
  const [ageGroups, setAgeGroups] = useState<string[]>([]);

  useEffect(() => {
    let aborted = false;
    const ctrl = new AbortController();

    (async () => {
      try {
        setLoading(true);
        setError(null);

        const res = await fetch(`${API_BASE}/regions_passages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
          signal: ctrl.signal,
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as RegionData;
        if (!aborted) setData(json ?? {});
      } catch (e: any) {
        if (!aborted) setError(e?.message ?? String(e));
      } finally {
        if (!aborted) setLoading(false);
      }
    })();

    return () => {
      aborted = true;
      ctrl.abort();
    };
  }, []);

  const chartsCard: React.CSSProperties = {
    background: "#f4f4f4",
    borderRadius: "16px",
    boxShadow: "0 8px 16px rgba(0,0,0,0.12)",
    padding: "18px 16px 16px",
    margin: "10px",
  };

  const vizCardInner: React.CSSProperties = {
    flex: 1,
    minWidth: 320,
    height: 450,
    backgroundColor: "#fff",
    borderRadius: "12px",
    boxShadow: "0 6px 12px rgba(0,0,0,0.08)",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    border: "1px solid #f0f0f0",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      {/* Top Section: Introduction */}
      <div style={{ padding: "20px", textAlign: "center" }}>
        <h1>Tableau de bord national des urgences hospitalières          </h1>
      </div>

      {/* Layout with Database Breakdown on the Left and Target Audience on the Right */}
      <div style={{ display: "flex", justifyContent: "center", gap: "30px", padding: "10px" }}>
        {/* Left Section: Database Breakdown */}
        <div style={{ display: "flex", gap: "30px", flex: 1, justifyContent: "center" }}>
          <div style={{ ...cardStyle, flex: 1 }}>
            <h2 style={{ fontSize: "3rem", color: "black", marginTop: "25px", marginBottom: "0px" }}>1,018,587</h2>
            <p style={{ ...cardTextStyle, marginTop: "0px", marginBottom: "0px" }}>Lignes dans les données passages aux urgences</p>
            <h2 style={{ fontSize: "3rem", color: "black", marginTop: "15px", marginBottom: "0px" }}>10</h2>
            <p style={{ ...cardTextStyle, marginTop: "0px", marginBottom: "0px", paddingBottom: "0px" }}>Colonnes</p>
          </div>

          <div style={{ ...cardStyle, flex: 1 }}>
            <h2 style={{ fontSize: "3rem", color: "black", marginTop: "15px", marginBottom: "0px" }}>716</h2>
            <p style={{ ...cardTextStyle, marginTop: "0px", marginBottom: "0px" }}>Lignes dans les données structures d'hopitaux</p>
            <h2 style={{ fontSize: "3rem", color: "black", marginTop: "15px", marginBottom: "0px" }}>26</h2>
            <p style={{ ...cardTextStyle, marginTop: "0px", marginBottom: "0px" }}>Colonnes</p>
          </div>
        </div>

        {/* Right Section: Target Audience */}
        <div style={{ ...targetAudienceCardStyle, flex: 1.5 }}>
          <h2 style={{ fontSize: "2rem", color: "black" }}>Public ciblé</h2>
          <ul style={{ listStyleType: "disc", marginLeft: "20px" }}>
            <li>
              <strong>Responsables hospitaliers</strong> — optimiser la répartition des
              effectifs et anticiper les pics d’activité.
            </li>
            <li>
              <strong>Agences régionales de santé (ARS)</strong> et <strong>Ministère de la Santé</strong> — analyser la
              distribution territoriale des ressources médicales.
            </li>
            <li>
              <strong>Planificateurs / coordinateurs des urgences</strong> — prévoir la
              demande et ajuster les postes (FTE couverts vs totaux).
            </li>
          </ul>
        </div>

        {/*  */}
      </div>

      {/* One shared elevated card containing BOTH charts + the centered filter bar */}
      <div style={chartsCard}>
        {/* Centered, elevated filter bar */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
          <RegionsAutocompleteMulti value={chartRegions} onChange={setChartRegions} />
        </div>

        {/* Two charts inside the same outer card, still visually separated */}
        <div style={{ display: "flex", gap: 20, alignItems: "stretch", flexWrap: "wrap" }}>
          <div style={vizCardInner}>
            <h2 style={{ textAlign: "left", marginBottom: 10 }}>Taux de couverture des postes selon la plage horaire</h2>
            <div style={{ flex: 1 }}>
              {/* Ensure CoverageBySlotSankey accepts `regions?: string[]` */}
              <CoverageBySlotSankey regions={chartRegions} />
            </div>
          </div>

          <div style={vizCardInner}>
            <h2 style={{ textAlign: "left", marginBottom: 10 }}>Cycle journalier des urgences : flux de patients et disponibilité du personnel</h2>
            <div style={{ flex: 1 }}>
              {/* Ensure RadialClockChart accepts `regions?: string[]` */}
              <RadialClockChart
                staffType="both"
                stepMinutes={30}
                height={360}
                showLegend
                regions={chartRegions}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Optional status for the map fetch */}
      {loading && <div style={{ padding: "0 20px" }}>Chargement des régions…</div>}
      {error && <div style={{ padding: "0 20px", color: "#b00" }}>Erreur: {error}</div>}

      {/* Interactive Section — map kept EXACTLY as before */}
      <div style={chartsCard}>
        <h2 style={{ textAlign: "left", marginBottom: 10 }}>Analyse géographique des urgences : taux de passages et motifs de consultation</h2>
        {/* NEW: Age-group filter bar (UI labels) */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
          <AgeGroupsMulti value={ageGroups} onChange={setAgeGroups} />
        </div>

        <LeafletFranceMap ageGroups={ageGroups} />
      </div>

      <div style={chartsCard}>
        <h2 style={{ textAlign: "left", marginBottom: 10 }}>          Motifs de passages aux urgences par âge
        </h2>

        <SunburstByAgeMotifs regions={chartRegions} />

      </div>
    </div>
  );
};

// Card Styles for Database Breakdown
const cardStyle: React.CSSProperties = {
  backgroundColor: "rgba(239, 68, 68, 0.28)",
  borderRadius: "10px",
  width: "80%",
  height: "250px",
  textAlign: "center",
  boxShadow: "0 14px 12px rgba(0, 0, 0, 0.34)",
  position: "relative",
};

// Target Audience Card Style
const targetAudienceCardStyle: React.CSSProperties = {
  backgroundColor: "rgba(37, 100, 235, 0.37)",
  color: "black",
  borderRadius: "10px",
  padding: "20px",
  boxShadow: "0 14px 12px rgba(0, 0, 0, 0.34)",
  flex: 1.5,
};

// Card Text Styles
const cardTextStyle: React.CSSProperties = {
  color: "black",
  fontSize: "1rem",
  marginTop: "15px",
};

export default App;
