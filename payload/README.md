# External payload review

January 1, 2027 • The review UI works without an attachment model. The detector is unfinished and unvalidated. Distant v1 detects drones. Its scores cannot establish whether an external object is attached.

## Review protocol

Open Payload Assessment after analysis and select a displayed ID. For the selected track the browser samples up to 24 measured boxes in temporal order, decodes original frames, then ranks up to five views at least 250 ms apart. No motion estimate supplies an image. Clipping, overlap, size below 64 × 32, low contrast and low detail are conservative review filters. Passing them cannot rule out occlusion. Thresholds are provisional and require testing on labeled footage.

Drag around the visible attachment only to record a suspicion. Use “No visible payload” only if a clear view supports this observation. Use insufficient evidence for ambiguous views, including possible landing gear, standard cameras, shadows or another drone. Two consistent, separated observations in one segment are required for manual support. Conflicting observations leave the track inconclusive. Inspect estimated re-entry separately. Never label contents, mass, intent or danger.

Export review JSON while the source is open. This contains private PNG crops, original-pixel coordinates, timestamps and separate manual and AI sections. Treat it as footage. History stores review metadata. The existing local save-video option retains the source for regeneration. With results-only history the export contains the notes without pixels.

## Data review log

No approved positive and negative recording split yet. Local playback fixtures lack independent attachment labels. Do not implicitly label these as negatives.

- [CARG loaded and unloaded UAVs](https://github.com/CARG-uOttawa/loaded-unloaded-drone-dataset) uses simulated imagery for classification. Exclude from real evaluation.
- [reda, Payload](https://universe.roboflow.com/reda-8lpok/payload-kziee-iwqqq) lists CC BY 4.0 and drone and drone_payload labels. No published dataset version was visible. Verify rights, recording IDs and attachment-only boxes before use.
- [Visception IRC](https://universe.roboflow.com/visception-irc/dronepayloaddetection) lists payload and dropzone. Verify that the images actually show external objects attached to in-flight drones before considering inclusion.

## Offline preparation

Keep all footage, manifests and outputs in a private directory outside the repository. Use Python 3.11+ and Pillow. The manifest is a local JSON array with one entry per reviewed export. This example illustrates the schema only.

```json
[{"export":"review.json","recording":"flight-A","split":"train","frames":[12,64],
  "source":"private source reference","permission":"documented approval reference",
  "reviewer":"independent reviewer ID","approved":true}]
```

Only approve independently confirmed visible attachment boxes and unobstructed negatives. Use the original recording ID across all tracks, re-encodes and cuts. Group near-duplicates and related recordings together before splitting. Check visually for duplicate scenes, additional unmarked objects and misleading crops. Include both categories in train, val and test. The script checks exact duplicate pixels and recording IDs. Passing these structural checks does not establish adequate sample size, consent or generalization.

```sh
python -m unittest discover -s payload
python payload/dataset.py /private/manifest.json /private/prepared
```

## Candidate fitting and evaluation

Use an isolated offline environment with Ultralytics 8, CPU PyTorch and a trusted local detection checkpoint licensed for this use. Keep network and external experiment logging disabled. The browser and server have no new ML dependencies. These training commands remain untested with real labeled examples.

```sh
python payload/detector.py train /private/prepared /private/base.pt /private/experiment
python payload/detector.py evaluate /private/prepared /private/experiment/train/weights/best.pt /private/held-out
```

Use validation recordings to choose thresholds before opening the independent test set. Final evaluation reports box mAP on held-out crops. Separately audit missed attachments, false positives on clear views, inconclusive rate, localization and identity mistakes on whole recordings. Record distinct recording counts alongside frame counts. Verify multiple agreeing detections on the same tracked drone. Keep AI disabled until independently validated. No checkpoint is automatically shipped.
