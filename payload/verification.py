"""Audit one-class predictions on reviewed crops. Never classifies unobserved frames."""
from collections import Counter, defaultdict
from math import dist, isfinite


def iou(a, b):
    """Normalized center x, center y, width, height."""
    def overlap(i):
        end = min(a[i]+a[i+2]/2, b[i]+b[i+2]/2)
        start = max(a[i]-a[i+2]/2, b[i]-b[i+2]/2)
        return max(0, end-start)
    intersection = overlap(0)*overlap(1)
    return intersection / (a[2]*a[3]+b[2]*b[3]-intersection)


def relative(row, box):
    c, d = row["crop"], row["drone"]
    return tuple((c[k]+box[i]*c[size]-d[k])/d[size]
                 for i, (k, size) in enumerate((("x", "width"), ("y", "height"))))


def repeated(points):
    ordered = sorted(points)
    return any(t-s >= 0.25 and j > i and dist(x, y) <= 0.35
               for pos, (s, i, x) in enumerate(ordered)
               for t, j, y in ordered[pos+1:])


def audit(rows, predictions, threshold):
    """One independently annotated object at most per crop. Count all extra boxes."""
    if not rows or rows.keys() != predictions.keys() or not 0 < threshold <= 1:
        raise ValueError("Need all predictions and a threshold in (0,1]")
    counts = defaultdict(Counter)
    segments = defaultdict(lambda: defaultdict(list))
    for key, row in rows.items():
        recording = row["recording"]
        stats = counts[recording]
        segment = segments[recording, row["analysis"], row["track"], row["segment"]]
        truth = list(map(float, row["label"].split()[1:]))
        stats["positive_frames" if truth else "negative_frames"] += 1
        hit = False
        for score, box in sorted(predictions[key], key=lambda pred: pred[0], reverse=True):
            if (not 0 <= score <= 1 or len(box) != 4 or
                    not all(isfinite(v) and 0 <= v <= 1 for v in box) or min(box[2:]) <= 0):
                raise ValueError("Invalid prediction")
            if score < threshold:
                continue
            match = bool(truth) and not hit and iou(truth, box) >= 0.5
            stats["tp" if match else "fp"] += 1
            hit |= match
            if match or not truth:
                segment["hits" if match else "on_negatives"].append(
                    (row["seconds"], row["frame"], relative(row, box)))
        if truth and not hit:
            stats["fn"] += 1
    for (recording, *_), groups in segments.items():
        stats = counts[recording]
        stats["segments"] += 1
        for name in ("hits", "on_negatives"):
            stats["repeated_" + name] += int(repeated(groups[name]))
    names = ("positive_frames", "negative_frames", "tp", "fp", "fn", "segments",
             "repeated_hits", "repeated_on_negatives")
    return dict(threshold=threshold, iou=0.5, recordings=len(counts),
                totals={k: sum(c[k] for c in counts.values()) for k in names},
                by_recording={r: {k: c[k] for k in names} for r, c in counts.items()})
