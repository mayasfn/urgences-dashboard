# app.py
from typing import Optional, List, Dict, Any, Iterable, Literal
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel
import pandas as pd
from .stat_functions import (
    regions_passages_json,
    departements_passages_json,
    motifs_percentage_json,
    get_patient_and_staff_data,
    coverage_aggregation_min_json,
    motifs_percentage_by_age_region_json
)
from pathlib import Path

# ---------- Load data once ----------
HERE = Path(__file__).resolve().parent          # src/backend
df = pd.read_csv(HERE / "passages_urgences.csv", sep=",", decimal=".")
df_region = pd.read_csv(HERE / "passages_urgences_region.csv", sep=",", decimal=".")
struct_df = pd.read_csv(HERE / "structures_hopitaux.csv", sep=",", decimal=".")

# ---------- App ----------
app = FastAPI(title="Hospital Data API", version="1.0")

# CORS for dev + prod frontends
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",   # Vite (default)
        "http://localhost:3000",   # CRA/Next
               "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",

        # add your deployed frontend origin here, e.g. "https://yourdomain.com"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Optional gzip for larger payloads
app.add_middleware(GZipMiddleware, minimum_size=1024)

# ---------- Health ----------
@app.get("/healthz")
def healthz():
    return {"status": "ok"}

# ---------- Request models ----------
class PatientStaffRequest(BaseModel):
    lib_region: Optional[List[str]] = None
    staff_type: Literal["medical", "paramedical", "both"] = "both"

class MotifsRequest(BaseModel):
    regions: Optional[List[str]] = None
    motifs: Optional[List[str]] = None
    age_groups: Optional[List[str]] = None
    years: Optional[List[int]] = None


class DepartementsRequest(BaseModel):
    regions: Optional[List[str]] = None
    motifs: Optional[List[str]] = None
    age_groups: Optional[List[str]] = None
    years: Optional[List[int]] = None
    method: Optional[str] = "median"
    trim: Optional[float] = 0.10
    age_weights: Optional[Dict[str, float]] = None

class RegionsRequest(BaseModel):
    regions: Optional[List[str]] = None
    motifs: Optional[List[str]] = None
    age_groups: Optional[List[str]] = None
    years: Optional[List[int]] = None
    method: Optional[str] = "median"
    trim: Optional[float] = 0.10
    age_weights: Optional[Dict[str, float]] = None

class CoverageRequest(BaseModel):
    regions: Optional[List[str]] = None
    departments: Optional[List[str]] = None  # <-- add this

# Keep RegionsRequest as-is for /regions_passages if you like
class RegionsRequest(BaseModel):
    regions: Optional[List[str]] = None
    motifs: Optional[List[str]] = None
    age_groups: Optional[List[str]] = None
    years: Optional[List[int]] = None
    method: Optional[str] = "median"
    trim: Optional[float] = 0.10
    age_weights: Optional[Dict[str, float]] = None

# ---------- Endpoints (POST, bare dict payloads) ----------
@app.post("/patients_staff")
def patients_staff(request: PatientStaffRequest):
    return get_patient_and_staff_data(
        struct_df,
        lib_region=request.lib_region,
        staff_type=request.staff_type,
    )

@app.post("/motifs_percentage")
def motifs_percentage(request: MotifsRequest):
    # returns: { motif: percentage }
    return motifs_percentage_json(
        df,
        regions=request.regions,
        motifs=request.motifs,
        age_groups=request.age_groups,
        years=request.years,
    )

@app.post("/departements_passages")
def departements_passages(request: DepartementsRequest):
    return departements_passages_json(
        df,
        regions=request.regions,
        motifs=request.motifs,
        age_groups=request.age_groups,
        years=request.years,
        method="trimmed_mean", trim=0.10,
        age_weights=request.age_weights,
    )

# age filters 
@app.post("/regions_passages")
def regions_passages(request: RegionsRequest):
    return regions_passages_json(
        df_region,
        regions=request.regions,
        motifs=request.motifs,
        age_groups=request.age_groups,
        years=request.years,
        method="median",
        age_weights=request.age_weights,
    )


@app.post("/postes_couverts")
def coverage_staff(request: CoverageRequest):  # <-- use CoverageRequest
    return coverage_aggregation_min_json(
        struct_df,
        regions=request.regions,

    )
# Run: uvicorn app:app --reload --port 8000

@app.post("/motifs_percentage_by_age_region")
def motifs_percentage_by_age_region(request: MotifsRequest) -> Dict[str, Dict[str, Dict[str, float]]]:
    return motifs_percentage_by_age_region_json(
        df,
        regions=request.regions,
        motifs=request.motifs,
        age_groups=request.age_groups,
        years=request.years,
    )