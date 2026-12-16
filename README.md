# MealMind AI

**Predict Smart. Prepare Right. Waste Less.**

> **AlodanaX 2026 Hackathon — PS-02: AI Food Demand Forecasting** (Track: AI & Data Science)

MealMind AI is a web-based kitchen decision-support system for college canteens, hotels, cloud kitchens, and cafeterias. It forecasts item-level demand across 4 daily meal slots, incorporates weather and public holiday context, applies a configurable safety buffer, and keeps the kitchen manager in control with editable preparation plans and actuals feedback.

---

## Implemented Features (Phase 1 — Baseline)

- **Multi-Route Web App & Mobile Sidebar:**
  - `/auth` — Firebase Email/Password & Google Sign-In (with **Skip Auth / Prototype Demo Mode**; auto-redirects to `/plan` if signed in)
  - `/hoteldetails` — Hotel/Canteen onboarding (Name, Type: `College Canteen` / `Hotel` / `Cloud Kitchen` / `Corporate Cafeteria` / `Restaurant` / `Others`, optional Sub-Categories, `Veg` / `Non-Veg` / `Both`, Daily Covers, City & Country)
  - `/plan` — Next-day item-wise forecast, live Safety Buffer slider (`0–30%`), `- / +` manager approval steppers, and weather/rain alerts
  - `/timelines` — 4 daily meal timelines (`Breakfast 06:30–09:00`, `Lunch 12:00–14:00`, `Snack 16:00–19:00`, `Dinner 20:00–23:00`) with Previous Day Breakdown (`Sold`, `Prepared`, `Surplus`, `Shortage`) and editable slot timings
  - `/upload` — CSV upload/merge (comma or semicolon delimited, long or wide format) with confirmation/progress popups + **Log Today's Sales** quick entry
  - `/performance` — Chronological holdout evaluation (Baseline MAE vs Random Forest MAE), interactive **Line / Bar** 14-day graph (`Both`, `Sold`, `Prepared`), and dish-by-dish accuracy
  - `/profile` & `/settings` — Editable canteen/account profile, Light/Dark mode (`Maroon, Saffron & Warm Cream`), strategy presets (`Low Waste 5%`, `Balanced 10%`, `Never Run Out 20%`), portion rounding (`1 / 5 / 10`), meal slot toggles, Rain Alert threshold, Export CSV, and Reload Sample Data

---

## Project Structure

```text
mealmind-ai/
├── backend/
│   ├── main.py              # FastAPI routes, CSV parser, forecast & data endpoints
│   ├── database.py          # SQLite persistence (data/mealmind.db)
│   └── requirements.txt
├── ml/
│   ├── forecaster.py        # Baseline + RandomForestRegressor + chronological evaluation
│   ├── weather.py           # Open-Meteo weather forecast + error handling & seasonal fallback
│   ├── geocoding.py         # Open-Meteo city geocoding
│   └── holidays.py          # Nager.Date public holidays + India 2026 calendar fallback
├── data/
│   ├── generate_sample_data.py
│   ├── sample_canteen_sales.csv   # 90-day synthetic dataset (1440 rows, 16 items, 4 timelines)
│   └── small_sample_sales.csv     # 5-day compact sample CSV (20 rows, 4 items)
├── frontend/
│   ├── public/logo.png
│   ├── src/
│   │   ├── App.jsx
│   │   ├── api.js
│   │   ├── firebase.js
│   │   └── components/      # OnboardingFlow, ProfileSection, SettingsSection, TrendChart
│   └── package.json
├── docs/
│   └── MealMind_AI_Tech_Stack_Architecture_QA.pdf
└── promo-video/
    └── renders/mealmind_promo.mp4   # 28s 1080p HyperFrames launch promo
```

---

## Tech Stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, React Router v7, Framer Motion, Chart.js (`react-chartjs-2`), Lucide React
- **Backend:** Python 3.14, FastAPI, Uvicorn, Pydantic
- **ML & Data:** Pandas, NumPy, scikit-learn (`RandomForestRegressor`)
- **Storage & Auth:** SQLite (`backend/mealmind.db`) + Firebase (`mealmind-ai-3d89e`: Email/Password Auth, Google Sign-In, Firestore profile sync, Analytics)
- **Promo Video:** HyperFrames (`1920×1080`, 30 fps, GSAP + synthesized WAV audio)

---

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/dashboard` | Dataset stats, 14-day trend, MAE evaluation, upload history |
| `GET` / `PUT` | `/api/timelines` | Read or update the 4 meal timelines |
| `GET` | `/api/previous-day` | Previous day breakdown across all 4 timelines |
| `GET` | `/api/weather` | Live weather lookup for `target_date` & `city` |
| `GET` | `/api/public-apis` | List connected public APIs |
| `POST` | `/api/forecast` | Generate item-wise forecast with buffer, rounding & weather/holiday context |
| `POST` | `/api/preparation/approve` | Save manager-approved preparation quantities |
| `POST` | `/api/actuals` | Log actual sold & prepared portions |
| `POST` | `/api/sales/upload` | Upload & merge CSV sales records |
| `GET` | `/api/data/export` | Download current sales database as CSV |
| `POST` | `/api/data/reset-sample` | Restore clean 90-day sample dataset |

---

## Quick Start

### 1. Backend (FastAPI + ML)
```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```
*(If setting up a fresh venv: `python -m venv backend\.venv` and `backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt`.)*

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (routes start at `/auth`).

---

## Datasets, External APIs & Disclosures

- **Sample Datasets:** Synthetic canteen datasets in `data/sample_canteen_sales.csv` (90 days, 1,440 rows across 16 dishes and 4 meal slots) and `data/small_sample_sales.csv` (5 days, 20 rows). Real-world Indian canteen accuracy requires validation on local canteen sales records.
- **External Free APIs (No API Key):**
  - Open-Meteo Weather Forecast (`https://api.open-meteo.com/v1/forecast`)
  - Open-Meteo Geocoding (`https://geocoding-api.open-meteo.com/v1/search`)
  - Nager.Date Public Holidays (`https://date.nager.at/api/v3/PublicHolidays`) with built-in India 2026 fallback
- **Third-Party Services & Tools:** Firebase Web SDK (`firebase`), HyperFrames CLI (`hyperframes`), and Antigravity AI coding assistant used during development.
