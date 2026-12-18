# Spotter — Weather-Aware Truck Routing

A full-stack logistics decision-support application built with **React, Vite, Tailwind CSS, React Leaflet, Recharts, Django, and Django REST Framework**. It evaluates 3 alternative truck corridors against **arrival-time weather forecasts**, enforces **truck-load wind safety rules**, renders an **interactive corridor weather heatmap with a 0–48 hour forecast slider**, and recommends the safest dispatch route using a strict safety-first lexicographical ranking engine.

---

## Features

- **Searchable Dispatch Input Form**: Autocomplete origin and destination inputs, departure date/time picker, truck load weight (`lb`), selectable checkpoint intervals (`10`, `25`, or `50` miles), quick freight corridor presets, and input validation.
- **3 Distinct Alternative Routes**: Uses **OpenRouteService (`driving-hgv`)** when `ORS_API_KEY` is configured or **OSRM** public driving routing (with corridor via-waypoints when needed) to guarantee 3 genuinely distinct highway alternatives.
- **Arrival-Time Forecast Integration**: Fetches hourly wind speed (`mph`), rainfall (`in/hr`), snowfall (`in/hr`), temperature (`°F`), and WMO conditions from **Open-Meteo** at each checkpoint's exact estimated arrival time, with coordinate rounding, Django cache deduplication, and SQLite persistence (`WeatherObservation`).
- **Exact Risk Classification & Load Rules**:
  - Evaluates wind, rainfall, and snowfall thresholds (`Low`, `Moderate`, `High`, `Severe`, `No Travel`).
  - Applies heavy-load crosswind escalation rules (`>=55 mph` No Travel for any load; `45–54 mph` + `>30,000 lb` → No Travel; `35–44 mph` + `>40,000 lb` → Severe).
- **Safety-First Lexicographical Recommendation Engine**:
  - Ranks routes in exact priority order: **1. Fewest Severe miles → 2. Fewest High-risk miles → 3. Lowest distance-weighted average risk score → 4. Shortest travel time**.
  - Excludes routes with any `No Travel` checkpoint whenever a safe alternative exists, and refuses to recommend any route if all 3 corridors contain `No Travel` conditions.
- **Interactive Map, Corridor Heatmap & 0–48h Forecast Slider**:
  - React Leaflet map with OpenStreetMap tiles, Origin/Destination pins, 3 color-coded route polylines, risk-colored checkpoint markers with detailed weather & load-restriction popups, and a live HTML5 Canvas weather heatmap overlay.
  - Interactive **0–48 hour forecast slider** (with Play/Pause animation) that dynamically updates checkpoint weather, map markers, the corridor heatmap, analytics charts, and route recommendations.
- **Explicit Demo / Simulated Storm Mode**: Optional toggle to test Severe and No-Travel load rules deterministically without requiring live storms or external credentials; always clearly labeled as simulated data.
- **Route Search History**: Persists searches, route options, and checkpoint evaluations in SQLite (`RouteSearch`, `RouteOption`, `Checkpoint`, `WeatherObservation`).

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite, JavaScript, Tailwind CSS, React Leaflet / Leaflet, Recharts, Axios, Lucide React, Vitest |
| **Backend** | Python 3.10+, Django 5.1, Django REST Framework, `django-cors-headers`, `requests`, WhiteNoise, Gunicorn |
| **Database** | SQLite (development) / PostgreSQL-ready via `DATABASE_URL` |
| **External APIs** | Open-Meteo Forecast & Geocoding, OSRM Driving Router, OpenRouteService (`driving-hgv`, optional), Nominatim |

---

## Architecture Overview

```text
weather-aware-truck-routing/
├── backend/
│   ├── config/              # Django settings, URLs, WSGI, CORS, cache
│   ├── risk_engine/         # Pure, framework-free domain logic
│   │   ├── classifier.py    # Wind, rain, snow thresholds & truck load rules
│   │   ├── route_scorer.py  # Voronoi distance-weighted risk aggregation
│   │   ├── recommender.py   # Lexicographical safety ranking & No-Travel guard
│   │   └── tests.py         # Unit tests for thresholds, boundaries, load rules
│   ├── weather/             # Open-Meteo client, caching, WeatherObservation model
│   └── routes/              # Geocoding, ORS/OSRM routing, checkpoint sampling, API views
├── frontend/
│   └── src/
│       ├── components/      # Map, Canvas Heatmap, 48h Slider, Charts, Form, Table
│       ├── hooks/           # Route state & forecast-offset synchronization
│       ├── pages/           # Main SaaS Dashboard
│       ├── services/        # Axios API client
│       └── utils/           # Risk styling, formatting, client-side 48h evaluator
├── .env.example
├── render.yaml
└── README.md
```

### Route Risk Scoring Formula

1. Each checkpoint receives a numeric score: `Low = 1`, `Moderate = 2`, `High = 3`, `Severe = 4`, `No Travel = 5` (taken as the maximum across load-adjusted wind, rainfall, and snowfall).
2. Checkpoints are allocated corridor segment miles using midpoint boundaries between adjacent checkpoints so segment lengths sum to the exact route distance.
3. Average route risk is computed as the distance-weighted mean:

   $$\text{Average Risk Score} = \frac{\sum (\text{checkpoint\_score} \times \text{segment\_miles})}{\text{evaluated\_miles}}$$

---

## API Integrations & Keys

### Zero-Key Live Defaults
Out of the box, the application works with **live data** using:
- **Open-Meteo Forecast & Geocoding API** — Free, no API key required.
- **OSRM Public Routing Server** — Free, no API key required.
- **OpenStreetMap Nominatim** — Free geocoding fallback, no API key required.

### Optional: OpenRouteService (`ORS_API_KEY`) for Heavy Goods Vehicle Routing
If you want truck-specific HGV routing (`driving-hgv`) for short/medium corridors (< 85 mi):
1. Sign up for a free account at [OpenRouteService](https://openrouteservice.org/dev/#/signup).
2. Generate an API token in your ORS dashboard.
3. Set `ORS_API_KEY=your_token_here` in your backend `.env` file.
4. For corridors exceeding ORS's alternative-route distance limit or when `ORS_API_KEY` is blank, the backend automatically uses OSRM.

---

## Environment Variable Setup

Copy `.env.example` to `.env` (or create `backend/.env` and `frontend/.env`):

```ini
# Backend (.env)
DJANGO_SECRET_KEY=replace-with-secure-random-key
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
ORS_API_KEY=
FORCE_DEMO_MODE=False
EXTERNAL_API_TIMEOUT=15

# Frontend (frontend/.env)
VITE_API_BASE_URL=http://localhost:8000/api
```

---

## Installation & Local Startup

### 1. Backend Setup (Django)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 8000
```

Backend API will run at `http://localhost:8000/api/`.

### 2. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Frontend will run at `http://localhost:5173/`.

---

## Backend API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health/` | Database & API health check |
| `GET` | `/api/locations/search/?q=chicago` | Location autocomplete via Open-Meteo / Nominatim |
| `POST` | `/api/routes/generate/` | Generates 3 distinct routes, samples checkpoints, fetches 48h forecasts, evaluates risk, persists to SQLite, and returns recommendation |
| `POST` | `/api/weather/checkpoints/` | Fetches & classifies arrival-time weather for a list of checkpoints |
| `POST` | `/api/routes/recommend/` | Runs the lexicographical recommendation engine on evaluated routes |
| `GET` | `/api/routes/history/` | Returns the 15 most recent saved route searches |

---

## Testing Instructions

### Backend Unit & Integration Tests

```bash
cd backend
.venv\Scripts\python.exe manage.py test -v 2
```

Tests cover wind/rain/snow classification boundaries, truck load rules, distance-weighted scoring, lexicographical recommendation priority, `No Travel` handling, Open-Meteo caching/timeouts (mocked), and DRF endpoint validation.

### Frontend Tests & Production Build

```bash
cd frontend
npm test
npm run build
```

---

## Deployment

### Backend (Render)
1. Push repository to GitHub.
2. Create a new **Web Service** on [Render](https://render.com) pointing to `backend/` (or use the included `render.yaml` Blueprint).
3. Build command: `./build.sh` | Start command: `gunicorn config.wsgi:application`.
4. Set environment variables: `DJANGO_DEBUG=False`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS=https://<your-vercel-domain>`, and optional `ORS_API_KEY`.

### Frontend (Vercel)
1. Import repository in [Vercel](https://vercel.com) with Root Directory set to `frontend`.
2. Framework preset: **Vite** (`npm run build`, output `dist`).
3. Add environment variable: `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`.
4. Deploy (`frontend/vercel.json` handles SPA rewrites).

---

## Screenshots

- *Dashboard Overview & Route Comparison Cards* — 3 color-coded corridor cards with distance, duration, average risk score, and Recommended / Unsafe badges.
- *Interactive Corridor Map & Weather Heatmap* — React Leaflet map with OpenStreetMap tiles, Canvas corridor heatmap gradient, and clickable checkpoint popups.
- *48-Hour Forecast Slider & Analytics* — Synchronized Recharts risk distribution & wind/rain/snow charts responding to the 0–48 hour departure offset slider.
