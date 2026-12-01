
import os
import sys

import pandas as pd
import matplotlib.pyplot as plt


# ==================================================
# 1. SELECT INPUT CSV
# ==================================================
project_dir = os.path.dirname(os.path.abspath(__file__))

if len(sys.argv) > 1:
    csv_path = sys.argv[1]
else:
    csv_path = os.path.join(project_dir, "drone_movement.csv")

if not os.path.isabs(csv_path):
    csv_path = os.path.abspath(csv_path)

if not os.path.isfile(csv_path):
    print(f"ERROR: CSV file not found:\n{csv_path}")
    sys.exit(1)

folder = os.path.dirname(csv_path)
csv_name = os.path.basename(csv_path)

if csv_name.endswith("_movement.csv"):
    video_name = csv_name[:-len("_movement.csv")]
else:
    video_name = os.path.splitext(csv_name)[0]

graph_path = os.path.join(
    folder, f"{video_name}_trajectory.png"
)


# ==================================================
# 2. LOAD AND VALIDATE DATA
# ==================================================
try:
    data = pd.read_csv(csv_path)
except Exception as error:
    print(f"ERROR: Could not read CSV: {error}")
    sys.exit(1)

required_columns = {
    "frame", "drone_id", "center_x", "center_y"
}

missing_columns = required_columns - set(data.columns)

if missing_columns:
    print(f"ERROR: Missing columns: {sorted(missing_columns)}")
    sys.exit(1)

data = data.dropna(
    subset=["frame", "drone_id", "center_x", "center_y"]
).copy()

if data.empty:
    print("ERROR: CSV contains no usable trajectory data.")
    sys.exit(1)

data["frame"] = pd.to_numeric(data["frame"], errors="coerce")
data["center_x"] = pd.to_numeric(data["center_x"], errors="coerce")
data["center_y"] = pd.to_numeric(data["center_y"], errors="coerce")

data = data.dropna(
    subset=["frame", "center_x", "center_y", "drone_id"]
).copy()

if data.empty:
    print("ERROR: No valid numeric trajectory coordinates.")
    sys.exit(1)

data = data.sort_values(["drone_id", "frame"])


# ==================================================
# 3. PREPARE GRAPH
# ==================================================
fig, ax = plt.subplots(figsize=(12, 8))
colors = plt.get_cmap("tab10")

track_ids = sorted(data["drone_id"].unique(), key=str)

print(f"\nHawkeye Trajectory Report")
print("=" * 50)
print(f"Video / dataset: {video_name}")
print(f"Input CSV: {csv_path}")
print(f"Total recorded detections: {len(data)}")
print(f"Unique frames with detections: {data['frame'].nunique()}")
print(f"Track IDs: {len(track_ids)}")


# ==================================================
# 4. DRAW EACH OBSERVED TRACK
# ==================================================
for index, (track_id, track) in enumerate(
    data.groupby("drone_id", sort=True)
):
    track = track.sort_values("frame")
    color = colors(index % 10)

    first = track.iloc[0]
    last = track.iloc[-1]

    first_frame = int(first["frame"])
    last_frame = int(last["frame"])
    detection_count = len(track)

    ax.plot(
        track["center_x"],
        track["center_y"],
        color=color,
        marker=".",
        markersize=4,
        linewidth=1.5,
        label=(
            f"ID {track_id}: {detection_count} detections "
            f"(frames {first_frame}-{last_frame})"
        )
    )

    # Circle = first recorded detection
    ax.scatter(
        first["center_x"],
        first["center_y"],
        color=color,
        marker="o",
        s=70,
        edgecolors="black",
        linewidths=0.8,
        zorder=5
    )

    # X = last recorded detection
    ax.scatter(
        last["center_x"],
        last["center_y"],
        color=color,
        marker="X",
        s=70,
        edgecolors="black",
        linewidths=0.8,
        zorder=5
    )

    print(
        f"ID {track_id}: {detection_count} detections, "
        f"frames {first_frame}-{last_frame}"
    )


# ==================================================
# 5. SHOW INFERRED CONNECTION FOR EXPERIMENT ONLY
# ==================================================
experimental_suffix = "_reconnected_experiment"
is_experiment = video_name.endswith(experimental_suffix)

if is_experiment:
    original_csv = os.path.join(
        folder, "V_DRONE_004_movement.csv"
    )

    if os.path.isfile(original_csv):
        try:
            original = pd.read_csv(original_csv)

            original_required = {
                "frame", "drone_id", "center_x", "center_y"
            }

            if original_required.issubset(original.columns):
                original = original.dropna(
                    subset=[
                        "frame", "drone_id",
                        "center_x", "center_y"
                    ]
                )

                track_a = original[
                    original["drone_id"] == 1
                ].sort_values("frame")

                track_b = original[
                    original["drone_id"] == 7
                ].sort_values("frame")

                if not track_a.empty and not track_b.empty:
                    end = track_a.iloc[-1]
                    start = track_b.iloc[0]

                    gap = int(start["frame"] - end["frame"])

                    if gap > 0:
                        ax.plot(
                            [
                                float(end["center_x"]),
                                float(start["center_x"])
                            ],
                            [
                                float(end["center_y"]),
                                float(start["center_y"])
                            ],
                            color="black",
                            linestyle="--",
                            linewidth=2.2,
                            label=f"Inferred connection ({gap} frames)"
                        )

                        midpoint_x = (
                            float(end["center_x"])
                            + float(start["center_x"])
                        ) / 2

                        midpoint_y = (
                            float(end["center_y"])
                            + float(start["center_y"])
                        ) / 2

                        ax.annotate(
                            "Inferred, not observed",
                            xy=(midpoint_x, midpoint_y),
                            xytext=(8, -18),
                            textcoords="offset points",
                            fontsize=9,
                            bbox=dict(
                                boxstyle="round",
                                facecolor="white",
                                alpha=0.85
                            )
                        )

                        print(
                            f"\nExperimental connection: "
                            f"ID 1 -> ID 7, "
                            f"frame {int(end['frame'])} -> "
                            f"{int(start['frame'])}; "
                            f"{gap} frames between detections."
                        )
                    else:
                        print(
                            "\nNo positive frame gap found; "
                            "inferred connection was not drawn."
                        )
                else:
                    print(
                        "\nCould not find both original IDs 1 and 7. "
                        "No inferred connection was drawn."
                    )
            else:
                print(
                    "\nOriginal CSV is missing required columns. "
                    "No inferred connection was drawn."
                )

        except Exception as error:
            print(
                f"\nCould not inspect original CSV: {error}"
            )
    else:
        print(
            "\nOriginal V_DRONE_004_movement.csv not found. "
            "No inferred connection was drawn."
        )

    ax.text(
        0.02,
        0.02,
        "EXPERIMENTAL: IDs manually reconnected; "
        "dashed line is inferred",
        transform=ax.transAxes,
        fontsize=9,
        bbox=dict(
            boxstyle="round",
            facecolor="white",
            alpha=0.9
        )
    )

elif len(track_ids) > 1:
    ax.text(
        0.02,
        0.02,
        "Multiple IDs: identity continuity is not confirmed",
        transform=ax.transAxes,
        fontsize=9,
        bbox=dict(
            boxstyle="round",
            facecolor="white",
            alpha=0.9
        )
    )


# ==================================================
# 6. LABEL, SAVE AND DISPLAY
# ==================================================
ax.set_title(f"Hawkeye Movement Trajectory - {video_name}")
ax.set_xlabel("Horizontal position (pixels)")
ax.set_ylabel("Vertical position (pixels)")

# Image coordinates increase downward.
ax.invert_yaxis()
ax.grid(True, alpha=0.35)
ax.legend(fontsize=8, loc="best")

fig.tight_layout()

try:
    fig.savefig(graph_path, dpi=160)
    print(f"\nTrajectory graph saved to:\n{graph_path}")
except Exception as error:
    print(f"ERROR: Could not save graph: {error}")
    plt.close(fig)
    sys.exit(1)

plt.show()
