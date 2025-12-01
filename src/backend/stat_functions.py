# stat_functions.py
import pandas as pd
import numpy as np
from typing import Iterable, Optional, Dict, Any, Tuple, List
import math

AGE_WEIGHTS_DEFAULT = {
    "00-04 ans": 0.058,
    "05-14 ans": 0.123,
    "15-64ans": 0.620,
    "65+":       0.199,
}

def _trimmed_mean(x, trim=0.10):
    x = np.asarray(x, dtype=float)
    x = x[~np.isnan(x)]
    if x.size == 0: 
        return np.nan
    k = int(len(x) * trim)
    x = np.sort(x)
    if 2*k < len(x):
        x = x[k:len(x)-k]
    return float(x.mean())


def _to_set(x):
    if x is None: return None
    return {str(v).strip() for v in x if v is not None and str(v).strip() != ""}

def regions_passages_json(
    df: pd.DataFrame,
    regions: Optional[Iterable[str]] = None,    
    motifs: Optional[Iterable[str]] = None,       
    age_groups: Optional[Iterable[str]] = None,   
    years: Optional[Iterable[int]] = None,        
    method: str = "median",                    
    trim: float = 0.10,
    age_weights: Optional[Dict[str, float]] = None 
) -> Dict[str, Dict[str, Any]]:
    if age_weights is None:
        age_weights = AGE_WEIGHTS_DEFAULT

    needed = {"region_name","region_code","dep_code","year","week","age_group","taux_passages","motif"}
    missing = needed - set(df.columns)
    if missing:
        raise ValueError(f"Missing columns: {missing}")

    R = _to_set(regions)
    if R is None:
        mask_region = pd.Series(True, index=df.index)
    else:
        mask_region = df["region_name"].astype(str).isin(R) | df["region_code"].astype(str).isin(R)

    # years
    if years is None:
        years = tuple(sorted(df.loc[mask_region, "year"].dropna().unique().tolist()))
    Y = {int(y) for y in years}
    mask = mask_region & df["year"].isin(Y)

    # motifs
    M = _to_set(motifs)
    if M is not None:
        mask &= df["motif"].astype(str).isin(M)

    # ages
    use_tous_ages_only = False
    A = _to_set(age_groups)
    if A is not None and A == {"Tous âges"}:
        use_tous_ages_only = True

    if use_tous_ages_only:
        mask &= (df["age_group"] == "Tous âges")
        target_age_bins = set()
    else:
        valid_age_bins = set(age_weights.keys())
        if A is None:
            mask &= df["age_group"].isin(valid_age_bins)
            target_age_bins = valid_age_bins
        else:
            target_age_bins = A & valid_age_bins
            if not target_age_bins:
                raise ValueError(f"No supported age groups in: {A}")
            mask &= df["age_group"].isin(target_age_bins)

    cols = ["region_name","region_code","dep_code","year","week","age_group","taux_passages","motif"]
    tmp = df.loc[mask, cols].copy()
    if tmp.empty:
        return {}

  
    # Somme directement par région
    summed = tmp.groupby(["region_name","region_code","year","week","age_group"], as_index=False)["taux_passages"].sum()


    # combine ages at (region,year,week)
    recs = []
    if use_tous_ages_only:
        for (reg, code, y, w), g in summed.groupby(["region_name","region_code","year","week"]):
            val = float(np.median(g["taux_passages"].astype(float)))
            recs.append({"region_name": reg, "region_code": code, "year": y, "week": w, "value": val})
    else:
        multi_age = len(target_age_bins) > 1
        for (reg, code, y, w), g in summed.groupby(["region_name","region_code","year","week"]):
            g = g.copy()
            if multi_age:
                g["w"] = g["age_group"].map(age_weights).astype(float)
                wsum = g["w"].sum()
                if wsum <= 0: 
                    continue
                g["w_norm"] = g["w"] / wsum
                val = float((g["taux_passages"].astype(float) * g["w_norm"]).sum())
            else:
                val = float(np.median(g["taux_passages"].astype(float)))
            recs.append({"region_name": reg, "region_code": code, "year": y, "week": w, "value": val})

    ser = pd.DataFrame(recs)
    if ser.empty:
        return {}

    # time aggregate per region
    if method == "median":
        agg = (ser.groupby(["region_name","region_code"])["value"].median().round(2).dropna())
    elif method == "trimmed_mean":
        agg = (ser.groupby(["region_name","region_code"])["value"]
               .apply(lambda s: _trimmed_mean(s, trim=trim)).round(2).dropna())
    else:
        raise ValueError("method must be 'median' or 'trimmed_mean'")

    res = { r_name: {"passages": float(v)} for (r_name, _r_code), v in agg.to_dict().items() }
    return color_regions(res, start_hex="#ffff00", end_hex="#d32f2f")


def departements_passages_json(
    df: pd.DataFrame,
    regions: Optional[Iterable[str]] = None,
    motifs: Optional[Iterable[str]] = None,
    age_groups: Optional[Iterable[str]] = None,
    years: Optional[Iterable[int]] = None,
    method: str = "median",
    trim: float = 0.10,
    age_weights: Optional[Dict[str, float]] = None
) -> Dict[str, Dict[str, Dict[str, Any]]]:
    if age_weights is None:
        age_weights = AGE_WEIGHTS_DEFAULT

    needed = {
        "region_name","region_code",
        "dep_code","dep_name",
        "year","week","age_group","taux_passages","motif"
    }
    missing = needed - set(df.columns)
    if missing:
        raise ValueError(f"Missing columns: {missing}")

    R = _to_set(regions)
    if R is None:
        mask_region = pd.Series(True, index=df.index)
    else:
        mask_region = df["region_name"].astype(str).isin(R) | df["region_code"].astype(str).isin(R)

    if years is None:
        years = tuple(sorted(df.loc[mask_region, "year"].dropna().unique().tolist()))
    Y = {int(y) for y in years}
    mask = mask_region & df["year"].isin(Y)

    M = _to_set(motifs)
    if M is not None:
        mask &= df["motif"].astype(str).isin(M)

    use_tous_ages_only = False
    A = _to_set(age_groups)
    if A is not None and A == {"Tous âges"}:
        use_tous_ages_only = True

    if use_tous_ages_only:
        mask &= (df["age_group"] == "Tous âges")
        target_age_bins = set()
    else:
        valid_age_bins = set(age_weights.keys())
        if A is None:
            mask &= df["age_group"].isin(valid_age_bins)
            target_age_bins = valid_age_bins
        else:
            target_age_bins = A & valid_age_bins
            if not target_age_bins:
                raise ValueError(f"No supported age groups in: {A}")
            mask &= df["age_group"].isin(target_age_bins)

    cols = ["region_name","region_code","dep_code","dep_name","year","week","age_group","taux_passages","motif"]
    tmp = df.loc[mask, cols].copy()
    if tmp.empty:
        return {}

    # sum motifs at (dep,year,week,age)
    dep_week_age = (tmp
        .groupby(["region_name","region_code","dep_code","dep_name","year","week","age_group"], as_index=False)["taux_passages"]
        .sum()
    )

    # combine ages per (dep,year,week)
    recs = []
    if use_tous_ages_only:
        for (rname, rcode, dcode, dname, y, w), g in dep_week_age.groupby(["region_name","region_code","dep_code","dep_name","year","week"]):
            val = float(np.median(g["taux_passages"].astype(float)))
            recs.append({"region_name": rname, "region_code": rcode, "dep_code": dcode, "dep_name": dname, "year": y, "week": w, "value": val})
    else:
        multi_age = len(target_age_bins) > 1
        for (rname, rcode, dcode, dname, y, w), g in dep_week_age.groupby(["region_name","region_code","dep_code","dep_name","year","week"]):
            g = g.copy()
            if multi_age:
                g["w"] = g["age_group"].map(age_weights).astype(float)
                wsum = g["w"].sum()
                if wsum <= 0:
                    continue
                g["w_norm"] = g["w"] / wsum
                val = float((g["taux_passages"].astype(float) * g["w_norm"]).sum())
            else:
                val = float(np.median(g["taux_passages"].astype(float)))
            recs.append({"region_name": rname, "region_code": rcode, "dep_code": dcode, "dep_name": dname, "year": y, "week": w, "value": val})

    ser = pd.DataFrame(recs)
    if ser.empty:
        return {}

    # time aggregation per department
    if method == "median":
        agg = (ser.groupby(["region_name","region_code","dep_code","dep_name"])["value"].median().round(2).dropna())
    elif method == "trimmed_mean":
        agg = (ser.groupby(["region_name","region_code","dep_code","dep_name"])["value"]
               .apply(lambda s: _trimmed_mean(s, trim=trim)).round(2).dropna())
    else:
        raise ValueError("method must be 'median' or 'trimmed_mean'")

    # build nested dict per region
    nested: Dict[str, Dict[str, Dict[str, Any]]] = {}
    for (rname, _rcode, dep_code, dep_name), val in agg.to_dict().items():
        if rname not in nested:
            nested[rname] = {}
        nested[rname][dep_code] = {"dep_name": dep_name, "passages": float(val)}

    # colorize per region block (so colors scale within each region’s departments)
    for rname, block in nested.items():
        nested[rname] = color_regions(block, start_hex="#ffff00", end_hex="#d32f2f")

    return nested



def _hex_to_rgb(h: str) -> Tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)

def _rgb_to_hex(rgb: Tuple[float, float, float]) -> str:
    r, g, b = (max(0, min(255, round(x))) for x in rgb)
    return f"#{r:02x}{g:02x}{b:02x}"

def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t

def color_for_value(
    value: float,
    vmin: float,
    vmax: float,
    start_hex: str = "#ffff00",  
    end_hex: str   = "#d32f2f",
) -> str:
    """Linearly map value in [vmin,vmax] to a color between start_hex and end_hex."""
    if value is None or not math.isfinite(float(value)):
        return "#cccccc"
    if vmax <= vmin:
        return start_hex

    t = (float(value) - vmin) / (vmax - vmin)
    t = 0.0 if t < 0 else 1.0 if t > 1 else t

    r1, g1, b1 = _hex_to_rgb(start_hex)
    r2, g2, b2 = _hex_to_rgb(end_hex)
    return _rgb_to_hex((_lerp(r1, r2, t), _lerp(g1, g2, t), _lerp(b1, b2, t)))

def color_regions(
    region_json: Dict[str, Dict[str, Any]],
    vmin: Optional[float] = None,
    vmax: Optional[float] = None,
    start_hex: str = "#ffff00",
    end_hex: str   = "#d32f2f",
) -> Dict[str, Dict[str, Any]]:
    """Add 'color' to {region: {'passages': x}} using a yellow→red gradient."""
    vals = [
        float(v["passages"])
        for v in region_json.values()
        if isinstance(v, dict) and isinstance(v.get("passages"), (int, float)) and math.isfinite(v["passages"])
    ]
    if not vals:
        return region_json

    lo = min(vals) if vmin is None else float(vmin)
    hi = max(vals) if vmax is None else float(vmax)

    for r, obj in region_json.items():
        obj["color"] = color_for_value(obj.get("passages"), lo, hi, start_hex, end_hex)
    return region_json


def motifs_percentage_json(
    df: pd.DataFrame,
    regions: Optional[Iterable[str]] = None,
    motifs: Optional[Iterable[str]] = None,  
    age_groups: Optional[Iterable[str]] = None,
    years: Optional[Iterable[int]] = None,    
) -> Dict[str, float]:
    """
    Calcule pour chaque motif le % du taux de passage global.
    Si des régions sont données, ne calcule que pour celles-ci.

    Retourne un dictionnaire {motif: pourcentage} pour le pie chart.
    """
    # --- Filtrage des régions ---
    if regions is not None:
        mask_region = df["region_name"].isin(regions) | df["region_code"].isin(regions)
    else:
        mask_region = pd.Series(True, index=df.index)

    # --- Filtrage des années ---
    if years is None:
        years = tuple(sorted(df.loc[mask_region, "year"].dropna().unique().tolist()))
    years = [int(y) for y in years]
    mask = mask_region & df["year"].isin(years)

    # --- Filtrage des motifs ---
    if motifs is not None:
        mask &= df["motif"].isin(motifs)

    # --- Gestion des âges ---
    use_tous_ages_only = False
    if age_groups is not None:
        age_groups = set(age_groups)
        if age_groups == {"Tous âges"}:
            use_tous_ages_only = True

    if use_tous_ages_only:
        mask &= (df["age_group"] == "Tous âges")
        target_age_bins = set()
    else:
        valid_age_bins = {"00-04 ans", "05-14 ans", "15-64ans", "65+"}
        if age_groups is None:
            mask &= df["age_group"].isin(valid_age_bins)
            target_age_bins = valid_age_bins
        else:
            target_age_bins = age_groups & valid_age_bins
            if not target_age_bins:
                raise ValueError(f"Aucune des tranches d'âges demandées n'est prise en charge: {age_groups}")
            mask &= df["age_group"].isin(target_age_bins)

    # --- Filtrage des données ---
    filtered_data = df.loc[mask, ["region_name", "motif", "taux_passages"]]

    if filtered_data.empty:
        return {}

    # --- Calcul du taux de passage total ---
    total_passages = filtered_data["taux_passages"].sum()

    # --- Calcul du % par motif ---
    motif_percentages = filtered_data.groupby("motif")["taux_passages"].sum() / total_passages * 100

    # --- Formatage du résultat pour Pie Chart ---
    return motif_percentages.to_dict()



def get_patient_and_staff_data(
    df: pd.DataFrame,
    lib_region: Optional[List[str]] = None,
    staff_type: str = 'both'  # options: 'medical', 'paramedical', 'both'
) -> dict:
    """
    Calculate average patients and medical staff for 4 time slots.

    Parameters:
    - df: pandas DataFrame containing hospital data.
    - lib_region: Optional list of region names to filter by.
    - staff_type: 'medical' for doctors only, 'paramedical' for paramedics only, 'both' for combined (default).

    Returns:
    - dict with:
        - 'patients': average patients per time slot
        - 'medical_staff': average staff per time slot
        - 'time': ['8h', '18h', '22h', '8h (next day)']
    """
    
    # Apply region filter if specified
    if lib_region:
        df = df[df['lib_region'].isin(lib_region)]

    # Average patients for each time slot
    patients = [
        df['nb_patients_8h'].mean(),
        df['nb_patients_18h'].mean(),
        df['nb_patients_22h'].mean(),
        df['nb_patients_L8h'].mean()
    ]

    # Average staff depending on staff_type
    medical_staff = []
    for med_col, param_col in zip(
        ['nb_personnels_medical_8h','nb_personnels_medical_18h','nb_personnels_medical_22h','nb_personnels_medical_L8h'],
        ['nb_personnels_paramed_8h','nb_personnels_paramed_18h','nb_personnels_paramed_22h','nb_personnels_paramed_L8h']
    ):
        if staff_type == 'medical':
            medical_staff.append(df[med_col].mean())
        elif staff_type == 'paramedical':
            medical_staff.append(df[param_col].mean())
        else:  # both
            medical_staff.append(df[med_col].mean() + df[param_col].mean())

    return {
        "patients": patients,
        "medical_staff": medical_staff,
        "time": ['8h', '18h', '22h', '8h (next day)']
    }


def coverage_aggregation_min_json(
    df: pd.DataFrame,
    regions: Optional[Iterable[str]] = None,        
    departements: Optional[Iterable[str]] = None,  
    treat_99_as_nan: bool = True,                  
    clamp_negative_to_zero: bool = True             
) -> Dict[str, Dict[str, float]]:
    """
    Returns per-slot objects + per-slot totals:
      "covered_<slot>":   { "fte": float, "rate": "xx.x%" }
      "uncovered_<slot>": { "fte": float, "rate": "yy.y%" }
      "total_<slot>":     float   # = covered + uncovered (FTE)

    Slots: journee, soiree, we_journee, we_soiree, nuit_profonde
    - NaN excluded from sums
    - '99' treated as NaN
    - negatives clamped to 0 (NaN preserved)
    """
    slots = {
        "journee":       ("postes_couverts_journee",         "postes_non_couverts_journee"),
        "soiree":        ("postes_couverts_soiree",          "postes_non_couverts_soiree"),
        "we_journee":    ("postes_couverts_journee_weekend", "postes_non_couverts_journee_weekend"),
        "we_soiree":     ("postes_couverts_soiree_weekend",  "postes_non_couverts_soiree_weekend"),
        "nuit_profonde": ("postes_couverts_nuit_profonde",   "postes_non_couverts_nuit_profonde"),
    }

    work = df.copy()

    # Label-only filters
    if regions is not None and "lib_region" in work.columns:
        region_set = set(map(str, regions))
        work = work[work["lib_region"].astype(str).isin(region_set)]

    if departements is not None and "libelle_dep" in work.columns:
        dep_set = set(map(str, departements))
        work = work[work["libelle_dep"].astype(str).isin(dep_set)]

    # If no rows after filters, return zeros
    if work.empty:
        out = {}
        for key in slots.keys():
            out[f"covered_{key}"]   = {"fte": 0.0, "rate": "0.0%"}
            out[f"uncovered_{key}"] = {"fte": 0.0, "rate": "0.0%"}
            out[f"total_{key}"]     = 0.0
        return out

    required = [c for pair in slots.values() for c in pair]
    missing = [c for c in required if c not in work.columns]
    if missing:
        raise KeyError(f"Colonnes manquantes: {missing}")

    # Numeric coercion; keep NaN
    sub = work[required].apply(pd.to_numeric, errors="coerce")

    # Treat explicit "99" as NaN (excluded)
    if treat_99_as_nan:
        sub = sub.mask(sub == 99)

    # Optional safety: negatives -> 0 (preserve NaN)
    if clamp_negative_to_zero:
        sub = sub.where((sub.isna()) | (sub >= 0), 0)

    def pct_str(x: float) -> str:
        if x is None or math.isnan(x):
            return "—"
        return f"{round(x * 100, 1)}%"

    out: Dict[str, Dict[str, float]] = {}

    for key, (cov_col, uncov_col) in slots.items():
        cov_sum = float(sub[cov_col].sum(skipna=True))
        unc_sum = float(sub[uncov_col].sum(skipna=True))
        tot = cov_sum + unc_sum

        cov_rate = (cov_sum / tot) if tot > 0 else float("nan")
        unc_rate = (unc_sum / tot) if tot > 0 else float("nan")

        out[f"covered_{key}"]   = {"fte": cov_sum, "rate": pct_str(cov_rate)}
        out[f"uncovered_{key}"] = {"fte": unc_sum, "rate": pct_str(unc_rate)}
        out[f"total_{key}"]     = tot  # FTE total for that period

    return out

def motifs_percentage_by_age_region_json(
    df: pd.DataFrame,
    regions: Optional[Iterable[str]] = None,    
    motifs: Optional[Iterable[str]] = None,      
    age_groups: Optional[Iterable[str]] = None, 
    years: Optional[Iterable[int]] = None,       
) -> Dict[str, Dict[str, Dict[str, float]]]:
    """
    Calcule le % par motif normalisé à l'intérieur de chaque groupe cible.

    - Si `regions` est fourni: pour chaque (age_group, région) -> {motif: %}.
    - Si `regions` est vide ou None: agrège toutes les régions et retourne
      pour chaque age_group -> {"France (toutes régions)": {motif: %}}.

    Exclut "Tous âges".
    Utilise la colonne `taux_passages` comme mesure.
    """

    # --- Normalisation de l'argument regions (None ou [] => agrégation nationale) ---
    if regions is not None:
        regions = [r for r in regions if str(r).strip() != ""]
        if len(regions) == 0:
            regions = None

    # --- Filtrage régions ---
    if regions is not None:
        mask_region = df["region_name"].isin(regions) | df["region_code"].isin(regions)
    else:
        mask_region = pd.Series(True, index=df.index)

    # --- Filtrage années ---
    if years is None:
        years = tuple(sorted(df.loc[mask_region, "year"].dropna().unique().tolist()))
    years = [int(y) for y in years]
    mask = mask_region & df["year"].isin(years)

    # --- Filtrage motifs ---
    if motifs is not None:
        mask &= df["motif"].isin(motifs)

    # --- Gestion des tranches d'âge (exclure "Tous âges") ---
    valid_age_bins = {"00-04 ans", "05-14 ans", "15-64ans", "65+"}
    if age_groups is None:
        target_age_bins = valid_age_bins
    else:
        age_groups = set(age_groups)
        target_age_bins = age_groups & valid_age_bins
        if not target_age_bins:
            raise ValueError(f"Aucune tranche d'âge prise en charge: {age_groups}")
    mask &= df["age_group"].isin(target_age_bins)

    cols = ["region_name", "region_code", "motif", "age_group", "taux_passages"]
    data = df.loc[mask, cols].dropna(subset=["taux_passages"])
    if data.empty:
        return {}

    # --- Agrégation France entière (si regions is None) ---
    if regions is None:
        # Somme par (age_group, motif) sur toutes les régions
        grp = data.groupby(["age_group", "motif"], dropna=False)["taux_passages"].sum()
        totals = grp.groupby(level=["age_group"]).sum()
        pct = (grp / totals).mul(100)

        out: Dict[str, Dict[str, Dict[str, float]]] = {}
        for (age, motif_key), val in pct.items():
            if pd.isna(val) or totals[age] == 0:
                continue
            out.setdefault(age, {}).setdefault("France (toutes régions)", {})[motif_key] = float(val)

        # Tri des clés pour stabilité
        age_order = ["00-04 ans", "05-14 ans", "15-64ans", "65+"]
        out_sorted: Dict[str, Dict[str, Dict[str, float]]] = {}
        for age in sorted(out, key=lambda x: age_order.index(x) if x in age_order else x):
            motifs_dict = out[age]["France (toutes régions)"]
            out_sorted[age] = {
                "France (toutes régions)": dict(sorted(motifs_dict.items(), key=lambda kv: kv[1], reverse=True))
            }
        return out_sorted

    # --- Cas détaillé par région ---
    region_name_by_code = (
        data[["region_code", "region_name"]]
        .drop_duplicates()
        .set_index("region_code")["region_name"]
        .to_dict()
    )

    grp = data.groupby(["age_group", "region_code", "motif"], dropna=False)["taux_passages"].sum()
    totals = grp.groupby(level=["age_group", "region_code"]).sum()
    pct = (grp / totals).mul(100)

    out: Dict[str, Dict[str, Dict[str, float]]] = {}
    for (age, rcode, motif_key), val in pct.items():
        if pd.isna(val) or totals[(age, rcode)] == 0:
            continue
        rname = region_name_by_code.get(rcode, str(rcode))
        out.setdefault(age, {}).setdefault(rname, {})[motif_key] = float(val)

    age_order = ["00-04 ans", "05-14 ans", "15-64ans", "65+"]
    out_sorted: Dict[str, Dict[str, Dict[str, float]]] = {}
    for age in sorted(out, key=lambda x: age_order.index(x) if x in age_order else x):
        regions_dict = out[age]
        regions_sorted = {}
        for rname in sorted(regions_dict):
            motifs_dict = regions_dict[rname]
            regions_sorted[rname] = dict(sorted(motifs_dict.items(), key=lambda kv: kv[1], reverse=True))
        out_sorted[age] = regions_sorted

    return out_sorted

