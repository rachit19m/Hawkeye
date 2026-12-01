
import os
import cv2
from ultralytics import YOLO

project_dir = os.path.dirname(os.path.abspath(__file__))

video_path = os.path.join(project_dir, "V_DRONE_004.mp4")
model_path = os.path.join(
    project_dir, "runs", "detect", "train-2", "weights", "best.pt"
)

if not os.path.isfile(video_path):
    raise FileNotFoundError(f"Video not found: {video_path}")

if not os.path.isfile(model_path):
    raise FileNotFoundError(f"Model not found: {model_path}")

model = YOLO(model_path)
cap = cv2.VideoCapture(video_path)

if not cap.isOpened():
    raise RuntimeError("Could not open the video.")

output_dir = os.path.join(project_dir, "drone004_diagnostic")
os.makedirs(output_dir, exist_ok=True)

# Inspect frames around the observed tracking-ID switch.
target_frames = {88, 90, 92, 94, 98, 102, 108, 112, 115, 120}

try:
    for frame_number in sorted(target_frames):
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_number)
        success, frame = cap.read()

        if not success:
            print(f"Frame {frame_number}: could not read frame")
            continue

        # Detection only: no ByteTrack or tracking IDs.
        result = model.predict(
            source=frame,
            conf=0.10,
            verbose=False
        )[0]

        boxes = result.boxes
        count = len(boxes) if boxes is not None else 0

        print(f"\nFrame {frame_number}: {count} detection(s)")

        if boxes is not None:
            for box in boxes:
                confidence = float(box.conf[0])
                x1, y1, x2, y2 = box.xyxy[0].tolist()

                print(
                    f"  confidence={confidence:.3f}, "
                    f"box=({x1:.0f}, {y1:.0f}, {x2:.0f}, {y2:.0f})"
                )

        annotated = result.plot()
        output_path = os.path.join(
            output_dir, f"frame_{frame_number:03d}.jpg"
        )

        if not cv2.imwrite(output_path, annotated):
            print(f"Could not save {output_path}")

finally:
    cap.release()

print(f"\nDiagnostic images saved in:\n{output_dir}")
