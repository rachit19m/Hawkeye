import unittest

from track_ids import number_tracks


class TrackNumbering(unittest.TestCase):
    def test_skips_rejected_tracks_and_resets_per_video(self):
        for raw in [6, 44]:
            rows = [{"drone_id": raw}]
            self.assertEqual(number_tracks(rows, {}), ({raw: 1}, {}))
            self.assertEqual(rows, [{"drone_id": 1, "reid_id": 1, "raw_id": raw}])
        self.assertEqual(number_tracks([], {}), ({}, {}))

    def test_returns_keep_their_number_and_do_not_consume_the_next_one(self):
        rows = [{"drone_id": raw} for raw in [6, 8, 4, 8, 20]]
        display, links = number_tracks(rows, {8: 6})
        self.assertEqual(display, {6: 1, 8: 1, 4: 2, 20: 3})
        self.assertEqual(links, {4: 1})
        self.assertEqual([r["reid_id"] for r in rows], [1, 1, 2, 1, 3])
        self.assertEqual([r["drone_id"] for r in rows], [1, 4, 2, 4, 3])
        self.assertEqual([r["raw_id"] for r in rows], [6, 8, 4, 8, 20])
