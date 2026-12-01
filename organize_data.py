
import os
import shutil

base = "drone_training"

# Training: frames 0–240
# Validation: frames 241–300
for i in range(301):
    name = f"frame_{i:04d}"

    if i <= 240:
        split = "train"
    else:
        split = "val"

    source_image = f"{base}/images/{name}.jpg"
    source_label = f"{base}/labels/{name}.txt"

    target_image = f"{base}/images/{split}/{name}.jpg"
    target_label = f"{base}/labels/{split}/{name}.txt"

    if os.path.exists(source_image):
        shutil.copy2(source_image, target_image)

    if os.path.exists(source_label):
        shutil.copy2(source_label, target_label)

print("Organization complete!")
print("Training images: 241")
print("Validation images: 60")
