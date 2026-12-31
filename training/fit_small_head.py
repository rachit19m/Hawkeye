"""Train the YOLO11 stride-8 drone classifier with frozen backbone and box heads."""
import argparse
import csv
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from PIL import Image, ImageOps
from scipy.ndimage import minimum_filter, uniform_filter, label, find_objects
from scipy.optimize import minimize
from scipy.special import expit

LAYER = "model.23.cv3.0.2"
SIZE = 160


def frames(manifest):
    """One center per single-drone frame. Empty x and y mean verified background."""
    groups = {}
    with open(manifest, newline="") as source:
        for row in csv.DictReader(source):
            name = row["video"]
            point = None if row["x"] == row["y"] == "" else (float(row["x"]), float(row["y"]))
            groups.setdefault(name, {})[int(row["frame"])] = point
    for name, labels in groups.items():
        w, h = map(int, subprocess.check_output([
            "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
            "stream=width,height", "-of", "csv=p=0", name]).split(b","))
        if min(labels) < 0:
            raise ValueError("Frame numbers must be nonnegative")
        with subprocess.Popen(["ffmpeg", "-v", "error", "-i", name, "-frames:v",
                               str(max(labels)+1), "-pix_fmt", "gray", "-f", "rawvideo", "-"],
                              stdout=subprocess.PIPE) as proc:
            for i in range(max(labels)+1):
                data = proc.stdout.read(w*h)
                if len(data) != w*h:
                    raise ValueError(f"Missing frame {i} in {name}")
                if i in labels:
                    yield Image.frombytes("L", (w, h), data), labels[i]
        if proc.returncode:
            raise RuntimeError(f"Decoding failed for {name}")


def crops(manifest, rng):
    for image, center in frames(manifest):
        if center:
            if not (0 <= center[0] < image.width and 0 <= center[1] < image.height):
                raise ValueError("Invalid annotation")
            # Include smaller and less distinct views, with subpixel center jitter.
            for size in (90, 125, 165, 210, 255, 300):
                yield view(image, center, size, rng), True
            for _ in range(3):
                x, y = rng.uniform(80, np.array(image.size)-80)
                if abs(x-center[0]) > 105 or abs(y-center[1]) > 105:
                    yield view(image, (x, y), 160, rng), False
        else:
            # Mine dark distractors from verified drone-free frames.
            a = np.asarray(image, dtype=np.float32)
            mask = (uniform_filter(a, 21) - a > 35) & (a == minimum_filter(a, 9))
            slices = find_objects(label(mask)[0])
            for index in rng.permutation(len(slices))[:32]:
                sy, sx = slices[index]
                yield view(image, (sx.start, sy.start), int(rng.integers(100, 300)), rng), False


def view(image, center, size, rng):
    x, y = np.rint(center + rng.uniform(-1.5, 1.5, 2)).astype(int) - size//2
    crop = image.crop((x, y, x+size, y+size)).resize((SIZE, SIZE), Image.Resampling.BILINEAR)
    if rng.random() < 0.5:
        crop = ImageOps.mirror(crop)
    a = np.asarray(crop, np.float32)
    bg = np.median(a[60:100, 60:100])
    return np.clip((a-bg)*rng.uniform(0.65, 3.5)+rng.uniform(135, 225), 0, 255).astype(np.uint8)


def features(model):
    # Expose the input of the final 1x1 convolution only for optimization.
    graph = onnx.ModelProto()
    graph.CopyFrom(model)
    conv = next(n for n in graph.graph.node if LAYER+".weight" in n.input)
    graph.graph.output.append(onnx.helper.make_tensor_value_info(
        conv.input[0], onnx.TensorProto.FLOAT, [1, 64, 80, 80]))
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    return ort.InferenceSession(graph.SerializeToString(), opt, providers=["CPUExecutionProvider"])


def batches(tiles, rng):
    rng.shuffle(tiles)
    for i in range(0, len(tiles), 16):
        batch = tiles[i:i+16]
        image = np.full((640, 640), 114, dtype=np.uint8)
        for j, (crop, _) in enumerate(batch):
            x, y = j%4*SIZE, j//4*SIZE
            image[y:y+SIZE, x:x+SIZE] = crop
        data = np.broadcast_to(image, (1, 3, 640, 640)).astype(np.float32) / 255
        yield batch, data


def examples(session, tiles, rng):
    for batch, data in batches(tiles, rng):
        out, feat = session.run(None, {"images": data})
        boxes = out[0, :, :6400].reshape(5, 80, 80)
        for j, (_, positive) in enumerate(batch):
            x, y = j%4*20+10, j//4*20+10
            # Keep only anchors whose decoded boxes agree with the central label.
            b = boxes[:, y-5:y+5, x-5:x+5].reshape(5, -1)
            f = feat[0, :, y-5:y+5, x-5:x+5].reshape(64, -1)
            d = np.hypot(b[0]-8*x, b[1]-8*y)
            if positive:
                valid = (d < 6) & (b[2] < 65) & (b[3] < 60)
                if valid.any():
                    k = np.argmax(np.where(valid, b[4], -1))
                    yield f[:, k], 1
            else:
                for k in np.flatnonzero((d < 11) | (b[4] >= 0.05)):
                    yield f[:, k], 0


def fit(x, y, prior, penalty):
    # Regularize toward the checkpoint. Keep bias fixed to avoid a blanket
    # increase to drone scores on empty scenes.
    def objective(delta):
        logits = x @ (prior[:-1]+delta) + prior[-1]
        loss = (np.logaddexp(0, logits)-y*logits).sum() + penalty*(delta @ delta)/2
        return loss, x.T @ (expit(logits)-y) + penalty*delta
    result = minimize(objective, np.zeros(64), jac=True, method="L-BFGS-B", options={"maxiter": 500})
    if not result.success:
        raise RuntimeError(result.message)
    return (prior[:-1]+result.x).astype("<f4")


def parameters(model):
    weights = {p.name:p for p in model.graph.initializer}
    return np.concatenate([onnx.numpy_helper.to_array(weights[LAYER+suffix]).ravel()
                           for suffix in (".weight", ".bias")]).astype(float)


def export(model, base, output, values):
    src = base.read_bytes()
    head = next(p for p in model.graph.initializer if p.name == LAYER+".weight")
    if src.count(head.raw_data) != 1 or head.dims != [1,64,1,1]:
        raise ValueError("Expected one embedded FP32 classifier")
    offset = src.index(head.raw_data)
    head.raw_data = values.tobytes()
    onnx.checker.check_model(model)
    data = model.SerializeToString()
    if src[:offset]+head.raw_data+src[offset+len(head.raw_data):] != data:
        raise ValueError("Unexpected change outside the classifier")
    descriptor = dict(layer=head.name, baseSha256=hashlib.sha256(src).hexdigest(),
                      modelSha256=hashlib.sha256(data).hexdigest(),
                      offset=offset, weights=values.tolist())
    output.write_bytes(data)
    output.with_suffix(".json").write_text(json.dumps(descriptor, indent=2)+"\n")


def evaluate(base, tuned, manifest):
    """Compare stride-8 detections on the same positive and negative crops."""
    rng = np.random.default_rng(172)
    tiles = list(crops(manifest, rng))
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    sessions = [ort.InferenceSession(str(model), opt, providers=["CPUExecutionProvider"])
                for model in (base, tuned)]
    scores = np.zeros((2, 2), dtype=int)
    for batch, data in batches(tiles, rng):
        for k, session in enumerate(sessions):
            out = session.run(None, {"images": data})[0]
            boxes = out[0, :, :6400].reshape(5, 80, 80)
            for j, (_, positive) in enumerate(batch):
                x, y = j%4*20+10, j//4*20+10
                b = boxes[:, y-6:y+6, x-6:x+6].reshape(5, -1)
                d = np.hypot(b[0]-8*x, b[1]-8*y)
                scores[k, int(positive)] += np.any((b[4] >= .5) & (d < 7) & (b[2] < 65))
    print("Crops (negative, positive):", np.bincount([int(y) for _,y in tiles]))
    print("Base then tuned (negative hits, positive hits):", scores)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest")
    parser.add_argument("output", type=Path)
    parser.add_argument("--base", type=Path, default=Path("frontend/public/hawkeye.onnx"))
    parser.add_argument("--penalty", type=float, default=1500)
    parser.add_argument("--validation", help="Separate CSV for crop-level evaluation")
    args = parser.parse_args()
    if args.output.suffix != ".onnx" or args.output.resolve() == args.base.resolve():
        parser.error("Use a separate .onnx output path")
    if not np.isfinite(args.penalty) or args.penalty <= 0:
        parser.error("Penalty must be positive")
    rng = np.random.default_rng(71)
    model = onnx.load(args.base)
    tiles = list(crops(args.manifest, rng))
    print(len(tiles), "views", flush=True)
    rows = list(examples(features(model), tiles, rng))
    x = np.asarray([f for f, _ in rows], dtype=float)
    y = np.asarray([target for _, target in rows], dtype=float)
    if len(np.unique(y)) < 2:
        raise ValueError("Need positive and negative samples")
    print(int(y.sum()), "positives,", int((1-y).sum()), "negatives", flush=True)
    prior = parameters(model)
    tuned = fit(x, y, prior, args.penalty)
    export(model, args.base, args.output, tuned)
    if args.validation:
        evaluate(args.base, args.output, args.validation)
