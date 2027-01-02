"""Prepare privately reviewed Hawkeye crops for one-class object detection."""
import argparse
import base64
import hashlib
import io
import json
import math
from collections import Counter, defaultdict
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
            min(w, h) >= 3 and 0 <= x < x+w <= cw and 0 <= y < y+h <= ch, "Invalid attachment box")
    return f"0 {(x+w/2)/cw:.8f} {(y+h/2)/ch:.8f} {w/cw:.8f} {h/ch:.8f}\n"


def example(doc, frame):
    require(doc["version"] == 1 and not doc["manual"]["conflict"], "Unresolved review")
    matches = [n for n in doc["manual"]["reviews"] if n["frame"] == frame]
    images = [n for n in doc["frames"] if n["frame"] == frame]
    require(len(matches) == len(images) == 1, "Need one saved review and original crop")
    note, item = matches[0], images[0]
    require(item.get("source") == "measured", "Need new measured-frame export")
    require(type(frame) is int and frame >= 0 and item["segment"] and item["track"]
            and math.isfinite(item["seconds"]) and item["seconds"] >= 0,
            "Invalid frame identity or time")
    d, c = item["drone"], item["crop"]
    require(all(type(c[k]) is int and c[k] >= 0 for k in ("x","y","width","height"))
            and d["width"] >= 64 and d["height"] >= 32
            and all(c[k] <= d[k] and d[k]+d[size] <= c[k]+c[size]
                    for k, size in (("x","width"), ("y","height"))),
            "Drone too small or outside crop")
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
    return rgb, label(note), item


def prepare(manifest, output):
    require(not output.exists(), "Use a new output directory")
    groups, sources, seen, counts, records = {}, {}, set(), Counter(), []
    previews, provenance, assignments = defaultdict(list), {}, {}
    for row in json.loads(manifest.read_text(encoding="utf-8")):
        group, split = row["recording"].strip(), row["split"]
        require(split in SPLITS and group, "Need recording ID and split")
        require(row["approved"] is True and row["permission"].strip() and
                row["reviewer"].strip() and row["source"].strip(), "Missing independent review or rights")
        require(groups.setdefault(group, split) == split, "Recording split leakage")
        source = row["source"].strip()
        require(assignments.setdefault(source, group) == group,
                "One source assigned to multiple recordings")
        doc = json.loads((manifest.parent / row["export"]).read_text(encoding="utf-8"))
        require(doc["analysis"] and sources.setdefault(doc["analysis"], group) == group,
                "One analysis assigned to multiple recordings")
        frames = row["frames"]
        require(frames, "No approved frames")
        for frame in frames:
            image, txt, item = example(doc, frame)
            digest = hashlib.sha256(image.tobytes()).hexdigest()
            require(digest not in seen, "Duplicate crop")
            # Conservative cross-split screen for resized or recompressed copies.
            thumb = image.resize((16, 16), Image.Resampling.BOX).tobytes()
            # A mean absolute difference <= 3 also bounds the difference of
            # means. Most unrelated scenes can be skipped without a pixel scan.
            bucket = sum(thumb) // (3*len(thumb))
            for other in SPLITS:
                if other == split:
                    continue
                for b in range(bucket-1, bucket+2):
                    for prior in previews.get((other, b), ()):
                        require(sum(abs(x-y) for x,y in zip(thumb, prior)) > 3*len(thumb),
                                "Potential near-duplicate across splits")
            previews[split, bucket].append(thumb)
            seen.add(digest)
            provenance[digest] = dict(
                split=split, recording=group, analysis=doc["analysis"],
                source=item["source"], size=list(image.size),
                track=item["track"], segment=item["segment"], frame=frame,
                seconds=item["seconds"], drone=item["drone"], crop=item["crop"],
                label=txt.strip(),
            )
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
    (output / "index.json").write_text(json.dumps(provenance, indent=2), encoding="utf-8")
    config = {"path": str(output.resolve()), "names": ["external_object"],
              **{s: "images/" + s for s in SPLITS}}
    (output / "data.yaml").write_text(json.dumps(config), encoding="utf-8")
    return {s: {"positive_recordings":len({p["recording"] for p in provenance.values()
                                          if p["split"] == s and p["label"]}),
                "negative_recordings":len({p["recording"] for p in provenance.values()
                                          if p["split"] == s and not p["label"]}),
                "recordings": list(groups.values()).count(s),
                "positive": counts[s, True], "negative": counts[s, False]} for s in SPLITS}


def verify(folder):
    """Recheck the actual files consumed by YOLO, including extra files and relabeling."""
    index = json.loads((folder / "index.json").read_text(encoding="utf-8"))
    recordings, analyses = {}, {}
    require(all(r["split"] in SPLITS for r in index.values()), "Unknown split")
    for split in SPLITS:
        subset = {k for k, row in index.items() if row["split"] == split}
        for kind, suffix in (("images", ".png"), ("labels", ".txt")):
            actual = {p.relative_to(folder / kind / split).as_posix()
                      for p in (folder / kind / split).rglob("*") if p.is_file()}
            require(actual == {k + suffix for k in subset}, "Unexpected or missing files")
        for digest in subset:
            row = index[digest]
            require(row["source"] == "measured", "Unexpected evidence source")
            require(analyses.setdefault(row["analysis"], row["recording"]) == row["recording"],
                    "One analysis assigned to multiple recordings")
            require(recordings.setdefault(row["recording"], split) == split,
                    "Recording split leakage")
            with Image.open(folder / "images" / split / (digest + ".png")) as image:
                require(list(image.size) == row["size"], "Crop size changed")
                require(hashlib.sha256(image.convert("RGB").tobytes()).hexdigest() == digest,
                        "Image changed after preparation")
            txt = (folder / "labels" / split / (digest + ".txt")).read_text(encoding="utf-8")
            require(row["label"] == txt.strip(), "Label changed after preparation")
    return index


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(json.dumps(prepare(args.manifest, args.output), indent=2))
