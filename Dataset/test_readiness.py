import tempfile
import unittest
from pathlib import Path

from Dataset.check_readiness import check_manifest_files, check_split_labels, find_label_conflicts


class ManifestIntegrityTests(unittest.TestCase):
    def test_accepts_exact_git_blob_and_detects_changed_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sample = root / "sample.jpg"
            sample.write_bytes(b"hello\n")
            row = {"source_path": "sample.jpg", "git_blob_sha": "ce013625030ba8dba906f756967f9e9ca394464a"}
            self.assertEqual(check_manifest_files(root, [row]), [])
            sample.write_bytes(b"hullo\n")
            self.assertEqual(check_manifest_files(root, [row]), ["sample.jpg: bytes differ from the recorded Git blob"])

    def test_reports_missing_files_duplicate_paths_and_outside_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            missing = {"source_path": "missing.jpg", "git_blob_sha": ""}
            outside = {"source_path": "../outside.jpg", "git_blob_sha": ""}
            self.assertEqual(check_manifest_files(Path(directory), [missing, missing, outside]), [
                "missing.jpg: missing or unreadable",
                "missing.jpg: duplicate inventory path",
                "../outside.jpg: expected a repository-relative path",
            ])

    def test_checks_copied_split_labels(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            labels = root / "validation_labels"
            labels.mkdir()
            (labels / "ok.txt").write_text("0 0.5 0.5 0.2 0.2")
            (labels / "bad.txt").write_text("0 0.5 0.5 -0.2 0.2")
            (labels / "orphan.txt").write_text("0 0.5 0.5 0.2 0.2")
            rows = [{"source_path": f"validation/{name}.jpg"} for name in ("ok", "bad", "missing")]
            self.assertEqual(check_split_labels(root, rows, {"validation/": "validation_labels"}), {
                "missing": ["validation_labels/missing.txt"],
                "invalid": ["validation_labels/bad.txt"],
                "orphan": ["validation_labels/orphan.txt"],
            })

    def test_duplicate_image_labels_compare_box_values(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            canonical = root / "drone_training/labels/frame.txt"
            copied = root / "drone_training/test_labels/frame.txt"
            for path in (canonical, copied):
                path.parent.mkdir(parents=True)
            canonical.write_text("0 .5 .5 .1 .1\n0 .6 .5 .1 .1")
            copied.write_text("0 0.60 .5 .1 .1\n0 .5 .5 .1 .1\n")
            rows = [
                {"source_path": "drone_training/images/frame.jpg", "git_blob_sha": "same"},
                {"source_path": "drone_training/test_images/frame.jpg", "git_blob_sha": "same"},
            ]
            self.assertEqual(find_label_conflicts(root, rows), [])
            copied.write_text("0 .5 .5 .2 .1\n0 .6 .5 .1 .1")
            self.assertEqual(find_label_conflicts(root, rows), [{
                "git_blob_sha": "same",
                "label_paths": [
                    "drone_training/labels/frame.txt",
                    "drone_training/test_labels/frame.txt",
                ],
            }])
