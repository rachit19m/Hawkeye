"""Per-video numbering, applied only after filtering and return matching."""


def number_tracks(rows, links):
    # Rows arrive in frame order. Reserve contiguous numbers for distinct
    # identities first, then give linked segments keys for manual separation.
    ordered = dict.fromkeys(row["drone_id"] for row in rows)
    roots = [raw for raw in ordered if raw not in links]
    parts = [raw for raw in ordered if raw in links]
    keys = {raw: index for index, raw in enumerate(roots + parts, 1)}
    display = {raw: keys[links.get(raw, raw)] for raw in ordered}
    for row in rows:
        raw = row["drone_id"]
        row.update(raw_id=raw, drone_id=keys[raw], reid_id=display[raw])
    return display, {keys[raw]: display[raw] for raw in parts}
