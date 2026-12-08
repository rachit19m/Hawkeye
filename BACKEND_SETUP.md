# Hawkeye backend setup

Run commands from the repository root. Python 3.13 was used in the original development environment; dependency resolution on a fresh machine has not yet been verified.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m uvicorn backend_api:app --host 127.0.0.1 --port 8000
```

On Linux/macOS, use `.venv/bin/python` instead of `.\.venv\Scripts\python.exe`.

## Smoke checks

- Open http://127.0.0.1:8000/health and expect `{"ok":true}`.
- Open http://127.0.0.1:8000/docs and confirm the upload, process and output endpoints are listed.
- Confirm `runs/detect/train-2/weights/best.pt` and `hawkeye_botsort.yaml` exist before processing a video.
- Upload a short test video, use the returned `saved_as` filename with the process endpoint, and verify the CSV and annotated video are generated.
- Record the actual results, including any browser playback problems. A healthy API does not prove inference or tracking works.

The dependency list is intentionally not a version lock. After successful installation and end-to-end testing, record the tested Python and dependency versions. GPU-specific PyTorch installations may require platform-specific setup.
