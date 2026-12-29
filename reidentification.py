"""Conservative within-video appearance matching of completed BoT-SORT tracks."""
from collections import defaultdict, deque
from dataclasses import dataclass, field

import cv2
import numpy as np


@dataclass
class Segment:
    first: int
    last: int
    initial_box: tuple = ()
    last_box: tuple = ()
    head: list = field(default_factory=list)
    tail: deque = field(default_factory=lambda: deque(maxlen=5))


def describe(image, box):
    x, y, right, bottom = map(round, box)
    w, h = right - x, bottom - y
    if min(w, h) < 12 or min(x, y) <= 0 or right >= image.shape[1] or bottom >= image.shape[0]:
        return None
    patch = cv2.resize(image[y:bottom, x:right], (16, 16), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY).astype(np.float32)
    if gray.std() < 12:
        return None
    gray -= gray.mean()
    return gray / np.linalg.norm(gray), patch[4:12, 4:12].mean((0, 1)), w, h


def similarity(tail, head):
    # Require support from several independent observations on both sides.
    if min(len(tail), len(head)) < 3:
        return 0
    scores = []
    for a, color, w, h in tail:
        for b, other, width, height in head:
            if (not 0.65 <= w / width <= 1.55 or not 0.65 <= h / height <= 1.55
                    or np.max(np.abs(color - other)) > 45):
                scores.append(0)
            else:
                scores.append(float(np.sum(a * b)))
    return float(np.median(scores))


class ReturnMatcher:
    def __init__(self, fps):
        self.short_gap = round(fps)
        self.window = round(10 * fps)
        self.segments = {}

    def observe(self, raw, frame, image, box):
        segment = self.segments.setdefault(raw, Segment(frame, frame))
        if not segment.initial_box:
            segment.initial_box = tuple(box)
        segment.last_box = tuple(box)
        segment.last = frame
        feature = describe(image, box)
        if feature is not None:
            if frame - segment.first < 10 and len(segment.head) < 5:
                segment.head.append(feature)
            segment.tail.append((frame, feature))

    @staticmethod
    def nearby(a, b):
        # A nearby return after a short detector dropout must also match
        # in size. This never permits simultaneous segments to share an ID.
        x, y, r, bottom = a
        u, v, right, end = b
        w, h, w2, h2 = r-x, bottom-y, right-u, end-v
        if min(w, h, w2, h2) <= 0 or not (.6 <= w/w2 <= 1.67 and .6 <= h/h2 <= 1.67):
            return False
        distance = np.hypot(x+r-u-right, y+bottom-v-end)/2
        return distance <= .6*(w+h+w2+h2)/4

    def links(self):
        incoming, outgoing = defaultdict(list), defaultdict(list)
        close_in, close_out = defaultdict(list), defaultdict(list)
        ordered = sorted(self.segments.items(), key=lambda item: item[1].first)
        ends = sorted(self.segments.items(), key=lambda item: item[1].last)
        active = {}
        cursor = 0
        for raw, new in ordered:
            while cursor < len(ends) and ends[cursor][1].last < new.first:
                key, old = ends[cursor]
                active[key] = old
                cursor += 1
            for key, old in list(active.items()):
                if new.first - old.last > self.window:
                    del active[key]
                    continue
                tail = [f for frame, f in old.tail if old.last - frame < 10]
                score = similarity(tail, new.head)
                if (new.first-old.last <= self.short_gap and
                        self.nearby(old.last_box, new.initial_box)):
                    close_in[raw].append((score, key))
                    close_out[key].append((score, raw))
                if score >= 0.75:
                    incoming[raw].append((score, key))
                    outgoing[key].append((score, raw))

        def unique(options):
            ranked = sorted(options, reverse=True)
            if ranked and ranked[0][0] >= 0.85 and (
                    len(ranked) == 1 or ranked[0][0] - ranked[1][0] >= 0.10):
                return ranked[0][1]
            return None

        def neighbor(options):
            # Require exactly one plausible source and destination, with
            # repeated appearance evidence. Leave competing matches separate.
            if len(options) == 1 and options[0][0] >= .4:
                return options[0][1]
            return None

        links = {}
        for raw, _ in ordered:
            previous = unique(incoming[raw])
            if previous is not None and unique(outgoing[previous]) == raw:
                links[raw] = links.get(previous, previous)
            elif not incoming[raw]:
                near = neighbor(close_in[raw])
                if near is not None and not outgoing[near] and neighbor(close_out[near]) == raw:
                    links[raw] = links.get(near, near)
        return links
