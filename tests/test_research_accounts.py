import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from research_notebook_app import create_app

class AccountsTest(unittest.TestCase):
    def test_isolation(self):
        with tempfile.TemporaryDirectory() as directory:
            app = create_app(Path(directory))
            with TestClient(app) as a, TestClient(app) as b:
                self.assertEqual(a.get("/research-sessions").status_code,401)
                for client, username in ((a,"alice"),(b,"bob")):
                    data={"username":username,"password":"example-long-password"}
                    self.assertEqual(client.post("/account/register",json=data).status_code,201)
                    self.assertEqual(client.post("/account/login",json=data).status_code,200)
                self.assertEqual(a.post("/research-sessions",json={"title":"Private"}).status_code,201)
                self.assertEqual(b.get("/research-sessions").json(),[])
                self.assertEqual(len(a.get("/research-sessions").json()),1)
                self.assertEqual(a.post("/account/logout").status_code,200)
                self.assertEqual(a.get("/research-sessions").status_code,401)
