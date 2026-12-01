
import pandas as pd
import numpy as np
import os
import sys

# Use the CSV supplied by the user, or fall back to the original file
if len(sys.argv) > 1:
    csv_path = sys.argv[1]
else:
    csv_path = "drone_movement.csv"

if not os.path.isfile(csv_path):
    print(f"ERROR: CSV file not found: {csv_path}")
    print("Run track_drone.py first to generate movement data.")
    sys.exit(1)

data = pd.read_csv(csv_path)

required_columns = {
    "drone_id", "frame", "center_x", "center_y", "confidence"
}

if not required_columns.issubset(data.columns):
    print("ERROR: CSV is missing required tracking columns.")
    print("Required columns:", ", ".join(sorted(required_columns)))
    sys.exit(1)

if data.empty:
    print("No tracking detections found in this CSV.")
    sys.exit(0)

data = data.sort_values(["drone_id", "frame"]).copy()

# Calculate frame-to-frame image movement
data["dx"] = data.groupby("drone_id")["center_x"].diff()
data["dy"] = data.groupby("drone_id")["center_y"].diff()
data["movement_pixels"] = np.sqrt(
    data["dx"]**2 + data["dy"]**2
)

print(f"Assessment input: {os.path.abspath(csv_path)}")

# Summarize each tracked object
for drone_id, track in data.groupby("drone_id"):
    movement = track["movement_pixels"].dropna()

    print(f"\nDrone ID: {drone_id}")
    print(f"Frames detected: {len(track)}")
    print(f"Mean confidence: {track['confidence'].mean():.3f}")

    if not movement.empty:
        print(f"Average movement: {movement.mean():.2f} pixels/frame")
        print(f"Maximum movement: {movement.max():.2f} pixels/frame")
    else:
        print("Movement: Insufficient consecutive observations")

    # Monitoring status, not a danger score
    if len(track) >= 30:
        status = "TRACK PERSISTENT - CONTINUE MONITORING"
    else:
        status = "SHORT TRACK - INSUFFICIENT EVIDENCE"

    print("Assessment:", status)

print("\nAssessment complete.")
print("This output is not a determination of threat or intent.")
