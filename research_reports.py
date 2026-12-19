"""Manually authored academic reports, independent of analysis outputs."""
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

class Report(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    objectives: str = Field(default="", max_length=20000)
    methodology: str = Field(default="", max_length=20000)
    observations: str = Field(default="", max_length=20000)
    limitations: str = Field(default="", max_length=20000)
    conclusion: str = Field(default="", max_length=20000)

def report_router(path: Path):
    router = APIRouter(prefix="/research-reports")
    def connect():
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, objectives TEXT NOT NULL,
            methodology TEXT NOT NULL, observations TEXT NOT NULL,
            limitations TEXT NOT NULL, conclusion TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        return db

    @router.get("")
    def list_reports():
        with closing(connect()) as db:
            return [dict(r) for r in db.execute("SELECT * FROM reports ORDER BY updated_at DESC, id")]

    @router.post("", status_code=201)
    def create(report: Report):
        item = dict(id=uuid4().hex, **report.model_dump(), updated_at=datetime.now(timezone.utc).isoformat())
        with closing(connect()) as db, db:
            db.execute("INSERT INTO reports VALUES (:id,:title,:objectives,:methodology,:observations,:limitations,:conclusion,:updated_at)", item)
        return item

    @router.put("/{report_id}")
    def update(report_id: str, report: Report):
        item = dict(id=report_id, **report.model_dump(), updated_at=datetime.now(timezone.utc).isoformat())
        with closing(connect()) as db, db:
            if not db.execute("""UPDATE reports SET title=:title, objectives=:objectives,
                methodology=:methodology, observations=:observations, limitations=:limitations,
                conclusion=:conclusion, updated_at=:updated_at WHERE id=:id""", item).rowcount:
                raise HTTPException(404, "Report not found")
        return item

    @router.delete("/{report_id}")
    def delete(report_id: str):
        with closing(connect()) as db, db:
            if not db.execute("DELETE FROM reports WHERE id=?", (report_id,)).rowcount:
                raise HTTPException(404, "Report not found")
        return {"deleted": True}

    return router
