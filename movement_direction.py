
import pandas as pd
import numpy as np

data = pd.read_csv("drone_movement.csv")
data = data.sort_values(["drone_id", "frame"]).copy()

# Position changes between consecutive frames
data["dx"] = data.groupby("drone_id")["center_x"].diff()
data["dy"] = data.groupby("drone_id")["center_y"].diff()

def get_direction(row):
    if pd.isna(row["dx"]) or pd.isna(row["dy"]):
        return "START"

    # Image coordinates: x increases right, y increases down
    if abs(row["dx"]) < 0.5 and abs(row["dy"]) < 0.5:
        return "STATIONARY"

    angle = np.degrees(np.arctan2(row["dy"], row["dx"]))

    if -22.5 <= angle < 22.5:
        return "RIGHT"
    elif 22.5 <= angle < 67.5:
        return "DOWN-RIGHT"
    elif 67.5 <= angle < 112.5:
        return "DOWN"
    elif 112.5 <= angle < 157.5:
        return "DOWN-LEFT"
    elif angle >= 157.5 or angle < -157.5:
        return "LEFT"
    elif -157.5 <= angle < -112.5:
        return "UP-LEFT"
    elif -112.5 <= angle < -67.5:
        return "UP"
    else:
        return "UP-RIGHT"

data["direction"] = data.apply(get_direction, axis=1)

print("Movement direction counts:")
print(data["direction"].value_counts().to_string())

data.to_csv("drone_direction.csv", index=False)
print("\nSaved: drone_direction.csv")
