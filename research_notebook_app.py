"""Independent local notebook interface within the Hawkeye repository."""
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from research_sessions import create_router

app = FastAPI(title="Hawkeye Research Notebook")
app.include_router(create_router(Path.home() / ".hawkeye-research-notes.sqlite3"))

@app.get("/", include_in_schema=False)
def notebook():
    return FileResponse(Path(__file__).with_name("research_notebook.html"), media_type="text/html")
