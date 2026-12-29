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


def turn_similarity(tail, head):
    """Require a consistent changed view across multiple observations."""
    if min(len(tail), len(head)) < 3:
        return 0
    scores = []
    for a, color, w, h in tail:
        for b, other, width, height in head:
            if (np.max(np.abs(color-other)) > 45 or
                    not .65 <= np.hypot(w, h)/np.hypot(width, height) <= 1.54):
                scores.append((0., 0., 0.))
                continue
            scores.append((np.sum(a * b), np.sum(a * np.fliplr(b)), np.sum(a * np.flip(b))))
    return float(np.max(np.median(scores, axis=0)))


class ReturnMatcher:
    def __init__(self, fps):
        self.short_gap = round(fps)
        self.turn_gap = max(1, int(.3 * fps))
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

    @staticmethod
    def turn_geometry(a, b):
        x, y, r, bottom = a
        u, v, right, end = b
        w, h, w2, h2 = r-x, bottom-y, right-u, end-v
        if min(w, h, w2, h2) <= 0:
            return False
        span, other = np.hypot(w, h), np.hypot(w2, h2)
        distance = np.hypot(x+r-u-right, y+bottom-v-end)/2
        return (distance <= .38 * min(span, other) and .65 <= span/other <= 1.54
                and .3 <= (w*h)/(w2*h2) <= 3.33)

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
                gap = new.first - old.last
                turn = gap <= self.turn_gap and self.turn_geometry(old.last_box, new.initial_box)
                if turn or (gap <= self.short_gap and self.nearby(old.last_box, new.initial_box)):
                    # A view change is only evidence for a brief local split.
                    # Keep long-range re-identification and its thresholds intact.
                    local = score
                    if turn and score < .4:
                        changed = turn_similarity(tail, new.head)
                        if changed >= .8:
                            local = changed
                    close_in[raw].append((local, key))
                    close_out[key].append((local, raw))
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
