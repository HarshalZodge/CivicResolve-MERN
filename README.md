# CivicResolve

Report a neighbourhood issue, follow its progress, and see when a department misses its deadline.

CivicResolve is a local demo for residents, municipal staff and developers. Try reporting a broken streetlight, then use the tracking ID to follow the ticket. Staff can review assignments and update the timeline.

**Use fictional data only.** Startup creates demo accounts with shared passwords. Keep the app on localhost. See [security notes](SECURITY.md).

## How a complaint moves through the system

```mermaid
flowchart TD
  A[Resident report] --> B[FastAPI]
  B --> C{Classification}
  C --> D[Gemini with optional photo]
  C --> E[Text rules as fallback]
  D --> F[Check for nearby duplicates]
  E --> F
  F --> G[(SQLite complaint records)]
  G --> H[Staff dashboard]
  G --> I[Resident tracking timeline]
  J[Five-minute deadline check] --> K[Escalate overdue open tickets]
  K --> G
```

The fallback uses English keywords and cannot inspect photos. Review suggested priorities and department assignments manually. The scheduled task records escalations in the audit timeline.

## Local Docker demo

From the repository root with Docker running, build the React 19 interface and serve it through FastAPI.

```sh
docker build -t civicresolve .
docker run --rm -p 127.0.0.1:8000:8000 civicresolve
```

Open [the app](http://localhost:8000). Stopping this disposable container removes its database and uploads.

## Development setup

Use Python 3.12 and Node.js 24. Run these commands from a fresh clone in two terminals.

### API

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python -m uvicorn app.main:app --reload --port 8000
```

In Windows PowerShell use `.\.venv\Scripts\Activate.ps1` for activation. Check [API health](http://localhost:8000/api/health) for `"status": "online"` and explore [Swagger](http://localhost:8000/docs).

Leave `GEMINI_API_KEY` unset for local rules. To enable Gemini, set it in an untracked `backend/.env`. You can also set `GEMINI_MODEL_NAME` and `GEMINI_EMBEDDING_MODEL` there. With a key configured, report content and photos may be sent to Google.

### Web interface

```sh
cd frontend
npm ci
npm run dev
```

The browser defaults to a same-origin API. For separate development servers, create **frontend/.env.local** with this line before starting Vite.

```dotenv
VITE_API_BASE_URL=http://localhost:8000/api
```

Open [the development interface](http://localhost:5173). Restart Vite after changing its environment.

## Seed Accounts for Testing

The system automatically populates sample complaints, departments, and test users:

| Role | Email | Password | Department |
| :--- | :--- | :--- | :--- |
| **City Admin** | `admin@civicresolve.gov` | `password123` | All Departments |
| **Roads Staff** | `staff@civicresolve.gov` | `password123` | Roads & Infrastructure |
| **Waste Staff** | `waste.staff@civicresolve.gov` | `password123` | Waste Management |
| **Citizen** | `citizen@civicresolve.gov` | `password123` | Citizen |


## Contributing

See [the contributor guide](CONTRIBUTING.md) for checks and a first test case. Please use [private reporting](SECURITY.md) for sensitive findings.
