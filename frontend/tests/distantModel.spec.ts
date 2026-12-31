import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import { distantModel } from "../src/services/distantModel"
import head from "../src/services/distant-head.json" with { type: "json" }

test("recreate the trained checkpoint without modifying the baseline or other layers", async () => {
  const input = new Uint8Array(await readFile("public/hawkeye.onnx"))
  const tuned = await distantModel(input)
  expect(tuned).toBeDefined()
  const hash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex")
  expect(hash(input)).toBe(head.baseSha256)
  expect(hash(tuned!)).toBe(head.modelSha256)
  expect(head.weights).toHaveLength(64)
  expect(head.weights.every(Number.isFinite)).toBe(true)
  const restored = tuned!.slice()
  restored.set(input.subarray(head.offset, head.offset + 256), head.offset)
  expect(hash(restored)).toBe(head.baseSha256)
})

test("a mismatched base cannot receive the classifier", async () => {
  expect(await distantModel(new Uint8Array([1, 2, 3]))).toBeUndefined()
})
