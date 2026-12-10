import unittest

from evaluation.identity_consistency import Box, compare, matching_ids


class ConsistencyTests(unittest.TestCase):
    def test_matches_overlapping_boxes(self):
        expected = Box(10, 10, 8, 6)
        observations = [(1, Box(11, 10, 8, 6)), (2, Box(30, 30, 8, 6))]
        self.assertEqual(matching_ids(expected, observations), [1])

    def test_distinguishes_changes_from_unresolved_observations(self):
        self.assertEqual(compare([1], [1]), "retained")
        self.assertEqual(compare([1], [8]), "changed")
        self.assertEqual(compare([1], []), "inconclusive")
        self.assertEqual(compare([1, 2], [2]), "inconclusive")
