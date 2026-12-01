
import cv2

video_path = "V_DRONE_001.mp4"
output_path = "hawkeye_sample_frame.jpg"

cap = cv2.VideoCapture(video_path)

if not cap.isOpened():
    print("Could not open video:", video_path)
    raise SystemExit(1)

# Extract a frame around 5 seconds into the video
fps = cap.get(cv2.CAP_PROP_FPS)
frame_number = int(fps * 5) if fps > 0 else 0

cap.set(cv2.CAP_PROP_POS_FRAMES, frame_number)
success, frame = cap.read()

if success:
    cv2.imwrite(output_path, frame)
    print("Frame saved to:", output_path)
else:
    print("Could not extract that frame.")

cap.release()
