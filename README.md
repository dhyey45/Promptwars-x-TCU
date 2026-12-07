# MEDISYNC AI — Medicine Supply Intelligence Platform

> **Disclaimer (Simulated Data & Advisory Use Only):** All facilities, medicines, inventory batches, consumption records, shipments, and recommendations in this repository use **simulated demonstration data**. MEDISYNC AI provides **operational supply-chain intelligence only** — it does **not** provide medical advice or issue authorized transfer/purchase orders. All redistribution transfers and procurement actions remain proposals pending explicit human approval.

---

## Overview

**MEDISYNC AI** is an enterprise-grade healthcare supply chain intelligence platform designed to solve three critical hospital pharmacy challenges:
1. **Unpredicted Medicine Shortages:** Transparently forecasts stockout dates using historical consumption, recent demand velocity, usable batch inventory, and incoming transit ETAs.
2. **Preventable Expiry Wastage:** Uses strict **FEFO (First Expiry, First Out)** batch simulation to detect units that will expire unused and quantify financial wastage exposure.
3. **Siloed Surplus vs. Shortage Imbalances:** Recommends safe inter-facility stock transfers that rescue short-dated surplus **without ever pushing a donor hospital below its safety reserve**, alongside lead-time-aware procurement planning.

---

## Architecture & Tech Stack

### Backend (`backend/`)
- **Python + FastAPI** (`app/main.py`): RESTful API with Pydantic v2 validation (`app/schemas.py`).
- **SQLite + SQLAlchemy 2.x** (`app/database.py`, `app/models.py`): Relational persistence for facilities, medicines, batches, daily consumption logs, incoming shipments, safety policies, transfer proposals, and draft purchase orders.
- **Transparent Intelligence Engines** (`app/intelligence.py`):
  - **Engine A — Stockout Prediction:** Weighted `ADC_effective = 0.60 * ADC_30d + 0.40 * ADC_7d`, day-by-day depletion simulation with incoming shipment ETAs, and risk classification (`Critical <= 3d`, `High <= 7d`, `Moderate <= 14d`, `Safe > 14d`).
  - **Engine B — Expiry Intelligence (FEFO):** Ranks active batches by earliest `expiry_date`, simulates daily consumption against batches in FEFO order, and calculates exact `potential_wastage_units` and USD exposure.
  - **Engine C — Redistribution Engine:** Matches `Critical`/`High` receivers with donors holding safe surplus above `max(min_reserve_units, ceil(ADC * safety_reserve_days))`, factors Haversine transport lead time, prioritizes short-dated batches with adequate post-transit shelf life, and enforces safety reserve invariants both at generation and approval time.
  - **Engine D — Procurement Intelligence:** Evaluates `planning_horizon = supplier_lead_time + safety_reserve_days + 14d cycle`, compares gross demand against `usable_stock + incoming_stock`, and adjusts net shortfalls to supplier Minimum Order Quantities (MOQ).
  - **Engine E — AI Decision Command Engine:** Synthesizes live cross-module evidence, supports interactive **What-If Demand Surge** simulations, and answers natural-language operational queries directly from live SQLite calculations (zero paid APIs or fabricated ML claims).
- **Auto-Seeding** (`app/seed.py`): Automatically populates 6 simulated hospitals, 22 essential medicines, ~250+ inventory batches, 30 days of consumption logs, incoming shipments, and initial transfer proposals on first startup.

### Frontend (`frontend/`)
- **React 18 + TypeScript + Vite + Tailwind CSS**
- **Recharts** for interactive area, bar, and donut visualizations
- **Lucide Icons** for crisp healthcare enterprise UI
- **8 Complete Application Modules:**
  1. Executive Dashboard
  2. Hospital Facilities Management
  3. Medicine Inventory & Batch Ledger (Full CRUD + Shipments + Consumption Logging)
  4. Stockout Prediction Center (with expandable mathematical evidence)
  5. Expiry Monitoring Center (FEFO tiers & wastage exposure)
  6. Smart Redistribution Center (Approve/Reject with live safety reserve validation + Manual Proposals)
  7. Procurement Planning Center (MOQ recommendations + Draft PO workflow)
  8. AI Decision Command Center (What-If surge simulator + Live Query Console)

---

## Quick Start (Beginner-Friendly)

### Prerequisites
- **Python 3.10+** (verified on Python 3.14)
- **Node.js 18+** and **npm**

### 1. Start the Backend API (Terminal 1)

On Windows PowerShell:
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

On macOS / Linux:
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The SQLite database (`backend/medisync.db`) is created and seeded automatically on first startup.
Interactive API docs are available at: `http://localhost:8000/docs`

### 2. Start the Frontend Dashboard (Terminal 2)

On Windows PowerShell (use `npm.cmd` if script execution policy restricts `npm.ps1`):
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

On macOS / Linux:
```bash
cd frontend
npm install
npm run dev
```

Open your browser to: **`http://localhost:5173`**

---

## Running Backend Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

---

## Resetting Simulated Demo Data

You can reset the database to its clean simulated baseline anytime by clicking **"Reset Demo Data"** in the left sidebar of the web app (or via `POST http://localhost:8000/api/system/reset-demo`).
