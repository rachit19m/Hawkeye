"""Audit Hawkeye's manifest, original YOLO box geometry and legacy splits."""

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path, PurePosixPath


CLASSES = ("Drone", "Other_Flying_Objects")
SPLIT_FOLDERS = {
    "train": {
        "drone_training/images/train/": "drone_training/labels/train",
        "drone_training/train_images/": "drone_training/train_labels",
    },
    "validation": {"drone_training/images/val/": "drone_training/labels/val"},
    "test": {
        "drone_training/images/test/": "drone_training/labels/test",
        "drone_training/test_images/": "drone_training/test_labels",
    },
}
LABEL_ROOT = "drone_training/labels"
SOURCE_IMAGE_ROOT = "drone_training/images"


def read_rows(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def check_manifest_files(root, rows):
    """Verify each inventory entry against the checkout without writing files."""
    root = root.resolve()
    seen = set()
    errors = []
    for row in rows:
        source = row["source_path"]
        relative = PurePosixPath(source)
        if source in seen:
            errors.append(f"{source}: duplicate inventory path")
            continue
        seen.add(source)
        if not source or relative.is_absolute() or ".." in relative.parts:
            errors.append(f"{source}: expected a repository-relative path")
            continue
        try:
            path = (root / relative).resolve(strict=True)
            if not path.is_relative_to(root) or not path.is_file():
                errors.append(f"{source}: expected a file inside the checkout")
                continue
            with path.open("rb") as stream:
                digest = hashlib.sha1(usedforsecurity=False)
                digest.update(f"blob {path.stat().st_size}\0".encode("ascii"))
                for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(chunk)
        except (OSError, RuntimeError):
            errors.append(f"{source}: missing or unreadable")
            continue
        if digest.hexdigest() != row["git_blob_sha"]:
            errors.append(f"{source}: bytes differ from the recorded Git blob")
    return errors


def check_box(text):
    try:
        class_id, center_x, center_y, width, height = map(float, text.split())
    except ValueError:
        return False
    return (
        class_id == 0
        and 0 < width <= 1
        and 0 < height <= 1
        and width / 2 <= center_x <= 1 - width / 2
        and height / 2 <= center_y <= 1 - height / 2
    )


def read_boxes(path):
    """Return valid boxes ordered by numeric value, or None for an invalid file."""
    try:
        rows = path.read_text(encoding="utf-8").strip().splitlines()
    except (OSError, UnicodeError):
        return None
    if not rows or not all(check_box(row) for row in rows):
        return None
    return tuple(sorted(tuple(map(float, row.split())) for row in rows))


def find_label_conflicts(root, rows):
    """Report byte-identical images whose valid labels describe different boxes."""
    label_folders = {f"{SOURCE_IMAGE_ROOT}/": LABEL_ROOT}
    for folders in SPLIT_FOLDERS.values():
        label_folders.update(folders)

    by_blob = defaultdict(dict)
    for row in rows:
        image = PurePosixPath(row["source_path"])
        prefix = f"{image.parent}/"
        if prefix not in label_folders:
            continue
        label = Path(label_folders[prefix]) / image.with_suffix(".txt").name
        boxes = read_boxes(root / label)
        if boxes is not None:
            by_blob[row["git_blob_sha"]][label.as_posix()] = boxes

    return [
        {"git_blob_sha": digest, "label_paths": sorted(labels)}
        for digest, labels in sorted(by_blob.items())
        if len(set(labels.values())) > 1
    ]


def check_split_labels(root, rows, folders):
    """Check the label files a legacy split would actually load."""
    problems = {"missing": [], "invalid": [], "orphan": []}
    for image_prefix, label_directory in folders.items():
        expected = {
            PurePosixPath(row["source_path"]).with_suffix(".txt").name
            for row in rows if row["source_path"].startswith(image_prefix)
        }
        directory = root / label_directory
        present = {path.name for path in directory.glob("*.txt") if path.is_file()}
        for category, names in (("missing", expected - present), ("orphan", present - expected)):
            problems[category].extend(f"{label_directory}/{name}" for name in sorted(names))
        for name in sorted(expected & present):
            if read_boxes(directory / name) is None:
                problems["invalid"].append(f"{label_directory}/{name}")
    return problems


def audit(root):
    dataset = root / "Dataset"
    rows = read_rows(dataset / "manifest.csv")
    file_errors = check_manifest_files(root, rows)
    by_blob = defaultdict(list)
    for row in rows:
        by_blob[row["git_blob_sha"]].append(row)

    problems = []
    canonical = []
    for digest, group in by_blob.items():
        sources = [row for row in group if row["is_alias"] == "no"]
        if len(sources) != 1:
            problems.append(f"{digest}: expected one canonical path")
            continue
        source = sources[0]
        canonical.append(source)
        for row in group:
            actual = (row["canonical_path"], row["status"], row["final_class"], row["source_group"])
            expected = (source["source_path"], source["status"], source["final_class"], source["source_group"])
            if actual != expected:
                problems.append(f"{row['source_path']}: canonical path or label metadata differs")
        verified = source["status"] == "verified"
        if (verified and source["final_class"] not in CLASSES) or (not verified and source["final_class"]):
            problems.append(f"{source['source_path']}: class does not match verification status")

    verified = [row for row in canonical if row["status"] == "verified"]
    class_counts = Counter(row["final_class"] for row in verified)
    source_counts = {}
    for label in CLASSES:
        source_counts[label] = len({
            row["source_group"] for row in verified
            if row["final_class"] == label and row["source_group"]
        })

    box_audit = Counter(valid=0, invalid=0, missing=0)
    for row in verified:
        path = PurePosixPath(row["source_path"])
        if row["final_class"] != "Drone" or path.parent.as_posix() != SOURCE_IMAGE_ROOT:
            continue
        label_file = root / LABEL_ROOT / path.with_suffix(".txt").name
        if not label_file.is_file():
            box_audit["missing"] += 1
            continue
        if read_boxes(label_file) is not None:
            box_audit["valid"] += 1
        else:
            box_audit["invalid"] += 1

    groups = {}
    hashes = {}
    split_labels = {}
    for split, folders in SPLIT_FOLDERS.items():
        subset = [row for row in rows if row["source_path"].startswith(tuple(folders))]
        split_labels[split] = check_split_labels(root, subset, folders)
        groups[split] = {row["source_group"] for row in subset if row["source_group"]}
        hashes[split] = {row["git_blob_sha"] for row in subset}
    overlaps = {}
    for first, second in combinations(SPLIT_FOLDERS, 2):
        overlaps[f"{first}/{second}"] = {
            "shared_image_blobs": len(hashes[first] & hashes[second]),
            "shared_source_groups": sorted(groups[first] & groups[second]),
        }
    label_conflicts = find_label_conflicts(root, rows)
    proposals = read_rows(dataset / "annotation_review.csv")
    blockers = []
    if file_errors:
        blockers.append("Resolve missing or changed files in the inventory.")
    if problems:
        blockers.append("Resolve manifest consistency errors.")
    if any(not class_counts[label] for label in CLASSES):
        blockers.append("Verify examples of both classes in the repository manifest.")
    if any(source_counts[label] < len(SPLIT_FOLDERS) for label in CLASSES):
        blockers.append("Verify enough independent source groups to populate all three splits.")
    if any(item["shared_image_blobs"] or item["shared_source_groups"] for item in overlaps.values()):
        blockers.append("Replace the overlapping legacy splits with source-disjoint splits.")
    if box_audit["missing"] or box_audit["invalid"]:
        blockers.append("Resolve missing or invalid canonical Drone labels.")
    if any(paths for report in split_labels.values() for paths in report.values()):
        blockers.append("Resolve missing, invalid or orphaned legacy split labels.")
    if label_conflicts:
        blockers.append("Resolve conflicting valid labels for byte-identical images.")
    open_proposals = sum(row["review_status"].startswith("proposed") for row in proposals)
    if open_proposals:
        blockers.append("Review the outstanding whole-object bounding box proposals.")

    return {
        "image_paths": len(rows),
        "unique_blobs": len(by_blob),
        "verified_class_counts": {label: class_counts[label] for label in CLASSES},
        "verified_source_group_counts": source_counts,
        "original_drone_box_geometry": dict(box_audit),
        "open_box_proposals": open_proposals,
        "legacy_split_overlaps": overlaps,
        "legacy_split_labels": split_labels,
        "duplicate_image_label_conflicts": label_conflicts,
        "manifest_file_errors": file_errors,
        "manifest_consistency_errors": problems,
        "dataset_readiness_blockers": blockers,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--require-ready", action="store_true", help="Also fail if dataset readiness blockers are present.")
    arguments = parser.parse_args()
    result = audit(arguments.root)
    print(json.dumps(result, indent=2))
    if result["manifest_file_errors"] or result["manifest_consistency_errors"]:
        raise SystemExit(1)
    if arguments.require_ready and result["dataset_readiness_blockers"]:
        raise SystemExit(1)
