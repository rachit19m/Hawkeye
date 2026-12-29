
from pathlib import Path
from threading import BoundedSemaphore
from uuid import uuid4
import logging
import shutil

from pydantic import BaseModel, Field

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from hawkeye_processor import InvalidVideoError, process_video

logger = logging.getLogger(__name__)


# ==========================================
# HAWKEYE CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
OUTPUT_DIR = BASE_DIR / "outputs"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm"}
MAX_FILE_SIZE = 500 * 1024 * 1024
processing_slot = BoundedSemaphore(1)  # 500 MB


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
    original_name = Path((file.filename or "").replace(chr(92), "/")).name
    extension = Path(original_name).suffix.lower()

    saved_path = UPLOAD_DIR / f"{uuid4().hex}{extension}"
    total_size = 0
    created_upload = False

    try:
        if extension not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported video format. Use MP4, AVI, MOV, MKV, or WebM.",
            )
        with saved_path.open("xb") as output:
            created_upload = True
            while chunk := await file.read(1024 * 1024):
                total_size += len(chunk)
                if total_size > MAX_FILE_SIZE:
                    raise HTTPException(status_code=413, detail="Video exceeds the upload limit.")
                output.write(chunk)
        if total_size == 0:
            raise HTTPException(status_code=400, detail="The selected video is empty.")
    except BaseException as exc:
        if created_upload:
            try:
                saved_path.unlink(missing_ok=True)
            except OSError:
                logger.exception("Could not remove incomplete upload")
        if isinstance(exc, OSError):
            logger.exception("Upload storage failed")
            raise HTTPException(status_code=500, detail="Video upload could not be saved.") from exc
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

class AnalysisOptions(BaseModel):
    confidence_threshold: float = Field(default=0.10, ge=0.10, le=0.95)
    persistence_frames: int = Field(default=30, gt=0, strict=True)


@app.post("/process/{filename}")
def process_uploaded_video(filename: str, options: AnalysisOptions | None = None):
    if Path(filename).name != filename or filename in {".", ".."}:
        raise HTTPException(status_code=400, detail="Invalid filename.")

    video_path = UPLOAD_DIR / filename
    if not video_path.is_file():
        raise HTTPException(status_code=404, detail="Uploaded video not found. Upload it first.")

    if not processing_slot.acquire(blocking=False):
        raise HTTPException(
            status_code=503,
            detail="Another video is being analyzed. Try again shortly.",
            headers={"Retry-After": "10"},
        )

    # A processing attempt owns its output directory, including retries.
    output_dir = OUTPUT_DIR / uuid4().hex
    options = options or AnalysisOptions()
    try:
        result = process_video(
            str(video_path),
            output_dir=output_dir,
            confidence=options.confidence_threshold,
            persistence_frames=options.persistence_frames,
        )
    except InvalidVideoError as exc:
        shutil.rmtree(output_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        shutil.rmtree(output_dir, ignore_errors=True)
        logger.exception("Processing failed for %s", filename)
        raise HTTPException(status_code=500, detail="Video processing failed.") from exc
    finally:
        processing_slot.release()

    for field in ("annotated_video", "movement_csv", "trajectory_plot", "audit_csv"):
        if result.get(field):
            result[field] = f"/outputs/{output_dir.name}/{Path(result[field]).name}"
    result["analysis_options"] = options.model_dump()
    return result


# ==========================================
# VIEW / DOWNLOAD GENERATED OUTPUTS
# ==========================================

@app.get("/outputs/{video_name}/{filename}")
def get_output_file(video_name: str, filename: str, download: bool = False):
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

    output_path = (output_dir / filename).resolve()
    if output_path.parent != output_dir:
        raise HTTPException(status_code=404, detail="Output file not found.")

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

    inline = not download and output_path.suffix.lower() in {".mp4", ".png"}
    return FileResponse(
        path=str(output_path),
        media_type=media_types.get(output_path.suffix.lower(), "application/octet-stream"),
        filename=output_path.name,
        content_disposition_type="inline" if inline else "attachment",
    )
