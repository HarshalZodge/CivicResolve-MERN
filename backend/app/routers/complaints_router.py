import json
import random
import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.orm import Session
from app.db import get_db
from app.models import User, Department, Complaint, ComplaintUpdate, DuplicateLink
from app.schemas import (
    ComplaintAnalyzeRequest,
    ComplaintAnalyzeResponse,
    ComplaintSubmitRequest,
    ComplaintResponse
)
from app.auth import get_current_user
from app.services.gemini_service import gemini_service, CATEGORY_DEPT_MAP
from app.services.duplicate_service import find_duplicate_complaint
from app.utils import validate_and_save_upload

router = APIRouter(prefix="/api/complaints", tags=["Complaints"])

@router.post("/upload-photo")
def upload_photo(file: UploadFile = File(...)):
    image_url = validate_and_save_upload(file)
    return {"image_url": image_url}

@router.post("/analyze", response_model=ComplaintAnalyzeResponse)
def analyze_complaint(payload: ComplaintAnalyzeRequest, db: Session = Depends(get_db)):
    # 1. Gemini classification & vision analysis
    classification = gemini_service.classify_complaint(payload.description)
    category = classification["category"]
    dept_code = classification["department_code"]

    department = db.query(Department).filter(Department.code == dept_code).first()
    if not department:
        department = db.query(Department).first()

    dept_id = department.id if department else 1
    dept_name = department.name if department else "Roads & Infrastructure Department"

    # 2. Duplicate detection check
    dup_complaint, score, vector = find_duplicate_complaint(
        db=db,
        category=category,
        text=payload.description,
        lat=payload.location_lat,
        lng=payload.location_lng,
        max_distance_meters=500.0,
        similarity_threshold=0.80
    )

    is_duplicate = dup_complaint is not None

    return ComplaintAnalyzeResponse(
        predicted_category=category,
        predicted_department_id=dept_id,
        predicted_department_name=dept_name,
        predicted_priority=classification["priority"],
        extracted_location=classification["extracted_location"] or payload.location_address,
        photo_analysis_summary=classification["photo_analysis_summary"],
        ai_justification=classification["ai_justification"],
        is_duplicate=is_duplicate,
        existing_complaint_id=dup_complaint.id if dup_complaint else None,
        existing_tracking_id=dup_complaint.tracking_id if dup_complaint else None,
        similarity_score=round(score, 2) if is_duplicate else None
    )

@router.post("/submit", response_model=ComplaintResponse)
def submit_complaint(
    payload: ComplaintSubmitRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user)
):
    now = datetime.datetime.utcnow()

    # 1. If linking as duplicate / co-reporter
    if payload.link_as_duplicate_id:
        primary = db.query(Complaint).filter(Complaint.id == payload.link_as_duplicate_id).first()
        if primary:
            primary.report_count += 1
            primary.updated_at = now

            # Priority auto-escalation check if report count grows high
            if primary.report_count >= 5 and primary.priority in ["low", "medium"]:
                primary.priority = "high"
            elif primary.report_count >= 10:
                primary.priority = "critical"

            dup_link = DuplicateLink(
                complaint_id=primary.id,
                linked_complaint_id=primary.id,
                similarity_score=0.90,
                created_at=now
            )
            db.add(dup_link)

            actor_name = current_user.name if current_user else "Citizen (Co-Reporter)"
            update = ComplaintUpdate(
                complaint_id=primary.id,
                actor_name=actor_name,
                actor_role="citizen",
                old_status=primary.status,
                new_status=primary.status,
                message=f"Co-reporter added! Additional citizen report: '{payload.description}'. Report count increased to {primary.report_count}.",
                timestamp=now
            )
            db.add(update)
            db.commit()
            db.refresh(primary)

            primary.department_name = primary.department.name if primary.department else None
            return primary

    # 2. Creating a new complaint
    department = db.query(Department).filter(Department.id == payload.department_id).first()
    if not department:
        department = db.query(Department).first()
        dept_id = department.id if department else 1
    else:
        dept_id = department.id

    # SLA calculation
    sla_hours = 48
    if department and department.sla_hours_by_category:
        sla_hours = department.sla_hours_by_category.get(payload.category, 48)

    sla_deadline = now + datetime.timedelta(hours=sla_hours)

    # Generate tracking ID e.g. CR-2026-8942
    rand_num = random.randint(1000, 9999)
    tracking_id = f"CR-2026-{rand_num}"
    while db.query(Complaint).filter(Complaint.tracking_id == tracking_id).first():
        rand_num = random.randint(1000, 9999)
        tracking_id = f"CR-2026-{rand_num}"

    # Generate text embedding vector and serialize as JSON
    text_vector = gemini_service.generate_embedding(payload.description)
    serialized_vector = json.dumps(text_vector)

    title = f"{payload.category.capitalize()} report in {payload.ward}"
    if len(payload.description) > 60:
        title = payload.description[:57] + "..."

    complaint = Complaint(
        tracking_id=tracking_id,
        user_id=current_user.id if current_user else (payload.user_id or None),
        title=title,
        description=payload.description,
        category=payload.category,
        department_id=dept_id,
        ward=payload.ward,
        location_lat=payload.location_lat,
        location_lng=payload.location_lng,
        location_address=payload.location_address,
        image_url=payload.image_url,
        status="new",
        priority=payload.priority,
        report_count=1,
        similarity_vector=serialized_vector,
        sla_deadline=sla_deadline,
        ai_justification=payload.ai_justification,
        photo_analysis=payload.photo_analysis,
        created_at=now,
        updated_at=now
    )
    db.add(complaint)
    db.commit()
    db.refresh(complaint)

    # Add initial audit trail timeline entry
    actor_name = current_user.name if current_user else "Citizen"
    initial_update = ComplaintUpdate(
        complaint_id=complaint.id,
        actor_name=actor_name,
        actor_role="citizen",
        old_status=None,
        new_status="new",
        message=f"Complaint lodged successfully and assigned to {department.name if department else 'Department'}. SLA deadline set for {sla_deadline.strftime('%b %d, %Y %H:%M')}.",
        timestamp=now
    )
    db.add(initial_update)
    db.commit()
    db.refresh(complaint)

    complaint.department_name = department.name if department else None
    return complaint

@router.get("/track/{tracking_id}", response_model=ComplaintResponse)
def track_complaint(tracking_id: str, db: Session = Depends(get_db)):
    complaint = db.query(Complaint).filter(Complaint.tracking_id == tracking_id.upper().strip()).first()
    if not complaint:
        raise HTTPException(status_code=404, detail=f"Complaint with tracking ID '{tracking_id}' not found.")
    
    complaint.department_name = complaint.department.name if complaint.department else None
    return complaint
