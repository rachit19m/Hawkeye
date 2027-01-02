"""Local candidate fitting and one-shot evaluation. Never publish a checkpoint."""
import argparse
import json
import os
from pathlib import Path

from dataset import verify
from verification import audit


def run(mode, folder, checkpoint, destination, epochs, threshold=0.5):
    if mode not in ("train", "validate", "evaluate") or not 0 < threshold <= 1:
        raise ValueError("Unexpected mode or threshold")
    config = folder / "data.yaml"
    metadata = json.loads(config.read_text(encoding="utf-8"))
    if (metadata.get("names") != ["external_object"] or
            metadata.get("path") != str(folder.resolve())):
        raise ValueError("Use an unchanged dataset from dataset.py")
    if checkpoint.suffix != ".pt" or not checkpoint.is_file():
        raise ValueError("Supply a trusted local YOLO detector checkpoint")
    if destination.exists():
        raise ValueError("Use a new experiment folder")
    for split in ("train", "val", "test"):
        if metadata.get(split) != "images/" + split:
            raise ValueError("Unexpected split")
        paths = list((folder / "images" / split).glob("*.png"))
        present = {(folder / "labels" / split / p.with_suffix(".txt").name).stat().st_size > 0
                   for p in paths}
        if present != {False, True}:
            raise ValueError(f"Missing positive or negative labels in {split}")
    index = verify(folder)
    os.environ.update(YOLO_OFFLINE="true", WANDB_MODE="disabled",
                      COMET_MODE="DISABLED", CLEARML_OFFLINE_MODE="1")
    from ultralytics import YOLO
    model = YOLO(str(checkpoint.resolve()))
    if model.task != "detect":
        raise ValueError("Expected object detection weights")
    options = dict(data=str(config.resolve()), project=str(destination.resolve()),
                   name=mode, device="cpu", imgsz=640, batch=4, workers=0, plots=False)
    if mode == "train":
        model.train(**options, epochs=epochs, seed=42, amp=False, mosaic=0, mixup=0)
    else:
        if model.names != {0: "external_object"}:
            raise ValueError("Expected one attachment class")
        split = "val" if mode == "validate" else "test"
        metrics = model.val(**options, split=split)
        rows = {k: v for k, v in index.items() if v["split"] == split}
        predictions = {}
        for key in rows:
            path = folder / "images" / split / (key + ".png")
            result, = model.predict(str(path), device="cpu", imgsz=640,
                                    conf=threshold, save=False, verbose=False)
            predictions[key] = list(zip(result.boxes.conf.tolist(),
                                        result.boxes.xywhn.tolist(), strict=True))
        report = dict(split=split, map50=float(metrics.box.map50),
                      map50_95=float(metrics.box.map), audit=audit(rows, predictions, threshold))
        print(json.dumps(report, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("train", "validate", "evaluate"))
    parser.add_argument("folder", type=Path)
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--threshold", type=float, default=0.5)
    run(**vars(parser.parse_args()))
