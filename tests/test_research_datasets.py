import tempfile
import unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from research_datasets import dataset_router

class DatasetRegistryTest(unittest.TestCase):
    def test_lifecycle(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "registry.db"
            def client():
                app = FastAPI()
                app.include_router(dataset_router(path))
                return TestClient(app)
            base = "/research-datasets"
            with client() as c:
                self.assertEqual(c.post(base,json={"name":""}).status_code,422)
                response = c.post(base,json={"name":"Reference collection","license":"Unknown"})
                self.assertEqual(response.status_code,201)
                item = response.json()
            with client() as c:
                self.assertEqual(c.get(base).json(),[item])
                url = base+"/"+item["id"]
                self.assertEqual(c.put(url,json={"name":"Reference collection","restrictions":"Permission required"}).json()["restrictions"],"Permission required")
                self.assertEqual(c.delete(url).status_code,200)
                self.assertEqual(c.get(base).json(),[])
                self.assertEqual(c.delete(url).status_code,404)
