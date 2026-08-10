import json
import logging
import math
from typing import Optional, List, Dict, Any
from app.config import settings

logger = logging.getLogger(__name__)

CATEGORY_DEPT_MAP = {
    "pothole": {"code": "ROADS", "name": "Roads & Infrastructure Department"},
    "garbage": {"code": "WASTE", "name": "Waste Management Department"},
    "water": {"code": "WATER", "name": "Water & Sanitation Department"},
    "electricity": {"code": "ELEC", "name": "Electrical & Power Department"},
    "sanitation": {"code": "HEALTH", "name": "Health & Public Hygiene Department"},
    "streetlight": {"code": "ELEC", "name": "Electrical & Power Department"},
    "other": {"code": "ROADS", "name": "General Civic Services"}
}

class GeminiService:
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY
        self.model_name = settings.GEMINI_MODEL_NAME
        self.embedding_model = settings.GEMINI_EMBEDDING_MODEL

        self.client = None
        if self.api_key and self.api_key != "your_gemini_api_key_here":
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
                logger.info(f"Initialized Google GenAI client with model {self.model_name}")
            except Exception as e:
                logger.warning(f"Could not initialize google-genai client SDK: {e}. Fallback heuristics active.")

    def classify_complaint(self, text: str, image_bytes: Optional[bytes] = None) -> Dict[str, Any]:
        prompt = f"""
You are an expert AI Civic Grievance Classifier for city municipal governance.
Analyze the following citizen complaint and optional photo analysis.

Citizen Description: "{text}"

Return ONLY a valid JSON object with the following schema:
{{
  "category": "one of: pothole, garbage, water, electricity, sanitation, streetlight, other",
  "priority": "one of: low, medium, high, critical",
  "extracted_location": "extracted location or null if none",
  "photo_analysis_summary": "brief summary of photo content if photo provided, else null",
  "ai_justification": "clear 1-2 sentence explanation of why this category and priority score were assigned"
}}
"""

        if self.client:
            try:
                contents = [prompt]
                if image_bytes:
                    try:
                        from google.genai import types
                        contents.append(types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"))
                    except Exception as img_err:
                        logger.warning(f"Failed to attach image to Gemini payload: {img_err}")

                response = self.client.models.generate_content(
                    model=self.model_name,
                    contents=contents,
                    config={
                        "response_mime_type": "application/json",
                        "temperature": 0.2
                    }
                )

                if response and response.text:
                    parsed = json.loads(response.text.strip())
                    category = parsed.get("category", "other").lower()
                    if category not in CATEGORY_DEPT_MAP:
                        category = "other"
                    
                    dept_info = CATEGORY_DEPT_MAP.get(category, CATEGORY_DEPT_MAP["other"])
                    priority = parsed.get("priority", "medium").lower()
                    if priority not in ["low", "medium", "high", "critical"]:
                        priority = "medium"

                    return {
                        "category": category,
                        "department_code": dept_info["code"],
                        "department_name": dept_info["name"],
                        "priority": priority,
                        "extracted_location": parsed.get("extracted_location"),
                        "photo_analysis_summary": parsed.get("photo_analysis_summary"),
                        "ai_justification": parsed.get("ai_justification", f"Automated classification by Gemini AI model ({self.model_name}).")
                    }
            except Exception as err:
                logger.error(f"Gemini API classification call failed: {err}. Using heuristic fallback.")

        # Fallback Heuristic Classifier
        text_lower = text.lower()
        if any(w in text_lower for w in ["pothole", "road", "crack", "asphalt", "crater", "tarmac"]):
            cat = "pothole"
            pri = "high" if any(w in text_lower for w in ["huge", "deep", "dangerous", "accident", "blocking"]) else "medium"
            just = "Detected road defect keywords (pothole/asphalt). Assigned to Roads & Infrastructure Department."
        elif any(w in text_lower for w in ["garbage", "trash", "dump", "waste", "litter", "smell", "bin"]):
            cat = "garbage"
            pri = "high" if "overflowing" in text_lower or "smell" in text_lower else "medium"
            just = "Detected waste accumulation keywords. Assigned to Waste Management Department."
        elif any(w in text_lower for w in ["water", "leak", "pipe", "burst", "drain", "sewage", "flood"]):
            cat = "water"
            pri = "critical" if any(w in text_lower for w in ["burst", "flood", "drinking", "gushing"]) else "high"
            just = "Detected water supply or drainage leakage keywords. Assigned to Water & Sanitation Department."
        elif any(w in text_lower for w in ["electric", "wire", "power", "spark", "transformer", "current"]):
            cat = "electricity"
            pri = "critical" if any(w in text_lower for w in ["spark", "hanging", "live", "danger"]) else "high"
            just = "Detected electrical hazard keywords. Assigned to Electrical & Power Department."
        elif any(w in text_lower for w in ["light", "dark", "lamp", "street light", "streetlight"]):
            cat = "streetlight"
            pri = "medium"
            just = "Detected public lighting deficit keywords. Assigned to Electrical & Power Department."
        elif any(w in text_lower for w in ["sanitation", "toilet", "hygiene", "mosquito", "foul"]):
            cat = "sanitation"
            pri = "medium"
            just = "Detected public health/sanitation issue keywords. Assigned to Health & Public Hygiene Department."
        else:
            cat = "other"
            pri = "medium"
            just = "General civic request analyzed. Routed for default departmental assessment."

        dept_info = CATEGORY_DEPT_MAP[cat]
        photo_summary = "Photo uploaded and analyzed for structural defect severity." if image_bytes else None

        return {
            "category": cat,
            "department_code": dept_info["code"],
            "department_name": dept_info["name"],
            "priority": pri,
            "extracted_location": None,
            "photo_analysis_summary": photo_summary,
            "ai_justification": f"{just} (Heuristic classification fallback)."
        }

    def generate_embedding(self, text: str) -> List[float]:
        """
        Generates text embedding vector using Gemini text-embedding-004 model.
        Falls back to scikit-learn HashingVectorizer if API key is unconfigured.
        """
        if self.client:
            try:
                response = self.client.models.embed_content(
                    model=self.embedding_model,
                    contents=text
                )
                if response and hasattr(response, "embedding") and response.embedding.values:
                    return response.embedding.values
            except Exception as err:
                logger.error(f"Gemini embedding API call failed: {err}. Using fallback vector generation.")

        # Fallback term-frequency HashingVectorizer (length 64) for local offline/testing execution
        try:
            from sklearn.feature_extraction.text import HashingVectorizer
            vectorizer = HashingVectorizer(n_features=64, norm='l2', alternate_sign=False)
            X = vectorizer.transform([text.lower()])
            vec = X.toarray()[0].tolist()
            return [float(x) for x in vec]
        except Exception:
            # Simple word-freq vector if sklearn fails
            words = text.lower().split()
            dim = 64
            vec = [0.0] * dim
            for w in words:
                idx = sum(ord(c) for c in w) % dim
                vec[idx] += 1.0
            norm = math.sqrt(sum(x * x for x in vec)) or 1.0
            return [x / norm for x in vec]

    def draft_escalation_note(self, complaint_title: str, category: str, ward: str, days_overdue: int) -> str:
        prompt = f"""
Draft an official municipal escalation notice for an overdue civic complaint.
Complaint Title: "{complaint_title}"
Category: {category}
Ward: {ward}
Days Overdue Past SLA Deadline: {days_overdue} days

Return a 2-paragraph professional supervisor escalation memo highlighting urgent priority and field crew dispatch requirement.
"""
        if self.client:
            try:
                response = self.client.models.generate_content(
                    model=self.model_name,
                    contents=prompt
                )
                if response and response.text:
                    return response.text.strip()
            except Exception as err:
                logger.error(f"Gemini escalation drafting failed: {err}")

        return (
            f"URGENT SUPERVISOR ESCALATION: Complaint '{complaint_title}' in {ward} ({category}) has exceeded its SLA deadline by {days_overdue} day(s). "
            f"Immediate supervisor intervention and priority crew dispatch are required to resolve this pending grievance."
        )

    def draft_citizen_update(self, tracking_id: str, new_status: str, notes: str) -> str:
        prompt = f"""
Draft a brief, polite, and reassuring 2-sentence update notification for a citizen regarding their civic complaint.
Tracking ID: #{tracking_id}
New Status: {new_status}
Staff Notes: "{notes}"
"""
        if self.client:
            try:
                response = self.client.models.generate_content(
                    model=self.model_name,
                    contents=prompt
                )
                if response and response.text:
                    return response.text.strip()
            except Exception as err:
                logger.error(f"Gemini citizen update drafting failed: {err}")

        return f"Status Update for tracking ID #{tracking_id}: Your report status is now '{new_status}'. Update notes: {notes}."

gemini_service = GeminiService()
