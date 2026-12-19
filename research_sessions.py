"""Local research notebook: manually entered titles and notes only."""
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import uuid4
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

class Note(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str = Field(default="", max_length=20000)

def create_router(db_path: Path) -> APIRouter:
    router = APIRouter(prefix="/research-sessions", tags=["Research notebook"])

    def connect():
        db = sqlite3.connect(db_path)
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS research_notes (
            id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        return db

    @router.post("", status_code=201)
    def create(note: Note):
        now = datetime.now(timezone.utc).isoformat()
        item = dict(id=uuid4().hex, **note.model_dump(), created_at=now, updated_at=now)
        with closing(connect()) as db, db:
            db.execute("INSERT INTO research_notes VALUES (:id,:title,:notes,:created_at,:updated_at)", item)
        return item

    @router.get("")
    def list_notes():
        with closing(connect()) as db:
            return [dict(row) for row in db.execute("SELECT * FROM research_notes ORDER BY created_at DESC, id")]

    @router.put("/{note_id}")
    def update(note_id: str, note: Note):
        with closing(connect()) as db, db:
            cursor = db.execute("UPDATE research_notes SET title=?, notes=?, updated_at=? WHERE id=?",
                (note.title, note.notes, datetime.now(timezone.utc).isoformat(), note_id))
            if not cursor.rowcount:
                raise HTTPException(404, "Research note not found")
            return dict(db.execute("SELECT * FROM research_notes WHERE id=?", (note_id,)).fetchone())

    @router.delete("/{note_id}")
    def delete(note_id: str):
        with closing(connect()) as db, db:
            if not db.execute("DELETE FROM research_notes WHERE id=?", (note_id,)).rowcount:
                raise HTTPException(404, "Research note not found")
        return {"deleted": True}

    return router
