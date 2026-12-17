import unittest
from unittest.mock import patch

from app.services.gemini_service import GeminiService, settings


class OfflineClassificationTests(unittest.TestCase):
    def setUp(self):
        with patch.object(settings, "GEMINI_API_KEY", ""):
            self.service = GeminiService()

    def test_photo_is_not_claimed_as_analyzed(self):
        result = self.service.classify_complaint("Pothole", image_bytes=b"fixture")
        self.assertIn("analysis unavailable", result["photo_analysis_summary"])
        self.assertEqual(result["department_code"], "ROADS")

    def test_no_photo_has_no_summary(self):
        result = self.service.classify_complaint("Broken streetlight")
        self.assertIsNone(result["photo_analysis_summary"])
        self.assertEqual(result["category"], "streetlight")

    def test_critical_hazard(self):
        result = self.service.classify_complaint("Hanging live wire")
        self.assertEqual(result["priority"], "critical")
        self.assertEqual(result["department_code"], "ELEC")
