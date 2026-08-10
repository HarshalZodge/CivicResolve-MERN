import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc
from app.db import get_db
from app.models import User, Complaint, ComplaintUpdate, Department
from app.schemas import ComplaintResponse, StaffUpdateStatusRequest
from app.auth import require_staff_or_admin
from app.services.gemini_service import gemini_service
from app.utils import validate_and_save_upload

router = APIRouter(prefix="/api/staff", tags=["Staff Dashboard"])

@router.get("/complaints", response_model=List[ComplaintResponse])
def get_staff_complaints(
    department_id: Optional[int] = None,
    ward: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    priority_filter: Optional[str] = Query(None, alias="priority"),
    sort_by: Optional[str] = Query("priority", alias="sort_by"), # priority, sla_deadline, created_at
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_admin)
):
    query = db.query(Complaint)

    # If staff (not admin), default filter to staff's assigned department
    if current_user.role == "staff" and current_user.department_id:
        query = query.filter(Complaint.department_id == current_user.department_id)
    elif department_id:
        query = query.filter(Complaint.department_id == department_id)

    if ward and ward != "All Wards":
        query = query.filter(Complaint.ward == ward)

    if status_filter and status_filter != "all":
        query = query.filter(Complaint.status == status_filter)

    if priority_filter and priority_filter != "all":
        query = query.filter(Complaint.priority == priority_filter)

    # Sorting
    if sort_by == "sla_deadline":
        query = query.order_by(asc(Complaint.sla_deadline))
    elif sort_by == "created_at":
        query = query.order_by(desc(Complaint.created_at))
    else: # priority default
        # Custom priority order: critical > high > medium > low
        query = query.order_by(
            desc(Complaint.status == "escalated"),
            desc(Complaint.priority == "critical"),
            desc(Complaint.priority == "high"),
            desc(Complaint.priority == "medium"),
            asc(Complaint.sla_deadline)
        )

    complaints = query.all()
    for c in complaints:
        c.department_name = c.department.name if c.department else None
    return complaints

@router.patch("/complaints/{id}/status", response_model=ComplaintResponse)
def update_complaint_status(
    id: int,
    payload: StaffUpdateStatusRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_staff_or_admin)
):
    complaint = db.query(Complaint).filter(Complaint.id == id).first()
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")

    old_status = complaint.status
    new_status = payload.status.lower()

    valid_statuses = ["new", "assigned", "in_progress", "resolved", "escalated"]
    if new_status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status '{new_status}'. Must be one of {valid_statuses}")

    now = datetime.datetime.utcnow()
    complaint.status = new_status
    complaint.updated_at = now

    if payload.resolution_image_url:
        complaint.image_url = payload.resolution_image_url

    # Draft citizen update message if note is short
    update_note = payload.message
    if not update_note or len(update_note.strip()) < 5:
        update_note = gemini_service.draft_citizen_update(
            tracking_id=complaint.tracking_id,
            new_status=new_status,
            notes=f"Updated by staff member {current_user.name} ({current_user.role.upper()})."
        )

    # Append to timeline audit log
    audit = ComplaintUpdate(
        complaint_id=complaint.id,
        actor_name=f"{current_user.name} ({current_user.role.capitalize()})",
        actor_role=current_user.role,
        old_status=old_status,
        new_status=new_status,
        message=update_note,
        image_url=payload.resolution_image_url,
        timestamp=now
    )
    db.add(audit)
    db.commit()
    db.refresh(complaint)

    complaint.department_name = complaint.department.name if complaint.department else None
    return complaint

@router.post("/upload-resolution-photo")
def upload_resolution_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(require_staff_or_admin)
):
    image_url = validate_and_save_upload(file)
    return {"resolution_image_url": image_url}
