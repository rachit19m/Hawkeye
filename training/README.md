# Distant v1

The browser uses this YOLO11n checkpoint only on the last contrast pass for isolated moving shapes. Successful ordinary and zoom tracks bypass it. The server and the original ONNX weights stay unchanged. The frame audit records `contrast-v1` when the specialist produced a detection. Motion estimates have no confidence score.

## Training scope

The trainer freezes the feature extractor, box regressors, other scales and classification bias. It optimizes the 64 weights in the final stride-8 classification convolution with logistic loss and an L2 penalty toward the original weights. Training uses jittered crops, different apparent sizes, horizontal flips and contrast variation. Each positive crop supplies one anchor whose box center agrees with the annotated center. Negative crops supply nearby anchors and hard negatives selected by the original detector.

The pilot used visually checked center estimates from 262 frames of two single-drone clips and 43 bird-only frames. One set of centers came from earlier tracking output and the other from a pixel-based locator. The source footage and private annotations stay out of Git. The 3,462 augmented views yielded 1,493 positive and 35,787 negative anchors. These are correlated training examples.

For model selection, separate frames from those same recordings produced 792 positive and 1,406 negative crops. At 0.50, positive crops with a matching detection increased from 80 to 187 and negative crops with a matching detection decreased from 45 to 33. The crop check counts a stride-8 prediction within seven pixels of the crop center and under 65 pixels wide. It does not measure full-scene precision or recall. The rooftop recording was excluded from training. It was used during development to compare candidates, so independent videos are still needed to measure generalization. Small birds, low contrast, and clutter remain failure modes.

## Train on local annotations

Use Python 3.12 with FFmpeg and FFprobe on PATH. In an isolated environment, run from the project root.

```sh
python -m pip install -r training/requirements.txt
python training/fit_small_head.py train.csv candidate.onnx --validation validation.csv
```

Both CSVs have columns `video,frame,x,y`. Use one row per frame. Paths are relative to the working directory. Frame indices start at zero. Supply the center in original image pixels when exactly one drone is visible. Leave both coordinates empty for a confirmed drone-free frame. Exclude ambiguous and multi-drone frames. Use different recordings for training, validation and independent testing when available.

The script emits an ONNX model and a compact JSON weight update. Verify candidate behavior on untouched clips before replacing `frontend/src/services/distant-head.json`. The browser checks both model hashes and keeps the base model on a mismatch. The original model is available at `frontend/public/hawkeye.onnx`. Revert the specialist integration to restore the previous browser behavior. The ONNX export retains the original Ultralytics AGPL-3.0 metadata.
