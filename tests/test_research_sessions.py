import tempfile
import unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from research_sessions import create_router

class ResearchSessionsTest(unittest.TestCase):
    def test_crud_and_restart(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "notes.sqlite3"
            def client():
                app = FastAPI()
                app.include_router(create_router(path))
                return TestClient(app)
            with client() as api:
                response = api.post("/research-sessions", json={"title": "Literature review"})
                self.assertEqual(response.status_code, 201)
                item = response.json()
            with client() as api:
                self.assertEqual(api.get("/research-sessions").json(), [item])
                url = "/research-sessions/" + item["id"]
                self.assertEqual(api.put(url, json={"title": "Revised", "notes": "Draft"}).json()["title"], "Revised")
                self.assertEqual(api.delete(url).status_code, 200)
                self.assertEqual(api.get("/research-sessions").json(), [])
                self.assertEqual(api.delete(url).status_code, 404)
                self.assertEqual(api.post("/research-sessions", json={"title": ""}).status_code, 422)
