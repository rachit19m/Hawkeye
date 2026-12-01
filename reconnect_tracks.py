
import os
import sys
import pandas as pd
import numpy as np

# --------------------------------------------------
# 1. Load the existing tracking CSV
# --------------------------------------------------
project_dir = os.path.dirname(os.path.abspath(__file__))

if len(sys.argv) > 1:
    csv_path = sys.argv[1]
else:
    csv_path = os.path.join(
        project_dir, "V_DRONE_004_movement.csv"
    )

if not os.path.isfile(csv_path):
    print(f"ERROR: CSV not found: {csv_path}")
    sys.exit(1)

data = pd.read_csv(csv_path)

required = {
    "frame", "drone_id", "center_x", "center_y", "confidence"
}

if not required.issubset(data.columns):
    print("ERROR: CSV is missing required tracking columns.")
    sys.exit(1)

if data.empty:
    print("ERROR: CSV contains no tracking rows.")
    sys.exit(1)

data = data.sort_values(["frame", "drone_id"]).copy()

print(f"Input CSV: {csv_path}")
print("\nOriginal tracks:")

for track_id, track in data.groupby("drone_id"):
    track = track.sort_values("frame")
    print(
        f"ID {track_id}: {len(track)} detections, "
        f"frames {int(track.frame.min())}-"
        f"{int(track.frame.max())}"
    )

# --------------------------------------------------
# 2. Inspect candidate track pairs
# --------------------------------------------------
tracks = {}

for track_id, track in data.groupby("drone_id"):
    track = track.sort_values("frame")
    tracks[track_id] = track

print("\nCandidate reconnections:")
candidates = []

for id_a, track_a in tracks.items():
    end = track_a.iloc[-1]

    for id_b, track_b in tracks.items():
        if id_a == id_b:
            continue

        start = track_b.iloc[0]

        # Only consider a later track
        gap = int(start["frame"] - end["frame"])

        if gap <= 0 or gap > 30:
            continue

        dx = float(start["center_x"] - end["center_x"])
        dy = float(start["center_y"] - end["center_y"])
        distance = float(np.hypot(dx, dy))

        # Diagnostic output only; do not merge automatically.
        candidates.append({
            "id_a": id_a,
            "id_b": id_b,
            "end_frame": int(end["frame"]),
            "start_frame": int(start["frame"]),
            "gap_frames": gap,
            "pixel_distance": distance,
            "end_x": float(end["center_x"]),
            "end_y": float(end["center_y"]),
            "start_x": float(start["center_x"]),
            "start_y": float(start["center_y"]),
        })

if not candidates:
    print("No track pairs found within the 30-frame gap limit.")
else:
    candidates.sort(
        key=lambda item: (item["gap_frames"], item["pixel_distance"])
    )

    for item in candidates:
        print(
            f"ID {item['id_a']} -> ID {item['id_b']}: "
            f"frames {item['end_frame']} -> {item['start_frame']}, "
            f"gap={item['gap_frames']} frames, "
            f"distance={item['pixel_distance']:.1f} pixels"
        )

# --------------------------------------------------
# 3. Preserve the original; save a diagnostic copy
# --------------------------------------------------
output_path = os.path.join(
    project_dir, "V_DRONE_004_reconnection_diagnostic.csv"
)

data.to_csv(output_path, index=False)

print("\nNo IDs were changed or merged.")
print(f"Diagnostic copy saved to:\n{output_path}")
print(
    "\nReview the candidate pairs and verify object identity "
    "in the video before any reconnection."
)
