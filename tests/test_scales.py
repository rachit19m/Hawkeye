import unittest

import numpy as np

from scaled_detection import duplicate, isolated


class ScaleChecks(unittest.TestCase):
    def test_duplicate_scale_but_separate_neighbors(self):
        a = [10, 10, 30, 30]
        self.assertTrue(duplicate(a, [6, 6, 34, 34]))
        self.assertFalse(duplicate(a, [24, 10, 44, 30]))

    def test_texture_and_foreground(self):
        gray = np.zeros((64, 64), dtype=np.uint8)
        gray[22:42, 22:42] = 240
        self.assertTrue(isolated(gray, [10, 10, 54, 54]))
        noise = np.random.default_rng(7).integers(0, 256, (64, 64), dtype=np.uint8)
        self.assertFalse(isolated(noise, [10, 10, 54, 54]))

    def test_confirmation_keeps_stable_object_and_rejects_texture(self):
        from scaled_detection import TrackEvidence

        patch = np.zeros((64, 64), dtype=np.uint8)
        patch[20:44, 20:44] = 240
        noise = np.random.default_rng(7).integers(0, 256, (64, 64), dtype=np.uint8)
        for image, accepted in [(patch, True), (noise, False)]:
            track = TrackEvidence()
            for frame in range(6):
                track.observe(image, [8, 8, 56, 56, .6])
                self.assertEqual(track.confirmed(10), accepted and frame >= 2)
