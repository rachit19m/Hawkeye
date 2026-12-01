import cv2
import os

video = cv2.VideoCapture("V_DRONE_001.mp4")

os.makedirs("drone_training/images", exist_ok=True)

frame_number = 0

while True:
    success, frame = video.read()

    if not success:
        break

    filename = f"drone_training/images/frame_{frame_number:04d}.jpg"
    cv2.imwrite(filename, frame)

    frame_number += 1

video.release()

print("Done! Frames created:", frame_number)