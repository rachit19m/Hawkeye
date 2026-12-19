import tempfile
import unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from research_reports import report_router

class ReportsTest(unittest.TestCase):
    def test_report_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "reports.db"
            def client():
                app = FastAPI()
                app.include_router(report_router(path))
                return TestClient(app)
            base = "/research-reports"
            with client() as c:
                response = c.post(base, json={"title":"Literature review","limitations":"Small sample"})
                self.assertEqual(response.status_code,201)
                report = response.json()
            with client() as c:
                self.assertEqual(c.get(base).json(),[report])
                url = base+"/"+report["id"]
                self.assertEqual(c.put(url,json={"title":"Revised","conclusion":"Further study needed"}).json()["conclusion"],"Further study needed")
                self.assertEqual(c.delete(url).status_code,200)
                self.assertEqual(c.get(base).json(),[])
                self.assertEqual(c.delete(url).status_code,404)
