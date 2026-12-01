import pandas as pd
import os

df = pd.read_csv("drone_labels.csv")

os.makedirs("drone_training/labels", exist_ok=True)

for i, row in df.iterrows():

    x = row["DRONE_1"]
    y = row["DRONE_2"]
    width = row["DRONE_3"]
    height = row["DRONE_4"]

    # Skip frames where no drone is present
    if pd.isna(x):
        continue

    # Image size
    image_width = 640
    image_height = 512

    # Convert to YOLO format
    center_x = (x + width / 2) / image_width
    center_y = (y + height / 2) / image_height
    normalized_width = width / image_width
    normalized_height = height / image_height

    label_file = f"drone_training/labels/frame_{i:04d}.txt"

    with open(label_file, "w") as f:
        f.write(
            f"0 {center_x} {center_y} "
            f"{normalized_width} {normalized_height}"
        )

print("YOLO labels created!")