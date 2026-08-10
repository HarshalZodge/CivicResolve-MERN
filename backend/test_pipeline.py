import sys
import os
import asyncio
import httpx

sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.main import app
from app.db import engine, Base, SessionLocal
from app.seed import seed_initial_data
from app.services.sla_service import check_and_escalate_overdue_complaints

async def main():
    print("==================================================")
    print("  RUNNING CIVICRESOLVE PHASE 1 VERIFICATION TESTS ")
    print("==================================================")

    # Ensure DB tables & seed data are initialized
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Health check
        res = await client.get("/api/health")
        assert res.status_code == 200, f"Health check failed: {res.text}"
        print("[PASS] 1. Healthcheck endpoint verified:", res.json())

        # 2. Auth login (using seeded staff account)
        res = await client.post("/api/auth/login", json={"email": "staff@civicresolve.gov", "password": "password123"})
        assert res.status_code == 200, f"Login failed: {res.text}"
        token_data = res.json()
        token = token_data["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        print("[PASS] 2. Staff auth login succeeded. User:", token_data["user"]["name"])

        # 3. Gemini AI Classification Analysis
        sample_text = "Huge dangerous pothole on Main Street near Metro station blocking bus traffic."
        res = await client.post("/api/complaints/analyze", json={
            "description": sample_text,
            "ward": "Ward 1 (Central)",
            "location_lat": 37.7749,
            "location_lng": -122.4194,
            "location_address": "Main St & 5th Ave"
        })
        assert res.status_code == 200, f"Analyze failed: {res.text}"
        analysis = res.json()
        assert analysis["predicted_category"] == "pothole"
        print("[PASS] 3. Gemini AI Classification verified:")
        print("       Category:", analysis["predicted_category"])
        print("       Priority:", analysis["predicted_priority"])
        print("       Department:", analysis["predicted_department_name"])
        print("       Justification:", analysis["ai_justification"])

        # 4. Submit Complaint
        res = await client.post("/api/complaints/submit", json={
            "description": sample_text,
            "category": analysis["predicted_category"],
            "department_id": analysis["predicted_department_id"],
            "priority": analysis["predicted_priority"],
            "ward": "Ward 1 (Central)",
            "location_lat": 37.7749,
            "location_lng": -122.4194,
            "location_address": "Main St & 5th Ave",
            "ai_justification": analysis["ai_justification"]
        })
        assert res.status_code == 200, f"Submit failed: {res.text}"
        complaint = res.json()
        tracking_id = complaint["tracking_id"]
        complaint_id = complaint["id"]
        print(f"[PASS] 4. Complaint submission succeeded. Tracking ID: #{tracking_id}")

        # 5. Duplicate Detection Test
        res_dup = await client.post("/api/complaints/analyze", json={
            "description": "Deep dangerous pothole on Main Street near Metro station blocking traffic",
            "ward": "Ward 1 (Central)",
            "location_lat": 37.7749,
            "location_lng": -122.4194,
            "location_address": "Main St & 5th Ave"
        })
        dup_analysis = res_dup.json()
        assert dup_analysis["is_duplicate"] == True, f"Duplicate detection failed: {dup_analysis}"
        print(f"[PASS] 5. Duplicate detection successfully identified matching complaint #{dup_analysis['existing_tracking_id']} (similarity score: {dup_analysis['similarity_score']})")

        # Co-reporter merge submission
        res_co = await client.post("/api/complaints/submit", json={
            "description": "Deep dangerous pothole on Main Street near Metro station blocking traffic",
            "category": "pothole",
            "department_id": analysis["predicted_department_id"],
            "priority": "high",
            "ward": "Ward 1 (Central)",
            "link_as_duplicate_id": dup_analysis["existing_complaint_id"]
        })
        assert res_co.status_code == 200
        merged_comp = res_co.json()
        assert merged_comp["report_count"] >= 2
        print(f"[PASS] 6. Co-reporter merge succeeded. Updated report count: {merged_comp['report_count']}")

        # 6. Public Tracking Endpoint
        res_track = await client.get(f"/api/complaints/track/{tracking_id}")
        assert res_track.status_code == 200
        track_data = res_track.json()
        assert len(track_data["updates"]) >= 1
        print(f"[PASS] 7. Public tracking endpoint verified. Current Status: '{track_data['status']}', Audit timeline entries: {len(track_data['updates'])}")

        # 7. Staff Dashboard & Status Update
        res_staff_list = await client.get("/api/staff/complaints", headers=headers)
        assert res_staff_list.status_code == 200
        complaints_list = res_staff_list.json()
        print(f"[PASS] 8. Staff dashboard query retrieved {len(complaints_list)} complaints")

        res_update = await client.patch(
            f"/api/staff/complaints/{complaint_id}/status",
            headers=headers,
            json={"status": "in_progress", "message": "Road maintenance crew dispatched with asphalt patch truck."}
        )
        assert res_update.status_code == 200
        updated_complaint = res_update.json()
        assert updated_complaint["status"] == "in_progress"
        print(f"[PASS] 9. Staff status update (new -> in_progress) written to database and timeline.")

        # 8. SLA Escalation Engine Execution
        check_and_escalate_overdue_complaints()
        print("[PASS] 10. SLA Escalation engine executed successfully.")

        # 9. Analytics Summary
        res_analytics = await client.get("/api/analytics/summary")
        assert res_analytics.status_code == 200
        analytics = res_analytics.json()
        print("[PASS] 11. Analytics dashboard metrics verified:")
        print("        Total Complaints:", analytics["total_complaints"])
        print("        SLA Breach Rate:", f"{analytics['sla_breach_rate']}%")
        print("        Escalated Count:", analytics["escalated_count"])
        print("        Category Distribution:", analytics["by_category"])

    print("\n==================================================")
    print("  ALL PHASE 1 BACKEND VERIFICATION TESTS PASSED!  ")
    print("==================================================")

if __name__ == "__main__":
    asyncio.run(main())
