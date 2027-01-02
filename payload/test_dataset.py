import base64
import io
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from dataset import prepare, SPLITS


class DatasetTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.out = self.root / "prepared"
        self.rows = []
        for i, split in enumerate(SPLITS):
            frames, notes = [], []
            for j in range(2):
                with io.BytesIO() as data:
                    Image.new("RGB", (80, 80), (30*i, 40*j, 50)).save(data, format="PNG")
                    image = "data:image/png;base64," + base64.b64encode(data.getvalue()).decode()
                sample = dict(track="1", segment="1", flags=[], frame=j, seconds=j,
                              crop=dict(x=10, y=20, width=80, height=80), drone=dict(x=16,y=25,width=66,height=38), source="measured")
                frames.append(dict(**sample, image=image))
                notes.append(dict(**sample, decision="suspected" if j else "clear"))
                if j:
                    notes[-1]["attachment"] = dict(x=40, y=50, width=20, height=20)
            doc = dict(analysis=split, version=1, track="1", frames=frames,
                       manual=dict(conflict=False, reviews=notes))
            (self.root / split).write_text(json.dumps(doc))
            self.rows.append(dict(recording=split, export=split, frames=[0, 1], split=split,
                                  source="source-"+split, reviewer="test", approved=True, permission="fixture"))

    def build(self):
        manifest = self.root / "index.json"
        manifest.write_text(json.dumps(self.rows))
        return prepare(manifest, self.out)

    def test_export(self):
        self.assertEqual(self.build()["test"]["positive"], 1)
        labels = sorted(p.read_text() for p in (self.out / "labels/test").glob("*.txt"))
        self.assertEqual(labels, ["", "0 0.50000000 0.50000000 0.25000000 0.25000000\n"])

    def test_safeguards(self):
        for change in [dict(recording="train"), dict(approved=False), dict(frames=[0]),
                       dict(frames=[1, 1]), dict(frames=[3]), dict(permission="")]:
            self.rows[1] = {**self.rows[1], **change}
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.build()
            self.assertFalse(self.out.exists())
            self.rows[1] = {**self.rows[0], "recording":"val", "export":"val", "split":"val", "source":"source-val"}

    def test_ambiguous_and_invalid(self):
        path = self.root / "test"
        original = path.read_text()
        for patch in [dict(flags=["Too small"]), dict(decision="insufficient"),
                      dict(attachment=dict(x=20, y=30, width=1, height=5)),
                      dict(attachment=dict(x=0, y=0, width=100, height=80))]:
            doc = json.loads(original)
            doc["manual"]["reviews"][1].update(patch)
            path.write_text(json.dumps(doc))
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                self.build()

    def test_detector_refuses_empty_split_before_loading_weights(self):
        from detector import run
        self.build()
        checkpoint = self.root / "unused.pt"
        checkpoint.touch()
        for label in (self.out / "labels/test").glob("*.txt"):
            label.write_text("")
        with self.assertRaisesRegex(ValueError, "Missing positive"):
            run("evaluate", self.out, checkpoint, self.root / "results", 1)

    def test_reject_motion_and_source_alias(self):
        path = self.root / "test"
        doc = json.loads(path.read_text())
        self.rows[2]["source"] = "source-train"
        with self.assertRaisesRegex(ValueError, "One source"):
            self.build()
        self.rows[2]["source"] = "source-test"
        doc["frames"][1]["source"] = "motion"
        path.write_text(json.dumps(doc))
        with self.assertRaisesRegex(ValueError, "measured"):
            self.build()

    def test_reject_cross_split_near_duplicate(self):
        path = self.root / "val"
        doc = json.loads(path.read_text())
        with io.BytesIO() as data:
            Image.new("RGB", (80, 80), (2, 0, 50)).save(data, format="PNG")
            doc["frames"][0]["image"] = "data:image/png;base64," + base64.b64encode(data.getvalue()).decode()
        path.write_text(json.dumps(doc))
        with self.assertRaisesRegex(ValueError, "near-duplicate"):
            self.build()

    def test_recheck_files(self):
        from dataset import verify
        self.build()
        self.assertEqual(len(verify(self.out)), 6)
        path = next((self.out / "labels" / "test").glob("*.txt"))
        path.write_text("0 0.1 0.1 0.2 0.2")
        with self.assertRaisesRegex(ValueError, "Label changed"):
            verify(self.out)

    def test_validation_and_evaluation_use_separate_recordings(self):
        from contextlib import redirect_stdout
        from unittest.mock import MagicMock, patch
        from detector import run
        self.build()
        checkpoint = self.root / "fixture.pt"
        checkpoint.touch()
        engine = MagicMock()
        model = engine.YOLO.return_value
        model.task = "detect"
        model.names = {0: "external_object"}
        result = MagicMock()
        result.boxes.conf.tolist.return_value = []
        result.boxes.xywhn.tolist.return_value = []
        model.predict.return_value = [result]
        for mode, split in (("validate", "val"), ("evaluate", "test")):
            model.reset_mock()
            with patch.dict("sys.modules", ultralytics=engine), redirect_stdout(io.StringIO()) as out:
                run(mode, self.out, checkpoint, self.root / mode, 1)
            report = json.loads(out.getvalue())
            self.assertEqual(list(report["audit"]["by_recording"]), [split])
            self.assertEqual(model.val.call_args.kwargs["split"], split)
            self.assertEqual(model.predict.call_count, 2)
            self.assertTrue(all(Path(call.args[0]).parent.name == split
                                for call in model.predict.call_args_list))
