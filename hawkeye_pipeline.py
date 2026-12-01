
import os
import csv
import cv2
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
from ultralytics import YOLO
from tkinter import Tk, filedialog

# ==========================================
# HAWKEYE CONFIGURATION
# ==========================================
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))

MODEL_PATH = os.path.join(
    PROJECT_DIR, "runs", "detect", "train-2",
    "weights", "best.pt"
)
TRACKER_PATH = os.path.join(
    PROJECT_DIR, "hawkeye_botsort.yaml"
)

# ==========================================
# SELECT VIDEO
# ==========================================
root = Tk()
root.withdraw()

video_path = filedialog.askopenfilename(
    title="Hawkeye - Select video",
    initialdir=PROJECT_DIR,
    filetypes=[("Videos", "*.mp4 *.avi *.mov *.mkv")]
)

root.destroy()

if not video_path:
    print("No video selected.")
    raise SystemExit(0)

if not os.path.isfile(MODEL_PATH):
    print("ERROR: Model not found:", MODEL_PATH)
    raise SystemExit(1)

if not os.path.isfile(TRACKER_PATH):
    print("ERROR: Tracker config not found:", TRACKER_PATH)
    raise SystemExit(1)

base_name = os.path.splitext(os.path.basename(video_path))[0]

csv_path = os.path.join(
    PROJECT_DIR, f"{base_name}_botsort_movement.csv"
)
annotated_path = os.path.join(
    PROJECT_DIR, f"{base_name}_botsort_annotated.mp4"
)
graph_path = os.path.join(
    PROJECT_DIR, f"{base_name}_botsort_trajectory.png"
)

# ==========================================
# RUN DETECTION AND TRACKING
# ==========================================
print("\nLoading Hawkeye model...")
model = YOLO(MODEL_PATH)

cap = cv2.VideoCapture(video_path)
if not cap.isOpened():
    print("ERROR: Cannot open video.")
    raise SystemExit(1)

fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
cap.release()

writer_video = cv2.VideoWriter(
    annotated_path,
    cv2.VideoWriter_fourcc(*"mp4v"),
    fps,
    (width, height)
)

if not writer_video.isOpened():
    print("ERROR: Could not create annotated video.")
    raise SystemExit(1)

print("Running YOLO + BoT-SORT...")
print("Press Q in the video window to stop early.")

frame_number = 0
stopped_early = False

try:
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer_csv = csv.writer(f)
        writer_csv.writerow([
            "frame", "drone_id", "center_x", "center_y",
            "width", "height", "confidence"
        ])

        results = model.track(
            source=video_path,
            stream=True,
            tracker=TRACKER_PATH,
            conf=0.10,
            persist=True,
            verbose=False
        )

        for result in results:
            frame = result.plot()
            writer_video.write(frame)

            cv2.imshow("Hawkeye Tracking", frame)

            boxes = result.boxes
            if boxes is not None and boxes.id is not None:
                coordinates = boxes.xyxy.cpu().tolist()
                ids = boxes.id.int().cpu().tolist()
                confidences = boxes.conf.cpu().tolist()

                for box, track_id, confidence in zip(
                    coordinates, ids, confidences
                ):
                    x1, y1, x2, y2 = box
                    writer_csv.writerow([
                        frame_number,
                        track_id,
                        (x1 + x2) / 2,
                        (y1 + y2) / 2,
                        x2 - x1,
                        y2 - y1,
                        confidence
                    ])

            if frame_number % 30 == 0:
                f.flush()
                print(f"Processed frame {frame_number}")

            frame_number += 1

            if cv2.waitKey(1) & 0xFF == ord("q"):
                stopped_early = True
                print("Tracking stopped early by user.")
                break
finally:
    writer_video.release()
    cv2.destroyAllWindows()

print(f"\nFrames processed: {frame_number}")
print("CSV:", csv_path)
print("Annotated video:", annotated_path)

if stopped_early:
    print("WARNING: Partial video; graph and assessment use partial data.")

# ==========================================
# LOAD AND VALIDATE CSV
# ==========================================
data = pd.read_csv(csv_path)
required = {
    "drone_id", "frame", "center_x", "center_y", "confidence"
}

if not required.issubset(data.columns):
    print("ERROR: Movement CSV is missing required columns.")
    raise SystemExit(1)

if data.empty:
    print("No tracked detections. Cannot create graph or assessment.")
    raise SystemExit(0)

data = data.sort_values(["drone_id", "frame"]).copy()

# ==========================================
# GENERATE TRAJECTORY GRAPH
# ==========================================
plt.figure(figsize=(11, 7))

for track_id, track in data.groupby("drone_id"):
    track = track.sort_values("frame")
    plt.plot(
        track["center_x"],
        track["center_y"],
        marker=".",
        markersize=3,
        linewidth=1.5,
        label=f"ID {track_id}"
    )

    first = track.iloc[0]
    last = track.iloc[-1]

    plt.scatter(first["center_x"], first["center_y"], marker="o")
    plt.scatter(last["center_x"], last["center_y"], marker="x")

plt.title(f"Hawkeye Trajectory - {base_name}")
plt.xlabel("Image X coordinate (pixels)")
plt.ylabel("Image Y coordinate (pixels)")
plt.gca().invert_yaxis()
plt.grid(True, alpha=0.3)
plt.legend()
plt.tight_layout()
plt.savefig(graph_path, dpi=160)
print("\nTrajectory graph saved:", graph_path)
plt.show()

# ==========================================
# RUN EXISTING ASSESSMENT LOGIC
# ==========================================
data["dx"] = data.groupby("drone_id")["center_x"].diff()
data["dy"] = data.groupby("drone_id")["center_y"].diff()
data["movement_pixels"] = np.sqrt(
    data["dx"] ** 2 + data["dy"] ** 2
)

print("\n" + "=" * 45)
print("HAWKEYE TRACKING ASSESSMENT")
print("=" * 45)
print("Assessment input:", csv_path)

for track_id, track in data.groupby("drone_id"):
    movement = track["movement_pixels"].dropna()

    print(f"\nTrack ID: {track_id}")
    print("Frames detected:", len(track))
    print(f"Mean confidence: {track['confidence'].mean():.3f}")

    if not movement.empty:
        print(
            f"Average movement: {movement.mean():.2f} pixels/frame"
        )
        print(
            f"Maximum movement: {movement.max():.2f} pixels/frame"
        )
    else:
        print("Movement: Insufficient consecutive observations")

    if len(track) >= 30:
        status = "TRACK PERSISTENT - CONTINUE MONITORING"
    else:
        status = "SHORT TRACK - INSUFFICIENT EVIDENCE"

    print("Assessment:", status)

print("\nAssessment complete.")
print("This output does not determine threat or intent.")
print("\nAll available outputs saved.")
