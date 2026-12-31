import type { TrackResult } from "./services/analysis";

export type Links = Map<string, string>;

// Review IDs are scoped to a single analysis. Raw observations remain immutable.
export function reviewGroups(tracks: TrackResult[], links: Links) {
  const groups = new Map<string, TrackResult[]>();
  for (const track of tracks) {
    const id = links.get(track.id) ?? track.id;
    const parts = groups.get(id) ?? [];
    parts.push(track);
    groups.set(id, parts);
  }
  return Array.from(groups, ([id, parts]) => ({
    id,
    parts,
    detections: parts.flatMap(part => part.detections.map(point => ({
      ...point, rawId: part.rawId ?? part.id,
    }))).sort((a,b) => a.frame - b.frame),
  }));
}

type Group = ReturnType<typeof reviewGroups>[number];

export function possibleReturns(group: Group, groups: Group[]) {
  const last = group.detections.at(-1);
  if (!last) return [];
  return groups.flatMap(next => {
    const first = next.detections[0];
    if (!first || first.frame <= last.frame) return [];
    const gap = first.frame - last.frame - 1;
    const distance = Math.hypot(first.x - last.x, first.y - last.y);
    const similar = [last.width, last.height, first.width, first.height].every(n => n && n > 0)
      && [first.width! / last.width!, first.height! / last.height!].every(r => r >= 0.67 && r <= 1.5);
    const nearby = similar && gap <= 120 && distance <= 3 * Math.hypot(last.width!,last.height!);
    return [{ next, gap, distance, nearby, frame: first.frame }];
  }).sort((a,b) => Number(b.nearby) - Number(a.nearby) || a.gap - b.gap);
}
