import shutil
import subprocess
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from pathlib import Path
from unittest.mock import patch

import cv2
from fastapi.testclient import TestClient

import backend_api


class ApiTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.uploads = self.root / "uploads"
        self.outputs = self.root / "outputs"
        self.uploads.mkdir()
        self.outputs.mkdir()
        self.enterContext(patch.multiple(backend_api, UPLOAD_DIR=self.uploads, OUTPUT_DIR=self.outputs))
        self.client = self.enterContext(TestClient(backend_api.app))

    def upload(self, data, name="test.mp4"):
        return self.client.post("/upload", files={"file": (name, data)})

    def test_upload_rejections_leave_no_files(self):
        self.assertEqual(self.upload(b"").status_code, 400)
        self.assertEqual(self.upload(b"abc", "bad.txt").status_code, 400)
        with patch.object(backend_api, "MAX_FILE_SIZE", 2):
            self.assertEqual(self.upload(b"abc").status_code, 413)
        self.assertEqual(list(self.uploads.iterdir()), [])

    def test_upload_storage_failure_is_sanitized(self):
        missing_directory = self.root / "missing"
        with patch.object(backend_api, "UPLOAD_DIR", missing_directory):
            with self.assertLogs("backend_api", level="ERROR"):
                response = self.upload(b"example")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json(), {"detail": "Video upload could not be saved."})
        self.assertFalse(missing_directory.exists())
        self.assertEqual(list(self.uploads.iterdir()), [])

    def test_invalid_settings_and_media(self):
        upload = self.upload(b"not a video").json()
        url = f"/process/{upload['saved_as']}"
        for options in (
            {"confidence_threshold": 0.01},
            {"confidence_threshold": 1.1},
            {"persistence_frames": 1.5},
        ):
            with self.subTest(options=options):
                self.assertEqual(self.client.post(url, json=options).status_code, 422)
        response = self.client.post(url)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(list(self.outputs.iterdir()), [])

    def test_processing_without_options_reports_defaults(self):
        upload = self.upload(b"example video").json()
        with patch.object(backend_api, "process_video", return_value={"status": "completed"}) as process:
            response = self.client.post(f"/process/{upload['saved_as']}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["analysis_options"], {
            "confidence_threshold": 0.10,
            "persistence_frames": 30,
        })
        self.assertEqual(process.call_args.kwargs["confidence"], 0.10)
        self.assertEqual(process.call_args.kwargs["persistence_frames"], 30)

    def test_processing_error_is_sanitized_and_partial_outputs_removed(self):
        upload = self.upload(b"video bytes").json()

        def fail(_, *, output_dir, **options):
            output_dir.mkdir()
            (output_dir / "partial.csv").touch()
            raise RuntimeError("internal error details")

        with patch.object(backend_api, "process_video", side_effect=fail):
            with self.assertLogs("backend_api", level="ERROR"):
                response = self.client.post(f"/process/{upload['saved_as']}")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json(), {"detail": "Video processing failed."})
        self.assertEqual(list(self.outputs.iterdir()), [])

    def test_busy_processing_can_be_retried_without_reuploading(self):
        url = f"/process/{self.upload(b'example video').json()['saved_as']}"
        entered = Event()
        finish = Event()

        def process(*args, **kwargs):
            entered.set()
            if not finish.wait(10):
                raise RuntimeError("test did not release processing")
            return {"status": "completed"}

        with patch.object(backend_api, "process_video", side_effect=process) as mocked:
            with ThreadPoolExecutor(max_workers=1) as executor:
                first = executor.submit(self.client.post, url)
                try:
                    self.assertTrue(entered.wait(5))
                    busy = self.client.post(url)
                    self.assertEqual(busy.status_code, 503)
                    self.assertEqual(busy.headers["retry-after"], "10")
                    self.assertEqual(mocked.call_count, 1)
                    self.assertEqual(self.client.get("/health").status_code, 200)
                finally:
                    finish.set()
                self.assertEqual(first.result(timeout=5).status_code, 200)
            self.assertEqual(self.client.post(url).status_code, 200)
            self.assertEqual(mocked.call_count, 2)

    def test_real_upload_processing_and_playback_range(self):
        video = self.root / "fixture.mp4"
        frame = cv2.imread("drone_training/images/frame_0000.jpg")
        self.assertIsNotNone(frame)
        writer = cv2.VideoWriter(str(video), cv2.VideoWriter_fourcc(*"mp4v"), 10, frame.shape[1::-1])
        self.assertTrue(writer.isOpened())
        try:
            for index in range(4):
                writer.write(cv2.imread(f"drone_training/images/frame_{index:04d}.jpg"))
        finally:
            writer.release()
        upload = self.upload(video.read_bytes())
        self.assertEqual(upload.status_code, 200)
        url = f"/process/{upload.json()['saved_as']}"
        response = self.client.post(url, json={"confidence_threshold": 0.2, "persistence_frames": 2})
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result["frames_processed"], 4)
        self.assertEqual(result["analysis_options"], {
            "confidence_threshold": 0.2,
            "persistence_frames": 2,
        })
        import csv
        self.assertEqual(result["fps"], 10)
        audit = self.client.get(result["audit_csv"]).text
        records = list(csv.DictReader(audit.splitlines()))
        self.assertEqual({int(row["frame"]) for row in records}, set(range(4)))
        self.assertEqual(sum(bool(row["output_id"]) for row in records), result["detections"])
        self.assertGreater(result["detections"], 0)
        self.assertIn("PERSISTENT", result["tracks"][0]["assessment"])
        self.assertTrue(self.client.get(result["movement_csv"]).text.startswith("frame,drone_id,"))
        self.assertEqual(self.client.get(result["trajectory_plot"]).headers["content-type"], "image/png")
        video_range = self.client.get(result["annotated_video"], headers={"Range": "bytes=0-15"})
        self.assertEqual(video_range.status_code, 206)
        self.assertTrue(video_range.headers["content-disposition"].startswith("inline"))
        self.assertEqual(len(video_range.content), 16)
        download = self.client.get(result["annotated_video"], params={"download": "true"})
        self.assertTrue(download.headers["content-disposition"].startswith("attachment"))
        if shutil.which("ffmpeg") and shutil.which("ffprobe"):
            saved_video = self.root / "annotated.mp4"
            saved_video.write_bytes(download.content)
            codec = subprocess.check_output(
                ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                 "stream=codec_name", "-of", "default=nw=1:nk=1", str(saved_video)],
                text=True,
            )
            self.assertEqual(codec.strip(), "h264")
