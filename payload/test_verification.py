import unittest

from verification import audit


BOX = [0.50, 0.50, 0.25, 0.25]
HIT = (0.9, BOX)
OFF = (0.95, [0.87, 0.50, 0.2, 0.2])


def frame(n, **kwargs):
    row = dict(recording="one", analysis="a", track="1", segment="1", frame=n,
               seconds=n/24, label="0 .5 .5 .25 .25",
               crop=dict(x=0, y=0, width=200, height=200),
               drone=dict(x=50, y=50, width=100, height=100))
    return {**row, **kwargs}


class VerificationTests(unittest.TestCase):
    def test_misses_duplicates_and_false_support(self):
        rows = {n: frame(n) for n in (0, 6, 12)}
        rows.update({n: frame(n, recording="two", label="") for n in (18, 24)})
        predictions = {0: [OFF, HIT, HIT], 6: [HIT], 12: [(.4, BOX)], 18: [HIT], 24: [HIT]}
        result = audit(rows, predictions, .5)
        self.assertEqual(result["recordings"], 2)
        self.assertEqual(result["totals"], dict(tp=2, fp=4, fn=1, repeated_hits=1,
                         repeated_on_negatives=1, segments=2, negative_frames=2, positive_frames=3))
        self.assertEqual(result["by_recording"]["two"]["tp"], 0)

    def test_separate_identity_and_time(self):
        for changes in [dict(track="2"), dict(segment="2"), dict(analysis="b"),
                        dict(seconds=.249), dict(recording="two"), dict(frame=0)]:
            with self.subTest(changes=changes):
                rows = {0: frame(0), 1: frame(8, **changes)}
                result = audit(rows, {0: [HIT], 1: [HIT]}, .5)
                self.assertEqual(result["totals"]["repeated_hits"], 0)

    def test_inconsistent_boxes_and_missing_evidence(self):
        rows = {0: frame(0, label=""), 1: frame(8, label="")}
        for second in ([OFF], []):
            result = audit(rows, {0: [HIT], 1: second}, .5)
            self.assertEqual(result["totals"]["repeated_on_negatives"], 0)
        for guesses in ({0: [HIT]}, {0: [(float("nan"), BOX)], 1: []}):
            with self.assertRaises(ValueError):
                audit(rows, guesses, .5)
