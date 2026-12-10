# Hawkeye backend setup

The verified baseline is Linux x86-64, Python 3.12 and CPU PyTorch. Run these commands from the repository root.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install --index-url https://download.pytorch.org/whl/cpu -r requirements-pytorch-cpu.txt
.venv/bin/python -m pip install -r requirements-test.txt
.venv/bin/python -m pip check
OMP_NUM_THREADS=2 .venv/bin/python -m unittest discover -s tests -v
.venv/bin/python -m uvicorn backend_api:app --host 127.0.0.1 --port 8100
```

The API uses the bundled checkpoint and tracker settings. OpenCV on Linux requires the desktop library `libgl1`. Install FFmpeg with `libx264` for browser-compatible
H.264 playback. If FFmpeg is unavailable, the original annotated MP4 remains
available for download. The test suite accepts invalid input and performs a real CPU inference run with a tiny clip made from checked-in frames. It also verifies the generated output URLs and byte-range video responses.

GET `/health` should return `{"ok":true}`. Use the OpenAPI documentation at `/docs` to upload a short prerecorded file and process the returned `saved_as` with POST `/process/{filename}`. The optional JSON body accepts `confidence_threshold` (0.10–0.95) and `persistence_frames` (a positive integer). Calling without a body preserves the existing 0.10 and 30-frame defaults. The response includes the effective values in `analysis_options`. Artifact paths are relative to the API origin.

Each Uvicorn process analyzes one video at a time. A concurrent processing request
receives HTTP 503 and `Retry-After: 10`. Retry with the same `saved_as` value.
Use a single worker for the documented CPU installation.
