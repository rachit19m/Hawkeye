import shutil
import os

# Create folders
folders = [
    "drone_training/train_images",
    "drone_training/train_labels",
    "drone_training/test_images",
    "drone_training/test_labels"
]

for folder in folders:
    os.makedirs(folder, exist_ok=True)

# Frames 0-240 = training
# Frames 241-300 = testing
for i in range(301):

    image = f"drone_training/images/frame_{i:04d}.jpg"
    label = f"drone_training/labels/frame_{i:04d}.txt"

    if i <= 240:
        image_dest = "drone_training/train_images"
        label_dest = "drone_training/train_labels"
    else:
        image_dest = "drone_training/test_images"
        label_dest = "drone_training/test_labels"

    shutil.copy(image, image_dest)
    
    # Some frames may have no drone label
    if os.path.exists(label):
        shutil.copy(label, label_dest)

print("Data split complete!")
print("Training frames: 241")
print("Testing frames: 60")