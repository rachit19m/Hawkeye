import head from "./distant-head.json" with { type: "json" }

async function sha256(data: Uint8Array<ArrayBuffer>) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data))
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
}

// The fine-tuned checkpoint differs by one 1x1 classifier. Reconstruct it
// without downloading a second 10 MB model or modifying the original bytes.
export async function distantModel(base: Uint8Array<ArrayBuffer>) {
  if (!globalThis.crypto?.subtle || await sha256(base) !== head.baseSha256) return
  const model = base.slice()
  const view = new DataView(model.buffer)
  head.weights.forEach((weight, i) => view.setFloat32(head.offset + i * 4, weight, true))
  if (await sha256(model) !== head.modelSha256) return
  return model
}
