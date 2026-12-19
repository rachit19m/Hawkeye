"""Local bibliographic registry; does not ingest or process dataset files."""
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

class Dataset(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    source: str = Field(default="", max_length=2000)
    citation: str = Field(default="", max_length=4000)
    license: str = Field(default="", max_length=1000)
    restrictions: str = Field(default="", max_length=4000)
    limitations: str = Field(default="", max_length=4000)

def dataset_router(path: Path):
    router = APIRouter(prefix="/research-datasets")
    def connect():
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS dataset_registry (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL,
            citation TEXT NOT NULL, license TEXT NOT NULL, restrictions TEXT NOT NULL,
            limitations TEXT NOT NULL)""")
        return db

    @router.get("")
    def list_datasets():
        with closing(connect()) as db:
            return [dict(r) for r in db.execute("SELECT * FROM dataset_registry ORDER BY name, id")]

    @router.post("", status_code=201)
    def create(dataset: Dataset):
        item = dict(id=uuid4().hex, **dataset.model_dump())
        with closing(connect()) as db, db:
            db.execute("INSERT INTO dataset_registry VALUES (:id,:name,:source,:citation,:license,:restrictions,:limitations)", item)
        return item

    @router.put("/{dataset_id}")
    def update(dataset_id: str, dataset: Dataset):
        item = dict(id=dataset_id, **dataset.model_dump())
        with closing(connect()) as db, db:
            if not db.execute("""UPDATE dataset_registry SET name=:name, source=:source,
                citation=:citation, license=:license, restrictions=:restrictions,
                limitations=:limitations WHERE id=:id""", item).rowcount:
                raise HTTPException(404, "Dataset record not found")
        return item

    @router.delete("/{dataset_id}")
    def delete(dataset_id: str):
        with closing(connect()) as db, db:
            if not db.execute("DELETE FROM dataset_registry WHERE id=?", (dataset_id,)).rowcount:
                raise HTTPException(404, "Dataset record not found")
        return {"deleted": True}

    return router
