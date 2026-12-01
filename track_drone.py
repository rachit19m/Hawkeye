
from ultralytics import YOLO
import tkinter as tk
from tkinter import filedialog
import csv
import os
import cv2
import sys
import subprocess

# --------------------------------------------------
# 1. Select a video
# --------------------------------------------------
root = tk.Tk()
root.withdraw()

video_path = filedialog.askopenfilename(
    title="Hawkeye - Select a video for analysis",
    filetypes=[
        ("Video files", "*.mp4 *.avi *.mov *.mkv"),
        ("All files", "*.*")
    ]
)

root.destroy()

if not video_path:
    print("No video selected. Exiting.")
    sys.exit(0)

print(f"\nSelected video: {video_path}")

# --------------------------------------------------
# 2. Locate and load the trained YOLO model
# --------------------------------------------------
project_dir = os.path.dirname(os.path.abspath(__file__))

model_path = os.path.join(
    project_dir,
    "runs", "detect", "train-2", "weights", "best.pt"
)

if not os.path.isfile(model_path):
    print(f"ERROR: Model file not found:\n{model_path}")
    print("Check that your trained best.pt file exists.")
    sys.exit(1)

print("Loading Hawkeye detection model...")

try:
    model = YOLO(model_path)
except Exception as error:
    print(f"ERROR loading model: {error}")
    sys.exit(1)

# --------------------------------------------------
# 3. Prepare CSV output
# --------------------------------------------------
video_name = os.path.splitext(os.path.basename(video_path))[0]

output_csv = os.path.join(
    project_dir,
    f"{video_name}_movement.csv"
)

print("Starting detection and tracking...")
print("A video window will open. Press Q in that window to stop.\n")

# --------------------------------------------------
# 4. Detect, track, display and record
# --------------------------------------------------
frame_number = 0
total_detections = 0

try:
    with open(output_csv, "w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)

        writer.writerow([
            "frame",
            "drone_id",
            "center_x",
            "center_y",
            "width",
            "height",
            "confidence"
        ])

        results = model.track(
            source=video_path,
            stream=True,
            tracker=os.path.join(project_dir, "hawkeye_bytetrack.yaml"),
            conf=0.25,
            persist=True,
            verbose=False
        )

        for result in results:
            # Draw detection boxes and tracking IDs
            annotated_frame = result.plot()

            # Display processed video
            cv2.imshow(
                "Hawkeye - Drone Detection and Tracking",
                annotated_frame
            )

            # Record tracked detections
            if result.boxes is not None and result.boxes.id is not None:
                boxes = result.boxes.xyxy.cpu().tolist()
                ids = result.boxes.id.int().cpu().tolist()
                confidences = result.boxes.conf.cpu().tolist()

                for box, drone_id, confidence in zip(
                    boxes, ids, confidences
                ):
                    x1, y1, x2, y2 = box

                    center_x = (x1 + x2) / 2
                    center_y = (y1 + y2) / 2
                    width = x2 - x1
                    height = y2 - y1

                    writer.writerow([
                        frame_number,
                        drone_id,
                        center_x,
                        center_y,
                        width,
                        height,
                        confidence
                    ])

                    total_detections += 1

            # Save CSV progress periodically
            if frame_number % 30 == 0:
                file.flush()

            frame_number += 1

            # Keep the display responsive; processing speed depends
            # on the computer and model.
            if cv2.waitKey(1) & 0xFF == ord("q"):
                print("Playback stopped by user.")
                break

except Exception as error:
    print(f"\nERROR during video processing: {error}")
    sys.exit(1)

finally:
    cv2.destroyAllWindows()

# --------------------------------------------------
# 5. Report tracking results
# --------------------------------------------------
print("\nHawkeye processing finished.")
print(f"Frames processed: {frame_number}")
print(f"Tracked detections recorded: {total_detections}")
print(f"Movement data saved to:\n{output_csv}")

# --------------------------------------------------
# 6. Automatically generate trajectory and assessment
# --------------------------------------------------
if total_detections > 0:

    trajectory_script = os.path.join(
        project_dir, "plot_trajectory.py"
    )

    assessment_script = os.path.join(
        project_dir, "assessment_engine.py"
    )

    # Check that both scripts exist before running them
    missing_scripts = [
        script for script in [trajectory_script, assessment_script]
        if not os.path.isfile(script)
    ]

    if missing_scripts:
        print("\nERROR: Required script(s) not found:")
        for script in missing_scripts:
            print(script)
        print("Tracking CSV was saved successfully.")
        sys.exit(1)

    # Generate trajectory graph
    print("\n" + "=" * 50)
    print("GENERATING TRAJECTORY GRAPH")
    print("=" * 50)

    try:
        subprocess.run(
            [sys.executable, trajectory_script, output_csv],
            check=True,
            cwd=project_dir
        )
    except subprocess.CalledProcessError as error:
        print(f"Trajectory generation failed: {error}")
        print("The movement CSV is still available.")
        sys.exit(1)

    # Run movement assessment on the same CSV
    print("\n" + "=" * 50)
    print("RUNNING MOVEMENT ASSESSMENT")
    print("=" * 50)

    try:
        subprocess.run(
            [sys.executable, assessment_script, output_csv],
            check=True,
            cwd=project_dir
        )
    except subprocess.CalledProcessError as error:
        print(f"Assessment failed: {error}")
        print("The movement CSV and any generated graph are retained.")
        sys.exit(1)

    print("\n" + "=" * 50)
    print("HAWKEYE PIPELINE COMPLETED SUCCESSFULLY")
    print("=" * 50)
    print(f"Video: {video_name}")
    print(f"Movement CSV: {output_csv}")
    print("Trajectory and assessment steps completed.")

else:
    print("\nNo tracked detections found.")
    print("Skipping trajectory generation and assessment.")
