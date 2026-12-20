# CivicResolve (MERN Stack)

[Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Security](SECURITY.md) · [MERN checks](https://github.com/HarshalZodge/CivicResolve-MERN/actions/workflows/mern-checks.yml)

Report neighbourhood infrastructure issues, track resolution progress with SLA countdowns, and monitor municipal department accountability.

CivicResolve is a full-stack civic grievance redressal platform migrated from FastAPI/SQLite to the **MERN stack** (MongoDB, Express.js, React 19, Node.js). The legacy Python implementation remains preserved under `backend/` for reference; all active development and verification run on `server/` and `frontend/`.

> **Demo Data Notice:** Use synthetic reports and test images only. Keep demo credentials and secrets inside untracked `.env` files.

---

## Architecture

```mermaid
flowchart TD
  A["React 19 + Vite + TypeScript UI (frontend/)"] --> B["Express 5 REST API (server/)"]
  B --> C{"Auth & Security Middleware"}
  C --> D["Helmet + CORS + Rate Limiter + Validator"]
  D --> E["Gemini AI Service (@google/genai)"]
  D --> F["Deterministic Heuristic & 64-dim Vector Fallback"]
  E --> G["Spatial / Cosine Duplicate Detection"]
  F --> G
  G --> H[("MongoDB Atlas / Mongoose 9")]
  I["5-Minute node-cron SLA Escalation Job"] --> H
  H --> J["Staff Kanban & Table Dashboard"]
  H --> K["Public Redacted / Token-Protected Tracking Timeline"]
  H --> L["MongoDB $facet Analytics Aggregation"]
```

### Stack Summary
- **Frontend (`frontend/`):** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, React Router 7, Axios, Framer Motion, Lucide icons, `oxlint`, Node built-in test runner.
- **Backend (`server/`):** Node.js 22+, Express 5, Mongoose 9 (MongoDB Atlas), `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-validator`, `multer`, `@google/genai`, `node-cron`, `dotenv`, `supertest`, `mongodb-memory-server`.
- **Legacy Reference (`backend/`):** Original FastAPI + SQLAlchemy + SQLite backend preserved intact (not required to run the MERN application).

---

## Key Features

- **Citizen Grievance Reporting Wizard:** 4-step issue submission with optional GPS capture, validated JPG/PNG evidence uploads (magic-byte + dimension checks, max 5 MB / `4096×4096`), AI/heuristic category & priority reveal, manual override, and nearby duplicate warning.
- **AI Classification & Offline Fallback:** Integrates with `@google/genai` (`gemini-2.0-flash`, `text-embedding-004`) when `GEMINI_API_KEY` is configured, and deterministically falls back to English keyword heuristics and a 64-dimension L2-normalized hashing vector when offline or unset.
- **Duplicate Complaint Integrity:** Detects open matching-category complaints within `500m` Haversine distance (or matching `ward` when coordinates are absent) with cosine similarity `>= 0.80`. Co-reporter endorsements validate relatedness server-side, prevent self-endorsement and duplicate endorsements, use atomic updates, and store actual similarity scores with non-self-referencing `DuplicateLink` records.
- **Privacy-Safe Tracking & Audit Timeline:** New complaints receive unpredictable 12-digit CSPRNG tracking IDs (`CR-YYYY-XXXXXXXXXXXX`) and a SHA-256-hashed `tracking_token` returned once on creation. Unauthenticated public lookups redact `user_id`, exact coordinates/address, `photo_analysis`, and personal citizen names (`Citizen`); owners, department staff, admins, or `X-Tracking-Token` holders receive full details.
- **Department-Scoped Staff Portal:** Kanban and table views protected by JWT + RBAC (`requireAuth`, `requireStaffOrAdmin`, `requireValidStaffDepartment`). Staff with missing or invalid department assignments are denied (`403`). Enforces valid status transitions (`resolved` is terminal), preserves original `image_url` separately from `resolution_image_url`, and writes timestamped audit updates.
- **Automated SLA Monitoring:** A 5-minute `node-cron` scheduler atomically transitions overdue open complaints to `escalated` via conditional `findOneAndUpdate`, preventing concurrent duplicate escalations and preserving completed `resolved` records.
- **City Analytics Dashboard:** MongoDB `$facet` aggregation computes total volume, SLA breach rate, resolved rate (`%`), average resolution hours, and category/status/ward/department breakdowns.
- **Hardened Upload & API Controls:** Enforces explicit `5mb` JSON body limits, per-IP rate limiting (`429`), strict MIME + extension + binary image signature verification, `X-Content-Type-Options: nosniff` on `/uploads/*`, credential/token redaction in logs, graceful HTTP + MongoDB shutdown, and zero hardcoded JWT secrets or frontend demo passwords.
- **Multilingual UI:** Client-side English (`en`), Spanish (`es`), and Hindi (`hi`) interface translations.

---

## Screenshots

### Home Page
![CivicResolve Home Page](docs/screenshots/home.png)

### City Grievance Analytics Dashboard
![City Grievance Analytics Dashboard](docs/screenshots/analytics.png)

### Public Complaint Tracking (Redacted View)
![Track Issue Details](docs/screenshots/track-issue.png)

### Resolution Audit Log Timeline
![Resolution Audit Log Timeline](docs/screenshots/track-timeline.png)

### Login (Email-Only Demo Quick-Fill)
![Login Page](docs/screenshots/login.png)

---

## Installation & Local Setup

### Prerequisites
- **Node.js** `v22.x` (uses built-in `node:test` and native TypeScript stripping for frontend tests)
- **npm** `10.x`
- **Git**
- **MongoDB** (MongoDB Atlas cluster or local MongoDB Community Server)

### 0. Clone the Repository (`mern-migration` branch)

```bash
git clone -b mern-migration https://github.com/HarshalZodge/CivicResolve-MERN.git
cd CivicResolve-MERN
```

### 1. Backend Setup (`server/`)

```bash
cd server
npm ci
cp .env.example .env
```

On Windows PowerShell, copy with:
```powershell
Copy-Item .env.example .env
```

Edit `server/.env` and configure your values (never commit `.env`), then seed and start the API:

```bash
npm run seed
npm run dev
```

Verify the API is online at `http://localhost:8000/api/health` (`"status": "online"`).

### 2. Frontend Setup (`frontend/`)

In a second terminal:

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

On Windows PowerShell:
```powershell
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:5173/`. Vite also proxies `/api` and `/uploads` to `http://localhost:8000` during local development.

---

## Environment Variables

### Backend (`server/.env.example`)
| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `8000` | HTTP port for the Express API |
| `MONGODB_URI` | Yes | — | MongoDB connection URI (`mongodb://` or `mongodb+srv://`; no `<db_password>` placeholder) |
| `CLIENT_URL` | No | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `JWT_SECRET` | Yes | — | Signing secret for HS256 JWTs (minimum 16 characters; placeholders rejected at startup) |
| `SEED_DEMO_PASSWORD` | For `npm run seed` | — | Password hashed with `bcryptjs` for seeded demo accounts (minimum 6 characters) |
| `GEMINI_API_KEY` | No | `""` | Google Gemini API key; leave blank to use deterministic heuristic fallback |

Optional overrides supported by [config/env.js](server/config/env.js): `NODE_ENV`, `GEMINI_MODEL_NAME`, `GEMINI_EMBEDDING_MODEL`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `UPLOAD_DIR`, `MAX_FILE_SIZE_BYTES`.

### Frontend (`frontend/.env.example`)
| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | No | `${window.location.origin}/api` | Base URL for Express API calls (`http://localhost:8000/api` for split local dev) |

---

## Database Seeding

`npm run seed` ([server/utils/seed.js](server/utils/seed.js)) is **idempotent and non-destructive** — it never deletes or overwrites existing records:
- **5 Departments:** `ROADS`, `WASTE`, `WATER`, `ELEC`, `HEALTH`
- **4 Demo Accounts** (password taken from `SEED_DEMO_PASSWORD` in `server/.env`):
  - `admin@civicresolve.gov` — City Admin (all departments)
  - `staff@civicresolve.gov` — Roads & Infrastructure Staff
  - `waste.staff@civicresolve.gov` — Waste Management Staff
  - `citizen@civicresolve.gov` — Citizen
- **8 Sample Complaints:** `CR-2026-1001` through `CR-2026-1008` with preserved historical `created_at` / `updated_at` timestamps and audit timelines.

---

## API Overview

| Method & Endpoint | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Service status, configured model names, DB readiness (`200` / `503`) |
| `POST /api/auth/register` | Public | Register a `citizen` account (blocks `staff`/`admin` self-registration with `403`) |
| `POST /api/auth/login` | Public | Authenticate user and return Bearer JWT + sanitized profile |
| `GET /api/auth/me` | Bearer JWT | Return current authenticated user profile |
| `POST /api/complaints/upload-photo` | Public (rate-limited) | Upload validated JPG/PNG evidence photo |
| `POST /api/complaints/analyze` | Public (rate-limited) | AI/heuristic classification, routing, and duplicate detection |
| `POST /api/complaints/submit` | Optional JWT (rate-limited) | Create complaint (`CR-YYYY-XXXXXXXXXXXX` + `tracking_token`) or link co-reporter |
| `GET /api/complaints/track/:trackingId` | Public / Token / Auth (rate-limited) | Redacted public timeline or full view for owner/staff/admin/`X-Tracking-Token` |
| `GET /api/staff/complaints` | Staff / Admin | Filtered & sorted department-scoped complaint queue |
| `PATCH /api/staff/complaints/:id/status` | Staff / Admin | Atomic status transition + audit record (`resolution_image_url` stored separately) |
| `POST /api/staff/upload-resolution-photo` | Staff / Admin (rate-limited) | Upload validated staff resolution photo |
| `GET /api/analytics/summary` | Public | MongoDB `$facet` aggregation metrics and breakdowns |

---

## Testing & Verification

Automated tests run against an isolated `MongoMemoryServer` instance and never touch live Atlas data:

```bash
# Backend (40 tests: auth, RBAC, health, models/seeding, uploads, AI fallback, duplicate integrity, SLA, transactions)
cd server
npm test

# Frontend (4 helper/state-machine tests, lint, and production build)
cd frontend
npm test
npm run lint
npm run build
```

---

## Remaining Limitations

- **In-memory rate limiting:** The per-IP limiter in `server/middleware/rateLimit.js` is single-instance; use a shared store (e.g., Redis) before running multiple horizontally scaled API replicas.
- **Dev-only audit notice (`server/`):** `server` has `0` production dependency vulnerabilities; `2` moderate transitive advisories remain in `minimatch` under `nodemon` (`devDependencies`).
- **Legacy records & Atlas IP allowlist:** Pre-existing seeded records created before the security hardening pass do not carry `tracking_token_hash` or `resolution_image_url` and stay readable via the redacted public view. MongoDB Atlas requires the client's current public IP to be allowlisted under Network Access.
- **Historical `backend/` directory:** Preserved for reference and not part of the MERN runtime.
- **Interrupted CodeZero work-item session:** One earlier CodeZero session could not associate its work item with the local repository and stopped cleanly; no edits were applied from that session, and migration work resumed locally with Antigravity.

---

## AI Development Contributions (CodeZero vs. Antigravity)

Both CodeZero and Antigravity contributed during the MERN migration. Their roles are documented separately below based strictly on actual development activity; no evidence files or test results are fabricated.

### CodeZero Activities (3 Distinct Activities)

| # | Activity | How CodeZero Helped | Independent Verification Performed | Final Outcome |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Initial backend scaffolding** | Generated the initial baseline files in `server/` (`app.js`, `index.js`, `config/db.js`, `config/env.js`, `middleware/errorHandler.js`, `middleware/notFound.js`, `routes/healthRoutes.js`, initial `tests/health.test.js`, and `package.json`). | Audited file-by-file during Phase 2 against runtime, security, and test requirements. | Preserved the baseline layout and `/api/health` contract as the starting point for Phase 2 hardening. |
| 2 | **Backend lifecycle and configuration review** | Surfaced lifecycle and configuration issues from the initial backend scaffold (coupled app/DB initialization, JSON body limit mismatch, hardcoded JWT secret fallback, missing graceful shutdown, and unsanitized error output). | Verified each issue directly in `server/` before refactoring. | Refactored `app.js`/`index.js`, enforced the `5mb` JSON limit, removed hardcoded JWT fallbacks, added graceful HTTP + MongoDB shutdown, and added error/log redaction (`12` passing foundation tests, now part of the `40`-test suite). |
| 3 | **Final security and workflow integrity review** | Conducted an independent static code review returning **12 findings** (**5 High, 6 Medium, and 1 Low**): public tracking predictability/privacy/rate limiting, staff department authorization, duplicate endorsement integrity, atomic SLA escalation, image upload validation, optional JWT attribution, embedding model/version metadata, missing/partial coordinate handling, multi-document write consistency, complaint status transitions, separate original vs. resolution photos, and frontend session verification/error handling. | Independently verified every finding against the live `server/` and `frontend/` source code before modifying code. | All 12 findings confirmed and resolved across `server/` and `frontend/` with dedicated regression tests in `server/tests/security_integrity.test.js` (the 1 Low-severity item is counted in the original review summary; the migration execution checklist grouped items 6–12 under Priority 2). |

*(The interrupted CodeZero work-item session is documented separately under [Remaining Limitations](#remaining-limitations).)*

### Verification Ownership (Personal vs. Antigravity)

| Verification Type | Performed By | What Was Actually Verified |
| :--- | :--- | :--- |
| **Personal / manual developer checks** | Repository author | Provisioned MongoDB Atlas and Network Access allowlisting, ran the local MERN app (`server` on `:8000`, `frontend` on `:5173`, SLA scheduler), reported the earlier admin login error for root-cause investigation, commissioned the independent CodeZero static review, and retains final manual review before committing/pushing to GitHub. |
| **Automated & workspace verification** | Antigravity | Ran isolated `MongoMemoryServer` backend tests (`40/40` passing), frontend unit tests (`4/4` passing), `oxlint` (`0` errors, `2` pre-existing hook-export warnings), `tsc -b && vite build` (`1.20s`), clean-copy `npm ci` + `npm audit` checks (`0` frontend vulnerabilities; `0` server production / `2` moderate dev-only advisories), recaptured `docs/screenshots/analytics.png` from an isolated seeded database, inspected all 5 screenshots, scanned candidate files for credentials, and ran `git diff --cached --check`. |

### Antigravity vs. CodeZero Responsibility Summary

| Responsibility | CodeZero | Antigravity |
| :--- | :--- | :--- |
| Initial backend scaffolding (`server/` baseline files) | Generated initial scaffold | Audited and preserved baseline structure |
| Backend lifecycle and configuration hardening | Identified lifecycle/config gaps | Refactored startup, `5mb` limit, env validation, graceful shutdown, log redaction |
| Mongoose models, atomic counters, idempotent seeding, JWT/RBAC auth | — | Implemented and tested against isolated `MongoMemoryServer` |
| Core MERN APIs, frontend integration, and login bug fix | — | Implemented APIs, wired React UI, fixed DB-disconnect `503` / `password_hash` guards, switched quick-fill to email-only |
| Final security and workflow integrity review (`5 High, 6 Medium, 1 Low`) | Identified 12 findings | Independently verified, implemented all 12 fixes, added regression tests |
| Final cleanup, docs, screenshot recapture, and Git staging | — | Updated analytics `%`, seed timestamps, `npm audit` lockfile, `README.md`, recaptured `analytics.png`, verified clean `npm ci`, and staged files for review |

## License

CivicResolve is available under the [ISC License](LICENSE). Keep the copyright and permission notices in all copies. Third-party components retain their respective licences.
