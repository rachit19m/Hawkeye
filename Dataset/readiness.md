# Detection readiness plan

Hawkeye currently has 301 verified Drone images from one source video and zero verified repository Other_Flying_Objects. The source manifest and annotation review table are the inputs for dataset preparation. Training requires user approval.

1. **Review whole-object boxes.** Include the visible aircraft body, arms and distinguishable rotor tips. Keep visible bounds within the frame, record truncation or occlusion, and separate ambiguous or overlay-contaminated samples from the clean export. Review the ten proposed adjustments against their original images before applying them to a derived training export.
2. **Verify both classes.** Review independent genuine UAV footage and conventional helicopters, airplanes and birds from authorized sources. Keep uncertain examples out of the training classes. For an ordinary one-class drone detector, verified other-aircraft frames can serve as negatives after confirming that they show no drone. Keep their aircraft-category tags for error analysis.
3. **Partition by original video.** Assign every source video to exactly one of train, validation or test before selecting frames. Keep extracts, exact duplicates and near-duplicate segments from that source together. Keep the 301 frames from the known single source together. Validate no source group or duplicate crosses splits, and freeze the test set before model selection.
4. **Evaluate by condition.** Reserve independently labeled examples with natural low light, motion blur, small targets and daylight. Compare baseline and any preprocessing on the same split. Report precision, recall, average precision, false positives on each other-aircraft group, and frame-processing time. Record counts by source and condition so adjacent frames do not inflate the apparent sample size.
5. **Prototype the software dashboard after approval.** Start with authorized prerecorded clips. Show ordinary detection boxes, class, confidence, playback controls, and the evaluation run summary. Compare outputs and false positives manually before any live rollout.

**Readiness check** requires reviewed annotations, verified examples from both classes, independent source videos in each split and a held-out evaluation set. The current manifest establishes the positive inventory and the remaining coverage gaps.

## 6 December 2026 checkpoint

Three byte-identical frame reproductions confirm the repository's verified Drone source. Supplementary review yielded two provisional drone scene groups and examples of conventional helicopters and birds. Treat same-scene clips as one group until capture provenance distinguishes them, and keep supplementary material outside the repository source manifest. The bird false positive on the paired crop check is a useful hard negative. See [the dated evaluation](reports/2026-12-06.md) for counts and the remaining split constraints.

## 7 December 2026 checkpoint

The existing train, validation and test subsets share one source video, and validation and test share all 60 blobs. A new visually distinct drone scene is a candidate for provenance review. Supplementary conventional airplane, helicopter and bird examples are available for future validation, with media retained in the supplementary store. The paired crop comparison accepted two of 15 crops and deferred 13. See [the dated readiness report](reports/2026-12-07.md).

## 8 December 2026 checkpoint

Run `python Dataset/check_readiness.py` from a repository checkout to reproduce the canonical label geometry and legacy split audit. All 301 original boxes passed the coordinate checks, with ten whole-object proposals still open. No clip in the 12-clip supplementary sample was visually confirmed as naturally low light. See [the dated readiness report](reports/2026-12-08.md).

## 9 December 2026 checkpoint

A 48-clip supplementary inventory consolidates prior judgments and file digests. The paired brightness test deferred every drone crop after artificial dimming, compared with four correct drone acceptances at original brightness. Keep artificial stress-test results distinct from natural low-light evaluation. See [the dated readiness report](reports/2026-12-09.md).
