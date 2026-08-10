import datetime
import logging
from sqlalchemy.orm import Session
from app.db import SessionLocal
from app.models import Complaint, ComplaintUpdate
from app.services.gemini_service import gemini_service

logger = logging.getLogger(__name__)

def check_and_escalate_overdue_complaints():
    """
    Scans for unresolved complaints past SLA deadline, flags as escalated,
    generates a Gemini escalation note, and writes audit records.
    Runs periodically inside APScheduler.
    """
    db: Session = SessionLocal()
    try:
        now = datetime.datetime.utcnow()
        overdue_complaints = db.query(Complaint).filter(
            Complaint.status.in_(["new", "assigned", "in_progress"]),
            Complaint.sla_deadline < now
        ).all()

        if not overdue_complaints:
            return

        logger.info(f"SLA Escalation Engine: Found {len(overdue_complaints)} overdue complaints. Escalating...")

        for complaint in overdue_complaints:
            old_status = complaint.status
            complaint.status = "escalated"

            days_overdue = max(1, (now - complaint.sla_deadline).days)
            
            # Generate Gemini escalation memo
            escalation_memo = gemini_service.draft_escalation_note(
                complaint_title=complaint.title,
                category=complaint.category,
                ward=complaint.ward,
                days_overdue=days_overdue
            )

            # Record audit timeline entry
            update = ComplaintUpdate(
                complaint_id=complaint.id,
                actor_name="SLA Escalation Engine",
                actor_role="system",
                old_status=old_status,
                new_status="escalated",
                message=f"[AUTOMATED ESCALATION]: SLA Deadline breached by {days_overdue} day(s). {escalation_memo}",
                timestamp=now
            )
            db.add(update)

        db.commit()
        logger.info(f"Successfully escalated {len(overdue_complaints)} overdue complaints.")

    except Exception as e:
        logger.error(f"Error in SLA escalation job: {e}")
        db.rollback()
    finally:
        db.close()
