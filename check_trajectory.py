
import pandas as pd
import numpy as np

data = pd.read_csv("drone_movement.csv")

# Sort by frame before comparing positions
data = data.sort_values(["drone_id", "frame"]).copy()

# Calculate movement between consecutive frames
data["dx"] = data.groupby("drone_id")["center_x"].diff()
data["dy"] = data.groupby("drone_id")["center_y"].diff()

data["movement_pixels"] = np.sqrt(
    data["dx"]**2 + data["dy"]**2
)

# Summarize movement
movement = data["movement_pixels"].dropna()

print("Frames recorded:", len(data))
print("Average movement (pixels/frame):",
      round(movement.mean(), 2))
print("Median movement (pixels/frame):",
      round(movement.median(), 2))
print("95th percentile movement:",
      round(movement.quantile(0.95), 2))
print("Largest movement (pixels/frame):",
      round(movement.max(), 2))

# Flag unusually large changes for inspection
threshold = movement.quantile(0.95)
jumps = data[data["movement_pixels"] > threshold]

print("\nFrames with unusually large movement:")
print(
    jumps[["frame", "center_x", "center_y",
           "movement_pixels"]].to_string(index=False)
)

data.to_csv("trajectory_analysis.csv", index=False)
print("\nSaved trajectory_analysis.csv")
