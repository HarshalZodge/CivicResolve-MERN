from pydantic import BaseModel, EmailStr
from typing import Optional, List, Dict, Any
from datetime import datetime

# Auth Schemas
class UserRegister(BaseModel):
    email: EmailStr
    name: str
    password: str
    role: Optional[str] = "citizen" # citizen, staff, admin
    ward: Optional[str] = "Ward 1"
    department_id: Optional[int] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: int
    email: str
    name: str
    role: str
    ward: Optional[str]
    department_id: Optional[int]
    created_at: datetime

    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

# Department Schema
class DepartmentResponse(BaseModel):
    id: int
    name: str
    code: str
    contact_email: str
    sla_hours_by_category: Dict[str, int]

    class Config:
        from_attributes = True

# Complaint Analysis (Gemini classification & duplicate check result)
class ComplaintAnalyzeRequest(BaseModel):
    description: str
    ward: Optional[str] = "Ward 1 (Central)"
    location_lat: Optional[float] = None
    location_lng: Optional[float] = None
    location_address: Optional[str] = None
    image_url: Optional[str] = None

class ComplaintAnalyzeResponse(BaseModel):
    predicted_category: str
    predicted_department_id: int
    predicted_department_name: str
    predicted_priority: str # low, medium, high, critical
    extracted_location: Optional[str]
    photo_analysis_summary: Optional[str]
    ai_justification: str
    is_duplicate: bool = False
    existing_complaint_id: Optional[int] = None
    existing_tracking_id: Optional[str] = None
    similarity_score: Optional[float] = None

# Complaint Submit Request
class ComplaintSubmitRequest(BaseModel):
    description: str
    category: str
    department_id: int
    priority: str
    ward: str
    location_lat: Optional[float] = None
    location_lng: Optional[float] = None
    location_address: Optional[str] = None
    image_url: Optional[str] = None
    ai_justification: Optional[str] = None
    photo_analysis: Optional[str] = None
    user_id: Optional[int] = None
    # Duplicate override linkage
    link_as_duplicate_id: Optional[int] = None

# Audit Log Update Schema
class ComplaintUpdateResponse(BaseModel):
    id: int
    actor_name: str
    actor_role: str
    old_status: Optional[str]
    new_status: str
    message: str
    image_url: Optional[str]
    timestamp: datetime

    class Config:
        from_attributes = True

# Complaint Detail Schema
class ComplaintResponse(BaseModel):
    id: int
    tracking_id: str
    user_id: Optional[int]
    title: str
    description: str
    category: str
    department_id: int
    department_name: Optional[str] = None
    ward: str
    location_lat: Optional[float]
    location_lng: Optional[float]
    location_address: Optional[str]
    image_url: Optional[str]
    status: str
    priority: str
    report_count: int
    sla_deadline: datetime
    ai_justification: Optional[str]
    photo_analysis: Optional[str]
    created_at: datetime
    updated_at: datetime
    updates: List[ComplaintUpdateResponse] = []

    class Config:
        from_attributes = True

# Status Update Request for Staff
class StaffUpdateStatusRequest(BaseModel):
    status: str # assigned, in_progress, resolved, escalated
    message: str
    resolution_image_url: Optional[str] = None

# Analytics Summary Schema
class AnalyticsSummary(BaseModel):
    total_complaints: int
    resolved_count: int
    in_progress_count: int
    escalated_count: int
    new_count: int
    sla_breach_rate: float # percentage e.g. 12.5
    avg_resolution_hours: float
    by_category: Dict[str, int]
    by_ward: Dict[str, int]
    by_department: Dict[str, int]
    by_status: Dict[str, int]
