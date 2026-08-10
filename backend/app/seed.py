import json
import datetime
import random
from sqlalchemy.orm import Session
from app.models import User, Department, Complaint, ComplaintUpdate
from app.auth import hash_password
from app.services.gemini_service import gemini_service

def seed_initial_data(db: Session):
    # Check if already seeded
    if db.query(Department).first():
        return

    print("Seeding initial CivicResolve database...")

    # 1. Create Departments
    departments_data = [
        {
            "name": "Roads & Infrastructure Department",
            "code": "ROADS",
            "contact_email": "roads@civicresolve.gov",
            "sla": {"pothole": 168, "other": 120} # 7 days / 5 days
        },
        {
            "name": "Waste Management Department",
            "code": "WASTE",
            "contact_email": "waste@civicresolve.gov",
            "sla": {"garbage": 48, "other": 72} # 2 days / 3 days
        },
        {
            "name": "Water & Sanitation Department",
            "code": "WATER",
            "contact_email": "water@civicresolve.gov",
            "sla": {"water": 24, "sanitation": 48, "other": 72} # 1 day / 2 days
        },
        {
            "name": "Electrical & Power Department",
            "code": "ELEC",
            "contact_email": "elec@civicresolve.gov",
            "sla": {"electricity": 24, "streetlight": 72, "other": 72} # 1 day / 3 days
        },
        {
            "name": "Health & Public Hygiene Department",
            "code": "HEALTH",
            "contact_email": "health@civicresolve.gov",
            "sla": {"sanitation": 48, "other": 72} # 2 days
        }
    ]

    dept_map = {}
    for d in departments_data:
        dept = Department(
            name=d["name"],
            code=d["code"],
            contact_email=d["contact_email"],
            sla_hours_by_category=d["sla"]
        )
        db.add(dept)
        db.commit()
        db.refresh(dept)
        dept_map[d["code"]] = dept

    # 2. Create Default Users
    users_data = [
        {
            "email": "admin@civicresolve.gov",
            "name": "Chief Administrator",
            "role": "admin",
            "ward": "City Headquarters",
            "dept_id": None
        },
        {
            "email": "staff@civicresolve.gov",
            "name": "Officer Marcus Vance",
            "role": "staff",
            "ward": "Ward 1 (Central)",
            "dept_id": dept_map["ROADS"].id
        },
        {
            "email": "waste.staff@civicresolve.gov",
            "name": "Supervisor Elena Rostova",
            "role": "staff",
            "ward": "Ward 2 (North)",
            "dept_id": dept_map["WASTE"].id
        },
        {
            "email": "citizen@civicresolve.gov",
            "name": "Jane Citizen",
            "role": "citizen",
            "ward": "Ward 1 (Central)",
            "dept_id": None
        }
    ]

    user_map = {}
    for u in users_data:
        user = User(
            email=u["email"],
            name=u["name"],
            password_hash=hash_password("password123"),
            role=u["role"],
            ward=u["ward"],
            department_id=u["dept_id"]
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_map[u["email"]] = user

    # 3. Create Sample Complaints across categories, wards, and statuses
    now = datetime.datetime.utcnow()

    sample_complaints = [
        {
            "tracking_id": "CR-2026-1001",
            "title": "Severe Pothole blocking traffic on Main Street",
            "desc": "A huge, 8-inch deep pothole near the central metro station entrance is damaging vehicle tires and forcing cars to swerve into oncoming traffic.",
            "cat": "pothole",
            "dept_code": "ROADS",
            "ward": "Ward 1 (Central)",
            "lat": 37.7749, "lng": -122.4194,
            "address": "742 Main Street near Metro Gate 3",
            "status": "in_progress",
            "priority": "high",
            "report_count": 3,
            "days_ago": 3, "sla_hours": 168
        },
        {
            "tracking_id": "CR-2026-1002",
            "title": "Overflowing Commercial Trash Bins on 4th Avenue",
            "desc": "Garbage has not been collected for 4 days. Waste is spilling onto the sidewalk causing a severe foul odor and attracting stray animals.",
            "cat": "garbage",
            "dept_code": "WASTE",
            "ward": "Ward 2 (North)",
            "lat": 37.7833, "lng": -122.4167,
            "address": "402 4th Ave Commercial Strip",
            "status": "escalated",
            "priority": "critical",
            "report_count": 6,
            "days_ago": 5, "sla_hours": 48 # ARTIFICIALLY OVERDUE for testing!
        },
        {
            "tracking_id": "CR-2026-1003",
            "title": "Clean Water Pipeline Leak on Oak Street",
            "desc": "Clean drinking water leaking continuously from an underground main pipe pipe connection. Water flooding neighbor driveways.",
            "cat": "water",
            "dept_code": "WATER",
            "ward": "Ward 3 (East)",
            "lat": 37.7695, "lng": -122.4467,
            "address": "128 Oak Street",
            "status": "assigned",
            "priority": "high",
            "report_count": 2,
            "days_ago": 1, "sla_hours": 24
        },
        {
            "tracking_id": "CR-2026-1004",
            "title": "Hanging Exposed Wire on Power Pole",
            "desc": "Loose electrical wire hanging dangerously low near the elementary school walkway. Risk of electrical shock to pedestrians.",
            "cat": "electricity",
            "dept_code": "ELEC",
            "ward": "Ward 4 (South)",
            "lat": 37.7510, "lng": -122.4180,
            "address": "880 South School Road",
            "status": "in_progress",
            "priority": "critical",
            "report_count": 4,
            "days_ago": 1, "sla_hours": 24
        },
        {
            "tracking_id": "CR-2026-1005",
            "title": "Streetlight Blackout in Park Alleyway",
            "desc": "Three consecutive streetlights are out along the public pedestrian park path. The alley is completely dark at night.",
            "cat": "streetlight",
            "dept_code": "ELEC",
            "ward": "Ward 1 (Central)",
            "lat": 37.7760, "lng": -122.4220,
            "address": "Lincoln Park Alley Pathway",
            "status": "resolved",
            "priority": "medium",
            "report_count": 1,
            "days_ago": 4, "sla_hours": 72
        },
        {
            "tracking_id": "CR-2026-1006",
            "title": "Unsanitary Sewage Backup in Residential Drain",
            "desc": "Open public storm drain clogged with debris causing sewage backup and stagnant water pools.",
            "cat": "sanitation",
            "dept_code": "HEALTH",
            "ward": "Ward 5 (West)",
            "lat": 37.7600, "lng": -122.4350,
            "address": "310 Sunset Boulevard Drain #4",
            "status": "new",
            "priority": "high",
            "report_count": 1,
            "days_ago": 0, "sla_hours": 48
        },
        {
            "tracking_id": "CR-2026-1007",
            "title": "Cracked Sidewalk Concrete Hazard",
            "desc": "Raised tree root has cracked concrete slab by 4 inches. Elderly citizen tripped yesterday.",
            "cat": "pothole",
            "dept_code": "ROADS",
            "ward": "Ward 2 (North)",
            "lat": 37.7890, "lng": -122.4080,
            "address": "520 Pine Street",
            "status": "assigned",
            "priority": "medium",
            "report_count": 1,
            "days_ago": 2, "sla_hours": 168
        },
        {
            "tracking_id": "CR-2026-1008",
            "title": "Uncollected Illegal Dump Site",
            "desc": "Old mattresses, construction drywall debris dumped illegally in vacant lot behind shopping center.",
            "cat": "garbage",
            "dept_code": "WASTE",
            "ward": "Ward 3 (East)",
            "lat": 37.7650, "lng": -122.4000,
            "address": "Behind 104 East Mall",
            "status": "resolved",
            "priority": "medium",
            "report_count": 2,
            "days_ago": 6, "sla_hours": 48
        }
    ]

    for item in sample_complaints:
        created = now - datetime.timedelta(days=item["days_ago"])
        sla_deadline = created + datetime.timedelta(hours=item["sla_hours"])
        vec = gemini_service.generate_embedding(item["desc"])

        dept = dept_map[item["dept_code"]]
        c = Complaint(
            tracking_id=item["tracking_id"],
            user_id=user_map["citizen@civicresolve.gov"].id,
            title=item["title"],
            description=item["desc"],
            category=item["cat"],
            department_id=dept.id,
            ward=item["ward"],
            location_lat=item["lat"],
            location_lng=item["lng"],
            location_address=item["address"],
            image_url=None,
            status=item["status"],
            priority=item["priority"],
            report_count=item["report_count"],
            similarity_vector=json.dumps(vec),
            sla_deadline=sla_deadline,
            ai_justification=f"Categorized as {item['cat'].upper()} and routed to {dept.name} by Gemini AI reasoning.",
            photo_analysis=None,
            created_at=created,
            updated_at=now if item["status"] in ["resolved", "escalated"] else created
        )
        db.add(c)
        db.commit()
        db.refresh(c)

        # Audit update history
        up1 = ComplaintUpdate(
            complaint_id=c.id,
            actor_name="Jane Citizen",
            actor_role="citizen",
            old_status=None,
            new_status="new",
            message=f"Complaint lodged via CivicResolve portal and auto-routed to {dept.name}.",
            timestamp=created
        )
        db.add(up1)

        if item["status"] in ["assigned", "in_progress", "resolved", "escalated"]:
            up2 = ComplaintUpdate(
                complaint_id=c.id,
                actor_name="Officer Marcus Vance (Staff)",
                actor_role="staff",
                old_status="new",
                new_status="assigned",
                message="Complaint acknowledged and assigned to field response unit.",
                timestamp=created + datetime.timedelta(hours=4)
            )
            db.add(up2)

        if item["status"] in ["in_progress", "resolved", "escalated"]:
            up3 = ComplaintUpdate(
                complaint_id=c.id,
                actor_name="Field Crew Alpha",
                actor_role="staff",
                old_status="assigned",
                new_status="in_progress",
                message="Maintenance crew dispatched to location. Work underway.",
                timestamp=created + datetime.timedelta(hours=12)
            )
            db.add(up3)

        if item["status"] == "resolved":
            up4 = ComplaintUpdate(
                complaint_id=c.id,
                actor_name="Supervisor Elena Rostova",
                actor_role="staff",
                old_status="in_progress",
                new_status="resolved",
                message="Resolution complete. Site inspected, cleaned, and verified by supervisor.",
                timestamp=created + datetime.timedelta(hours=24)
            )
            db.add(up4)

        if item["status"] == "escalated":
            esc_memo = gemini_service.draft_escalation_note(c.title, c.category, c.ward, 3)
            up5 = ComplaintUpdate(
                complaint_id=c.id,
                actor_name="SLA Escalation Engine",
                actor_role="system",
                old_status="in_progress",
                new_status="escalated",
                message=f"[AUTOMATED ESCALATION]: SLA Deadline breached by 3 days. {esc_memo}",
                timestamp=sla_deadline + datetime.timedelta(hours=1)
            )
            db.add(up5)

        db.commit()

    print("CivicResolve seed data populated successfully!")
