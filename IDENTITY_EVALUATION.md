# Identity consistency evaluation

## Research question
Does a previously observed object retain its assigned tracking ID after leaving the image and returning?

## Baseline
The current hawkeye_botsort.yaml specifies BoT-SORT, track_buffer: 120, and with_reid: False. The configuration does not establish actual identity retention. Track IDs are session-local labels, not proof of physical identity. Appearance-based re-identification is disabled.

## Academic evaluation
Use benign prerecorded footage with independently known object identities. Record whether the object is continuously visible, temporarily obscured, or completely outside the image. Compare the displayed IDs before and after the interruption against the independently known identity. Record ambiguous cases as inconclusive rather than assuming identity from appearance.

## Prerecorded baseline

From the repository root with the CPU backend dependencies installed:

```sh
OMP_NUM_THREADS=2 .venv/bin/python -m evaluation.run_prerecorded_baseline --report /tmp/hawkeye-identity.json
python -m unittest evaluation.test_identity_consistency -v
```

The optional JSON report records input and model digests, dependency versions, and the number of detections at each scored endpoint. Logs remain separate from the report.

By default the runner builds two temporary 10 fps clips from repository frames 0–23.
Both compare the same annotated object immediately before and after the point
between source frames 11 and 12. The second default clip inserts 15 black frames at
that point. Pass `--gap-frames 0 1 5 15 30` to vary the blackout length without changing the visible frames or reference annotations. The reference boxes come from the checked-in YOLO annotations.
A tracker box must have at least 0.50 intersection-over-union with the
reference box. Either endpoint with zero matches or multiple distinct IDs
makes the trial inconclusive.

| Scenario | Decoded frames | ID before | ID after | Outcome |
| --- | ---: | ---: | ---: | --- |
| Continuous visibility | 24 | 1 | 1 | Retained |
| Artificial blackout for 0.1 seconds | 25 | 1 | 1 | Retained |
| Artificial blackout for 0.5 seconds | 29 | 1 | 1 | Retained |
| Artificial blackout for 1.5 seconds | 39 | 1 | 3 | Changed |
| Artificial blackout for 3 seconds | 54 | 1 | 3 | Changed |

These are five trials on one known object in the bundled training-source
sequence, using the bundled BoT-SORT configuration and CPU PyTorch. The blackout runs logged warnings about insufficient matching points and still decoded all frames. No detections were reported during the black intervals. The report includes a hash of each encoded clip and the number of detections during its blackout. Treat the blackout as a synthetic visibility loss.
Natural occlusion, genuine exits and returns, and similar-looking objects
still need independently labeled clips.

## Interpretation and reporting limitations

The table above is a historical experiment record, not a new execution or
an independent benchmark. All five trials reuse one training-source object;
they are not five independent observations. Do not convert these outcomes
into a population-level identity retention rate or claim real-world
performance. Artificial blackouts do not establish performance under natural
occlusion. Session-local identifiers do not establish physical identity,
intent, payload, or threat. The prototype is not validated for operational
decisions.

In academic reports, label dashboard demonstration values as illustrative
and keep them separate from recorded experimental measurements. Cite the
repository revision and experiment report when available, and disclose
missing provenance or execution metadata rather than reconstructing it.

## Reviewing a possible return

After processing one clip, open Tracking & Trajectory and select the earlier
track. Review later tracks against the source footage and independent evidence.
Only tracks beginning after the last observation are eligible. Nearby candidates
appear first when at most 120 frames are missing, both box dimensions are
0.67–1.5 times their earlier values, and centres are within three earlier box
diagonals. These are unvalidated sorting heuristics, independent of the
tracker buffer. They cannot distinguish two visually similar drones.

Linking keeps the earlier ID for review only. It does not change tracker labels,
annotated footage or backend assessments. The chart and displacement statistics
skip breaks and transitions between raw tracks. Frame detections → Download CSV
exports the selected group with raw_track_id and review_id. Separate linked
tracks undoes the entire group. Reset, reprocessing and page reload clear links.

## Automatic appearance matching

The baseline above describes raw BoT-SORT IDs. A separate offline pass now
compares tracks within a single video. It requires three usable crops on each
side of the break, rejects clipped, tiny or low-contrast crops, and compares
up to five samples from each endpoint. It scores pairs using normalized
grayscale correlation, with scale and central color checks. A match needs a
median score of at least 0.85, mutual best matches and a 0.10 margin over
competing candidates. The maximum separation is ten seconds of video time.
These are experimental thresholds, not calibrated probabilities. This is
classical appearance matching, not a trained drone identity network.

The movement CSV retains drone_id and adds reid_id. The API returns reid_links
mapping changed raw IDs to estimates. The video marks linked IDs as estimated.
Per-track statistics, event logs and the backend plot keep the original IDs.
Tracking & Trajectory starts with the automatic grouping. Separate linked
tracks can undo it for review without rewriting the video or backend files.

Similar aircraft or shared background can cause false matches. Changes in
viewpoint, lighting or size may prevent a match. An ID switch inside a single
raw track is not repaired. A gap is not evidence the object left the screen.
Run the baseline command above with --gap-frames 0 15 30 50 to compare
outcome (raw) and reid_outcome (estimated). Check independent footage with
both returning and replacement aircraft before making accuracy claims.

This version also sets detector non-maximum suppression IoU to 0.55 before
BoT-SORT. This reduces duplicate boxes but can suppress close objects.
The historical table was collected before this change. A raw ID retained
by the tracker is not a successful relink. Only a changed raw ID mapped to
the earlier ID demonstrates that the appearance pass intervened.

## Browser deployment

When VITE_ANALYSIS_API_URL is unset, Start analysis processes the file locally
with WebCodecs, MediaBunny and ONNX Runtime Web. Use a short H.264 MP4 in
desktop Chromium. Input codec support and VP8 export depend on the browser.
Results are temporary. Keep the tab open and save the CSV before resetting.
If video encoding is unavailable the measurements can still be reviewed.

The public model is exported from runs/detect/train-2/weights/best.pt with
Ultralytics 8.3.228, ONNX 1.17 and opset 17 at 640 pixels (simplify=False).
It uses RGB letterboxing. Same-frame suppression uses IoU 0.55. Raw browser
tracks use greedy overlap above 0.2 with a maximum 0.45 second gap. This is
different from Python BoT-SORT. Browser Re-ID compares endpoint crops using
the same appearance and uniqueness rules, on the letterboxed input and with
video timestamps. The browser exports source image coordinates, raw IDs and
estimated IDs. The optional WebM is silent and scaled to 1280 px maximum.
Results and timings from the Python baseline do not transfer to the browser.
