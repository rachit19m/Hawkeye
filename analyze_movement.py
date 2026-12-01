
import pandas as pd
import numpy as np

data = pd.read_csv("drone_movement.csv")

# Calculate change in position between consecutive detections
data["dx"] = data["center_x"].diff()
data["dy"] = data["center_y"].diff()

# Pixel displacement per recorded frame
data["movement_pixels"] = np.sqrt(
    data["dx"]**2 + data["dy"]**2
)

# Print a summary
print("Total detections:", len(data))
print("Average movement (pixels/frame):",
      round(data["movement_pixels"].mean(), 2))
print("Maximum movement (pixels/frame):",
      round(data["movement_pixels"].max(), 2))

# Show the largest movements for inspection
print("\nLargest frame-to-frame movements:")
print(
    data.nlargest(5, "movement_pixels")[
        ["frame", "drone_id", "center_x", "center_y",
         "movement_pixels"]
    ].to_string(index=False)
)

data.to_csv("drone_movement_analyzed.csv", index=False)
print("\nSaved: drone_movement_analyzed.csv")
