"""Run an offline, single-object continuity check on the bundled example frames."""

import argparse
import csv
import hashlib
import json
import tempfile
from collections import defaultdict
from importlib.metadata import version
from pathlib import Path
from unittest.mock import patch

import cv2
import numpy as np

import hawkeye_processor
from evaluation.identity_consistency import Box, compare, matching_ids


SOURCE = Path(__file__).resolve().parents[1] / "drone_training"
BEFORE = 11
AFTER = 12
FPS = 10
VISIBLE_FRAMES = 24
MINIMUM_IOU = 0.50


def read_image(index):
    path = SOURCE / "images" / f"frame_{index:04d}.jpg"
    image = cv2.imread(str(path))
    if image is None:
        raise ValueError(f"Cannot decode {path}")
    return image


def annotated_box(index, width, height):
    label = SOURCE / "labels" / f"frame_{index:04d}.txt"
    category, x, y, w, h = map(float, label.read_text().split())
    if category != 0:
        raise ValueError(f"Unexpected class in {label}")
    return Box(x * width, y * height, w * width, h * height)


def build_clip(path, blank_frames):
    first_frame = read_image(0)
    height, width = first_frame.shape[:2]
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (width, height))
    if not writer.isOpened():
        raise RuntimeError("Could not encode the evaluation fixture")
    try:
        blank = np.zeros_like(first_frame)
        for index in range(VISIBLE_FRAMES):
            if index == AFTER:
                for _ in range(blank_frames):
                    writer.write(blank)
            writer.write(read_image(index))
    finally:
        writer.release()
    return width, height


def run_case(directory, blank_frames):
    clip = directory / f"gap_{blank_frames}.mp4"
    width, height = build_clip(clip, blank_frames)
    # Redirect the existing processor's generated artifacts into the temporary directory.
    with patch.object(hawkeye_processor, "PROJECT_DIR", directory):
        result = hawkeye_processor.process_video(str(clip))
    if result["frames_processed"] != VISIBLE_FRAMES + blank_frames:
        raise RuntimeError("The evaluation clip was not decoded in full")
    observations = defaultdict(list)
    with Path(result["movement_csv"]).open(newline="") as stream:
        for row in csv.DictReader(stream):
            box = Box(*(float(row[key]) for key in ("center_x", "center_y", "width", "height")))
            observations[int(row["frame"])].append((int(row["drone_id"]), box))
    links = result.get("reid_links", {})
    after_frame = AFTER + blank_frames
    before_ids = matching_ids(annotated_box(BEFORE, width, height), observations[BEFORE], MINIMUM_IOU)
    after_ids = matching_ids(annotated_box(AFTER, width, height), observations[after_frame], MINIMUM_IOU)
    return {
        "clip_sha256": sha256(clip),
        "blank_frames": blank_frames,
        "blank_seconds": blank_frames / FPS,
        "detections_during_blank": sum(
            len(observations[frame]) for frame in range(AFTER, after_frame)
        ),
        "frames_processed": result["frames_processed"],
        "before_video_frame": BEFORE,
        "after_video_frame": after_frame,
        "before_detection_count": len(observations[BEFORE]),
        "after_detection_count": len(observations[after_frame]),
        "before_ids": before_ids,
        "after_ids": after_ids,
        "outcome": compare(before_ids, after_ids),
        "reid_links": links,
        "reid_outcome": compare([links.get(i, i) for i in before_ids],
                                [links.get(i, i) for i in after_ids]),
    }


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="Write standalone JSON evidence to this file.")
    parser.add_argument(
        "--gap-frames", type=int, nargs="+", default=[0, 15],
        help="One or more synthetic blackout lengths, in frames (default: 0 15).",
    )
    arguments = parser.parse_args()
    if any(gap < 0 for gap in arguments.gap_frames):
        parser.error("--gap-frames requires nonnegative lengths")
    with tempfile.TemporaryDirectory(prefix="hawkeye-identity-") as directory:
        results = [run_case(Path(directory), gap) for gap in dict.fromkeys(arguments.gap_frames)]

    if arguments.report is None:
        print(json.dumps(results, indent=2))
        return
    report = {
        "protocol_version": 1,
        "model_sha256": sha256(hawkeye_processor.MODEL_PATH),
        "tracker_sha256": sha256(hawkeye_processor.TRACKER_PATH),
        "dependencies": {
            "opencv": cv2.__version__,
            "torch": version("torch"),
            "ultralytics": version("ultralytics"),
        },
        "fixture": {
            "frames": [
                sha256(SOURCE / "images" / f"frame_{index:04d}.jpg")
                for index in range(VISIBLE_FRAMES)
            ],
            "fps": FPS,
            "minimum_iou": MINIMUM_IOU,
            "reference_labels": {
                str(index): sha256(SOURCE / "labels" / f"frame_{index:04d}.txt")
                for index in (BEFORE, AFTER)
            },
        },
        "results": results,
    }
    arguments.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
