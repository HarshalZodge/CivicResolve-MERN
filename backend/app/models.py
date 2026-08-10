import datetime
from sqlalchemy import Column, Integer, String, Text, Float, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from app.db import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, default="citizen", nullable=False) # citizen, staff, admin
    ward = Column(String, nullable=True)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    complaints = relationship("Complaint", back_populates="reporter")
    department = relationship("Department", back_populates="staff_members")

class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False) # Roads & Infrastructure, Waste Management, Water & Sanitation, Electrical & Power, Health & Public Hygiene
    code = Column(String, unique=True, nullable=False) # ROADS, WASTE, WATER, ELEC, HEALTH
    contact_email = Column(String, nullable=False)
    sla_hours_by_category = Column(JSON, nullable=False) # {"pothole": 168, "garbage": 48, ...}

    complaints = relationship("Complaint", back_populates="department")
    staff_members = relationship("User", back_populates="department")

class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    tracking_id = Column(String, unique=True, index=True, nullable=False) # e.g. CR-2026-8942
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    title = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String, nullable=False) # pothole, garbage, water, electricity, sanitation, streetlight, other
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=False)
    ward = Column(String, nullable=False)
    location_lat = Column(Float, nullable=True)
    location_lng = Column(Float, nullable=True)
    location_address = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    status = Column(String, default="new", index=True, nullable=False) # new, assigned, in_progress, resolved, escalated
    priority = Column(String, default="medium", index=True, nullable=False) # low, medium, high, critical
    report_count = Column(Integer, default=1, nullable=False)
    similarity_vector = Column(Text, nullable=True) # JSON-serialized list of floats e.g. "[0.12, -0.04, ...]"
    sla_deadline = Column(DateTime, nullable=False)
    ai_justification = Column(Text, nullable=True)
    photo_analysis = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    reporter = relationship("User", back_populates="complaints")
    department = relationship("Department", back_populates="complaints")
    updates = relationship("ComplaintUpdate", back_populates="complaint", cascade="all, delete-orphan", order_by="ComplaintUpdate.timestamp.asc()")
    primary_duplicates = relationship("DuplicateLink", foreign_keys="DuplicateLink.complaint_id", back_populates="complaint")
    linked_duplicates = relationship("DuplicateLink", foreign_keys="DuplicateLink.linked_complaint_id", back_populates="linked_complaint")

class ComplaintUpdate(Base):
    __tablename__ = "complaint_updates"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id"), nullable=False)
    actor_name = Column(String, nullable=False) # Citizen, System, Staff Name
    actor_role = Column(String, nullable=False) # citizen, staff, system, admin
    old_status = Column(String, nullable=True)
    new_status = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    image_url = Column(String, nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    complaint = relationship("Complaint", back_populates="updates")

class DuplicateLink(Base):
    __tablename__ = "duplicate_links"

    id = Column(Integer, primary_key=True, index=True)
    complaint_id = Column(Integer, ForeignKey("complaints.id"), nullable=False)
    linked_complaint_id = Column(Integer, ForeignKey("complaints.id"), nullable=False)
    similarity_score = Column(Float, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    complaint = relationship("Complaint", foreign_keys=[complaint_id], back_populates="primary_duplicates")
    linked_complaint = relationship("Complaint", foreign_keys=[linked_complaint_id], back_populates="linked_duplicates")
