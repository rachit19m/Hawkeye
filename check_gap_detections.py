
from ultralytics import YOLO
import cv2
import os

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))

MODEL_PATH = os.path.join(
    PROJECT_DIR,
    "runs", "detect", "train-2", "weights", "best.pt"
)

VIDEO_PATH = os.path.join(
    PROJECT_DIR, "V_DRONE_004.mp4"
)

if not os.path.isfile(MODEL_PATH):
    print("ERROR: Model not found:", MODEL_PATH)
    raise SystemExit(1)

if not os.path.isfile(VIDEO_PATH):
    print("ERROR: V_DRONE_004.mp4 not found:", VIDEO_PATH)
    raise SystemExit(1)

model = YOLO(MODEL_PATH)
cap = cv2.VideoCapture(VIDEO_PATH)

# Check frames surrounding the tracking gap
frames_to_check = list(range(124, 147))

print("\nRaw YOLO detection check")
print("Frames 124–146 | confidence threshold = 0.01\n")

for frame_number in frames_to_check:
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_number)
    success, frame = cap.read()

    if not success:
        print(f"Frame {frame_number}: could not read")
        continue

    result = model.predict(
        source=frame,
        conf=0.01,
        verbose=False
    )[0]

    boxes = result.boxes

    if boxes is None or len(boxes) == 0:
        print(f"Frame {frame_number}: NO DETECTIONS")
        continue

    detections = []

    for box in boxes:
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        confidence = float(box.conf[0])

        detections.append(
            (confidence, x1, y1, x2, y2)
        )

    detections.sort(reverse=True)

    print(f"Frame {frame_number}: {len(detections)} detection(s)")

    for confidence, x1, y1, x2, y2 in detections:
        print(
            f"  confidence={confidence:.3f} "
            f"box=({x1:.0f}, {y1:.0f}, {x2:.0f}, {y2:.0f})"
        )

cap.release()
print("\nDiagnostic finished.")
