# Local research workspace

Run the independent notebook service from the repository root:

```sh
python -m uvicorn research_notebook_app:app --host 127.0.0.1 --port 8001
```

The main dashboard's Research workspace navigation link opens this service in a new tab. It must be running locally; the hosted dashboard does not host the notebook service.

Register a local account and sign in. Notes, project folders, academic reports and dataset bibliographic references are stored separately for each account under `~/.hawkeye-research-accounts/`. Older single-user records in `~/.hawkeye-research-notes.sqlite3` are not automatically migrated.

This workspace is independent of video analysis. It is for manually entered academic documentation. Do not expose it publicly: production authentication hardening and verification are outstanding.

Run regression tests with:

```sh
python -m unittest discover -s tests -p "test_research_*.py"
```

Stop the service before backing up the account directory.
