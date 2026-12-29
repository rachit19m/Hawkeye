"""Detect at native and reduced scales, retaining each observation only once."""
import cv2
import numpy as np
from ultralytics.engine.results import Boxes


def duplicate(a, b):
    x1, y1, x2, y2 = a[:4]
    l, t, r, bottom = b[:4]
    intersection = max(0, min(x2, r) - max(x1, l)) * max(0, min(y2, bottom) - max(y1, t))
    area = (x2 - x1) * (y2 - y1)
    other = (r - l) * (bottom - t)
    distance = np.hypot((x1+x2-l-r)/2, (y1+y2-t-bottom)/2)
    return (intersection > .55 * (area + other - intersection)
            or (intersection > .65 * min(area, other) and distance < .32 * max(x2-x1, r-l)))


def isolated(gray, box):
    """Compare edge density inside a candidate with its outer ring."""
    x, y, r, b = box[:4]
    cols = np.clip((x + (np.arange(24) + .5) * (r-x)/24).astype(int), 0, gray.shape[1]-1)
    rows = np.clip((y + (np.arange(24) + .5) * (b-y)/24).astype(int), 0, gray.shape[0]-1)
    edges = np.abs(np.diff(gray[np.ix_(rows, cols)].astype(np.int16), axis=1)) > 16
    interior = edges[3:-3, 3:-3]
    outer = (edges.sum() - interior.sum()) / (edges.size - interior.size)
    return bool(interior.sum() >= 3 and outer < max(.055, interior.mean() * .7))


VIEWS = [(160, 160, 288), (480, 160, 248), (160, 480, 304), (480, 480, 272)]


class ScaleDetector:
    def __init__(self, model, confidence):
        self.model = model
        self.confidence = confidence
        self.extra_until = self.next_probe = 0

    def detect(self, frame, seconds):
        height, width = frame.shape[:2]
        scale = 640 / max(width, height)
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        # Keep the ordinary full-frame pass. Probe a compact view for large
        # objects that exceed the size range learned by the detector.
        images = [frame]
        if seconds <= self.extra_until or seconds >= self.next_probe:
            # Four close-up scales share a single model invocation.
            padded = np.full((640, 640, 3), 114, dtype=np.uint8)
            full = padded.copy()
            w, h = max(1, round(width*scale)), max(1, round(height*scale))
            top, left = (640-h)//2, (640-w)//2
            full[top:top+h, left:left+w] = cv2.resize(frame, (w, h))
            for x, y, side in VIEWS:
                offset = side//2
                padded[y-offset:y+offset, x-offset:x+offset] = cv2.resize(
                    full, (side, side), interpolation=cv2.INTER_AREA)
            images.append(padded)
            self.next_probe = seconds + .5

        boxes, metadata = [], []
        results = self.model.predict(images, imgsz=640, conf=self.confidence, iou=.55,
                                     verbose=False, rect=False)
        for index, result in enumerate(results):
            for row in result.boxes.data.cpu().numpy().copy():
                if index:
                    cell = int(row[0]+row[2] >= 640) + 2*int(row[1]+row[3] >= 640)
                    x, y, side = VIEWS[cell]
                    centered = (row[:4] - [x, y, x, y]) * (640/side)
                    row[:4] = (centered + [320-left, 320-top]*2) / scale
                    if not (0 <= (row[0]+row[2])/2 < width and 0 <= (row[1]+row[3])/2 < height):
                        continue
                    row[:4] = np.clip(row[:4], 0, [width, height, width, height])
                if any(duplicate(row, old) for old in boxes):
                    continue
                clean = isolated(gray, row)
                if index and clean:
                    self.extra_until = seconds + .5
                metadata.append(("compact" if index else "full", clean))
                boxes.append(row)
        return Boxes(np.asarray(boxes, dtype=np.float32).reshape((-1, 6)), frame.shape[:2]), metadata


class TrackEvidence:
    """Accumulate centered foreground support and normalized patch similarity."""
    def __init__(self):
        self.previous = None
        self.coherent = self.supported = self.strong = self.count = 0

    def observe(self, gray, box):
        x, y, right, bottom, score = box[:5]
        grid = (np.arange(24)+.5)/24
        ix = np.clip((x+grid*(right-x)).astype(int), 0, gray.shape[1]-1)
        iy = np.clip((y+grid*(bottom-y)).astype(int), 0, gray.shape[0]-1)
        patch = gray[np.ix_(iy, ix)].astype(float)
        mask = np.ones((24, 24), bool)
        mask[3:-3, 3:-3] = False
        diff = np.abs(patch - np.median(patch[mask])) > 32
        clutter = diff[mask].mean()
        support = (clutter < .12 and diff[7:17, 7:17].sum() >= 15
                   and diff.mean() > clutter+.035 and patch.std() > 12)
        self.supported += int(support)
        self.strong += int(score >= .8)
        patch -= patch.mean()
        length = np.linalg.norm(patch)
        if length:
            patch /= length
            if self.previous is not None:
                self.coherent += np.sum(self.previous * patch)
        self.previous = patch
        self.count += 1
        return bool(support)

    def confirmed(self, frame_count):
        n = self.count
        if n < min(3, frame_count):
            return False
        stable = n == 1 or self.coherent/(n-1) >= (.68 if n <= 5 else .61)
        return (stable and self.supported >= n*.4) or self.strong >= max(3, n*.5)
