
from pathlib import Path
from uuid import uuid4
import traceback

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from hawkeye_processor import process_video


# ==========================================
# HAWKEYE CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
OUTPUT_DIR = BASE_DIR / "outputs"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm"}
MAX_FILE_SIZE = 500 * 1024 * 1024  # 500 MB


# ==========================================
# FASTAPI APP
# ==========================================

app = FastAPI(
    title="Hawkeye API",
    description="Video upload, drone tracking, and analysis API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/")
def home():
    return {
        "project": "Hawkeye",
        "status": "Backend running",
    }


@app.get("/health")
def health():
    return {"ok": True}


# ==========================================
# VIDEO UPLOAD
# ==========================================

@app.post("/upload")
async def upload_video(file: UploadFile = File(...)):
    original_name = Path(file.filename or "").name
    extension = Path(original_name).suffix.lower()

    if not original_name or extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported video format. Use MP4, AVI, MOV, MKV, or WebM.",
        )

    saved_path = UPLOAD_DIR / f"{uuid4().hex}{extension}"
    total_size = 0

    try:
        with saved_path.open("wb") as output:
            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                total_size += len(chunk)

                if total_size > MAX_FILE_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Video exceeds the 500 MB limit.",
                    )

                output.write(chunk)

    except Exception:
        saved_path.unlink(missing_ok=True)
        raise

    finally:
        await file.close()

    return {
        "message": "Video uploaded successfully",
        "filename": original_name,
        "saved_as": saved_path.name,
        "size_bytes": total_size,
    }


# ==========================================
# RUN YOLO + BOT-SORT
# ==========================================

@app.post("/process/{filename}")
def process_uploaded_video(filename: str):
    # Accept only a stored filename, not an arbitrary filesystem path.
    if Path(filename).name != filename or filename in {".", ".."}:
        raise HTTPException(
            status_code=400,
            detail="Invalid filename.",
        )

    video_path = UPLOAD_DIR / filename

    if not video_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Uploaded video not found. Upload it first.",
        )

    try:
        result = process_video(str(video_path))
        return result

    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Video processing failed: {exc}",
        ) from exc


# ==========================================
# VIEW / DOWNLOAD GENERATED OUTPUTS
# ==========================================

@app.get("/outputs/{video_name}/{filename}")
def get_output_file(video_name: str, filename: str):
    # Restrict access to files generated in the output directory.
    if (
        Path(video_name).name != video_name
        or Path(filename).name != filename
        or video_name in {".", ".."}
        or filename in {".", ".."}
    ):
        raise HTTPException(status_code=400, detail="Invalid output path.")

    output_dir = (OUTPUT_DIR / video_name).resolve()

    try:
        output_dir.relative_to(OUTPUT_DIR.resolve())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid output path.") from exc

    output_path = output_dir / filename

    if not output_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Output file not found.",
        )

    media_types = {
        ".mp4": "video/mp4",
        ".png": "image/png",
        ".csv": "text/csv",
    }

    return FileResponse(
        path=str(output_path),
        media_type=media_types.get(output_path.suffix.lower(), "application/octet-stream"),
        filename=output_path.name,
    )
