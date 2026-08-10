# CivicResolve — AI-Powered Civic Grievance Redressal Agent

CivicResolve is a modern, end-to-end web application that empowers citizens to report civic grievances (potholes, garbage spills, water leakage, electrical hazards, streetlight blackouts, sanitation defects) while using **Google Gemini 2.0 API** to automatically classify issues, assign municipal departments, calculate severity priority, detect duplicate complaints using vector embeddings, monitor SLA deadlines with automated supervisor escalation memos, and present comprehensive city-planner analytics.

---

## Key Features

- **Google Gemini 2.0 Classification & Vision**: Analyzes citizen free text and uploaded photos to accurately extract location, assign department routing (`ROADS`, `WASTE`, `WATER`, `ELEC`, `HEALTH`), assess priority (`low`, `medium`, `high`, `critical`), and provide transparent AI reasoning.
- **Duplicate Detection Engine**: Compares complaint vector embeddings (via Gemini / HashingVectorizer cosine similarity) within a 500-meter radius to merge co-reporters and boost priority instead of creating redundant tickets.
- **Automated SLA Monitoring & Escalation**: In-app `APScheduler` checks open complaints every 5 minutes. Overdue items are marked `escalated`, and Gemini drafts a formal supervisor escalation memo added to the audit log.
- **Public Citizen Tracking**: No-login-required lookup by Tracking ID (`CR-2026-XXXX`) featuring a visual vertical timeline stepper, assigned department details, and SLA deadline countdown.
- **Staff Kanban & List Portal**: Department staff dashboard featuring Kanban board columns (`New`, `Assigned`, `In Progress`, `Resolved`, `Escalated`), filters by ward/priority, and resolution photo upload capability.
- **City Admin Analytics**: Real-time KPI summary (total complaints, SLA breach rate, avg resolution hours) with interactive Recharts visualizations (category distributions, status pie, ward hotspots).
- **Multi-Language (i18n)**: Seamless language switcher for English, Spanish, and Hindi.

---

## Tech Stack

- **Backend**: FastAPI (Python 3.12) + SQLAlchemy ORM (SQLite) + `google-genai` SDK + `APScheduler` + `PyJWT` & `passlib`
- **Frontend**: React 18 (Vite) + TypeScript + Tailwind CSS v4 + Lucide React + Recharts
- **Database**: SQLite (`civicresolve.db`)

---

## Getting Started

### Prerequisites
- **Python**: Version 3.11 or 3.12 (managed via `uv` or standard Python `venv`)
- **Node.js**: Version 18+ and `npm`

---

### 1. Backend Setup

```bash
# Navigate to backend directory
cd backend

# Create & activate Python 3.12 virtual environment
uv venv .venv --python 3.12
# On Windows:
.venv\Scripts\activate

# Install pinned dependencies
uv pip install -r requirements.txt

# Configure Environment (.env file is pre-configured, add your Gemini API Key if available)
# GEMINI_API_KEY=your_gemini_api_key_here

# Run Automated Phase 1 Verification Tests & Seed Data
python test_pipeline.py

# Start FastAPI Server (Runs on http://localhost:8000)
uvicorn app.main:app --reload --port 8000
```

---

### 2. Frontend Setup

```bash
# Open a new terminal and navigate to frontend directory
cd frontend

# Install npm packages
npm install

# Start Vite Development Server (Runs on http://localhost:5173)
npm run dev
```

---

## Seed Accounts for Testing

The system automatically populates sample complaints, departments, and test users:

| Role | Email | Password | Department |
| :--- | :--- | :--- | :--- |
| **City Admin** | `admin@civicresolve.gov` | `password123` | All Departments |
| **Roads Staff** | `staff@civicresolve.gov` | `password123` | Roads & Infrastructure |
| **Waste Staff** | `waste.staff@civicresolve.gov` | `password123` | Waste Management |
| **Citizen** | `citizen@civicresolve.gov` | `password123` | Citizen |

---

## Verification & API Endpoints

- **Swagger API Documentation**: `http://localhost:8000/docs`
- **API Healthcheck**: `GET http://localhost:8000/api/health`
- **Public Tracking**: `GET http://localhost:8000/api/complaints/track/CR-2026-1001`
