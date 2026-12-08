# Identity consistency evaluation

## Research question
Does a previously observed object retain its assigned tracking ID after leaving the image and returning?

## Baseline
The current hawkeye_botsort.yaml specifies BoT-SORT, track_buffer: 120, and with_reid: False. The configuration does not establish actual identity retention. Track IDs are session-local labels, not proof of physical identity. Appearance-based re-identification is disabled.

## Academic evaluation
Use benign prerecorded footage with independently known object identities. Record whether the object is continuously visible, temporarily obscured, or completely outside the image. Compare the displayed IDs before and after the interruption against the independently known identity. Record ambiguous cases as inconclusive rather than assuming identity from appearance.

| Scenario | Observed result |
| --- | --- |
| Continuous visibility | Not tested |
| Temporary obstruction | Not tested |
| Complete exit and return | Not tested |
| Similar-looking objects | Not tested |

## Limitations
No runtime experiment has been completed for this report. The buffer is a configuration value, not a guarantee of successful association. Identical-looking objects cannot necessarily be distinguished from video alone. No changes to the tracker or model are included.
