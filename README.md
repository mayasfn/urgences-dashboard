# Urgences Dashboard

Interactive dashboard for exploring emergency department activity in France: passages aux urgences, motifs, and medical staff availability.
Frontend: React + TypeScript (Vite)
Backend: Python (FastAPI) with CSV-based data processing.

---

## Project structure

```text
urgences-dashboard/
├── src/
│   ├── backend/              # Python backend (data loading, aggregation, API)
│   │   ├── structures_hopitaux.csv
│   │   ├── side_functions.py
│   │   ├── filter_empty.py
│   │   └── test.py
│   ├── components/           # React components (charts, maps, filters)
│   │   ├── Card.tsx
│   │   ├── CoverageBySlotSankey.tsx
│   │   ├── DepartmentMap.tsx
│   │   ├── LeafletFranceMap.tsx
│   │   ├── LineAreaChart.tsx
│   │   ├── MotifsPie.tsx
│   │   ├── RadialClockChart.tsx
│   │   └── SunburstByAgeMotifs.tsx
│   ├── App.tsx
│   └── main.tsx
├── requirements.txt          # Python dependencies
├── package.json              # Frontend dependencies and scripts
├── tsconfig.json
└── vite.config.ts
```

---

## Prerequisites

* Python 3.x
* Node.js and npm

---

## Backend setup (Python)

From the project root:

```bash
python -m venv .venv
source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Run the backend (adapt the module name if needed):

```bash
cd src/backend
uvicorn main:app --reload   
```

By default, the API will be available at:

```text
http://127.0.0.1:8000
```

---

## Frontend setup (React + Vite)

From the project root:

```bash
npm install
npm run dev
```

The development server will be available at the URL printed in the terminal, usually:

```text
http://localhost:5173
```

---

## Usage

Running npm run dev will start both front and backend simultaneously. This allows you to use the filters and interactive charts (maps, radar chart, histograms, sunburst) to explore:

* coverage of medical positions by time slot,
* regional and departmental emergency passage rates,
* distribution of motifs by region and age group,
* alignment between patient flows and staff availability.

---

## Data

* Emergency passages and motifs: ODiSSE / SurSaUD data (Santé publique France).
* Hospital structures and staffing: DREES and FINESS datasets.
* Local CSVs are loaded and transformed by the backend scripts in `src/backend/`.
