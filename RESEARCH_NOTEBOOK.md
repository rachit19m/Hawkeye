# Research notebook

The local notebook stores manually entered literature-review and research notes in SQLite. It is independent of video processing and does not collect analysis results.

## Run locally

Install FastAPI and Uvicorn in a Python 3.12 environment, then run from the repository root:

```sh
python -m uvicorn research_notebook_app:app --host 127.0.0.1 --port 8001
```

Open http://127.0.0.1:8001/ to create, search, edit and delete notes.

## Storage and privacy

The database is ~/.hawkeye-research-notes.sqlite3. Notes persist across restarts. This is a single-user local tool without authentication. Do not expose it to a network or enter sensitive information. Stop the application before copying the database for backup.

## Tests

```sh
python -m pip install fastapi httpx
python -m unittest discover -s tests -p test_research_sessions.py -v
```
