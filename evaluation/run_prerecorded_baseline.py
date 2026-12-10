"""Run an offline, single-object continuity check on the bundled example frames."""

import csv
import json
import tempfile
from collections import defaultdict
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
    before_ids = matching_ids(annotated_box(BEFORE, width, height), observations[BEFORE])
    after_ids = matching_ids(annotated_box(AFTER, width, height), observations[AFTER + blank_frames])
    return {
        "blank_frames": blank_frames,
        "frames_processed": result["frames_processed"],
        "before_ids": before_ids,
        "after_ids": after_ids,
        "outcome": compare(before_ids, after_ids),
    }


def main():
    with tempfile.TemporaryDirectory(prefix="hawkeye-identity-") as directory:
        results = [run_case(Path(directory), gap) for gap in (0, 15)]
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
