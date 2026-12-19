# CivicResolve — MERN Migration Plan

## 1. Existing Technology Stack

### Frontend (`frontend/`)
- **Framework & Build:** React 19 (`^19.2.8`), TypeScript (`~6.0.2`), Vite (`^8.2.0`), `@vitejs/plugin-react` (`^6.0.4`)
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite` `^4.3.3`), `framer-motion` (`^13.1.0`), `lucide-react` (`^1.31.0`), `recharts` (`^3.10.1`)
- **Routing & HTTP:** `react-router-dom` (`^7.18.2`), `axios` (`^1.19.0`)
- **Linting:** `oxlint` (`^1.75.0`)
- **State / Context:** `AuthContext` (`localStorage` keys `civic_token`, `civic_user`) and `I18nContext` (`en`, `es`, `hi`)

### Backend (`backend/` — preserved during migration)
- **Framework & Runtime:** Python (CI targets 3.12), FastAPI `0.110.0`, Uvicorn `0.28.0`, Pydantic `2.6.4` / `pydantic-settings` `2.2.1`
- **Database & ORM:** SQLite (`sqlite:///./civicresolve.db`), SQLAlchemy `2.0.28`
- **Authentication:** `PyJWT` `2.8.0` (HS256, 7-day expiry), `passlib[bcrypt]` `1.7.4` + `bcrypt` `4.0.1`
- **AI & Vector Fallback:** `google-genai` (Gemini `gemini-2.0-flash` + `text-embedding-004`, with fallback candidate models and keyword heuristics + `scikit-learn` `HashingVectorizer` 64-dim fallback)
- **Background Jobs & Uploads:** `apscheduler` `3.10.4` (5-minute SLA escalation interval), `python-multipart` `0.0.9` (local `/uploads` disk storage, 5 MB limit, JPG/PNG)

---

## 2. Target MERN Technology Stack

- **Database:** MongoDB + Mongoose ODM (replacing SQLite + SQLAlchemy)
- **Backend Server (`server/`):** Node.js + Express.js
- **Security & Validation:** `helmet`, `cors`, `express-validator`, `dotenv`, JWT (`jsonwebtoken` to be added during implementation), password hashing (`bcryptjs` or `bcrypt` to be added during implementation)
- **File Uploads:** `multer` (to be added during implementation, preserving `/uploads/<filename>` static route and 5 MB JPG/PNG constraints)
- **AI Integration:** Official Google GenAI Node SDK (`@google/genai`) or Gemini REST API with identical keyword + deterministic hashing-vector fallbacks
- **Scheduled Jobs:** `node-cron` or interval scheduler for the 5-minute SLA deadline escalation sweep
- **Testing & Dev Tooling:** `nodemon`, `supertest` (plus Node test runner / Jest / Vitest)
- **Frontend:** Preserved React + Vite + TypeScript SPA (`frontend/`) with no UI redesign; configured to talk to the Express API via `VITE_API_BASE_URL` or Vite proxy.

---

## 3. Existing API Contracts (Must Remain Compatible)

All API endpoints are prefixed with `/api` (plus `/uploads` static mount):

| Domain | Method & Path | Auth | Request / Query | Response Shape |
| :--- | :--- | :--- | :--- | :--- |
| Health | `GET /api/health` | Public | — | `{ status, service, model, embedding_model }` |
| Auth | `POST /api/auth/register` | Public | `{ email, name, password, role?, ward?, department_id? }` | `{ access_token, token_type: "bearer", user }` |
| Auth | `POST /api/auth/login` | Public | `{ email, password }` | `{ access_token, token_type: "bearer", user }` |
| Auth | `GET /api/auth/me` | Bearer JWT | — | `UserResponse` |
| Complaints | `POST /api/complaints/upload-photo` | Public | `multipart/form-data` (`file`) | `{ image_url: "/uploads/<file>" }` |
| Complaints | `POST /api/complaints/analyze` | Public | `{ description, ward?, location_lat?, location_lng?, location_address?, image_url? }` | `ComplaintAnalyzeResponse` (`predicted_*`, `is_duplicate`, `existing_*`, `similarity_score`) |
| Complaints | `POST /api/complaints/submit` | Optional JWT | `ComplaintSubmitRequest` (supports `link_as_duplicate_id`) | `ComplaintResponse` (with `department_name`, `updates[]`) |
| Complaints | `GET /api/complaints/track/:trackingId` | Public | Path `trackingId` (case-insensitive, trimmed) | `ComplaintResponse` |
| Staff | `GET /api/staff/complaints` | Staff / Admin | Query: `department_id`, `ward`, `status`, `priority`, `sort_by` | `ComplaintResponse[]` |
| Staff | `PATCH /api/staff/complaints/:id/status` | Staff / Admin | `{ status, message, resolution_image_url? }` | `ComplaintResponse` |
| Staff | `POST /api/staff/upload-resolution-photo` | Staff / Admin | `multipart/form-data` (`file`) | `{ resolution_image_url: "/uploads/<file>" }` |
| Analytics | `GET /api/analytics/summary` | Public | — | `AnalyticsSummary` (`total_complaints`, counts, `sla_breach_rate`, `avg_resolution_hours`, breakdowns) |

---

## 4. Required Migration Activities

1. **Database & Schema Design (Mongoose):**
   - Model `User`, `Department`, `Complaint` (embedding `updates` subdocuments or referencing `ComplaintUpdate`), and `DuplicateLink`.
   - Implement idempotent seed script/startup seeder matching the demo departments, demo accounts, and 8 sample complaints.
2. **Configuration & Middleware:**
   - Centralize env config (`PORT`, `MONGODB_URI`, `CLIENT_URL`, `GEMINI_API_KEY`, `JWT_SECRET`, `UPLOAD_DIR`).
   - Add `helmet`, `cors` (origin from `CLIENT_URL`), JSON body parsing, static `/uploads` serving, centralized error handler, and JWT auth + role guard middleware (`requireUser`, `requireStaffOrAdmin`).
3. **Services Migration:**
   - `geminiService`: Port complaint classification (with fallback model list + keyword heuristics), embedding generation (with 64-dim hashing fallback), escalation memo drafting, and citizen update drafting.
   - `duplicateService`: Port Haversine distance (`<= 500m`) and cosine similarity (`>= 0.80`) checks against active complaints in the same category.
   - `slaService`: Port 5-minute periodic check for `new`/`assigned`/`in_progress` complaints past `sla_deadline`, transitioning to `escalated` and appending a system audit entry.
4. **Controllers, Routes & Validation:**
   - Implement `auth`, `complaints`, `staff`, and `analytics` routes with `express-validator` schemas matching Pydantic validation rules.
   - Implement upload handling (5 MB limit, `.jpg`/`.jpeg`/`.png` validation).
5. **Testing & Verification:**
   - Port offline classification unit tests (`backend/tests/test_fallback.py`) and add `supertest` integration tests for all endpoints.
   - Verify end-to-end flows with the existing React frontend (`frontend/`).

---

## 5. Potential Compatibility Issues & Mitigations

1. **Numeric SQL `id` vs MongoDB `ObjectId` (`_id`):**
   - **Issue:** `frontend/src/types/index.ts` types `id`, `department_id`, `user_id`, `existing_complaint_id`, and `link_as_duplicate_id` as `number`, and `staffService.updateStatus(id: number, ...)` passes `id` to `/staff/complaints/${id}/status`.
   - **Mitigation:** Either maintain an auto-incrementing numeric `id` field (or dual lookup by numeric `id` / `ObjectId`) on Mongoose schemas and serialize `id` as a number in API responses to keep the frontend untouched, or carefully audit frontend usages before changing `id` types. Keeping numeric `id` or backward-compatible serialization avoids breaking existing TypeScript contracts.
2. **Snake_case vs CamelCase Payloads:**
   - **Issue:** All frontend requests/responses use `snake_case` (`tracking_id`, `department_id`, `department_name`, `sla_deadline`, `report_count`, `ai_justification`, `access_token`, `created_at`, `updated_at`, `updates`).
   - **Mitigation:** Configure Mongoose schema field names or `toJSON` transforms to emit exact `snake_case` keys matching `schemas.py` and `frontend/src/types/index.ts`.
3. **Frontend API Base URL in Local Split-Server Development:**
   - **Issue:** `frontend/src/services/api.ts` defaults to `${window.location.origin}/api` when `VITE_API_BASE_URL` is not set (which hits `:5173/api` under `vite dev`).
   - **Mitigation:** Configure `frontend/.env.local` with `VITE_API_BASE_URL=http://localhost:8000/api` during local MERN development (or add a Vite dev proxy), and optionally serve `frontend/dist` from Express in unified production mode.
4. **Uploaded Image URLs (`/uploads/...`):**
   - **Issue:** Backend returns relative `/uploads/<filename>` URLs; when frontend runs on `:5173` and backend on `:8000`, relative `/uploads/...` resolves against `:5173` unless proxied or prefixed.
   - **Mitigation:** Preserve `/uploads` static serving on Express `:8000` and handle Vite dev proxy if needed for full end-to-end testing.
5. **Local MongoDB & Python Version Environment:**
   - **Issue:** Local machine currently has Node `v22.20.0`, npm `10.9.3`, Git `2.53.0`, and Python `3.14.4` (newer than CI/README Python `3.12`), while `mongod`/`mongosh` are not installed locally.
   - **Mitigation:** Provision MongoDB Community Server locally or configure a MongoDB Atlas URI in `server/.env` before implementing database connectivity. For running the legacy Python backend locally, use Python 3.12 in a dedicated virtual environment if pinned wheels (e.g., `pydantic==2.6.4`, `bcrypt==4.0.1`) fail to build on Python 3.14.
6. **Additional Node Packages Needed in Future Implementation Phase:**
   - **Issue:** Baseline Express scaffold includes `express`, `mongoose`, `cors`, `dotenv`, `helmet`, `express-validator`, `nodemon`, `supertest`, but lacks JWT, password hashing, file upload, Gemini SDK, and cron libraries.
   - **Mitigation:** Install `jsonwebtoken`, `bcryptjs`, `multer`, `@google/genai`, and `node-cron` when beginning backend implementation.

---

## 6. Recommended Implementation Order

1. **Environment & DB Provisioning:** Set up MongoDB (local or Atlas) and populate `server/.env` from `server/.env.example`.
2. **Core Server & Config (`server/config/`, `server/middleware/`):** Express app setup, MongoDB connection, `helmet`, `cors`, error handler, and `/api/health`.
3. **Mongoose Models & Seeding (`server/models/`, `server/utils/`):** Define `Department`, `User`, `Complaint`, `DuplicateLink` schemas with `snake_case` serialization and idempotent demo seeding.
4. **Auth Module (`server/routes/auth*`, `server/controllers/auth*`, `server/middleware/auth*`):** `/api/auth/register`, `/api/auth/login`, `/api/auth/me` with JWT and role-based middleware.
5. **AI, Duplicate & Upload Services (`server/services/`):** Port `geminiService` (with heuristic fallback + 64-dim vector fallback), `duplicateService`, and upload validation.
6. **Complaints & Staff Endpoints (`server/routes/`, `server/controllers/`):** Implement `/api/complaints/*` and `/api/staff/*` preserving exact request/response schemas.
7. **Analytics & SLA Scheduler (`server/routes/analytics*`, `server/services/slaService.js`):** Implement `/api/analytics/summary` and the 5-minute SLA escalation job.
8. **Verification & Documentation (`server/tests/`, `docs/testing/`):** Run `supertest` API suite, verify every flow in the React frontend, and capture evidence in `docs/`.
