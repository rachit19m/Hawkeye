import tempfile
import unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from research_sessions import create_router
from research_projects import project_router

class ProjectsTest(unittest.TestCase):
    def test_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "notes.db"
            app = FastAPI()
            app.include_router(create_router(path))
            app.include_router(project_router(path))
            with TestClient(app) as c:
                base = "/research-projects"
                p = c.post(base, json={"name":"Literature"}).json()
                n = c.post("/research-sessions", json={"title":"Review"}).json()
                url = base + "/" + p["id"]
                assignment = base + "/assignments/" + n["id"]
                self.assertEqual(c.put(assignment,json={"project_id":p["id"]}).status_code,200)
                self.assertEqual(c.get(base+"/assignments/all").json(),{n["id"]:p["id"]})
                self.assertEqual(c.put(url,json={"name":"Revised","archived":True}).status_code,200)
                self.assertEqual(c.put(assignment,json={"project_id":p["id"]}).status_code,404)
                self.assertEqual(c.put(url,json={"name":"Revised","archived":False}).status_code,200)
                self.assertEqual(c.delete(url).status_code,200)
                self.assertEqual(c.get(base+"/assignments/all").json(),{})
                self.assertEqual(c.get("/research-sessions").json(),[n])
