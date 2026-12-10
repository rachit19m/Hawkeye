"""Compare tracker IDs on two independently annotated frames of one object."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Box:
    center_x: float
    center_y: float
    width: float
    height: float

    def iou(self, other):
        def overlap(center, span, other_center, other_span):
            return max(0, min(center + span / 2, other_center + other_span / 2)
                       - max(center - span / 2, other_center - other_span / 2))

        intersection = (
            overlap(self.center_x, self.width, other.center_x, other.width)
            * overlap(self.center_y, self.height, other.center_y, other.height)
        )
        union = self.width * self.height + other.width * other.height - intersection
        return intersection / union if union > 0 else 0


def matching_ids(expected, detections, minimum_iou=0.5):
    return sorted({track_id for track_id, box in detections if expected.iou(box) >= minimum_iou})


def compare(before_ids, after_ids):
    if len(before_ids) != 1 or len(after_ids) != 1:
        return "inconclusive"
    return "retained" if before_ids[0] == after_ids[0] else "changed"
