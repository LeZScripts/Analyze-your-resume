import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from matcher import extract_skills, match_resume


class SkillTests(unittest.TestCase):
    def test_javascript_does_not_satisfy_java_requirement(self):
        result = match_resume("Built a JavaScript dashboard.", "Java developer")
        self.assertEqual(result["matched_skills"], [])
        self.assertEqual(result["missing_skills"], ["java"])

    def test_aliases_map_to_one_skill(self):
        self.assertEqual(extract_skills("NodeJS, NODE.JS and Node JS."), ["node.js"])

    def test_complete_skill_names(self):
        self.assertEqual(extract_skills("Java, GitHub and MySQL."), ["java", "mysql", "github"])


class ApiTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        database_path = Path(directory.name) / "test.sqlite"
        # Import the app after configuring SQLite because startup creates its tables.
        with patch.dict(os.environ, {"DATABASE_URL": f"sqlite:///{database_path}"}):
            import main

        cls.api = main
        cls.addClassCleanup(main.engine.dispose)

    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=self.api.app),
            base_url="http://test",
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_health(self):
        response = await self.client.get("/health")
        self.assertEqual(response.json(), {"status": "ok"})

    async def test_sample_pdf_match(self):
        folder = Path(__file__).resolve().parents[2] / "demo-pdfs"

        async def extract(name):
            response = await self.client.post("/upload-resume", files={
                "file": (name, (folder / name).read_bytes(), "application/pdf")
            })
            self.assertEqual(response.status_code, 200, response.text)
            return response.json()["extracted_text"]

        response = await self.client.post("/match-resume", json={
            "resume_text": await extract("01_Backend_Asha_Resume.pdf"),
            "job_description": await extract("01_Backend_JD.pdf"),
        })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["matched_skills"])
        self.assertGreater(response.json()["match_score"], 0)

    async def test_pipeline_skills(self):
        response = await self.client.post("/match-resume", json={
            "resume_text": "Natural language processing, Docker-Compose, GitHub Actions.",
            "job_description": "NLP Docker Compose GitHub Actions AWS EC2"})
        self.assertIn("github actions", response.json()["resume_skills"])
        self.assertIn("docker compose", response.json()["matched_skills"])
        self.assertEqual(response.json()["missing_skills"], ["aws", "ec2"])

    async def test_invalid_pdf(self):
        for content, status in [(b"broken", 400), (b"x" * 5242881, 413)]:
            response = await self.client.post("/upload-resume", files={"file": ("resume.pdf", content)})
            self.assertEqual(response.status_code, status)

    async def test_empty_pdf_returns_clear_error(self):
        response = await self.client.post(
            "/upload-resume", files={"file": ("resume.pdf", b"", "application/pdf")}
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "The uploaded file is empty.")

    async def test_successful_match_is_saved(self):
        payload = {"resume_text": "Built a NodeJS service.", "job_description": "Node.js and Java"}
        async with asyncio.timeout(5):
            response = await self.client.post("/match-resume", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["matched_skills"], ["node.js"])
        self.assertEqual(result["missing_skills"], ["java"])

        with self.api.SessionLocal() as session:
            record = session.get(self.api.MatchResult, result["id"])
            self.assertIsNotNone(record)
            self.assertEqual(record.resume_text, payload["resume_text"])
            self.assertEqual(record.job_description, payload["job_description"])
            self.assertEqual(record.match_score, result["match_score"])
            self.assertEqual(json.loads(record.matched_skills), result["matched_skills"])
            self.assertEqual(json.loads(record.missing_skills), result["missing_skills"])

    async def test_private_comparison_lifecycle(self):
        credentials = {"username": "demo-one", "password": "sample-password"}
        registered = await self.client.post("/account/register", json=credentials)
        self.assertEqual(registered.status_code, 201, registered.text)
        headers = {"Authorization": "Bearer " + registered.json()["token"]}
        payload = {"resume_text": "Used NodeJS for booking.", "revision_text": "Used Python for booking.",
                   "job_description": "Python and Node.js", "resume_name": "Original.pdf", "revision_name": "New.pdf"}
        guest = await self.client.post("/match-resume", json=payload)
        response = await self.client.post("/match-resume", json=payload, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["evidence"]["node.js"], "Used NodeJS for booking.")
        self.assertEqual(data["revision"]["matched_skills"], ["python"])
        path = "/history/" + str(data["id"])
        self.assertEqual((await self.client.get(path, headers=headers)).json(), data)
        self.assertEqual((await self.client.get("/history", headers=headers)).json()[0]["id"], data["id"])
        self.assertEqual((await self.client.get("/history/" + str(guest.json()["id"]), headers=headers)).status_code, 404)
        self.assertEqual((await self.client.get(path)).status_code, 401)
        other = await self.client.post("/account/register", json={**credentials, "username": "demo-two"})
        other_headers = {"Authorization": "Bearer " + other.json()["token"]}
        self.assertEqual((await self.client.get(path, headers=other_headers)).status_code, 404)
        self.assertEqual((await self.client.delete(path, headers=other_headers)).status_code, 404)
        self.assertEqual((await self.client.post("/account/logout", headers=headers)).status_code, 204)
        self.assertEqual((await self.client.get(path, headers=headers)).status_code, 401)
        login = await self.client.post("/account/login", json=credentials)
        headers = {"Authorization": "Bearer " + login.json()["token"]}
        self.assertEqual((await self.client.delete(path, headers=headers)).status_code, 204)
        self.assertEqual((await self.client.get(path, headers=headers)).status_code, 404)
        with self.api.SessionLocal() as session:
            self.assertIsNone(session.get(self.api.MatchResult, data["id"]))
