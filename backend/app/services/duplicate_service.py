import json
import math
from typing import Optional, List, Tuple, Dict, Any
from sqlalchemy.orm import Session
from app.models import Complaint
from app.services.gemini_service import gemini_service

def cosine_similarity(v1: List[float], v2: List[float]) -> float:
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))
    if norm1 == 0 or norm2 == 0:
        return 0.0
    return dot / (norm1 * norm2)

def calculate_distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Haversine distance in meters."""
    R = 6371000.0 # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lng2 - lng1)

    a = math.sin(delta_phi / 2.0)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0)**2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c

def find_duplicate_complaint(
    db: Session,
    category: str,
    text: str,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    max_distance_meters: float = 500.0,
    similarity_threshold: float = 0.80
) -> Tuple[Optional[Complaint], float, List[float]]:
    """
    Generates embedding for text, searches open complaints of same category,
    and checks location distance and vector similarity.
    Returns (matching_complaint, similarity_score, new_text_vector).
    """
    new_vector = gemini_service.generate_embedding(text)

    # Query existing active complaints (status != resolved)
    query = db.query(Complaint).filter(
        Complaint.status.in_(["new", "assigned", "in_progress", "escalated"])
    )
    
    if category:
        query = query.filter(Complaint.category == category)

    candidates = query.all()

    best_match: Optional[Complaint] = None
    highest_score: float = 0.0

    for candidate in candidates:
        # Spatial filtering if coordinates exist
        if lat is not None and lng is not None and candidate.location_lat is not None and candidate.location_lng is not None:
            dist = calculate_distance_meters(lat, lng, candidate.location_lat, candidate.location_lng)
            if dist > max_distance_meters:
                continue

        # Cosine similarity vector check
        if candidate.similarity_vector:
            try:
                candidate_vector = json.loads(candidate.similarity_vector)
                score = cosine_similarity(new_vector, candidate_vector)
                if score > highest_score:
                    highest_score = score
                    best_match = candidate
            except Exception:
                continue

    if best_match and highest_score >= similarity_threshold:
        return best_match, highest_score, new_vector

    return None, 0.0, new_vector
