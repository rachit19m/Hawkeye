import unittest

import numpy as np

from reidentification import ReturnMatcher


class TestReturns(unittest.TestCase):
    def setUp(self):
        self.matcher = ReturnMatcher(10)

    def segment(self, raw, start, style="horizontal", count=5):
        image = np.zeros((64, 64, 3), dtype=np.uint8)
        if style == "horizontal":
            image[20:40, 10:50] = 230
        if style == "vertical":
            image[10:50, 20:40] = 230
        for frame in range(start, start + count):
            self.matcher.observe(raw, frame, image, (10, 10, 50, 50))

    def test_return(self):
        self.segment(1, 0)
        self.segment(3, 55)
        self.assertEqual(self.matcher.links(), {3: 1})

    def test_ambiguous_source(self):
        self.segment(1, 0)
        self.segment(2, 0)
        self.segment(3, 55)
        self.assertFalse(self.matcher.links())

    def test_ambiguous_return(self):
        self.segment(1, 0)
        self.segment(2, 55)
        self.segment(3, 55)
        self.assertFalse(self.matcher.links())

    def test_rejections(self):
        for start, style, count in [(55, "vertical", 5), (55, "blank", 5),
                                    (55, "horizontal", 2), (3, "horizontal", 5),
                                    (110, "horizontal", 5)]:
            with self.subTest(start=start, style=style, count=count):
                self.matcher = ReturnMatcher(10)
                self.segment(1, 0)
                self.segment(2, start, style, count)
                self.assertFalse(self.matcher.links())

    def test_return_while_another_drone_remains_visible(self):
        self.segment(1, 0)
        self.segment(2, 0, "vertical", count=70)
        self.segment(3, 55)
        self.assertEqual(self.matcher.links(), {3: 1})

    def test_short_gap_needs_unique_nearby_match(self):
        from unittest.mock import patch

        with patch("reidentification.similarity", return_value=.55):
            self.segment(1, 0)
            self.segment(3, 12)
            self.assertEqual(self.matcher.links(), {3: 1})
            self.segment(2, 0)
            self.assertFalse(self.matcher.links())
            self.assertFalse(ReturnMatcher.nearby((0, 0, 20, 20), (50, 50, 70, 70)))

    def test_turn_with_asymmetric_silhouette(self):
        image = np.zeros((72, 72, 3), dtype=np.uint8)
        image[24:48, 19:28] = 230
        image[30:36, 28:50] = 170
        for frame in range(5):
            self.matcher.observe(1, frame, image, (12, 12, 60, 60))
            self.matcher.observe(3, frame + 6, np.fliplr(image), (12, 12, 60, 60))
        self.assertEqual(self.matcher.links(), {3: 1})

    def test_turn_does_not_join_unrelated_nearby_shapes(self):
        self.segment(1, 0)
        self.segment(2, 6, "vertical")
        self.assertFalse(self.matcher.links())

    def test_profile_change_is_local_and_time_limited(self):
        import cv2

        wide = np.zeros((72, 72, 3), dtype=np.uint8)
        wide[22:49, 20:30] = 230
        narrow = np.zeros_like(wide)
        narrow[12:60, 27:45] = cv2.resize(wide[12:60, 12:60], (18, 48))
        for start in (6, 11):
            matcher = ReturnMatcher(10)
            for frame in range(5):
                matcher.observe(1, frame, wide, (12, 12, 60, 60))
                matcher.observe(2, frame+start, narrow, (27, 12, 45, 60))
            self.assertEqual(matcher.links(), {2: 1} if start == 6 else {})
