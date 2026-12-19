"""Independent local notebook interface within the Hawkeye repository."""
from pathlib import Path
from fastapi import FastAPI
from research_sessions import create_router

app = FastAPI(title="Hawkeye Research Notebook")
app.include_router(create_router(Path.home() / ".hawkeye-research-notes.sqlite3"))
