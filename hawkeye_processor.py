
import logging
import csv
from collections import defaultdict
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
from ultralytics.trackers.bot_sort import BOTSORT
from ultralytics.utils import IterableSimpleNamespace, YAML
from scaled_detection import ScaleDetector, TrackEvidence
from reidentification import ReturnMatcher
from track_ids import number_tracks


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
    matcher = ReturnMatcher(fps)
    rows, audit = [], []
    evidence = defaultdict(TrackEvidence)
    frame_number = 0
    detector = ScaleDetector(model, confidence)
    config = IterableSimpleNamespace(**YAML.load(str(TRACKER_PATH)))
    tracker = BOTSORT(args=config, frame_rate=fps)
    try:
        while True:
            ok, image = cap.read()
            if not ok:
                break
            seconds = frame_number / fps
            boxes, info = detector.detect(image, seconds)
            # BoT-SORT returns the original detection index in its last column.
            # Advance it even on empty frames so its motion clock stays correct.
            assigned = {}
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
            for item in tracker.update(boxes, image):
                x1, y1, x2, y2, raw, score, _, index = item.tolist()
                raw, index = int(raw), int(index)
                assigned[index] = raw
                clean = evidence[raw].observe(gray, boxes.data[index])
                info[index] = (info[index][0], clean)
                matcher.observe(raw, frame_number, image, [x1, y1, x2, y2])
                rows.append({"frame": frame_number, "drone_id": raw,
                             "center_x": (x1+x2)/2, "center_y": (y1+y2)/2,
                             "width": x2-x1, "height": y2-y1, "confidence": score})
            if not info:
                audit.append([frame_number, seconds, "none", "", "", "", "", "", "", ""])
            for i, (scale, clean) in enumerate(info):
                audit.append([frame_number, seconds, scale, int(clean), *boxes.xywh[i].tolist(),
                              float(boxes.conf[i]), assigned.get(i, "")])
            frame_number += 1
    finally:
        cap.release()

    if frame_number == 0:
        raise InvalidVideoError("The uploaded video contains no decodable frames.")

    confirmed = {raw for raw, track in evidence.items() if track.confirmed(frame_number)}
    matcher.segments = {k: v for k, v in matcher.segments.items() if k in confirmed}
    rows = [row for row in rows if row["drone_id"] in confirmed]
    display, links = number_tracks(rows, matcher.links())
    audit_path = output_dir / f"{base_name}_frame_audit.csv"
    with audit_path.open("w", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["frame", "seconds", "scale", "isolated", "center_x", "center_y",
                         "width", "height", "confidence", "raw_id", "output_id"])
        for entry in audit:
            raw = entry[-1]
            writer.writerow([*entry, display.get(raw, "")])
    # Always render from the same rows as the CSV. A detector observation
    # without a confirmed ID must never leak into the annotated video.
    render_linked(video_path, annotated_path, rows, frame_number, fps, width, height)
    encode_for_browser(annotated_path)

    columns = [
        "frame", "drone_id", "center_x", "center_y",
        "width", "height", "confidence", "reid_id", "raw_id",
    ]
    data = pd.DataFrame(rows, columns=columns)
    data.to_csv(csv_path, index=False)

    if data.empty:
        return {
            "status": "completed",
            "message": "Processing finished, but no tracked detections were found.",
            "frames_processed": frame_number, "fps": fps, "audit_csv": str(audit_path),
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
            label=f"ID {links.get(track_id, track_id)}",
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
            "raw_id": int(track["raw_id"].iloc[0]),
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
        "frames_processed": frame_number, "fps": fps, "audit_csv": str(audit_path),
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
