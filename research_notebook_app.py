"""Independent local notebook interface within the Hawkeye repository."""
from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import FileResponse
from research_sessions import create_router
from research_projects import project_router
from research_reports import report_router
from research_datasets import dataset_router

app = FastAPI(title="Hawkeye Research Notebook")
db_path = Path.home() / ".hawkeye-research-notes.sqlite3"
app.include_router(create_router(db_path))
app.include_router(project_router(db_path))
app.include_router(report_router(db_path))
app.include_router(dataset_router(db_path))

@app.get("/", include_in_schema=False)
def notebook():
    return FileResponse(Path(__file__).with_name("research_notebook.html"), media_type="text/html")

@app.get("/projects", include_in_schema=False)
def projects():
    return FileResponse(Path(__file__).with_name("research_projects.html"), media_type="text/html")

@app.get("/reports", include_in_schema=False)
def reports():
    return FileResponse(Path(__file__).with_name("research_reports.html"), media_type="text/html")

@app.get("/datasets", include_in_schema=False)
def datasets():
    return FileResponse(Path(__file__).with_name("research_datasets.html"), media_type="text/html")
