# External payload review

January 2, 2027 • The review UI works without an attachment model. The detector is unfinished and unvalidated. Distant v1 detects drones. Its scores cannot establish whether an external object is attached.

## Review protocol

Open Payload Assessment after analysis and select a displayed ID. For the selected track the browser samples up to 24 measured boxes in temporal order, decodes original frames, then ranks up to five views at least 250 ms apart. No motion estimate supplies an image. Clipping, overlap, size below 64 × 32, low contrast and low detail are conservative review filters. Passing them cannot rule out occlusion. Thresholds are provisional and require testing on labeled footage.

Use 2× or 3× to inspect the crop. Return to 1× and drag around the visible attachment only to record a suspicion. Use “No visible payload” only if a clear view supports this observation. Use insufficient evidence for ambiguous views, including possible landing gear, standard cameras, shadows or another drone. Two consistent, separated observations in one segment are required for manual support. The review lists supporting frame numbers in the export. Conflicting observations leave the track inconclusive. Marked centers must agree within 0.35 in drone-relative coordinates (x divided by drone width and y by height, measured from the top left). This provisional rule can abstain during a turn or camera angle change. Inspect estimated re-entry separately. Never label contents, mass, intent or danger.

Export review JSON while the source is open. This contains private PNG crops, original-pixel coordinates, timestamps and separate manual and AI sections. Treat it as footage. History stores review metadata. The existing local save-video option retains the source for regeneration. With results-only history the export contains the notes without pixels.

## Data review log

No approved positive and negative recording split yet. Local playback fixtures lack independent attachment labels. Do not implicitly label these as negatives.

- [CARG loaded and unloaded UAVs](https://github.com/CARG-uOttawa/loaded-unloaded-drone-dataset) uses simulated imagery for classification. Exclude from real evaluation.
- [reda, Payload](https://universe.roboflow.com/reda-8lpok/payload-kziee-iwqqq) lists CC BY 4.0 and drone and drone_payload labels. No published dataset version was visible. Verify rights, recording IDs and attachment-only boxes before use.
- [Visception IRC](https://universe.roboflow.com/visception-irc/dronepayloaddetection) lists payload and dropzone. Verify that the images actually show external objects attached to in-flight drones before considering inclusion.

- [Keypoints, Drone Payload](https://universe.roboflow.com/keypoints-fh7qv/drone_payload) mixes whole-drone and payload categories. No verified independent capture groups or consistent attachment-only labels were established.
- [Zahir, Drone](https://universe.roboflow.com/zahirworkspacecuas/drone-srhso) includes loaded and unloaded drone classes. Whole-drone boxes alone cannot supervise attachment localization.

## Offline preparation

Keep all footage, manifests and outputs in a private directory outside the repository. Use Python 3.11+ and Pillow. The manifest is a local JSON array with one entry per reviewed export. This example illustrates the schema only.

```json
[{"export":"review.json","recording":"flight-A","split":"train","frames":[12,64],
  "source":"private source reference","permission":"documented approval reference",
  "reviewer":"independent reviewer ID","approved":true}]
```

Only approve independently confirmed visible attachment boxes and unobstructed negatives. Use the original recording ID across all tracks, re-encodes and cuts. Group near-duplicates and related recordings together before splitting. Check visually for duplicate scenes, additional unmarked objects and misleading crops. Include both categories in train, val and test. Use new exports with measured-frame provenance. Crops must contain one independently reviewed target with either one attachment box or a confirmed clear view. Reject multi-object ambiguity. The script checks source aliases, exact duplicate pixels and recording IDs. It flags cross-split crops whose 16 × 16 RGB thumbnails differ by at most 3 intensity levels on average. This heuristic can miss edits and reject similar skies. Recheck the source and exclude uncertain duplicates. The private index records crop geometry, pixel hash, recording, timing, segment and labels for preflight checks and grouped evaluation. Passing these structural checks does not establish adequate sample size, consent or generalization.

```sh
python -m unittest discover -s payload
python payload/dataset.py /private/manifest.json /private/prepared
```

## Candidate fitting and evaluation

Use an isolated offline environment with Ultralytics 8, CPU PyTorch and a trusted local detection checkpoint licensed for this use. Keep network and external experiment logging disabled. The browser and server have no new ML dependencies. These training commands remain untested with real labeled examples.

```sh
python payload/detector.py train /private/prepared /private/base.pt /private/experiment
python payload/detector.py validate /private/prepared /private/experiment/train/weights/best.pt /private/validation --threshold 0.5
python payload/detector.py evaluate /private/prepared /private/experiment/train/weights/best.pt /private/held-out --threshold 0.5
```

Use validation recordings to choose thresholds before opening the independent test set. The example threshold is illustrative. Freeze the chosen value and checkpoint before one held-out evaluation. Evaluation reports box mAP and a separate fixed-threshold audit by recording. The audit matches at most one box per positive crop at IoU ≥ 0.5, counts extra boxes as false positives and unmatched labels as misses. It counts segments with a pair of matched boxes and separately those with repeated boxes on verified negatives. Each pair must agree spatially using the same 0.35 tolerance and come from distinct measured frames at least 250 ms apart in one analysis, ID and segment. These pair counts are diagnostics only. Missing boxes cannot establish a clear view. Tests exercise the audit with synthetic inputs and a stubbed model interface. No model performance has been measured. Separately audit missed attachments, false positives on clear views, inconclusive rate, localization and identity mistakes on whole recordings. Record distinct recording counts alongside frame counts. Verify multiple agreeing detections on the same tracked drone. Keep AI disabled until independently validated. No checkpoint is automatically shipped.
