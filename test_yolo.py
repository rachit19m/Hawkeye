from ultralytics import YOLO

model = YOLO("yolo11n.pt")

model.track(
    source="V_DRONE_001.mp4",
    show=True,
    save=True,
    tracker="bytetrack.yaml"
)