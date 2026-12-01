
from ultralytics import YOLO
import tkinter as tk
from tkinter import filedialog
import csv
import os
import cv2
import sys

# ==========================================
# 1. PROJECT PATHS
# ==========================================
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))

MODEL_PATH = os.path.join(
    PROJECT_DIR,
    "runs", "detect", "train-2", "weights", "best.pt"
)

TRACKER_PATH = os.path.join(
    PROJECT_DIR, "hawkeye_botsort.yaml"
)

if not os.path.isfile(MODEL_PATH):
    print(f"ERROR: Model not found:\n{MODEL_PATH}")
    sys.exit(1)

if not os.path.isfile(TRACKER_PATH):
    print(f"ERROR: Tracker configuration not found:\n{TRACKER_PATH}")
    sys.exit(1)

# ==========================================
# 2. SELECT VIDEO
# ==========================================
root = tk.Tk()
root.withdraw()

video_path = filedialog.askopenfilename(
    title="Hawkeye - Select video for BoT-SORT test",
    initialdir=PROJECT_DIR,
    filetypes=[
        ("Video files", "*.mp4 *.avi *.mov *.mkv"),
        ("All files", "*.*")
    ]
)

root.destroy()

if not video_path:
    print("No video selected. Exiting.")
    sys.exit(0)

video_name = os.path.splitext(os.path.basename(video_path))[0]

output_csv = os.path.join(
    PROJECT_DIR, f"{video_name}_botsort_movement.csv"
)

output_video = os.path.join(
    PROJECT_DIR, f"{video_name}_botsort_annotated.mp4"
)

print(f"\nSelected video: {video_path}")
print("Tracker: BoT-SORT")
print(f"CSV output: {output_csv}")
print(f"Annotated video: {output_video}")

# ==========================================
# 3. LOAD MODEL AND VIDEO INFO
# ==========================================
print("\nLoading YOLO model...")
model = YOLO(MODEL_PATH)

cap = cv2.VideoCapture(video_path)

if not cap.isOpened():
    print("ERROR: Could not open selected video.")
    sys.exit(1)

source_fps = cap.get(cv2.CAP_PROP_FPS)
frame_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
frame_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
cap.release()

if source_fps <= 0:
    source_fps = 30.0

video_writer = cv2.VideoWriter(
    output_video,
    cv2.VideoWriter_fourcc(*"mp4v"),
    source_fps,
    (frame_width, frame_height)
)

if not video_writer.isOpened():
    print("ERROR: Could not create output video.")
    sys.exit(1)

# ==========================================
# 4. RUN DETECTION AND TRACKING
# ==========================================
frame_number = 0
total_detections = 0
stopped_by_user = False

print("\nStarting BoT-SORT...")
print("Press Q in the video window to stop early.\n")

try:
    with open(
        output_csv, "w", newline="", encoding="utf-8"
    ) as file:
        writer = csv.writer(file)

        writer.writerow([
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
            annotated_frame = result.plot()

            video_writer.write(annotated_frame)

            cv2.imshow(
                "Hawkeye - BoT-SORT Test",
                annotated_frame
            )

            boxes = result.boxes

            if (
                boxes is not None
                and boxes.id is not None
                and len(boxes) > 0
            ):
                coordinates = boxes.xyxy.cpu().tolist()
                track_ids = boxes.id.int().cpu().tolist()
                confidences = boxes.conf.cpu().tolist()

                for box, track_id, confidence in zip(
                    coordinates, track_ids, confidences
                ):
                    x1, y1, x2, y2 = box

                    writer.writerow([
                        frame_number,
                        track_id,
                        (x1 + x2) / 2,
                        (y1 + y2) / 2,
                        x2 - x1,
                        y2 - y1,
                        confidence
                    ])

                    total_detections += 1

            if frame_number % 30 == 0:
                file.flush()
                print(
                    f"Processed frame {frame_number}; "
                    f"detections recorded: {total_detections}"
                )

            frame_number += 1

            if cv2.waitKey(1) & 0xFF == ord("q"):
                print("\nStopped early by user.")
                stopped_by_user = True
                break

finally:
    video_writer.release()
    cv2.destroyAllWindows()

# ==========================================
# 5. SUMMARIZE RESULTS
# ==========================================
print("\n" + "=" * 48)
print("BOT-SORT TEST FINISHED")
print("=" * 48)
print(f"Frames processed: {frame_number}")
print(f"Tracked detections recorded: {total_detections}")
print(f"Stopped early: {stopped_by_user}")
print(f"Movement CSV:\n{output_csv}")
print(f"Annotated video:\n{output_video}")

if os.path.isfile(output_csv):
    import pandas as pd

    data = pd.read_csv(output_csv)

    if not data.empty:
        print("\nTrack summary:")
        print(
            data.groupby("drone_id").agg(
                detections=("frame", "count"),
                first_frame=("frame", "min"),
                last_frame=("frame", "max")
            ).to_string()
        )
    else:
        print("\nNo detections were recorded.")
