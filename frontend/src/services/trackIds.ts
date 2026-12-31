// Confirmed segments arrive in first-appearance order. Linked segments need
// unique keys for manual separation, but must not consume a visible number.
export function numberTracks(
  tracks: readonly { id: string }[],
  links: Record<string, number>,
) {
  const keys = new Map<string, string>()
  const reidLinks: Record<string, number> = {}
  const assign = (id: string) => keys.set(id, String(keys.size + 1))
  for (const { id } of tracks) if (!(id in links)) assign(id)
  for (const { id } of tracks) if (id in links) assign(id)

  function segment(raw: string) {
    return keys.get(raw)!
  }
  for (const [raw, root] of Object.entries(links)) {
    reidLinks[segment(raw)] = Number(segment(String(root)))
  }
  function display(raw: string) {
    return segment(String(links[raw] ?? raw))
  }
  return { segment, display, reidLinks }
}
