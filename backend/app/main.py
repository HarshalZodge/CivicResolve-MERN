import os
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.config import settings
from app.db import engine, Base, SessionLocal
from app.routers import auth_router, complaints_router, staff_router, analytics_router
from app.services.sla_service import check_and_escalate_overdue_complaints
from app.seed import seed_initial_data

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup actions
    logger.info("Initializing database tables...")
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

    # Start SLA Monitoring Background Scheduler (runs every 5 minutes)
    scheduler.add_job(
        check_and_escalate_overdue_complaints,
        trigger="interval",
        minutes=5,
        id="sla_escalation_job",
        replace_existing=True
    )
    scheduler.start()
    logger.info("APScheduler started: SLA monitoring job running on 5-minute interval.")

    yield

    # Shutdown actions
    if scheduler.running:
        scheduler.shutdown()
        logger.info("APScheduler shutdown successfully.")

app = FastAPI(
    title="CivicResolve API",
    description="AI-Powered Civic Grievance Redressal Backend System",
    version="1.0.0",
    lifespan=lifespan
)

# CORS Setup
origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "*"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Static File Uploads
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Include Routers
app.include_router(auth_router.router)
app.include_router(complaints_router.router)
app.include_router(staff_router.router)
app.include_router(analytics_router.router)

@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "service": "CivicResolve API Engine",
        "model": settings.GEMINI_MODEL_NAME,
        "embedding_model": settings.GEMINI_EMBEDDING_MODEL
    }

# Serve Production Frontend SPA dist if present
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../frontend/dist"))
if os.path.exists(frontend_dist):
    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api") or full_path.startswith("uploads"):
            return None
        file_path = os.path.join(frontend_dist, full_path)
        if os.path.exists(file_path) and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(frontend_dist, "index.html"))
