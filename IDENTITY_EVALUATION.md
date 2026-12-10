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

The runner builds two temporary 10 fps clips from repository frames 0–23.
Both compare the same annotated object immediately before and after the point
between source frames 11 and 12. The second clip inserts 15 black frames at
that point. The reference boxes come from the checked-in YOLO annotations.
A tracker box must have at least 0.50 intersection-over-union with the
reference box. Either endpoint with zero matches or multiple distinct IDs
makes the trial inconclusive.

| Scenario | Decoded frames | ID before | ID after | Outcome |
| --- | ---: | ---: | ---: | --- |
| Continuous visibility | 24 | 1 | 1 | Retained |
| Artificial blackout for 1.5 seconds | 39 | 1 | 3 | Changed |

These are two trials on one known object in the bundled training-source
sequence, using the bundled BoT-SORT configuration and CPU PyTorch. The
blackout run logged a warning about insufficient matching points and still
decoded all frames. Treat the blackout as a synthetic visibility loss.
Natural occlusion, genuine exits and returns, and similar-looking objects
still need independently labeled clips.
