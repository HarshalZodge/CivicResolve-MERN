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
        self.model_name = settings.GEMINI_MODEL_NAME.replace("models/", "")
        self.embedding_model = settings.GEMINI_EMBEDDING_MODEL.replace("models/", "")

        self.client = None
        if self.api_key and self.api_key != "your_gemini_api_key_here":
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
                logger.info(f"Initialized Google GenAI client with model {self.model_name}")
            except Exception as e:
                logger.warning(f"Could not initialize google-genai client SDK: {e}. Fallback heuristics active.")

    def _call_generate(self, contents: list, response_mime_type: str = "application/json") -> Optional[str]:
        if not self.client:
            return None

        # Candidate models to try in order of preference
        models_to_try = [self.model_name, "gemini-1.5-flash", "gemini-2.0-flash-exp", "gemini-1.5-pro"]
        # Deduplicate while preserving order
        seen = set()
        models = [m for m in models_to_try if not (m in seen or seen.add(m))]

        for m in models:
            try:
                config = {"temperature": 0.2}
                if response_mime_type:
                    config["response_mime_type"] = response_mime_type

                response = self.client.models.generate_content(
                    model=m,
                    contents=contents,
                    config=config
                )
                if response and response.text:
                    return response.text.strip()
            except Exception as err:
                logger.warning(f"Gemini generate content failed with model '{m}': {err}")
                continue

        return None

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

        contents = [prompt]
        if image_bytes and self.client:
            try:
                from google.genai import types
                contents.append(types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"))
            except Exception as img_err:
                logger.warning(f"Failed to attach image to Gemini payload: {img_err}")

        res_text = self._call_generate(contents, response_mime_type="application/json")
        if res_text:
            try:
                parsed = json.loads(res_text)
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
                    "ai_justification": parsed.get("ai_justification", "Automated classification by Gemini AI model.")
                }
            except Exception as parse_err:
                logger.warning(f"Failed to parse Gemini JSON output: {parse_err}")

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
        photo_summary = "Photo analysis unavailable. Classification used the report text only." if image_bytes else None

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
        if self.client:
            models_to_try = [self.embedding_model, "text-embedding-004", "embedding-001"]
            for m in models_to_try:
                try:
                    response = self.client.models.embed_content(
                        model=m,
                        contents=text
                    )
                    if response and hasattr(response, "embedding") and response.embedding.values:
                        return response.embedding.values
                except Exception as err:
                    logger.warning(f"Gemini embedding failed with model '{m}': {err}")
                    continue

        # Fallback term-frequency HashingVectorizer (length 64)
        try:
            from sklearn.feature_extraction.text import HashingVectorizer
            vectorizer = HashingVectorizer(n_features=64, norm='l2', alternate_sign=False)
            X = vectorizer.transform([text.lower()])
            vec = X.toarray()[0].tolist()
            return [float(x) for x in vec]
        except Exception:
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
        res_text = self._call_generate([prompt], response_mime_type="")
        if res_text:
            return res_text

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
        res_text = self._call_generate([prompt], response_mime_type="")
        if res_text:
            return res_text

        return f"Status Update for tracking ID #{tracking_id}: Your report status is now '{new_status}'. Update notes: {notes}."

gemini_service = GeminiService()
