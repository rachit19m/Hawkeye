
import os
import pandas as pd

project_dir = os.path.dirname(os.path.abspath(__file__))

input_csv = os.path.join(
    project_dir, "V_DRONE_004_movement.csv"
)
output_csv = os.path.join(
    project_dir, "V_DRONE_004_reconnected_experiment.csv"
)

data = pd.read_csv(input_csv)

required = {"frame", "drone_id", "center_x", "center_y"}
missing = required - set(data.columns)

if missing:
    raise ValueError(f"Missing required columns: {sorted(missing)}")

if not {1, 7}.issubset(set(data["drone_id"].unique())):
    raise ValueError("Expected both track IDs 1 and 7 in the input CSV.")

# Provisional manual merge for analysis only.
# Original CSV is not modified.
data["drone_id"] = data["drone_id"].replace({7: 1})

data = data.sort_values(["drone_id", "frame"])
data.to_csv(output_csv, index=False)

print("Experimental reconnection complete.")
print("ID 7 has been relabeled as ID 1 in the experimental copy.")
print("Original tracking CSV remains unchanged.")
print(f"Output saved to:\n{output_csv}")

print("\nExperimental track summary:")
print(
    data.groupby("drone_id").agg(
        detections=("frame", "count"),
        first_frame=("frame", "min"),
        last_frame=("frame", "max")
    )
)
