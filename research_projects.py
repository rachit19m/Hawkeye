"""Project folders for manually entered notebook notes."""
import sqlite3
from contextlib import closing
from uuid import uuid4
from pathlib import Path
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

class Project(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=4000)
    archived: bool = False

class Assignment(BaseModel):
    project_id: str | None = None

def project_router(path: Path):
    router = APIRouter(prefix="/research-projects")

    def connect():
        db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, archived INTEGER NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS research_notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS note_projects (note_id TEXT PRIMARY KEY REFERENCES research_notes(id) ON DELETE CASCADE, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE)")
        return db

    @router.get("")
    def list_projects():
        with closing(connect()) as db:
            return [dict(row) for row in db.execute("SELECT * FROM projects ORDER BY archived, name, id")]

    @router.post("", status_code=201)
    def create(project: Project):
        item = dict(id=uuid4().hex, **project.model_dump())
        with closing(connect()) as db, db:
            db.execute("INSERT INTO projects VALUES (:id,:name,:description,:archived)", item)
        return item

    @router.put("/{project_id}")
    def update(project_id: str, project: Project):
        with closing(connect()) as db, db:
            if not db.execute("UPDATE projects SET name=?, description=?, archived=? WHERE id=?", (project.name, project.description, project.archived, project_id)).rowcount:
                raise HTTPException(404, "Project not found")
        return dict(id=project_id, **project.model_dump())

    @router.delete("/{project_id}")
    def delete(project_id: str):
        with closing(connect()) as db, db:
            if not db.execute("DELETE FROM projects WHERE id=?", (project_id,)).rowcount:
                raise HTTPException(404, "Project not found")
        return {"deleted": True}

    @router.get("/assignments/all")
    def assignments():
        with closing(connect()) as db:
            return {r["note_id"]: r["project_id"] for r in db.execute("SELECT a.* FROM note_projects a JOIN research_notes n ON n.id=a.note_id")}

    @router.put("/assignments/{note_id}")
    def assign(note_id: str, assignment: Assignment):
        with closing(connect()) as db, db:
            if not db.execute("SELECT 1 FROM research_notes WHERE id=?", (note_id,)).fetchone():
                raise HTTPException(404, "Note not found")
            if assignment.project_id is None:
                db.execute("DELETE FROM note_projects WHERE note_id=?", (note_id,))
            else:
                if not db.execute("SELECT 1 FROM projects WHERE id=? AND archived=0", (assignment.project_id,)).fetchone():
                    raise HTTPException(404, "Active project not found")
                db.execute("INSERT INTO note_projects VALUES (?,?) ON CONFLICT(note_id) DO UPDATE SET project_id=excluded.project_id", (note_id, assignment.project_id))
        return {"project_id": assignment.project_id}

    return router
