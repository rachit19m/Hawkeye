# Hawkeye dataset preparation

This directory records dataset review for existing repository files by path and Git blob SHA. The source images stay at their existing paths.

## Manifest

- Final classes are `Drone` and `Other_Flying_Objects`. Use only rows with `status=verified` and a final class for a labeled export.
- Review each canonical path once. Rows marked `is_alias=yes` share the canonical file's exact bytes. Use one row per blob when counting samples or exporting data.
- `pending` rows have yet to be reviewed. `uncertain` rows need better evidence. `excluded` rows are visually confirmed non-dataset artifacts. These rows have blank class fields.
- `source_group` records source-video provenance where repository scripts and paths support it. Leave unknown sources blank until verified. Keep a source group entirely within one future split.
- Model ranks and cosine margins are review evidence. A verified class requires visible aircraft features or equivalent confirmed evidence.
- Resume from the latest manifest and dated report. For a changed or new blob, validate the current bytes before reusing an earlier disposition.

See [2 December 2026](reports/2026-12-02.md) for the first repository audit and experiment.

## Check inventory integrity

From the repository root, run `python Dataset/check_readiness.py` to compare
each manifest path with its recorded Git blob and report annotation and split
readiness. Exit status 1 signals file or manifest errors. Add `--require-ready`
to make class coverage, source overlap, and unresolved annotation blockers fail
the command too. Use `python -m unittest Dataset.test_readiness -v` to run the
integrity checker tests. The audit only reads files.

The `legacy_split_labels` section lists missing, invalid, and orphaned label
paths for each legacy split. It checks the split copies as stored on disk.

The `duplicate_image_label_conflicts` section compares valid labels for images
with the same Git blob. Annotation order and equivalent numeric formatting do
not create conflicts. Each entry identifies the label paths to compare before
export. The strict readiness gate fails when conflicts remain.
