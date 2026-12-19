
import logging
import shutil
import subprocess
from pathlib import Path

import cv2
import matplotlib
matplotlib.use("Agg")
from matplotlib.figure import Figure
import pandas as pd
import numpy as np
from ultralytics import YOLO
from reidentification import ReturnMatcher


logger = logging.getLogger(__name__)


PROJECT_DIR = Path(__file__).resolve().parent
MODEL_PATH = PROJECT_DIR / "runs" / "detect" / "train-2" / "weights" / "best.pt"
TRACKER_PATH = PROJECT_DIR / "hawkeye_botsort.yaml"


class InvalidVideoError(ValueError):
    """An input video cannot be decoded."""


def encode_for_browser(path: Path) -> None:
    """Keep the OpenCV output as a downloadable fallback if FFmpeg fails."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg is None:
        return

    browser_path = path.with_suffix(".browser.mp4")
    try:
        subprocess.run(
            [
                ffmpeg, "-nostdin", "-loglevel", "error", "-i", str(path),
                "-an", "-c:v", "libx264", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                "-pix_fmt", "yuv420p", "-threads", "2", "-movflags", "+faststart",
                str(browser_path),
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            check=True,
        )
        browser_path.replace(path)
    except (OSError, subprocess.CalledProcessError):
        logger.warning("Browser-compatible encoding failed. Keeping the original video.")
    finally:
        browser_path.unlink(missing_ok=True)


def process_video(
    video_path: str,
    *,
    output_dir: Path | None = None,
    confidence: float = 0.10,
    persistence_frames: int = 30,
) -> dict:
    video_path = Path(video_path).resolve()

    if not video_path.is_file():
        raise FileNotFoundError(f"Video not found: {video_path}")

    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f"Model not found: {MODEL_PATH}")

    if not TRACKER_PATH.is_file():
        raise FileNotFoundError(f"Tracker config not found: {TRACKER_PATH}")

    base_name = video_path.stem
    output_dir = output_dir or PROJECT_DIR / "outputs" / base_name
    output_dir.mkdir(parents=True, exist_ok=True)

    csv_path = output_dir / f"{base_name}_botsort_movement.csv"
    annotated_path = output_dir / f"{base_name}_botsort_annotated.mp4"
    graph_path = output_dir / f"{base_name}_botsort_trajectory.png"

    model = YOLO(str(MODEL_PATH))

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        cap.release()
        raise InvalidVideoError("The uploaded video could not be opened.")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()

    writer = cv2.VideoWriter(
        str(annotated_path),
        cv2.VideoWriter_fourcc(*"mp4v"),
        fps,
        (width, height),
    )

    if not writer.isOpened():
        raise RuntimeError("Could not create the annotated video.")

    matcher = ReturnMatcher(fps)
    rows = []
    frame_number = 0

    try:
        results = model.track(
            source=str(video_path),
            stream=True,
            tracker=str(TRACKER_PATH),
            iou=0.55,  # Suppress near-duplicate detections before assigning tracks.
            conf=confidence,
            persist=True,
            verbose=False,
        )

        for result in results:
            writer.write(result.plot())
            boxes = result.boxes

            if boxes is not None and boxes.id is not None:
                coordinates = boxes.xyxy.cpu().tolist()
                ids = boxes.id.int().cpu().tolist()
                confidences = boxes.conf.cpu().tolist()

                for box, track_id, confidence in zip(
                    coordinates, ids, confidences
                ):
                    x1, y1, x2, y2 = box
                    matcher.observe(track_id, frame_number, result.orig_img, box)
                    rows.append({
                        "frame": frame_number,
                        "drone_id": track_id,
                        "center_x": (x1 + x2) / 2,
                        "center_y": (y1 + y2) / 2,
                        "width": x2 - x1,
                        "height": y2 - y1,
                        "confidence": confidence,
                    })

            frame_number += 1
    finally:
        writer.release()

    if frame_number == 0:
        raise InvalidVideoError("The uploaded video contains no decodable frames.")

    links = matcher.links()
    for row in rows:
        row["reid_id"] = links.get(row["drone_id"], row["drone_id"])
    if links:
        render_linked(video_path, annotated_path, rows, frame_number, fps, width, height)
    encode_for_browser(annotated_path)

    columns = [
        "frame", "drone_id", "center_x", "center_y",
        "width", "height", "confidence", "reid_id",
    ]
    data = pd.DataFrame(rows, columns=columns)
    data.to_csv(csv_path, index=False)

    if data.empty:
        return {
            "status": "completed",
            "message": "Processing finished, but no tracked detections were found.",
            "frames_processed": frame_number,
            "detections": 0,
            "tracks": [],
            "annotated_video": str(annotated_path),
            "movement_csv": str(csv_path),
            "trajectory_plot": None,
        }

    data = data.sort_values(["drone_id", "frame"]).copy()

    figure = Figure(figsize=(11, 7))
    axes = figure.subplots()
    for track_id, track in data.groupby("drone_id"):
        axes.plot(
            track["center_x"],
            track["center_y"],
            marker=".",
            markersize=3,
            linewidth=1.5,
            label=f"ID {track_id}",
        )
        axes.scatter(track["center_x"].iloc[0], track["center_y"].iloc[0], marker="o")
        axes.scatter(track["center_x"].iloc[-1], track["center_y"].iloc[-1], marker="x")

    axes.set_title(f"Hawkeye Trajectory - {base_name}")
    axes.set_xlabel("Image X coordinate (pixels)")
    axes.set_ylabel("Image Y coordinate (pixels)")
    axes.invert_yaxis()
    axes.grid(True, alpha=0.3)
    axes.legend()
    figure.tight_layout()
    figure.savefig(graph_path, dpi=160)

    data["dx"] = data.groupby("drone_id")["center_x"].diff()
    data["dy"] = data.groupby("drone_id")["center_y"].diff()
    data["movement_pixels"] = np.sqrt(data["dx"] ** 2 + data["dy"] ** 2)

    tracks = []
    for track_id, track in data.groupby("drone_id"):
        movement = track["movement_pixels"].dropna()
        tracks.append({
            "track_id": int(track_id),
            "detections": int(len(track)),
            "mean_confidence": round(float(track["confidence"].mean()), 3),
            "average_displacement_pixels": (
                round(float(movement.mean()), 2) if not movement.empty else None
            ),
            "assessment": (
                "TRACK PERSISTENT - CONTINUE MONITORING"
                if len(track) >= persistence_frames
                else "SHORT TRACK - INSUFFICIENT EVIDENCE"
            ),
        })

    return {
        "status": "completed",
        "frames_processed": frame_number,
        "detections": len(data),
        "tracks": tracks,
        "reid_links": links,
        "annotated_video": str(annotated_path),
        "movement_csv": str(csv_path),
        "trajectory_plot": str(graph_path),
        "note": "Assessment does not determine threat or intent.",
    }

def render_linked(source, output, rows, count, fps, width, height):
    """Render resolved labels from the original frames after matching."""
    capture = cv2.VideoCapture(str(source))
    writer = cv2.VideoWriter(str(output), cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height))
    cursor = 0
    try:
        if not writer.isOpened():
            raise RuntimeError("Cannot write Re-ID video")
        for frame in range(count):
            ok, image = capture.read()
            if not ok:
                raise InvalidVideoError("Incomplete video on Re-ID pass")
            while cursor < len(rows) and rows[cursor]["frame"] == frame:
                row = rows[cursor]
                cursor += 1
                x = round(row["center_x"] - row["width"] / 2)
                y = round(row["center_y"] - row["height"] / 2)
                end = x + round(row["width"]), y + round(row["height"])
                label = f"ID {row['reid_id']}"
                if row["reid_id"] != row["drone_id"]:
                    label += f" (estimated, raw {row['drone_id']})"
                label += f" {row['confidence']:.2f}"
                color = (80, 240, 160)
                cv2.rectangle(image, (x, y), end, color, 2)
                pos = (max(0, min(x, width - cv2.getTextSize(label, 0, .5, 1)[0][0])), max(16, y - 5))
                cv2.putText(image, label, pos, 0, .5, (0, 0, 0), 3)
                cv2.putText(image, label, pos, 0, .5, color, 1)
            writer.write(image)
    finally:
        capture.release()
        writer.release()
