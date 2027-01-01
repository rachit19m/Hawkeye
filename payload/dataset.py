"""Prepare privately reviewed Hawkeye crops for one-class object detection."""
import argparse
import base64
import hashlib
import io
import json
import math
from collections import Counter
from pathlib import Path

from PIL import Image


SPLITS = ("train", "val", "test")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def label(review):
    box, crop = review.get("attachment"), review["crop"]
    if review["decision"] == "clear":
        require(box is None, "Negative with an attachment box")
        return ""
    require(review["decision"] == "suspected" and box, "Missing attachment box")
    x, y = box["x"] - crop["x"], box["y"] - crop["y"]
    w, h = box["width"], box["height"]
    cw, ch = crop["width"], crop["height"]
    require(all(math.isfinite(n) for n in (x, y, w, h, cw, ch)) and
            0 <= x < x+w <= cw and 0 <= y < y+h <= ch, "Invalid attachment box")
    return f"0 {(x+w/2)/cw:.8f} {(y+h/2)/ch:.8f} {w/cw:.8f} {h/ch:.8f}\n"


def example(doc, frame):
    require(doc["version"] == 1 and not doc["manual"]["conflict"], "Unresolved review")
    matches = [n for n in doc["manual"]["reviews"] if n["frame"] == frame]
    images = [n for n in doc["frames"] if n["frame"] == frame]
    require(len(matches) == len(images) == 1, "Need one saved review and original crop")
    note, item = matches[0], images[0]
    require(not note["flags"] and not item["flags"], "Failed quality checks")
    require(note["track"] == doc["track"] and all(note[k] == item[k] for k in
            ("track", "segment", "crop", "drone", "seconds")), "Frame metadata mismatch")
    encoded = item["image"]
    prefix = "data:image/png;base64,"
    require(encoded.startswith(prefix) and len(encoded) <= 3000000, "Invalid PNG")
    raw = base64.b64decode(encoded[len(prefix):], validate=True)
    with Image.open(io.BytesIO(raw), formats=["PNG"]) as image:
        crop = item["crop"]
        w, h = crop["width"], crop["height"]
        require(w > 0 and h > 0, "Invalid crop dimensions")
        scale = min(1, 640/max(w, h))
        require(image.size == (math.ceil(w*scale), math.ceil(h*scale)), "Image size mismatch")
        rgb = image.convert("RGB")
    return rgb, label(note)


def prepare(manifest, output):
    require(not output.exists(), "Use a new output directory")
    groups, sources, seen, counts, records = {}, {}, set(), Counter(), []
    for row in json.loads(manifest.read_text(encoding="utf-8")):
        group, split = row["recording"].strip(), row["split"]
        require(split in SPLITS and group, "Need recording ID and split")
        require(row["approved"] is True and row["permission"].strip() and
                row["reviewer"].strip() and row["source"].strip(), "Missing independent review or rights")
        require(groups.setdefault(group, split) == split, "Recording split leakage")
        doc = json.loads((manifest.parent / row["export"]).read_text(encoding="utf-8"))
        require(doc["analysis"] and sources.setdefault(doc["analysis"], group) == group,
                "One analysis assigned to multiple recordings")
        frames = row["frames"]
        require(frames, "No approved frames")
        for frame in frames:
            image, txt = example(doc, frame)
            digest = hashlib.sha256(image.tobytes()).hexdigest()
            require(digest not in seen, "Duplicate crop")
            seen.add(digest)
            counts[split, bool(txt)] += 1
            records.append((split, digest, image, txt))
    for split in SPLITS:
        require(counts[split, True] and counts[split, False],
                f"Need reviewed positives and negatives in {split}")
    output.mkdir(parents=True)
    for split, digest, image, txt in records:
        for folder in ("images", "labels"):
            (output / folder / split).mkdir(parents=True, exist_ok=True)
        image.save(output / "images" / split / (digest + ".png"))
        (output / "labels" / split / (digest + ".txt")).write_text(txt, encoding="utf-8")
    config = {"path": str(output.resolve()), "names": ["external_object"],
              **{s: "images/" + s for s in SPLITS}}
    (output / "data.yaml").write_text(json.dumps(config), encoding="utf-8")
    return {s: {"recordings": list(groups.values()).count(s),
                "positive": counts[s, True], "negative": counts[s, False]} for s in SPLITS}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(json.dumps(prepare(args.manifest, args.output), indent=2))
