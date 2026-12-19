// The core in a Web Worker (src/core/worker.mjs): a build asked for by message comes back by message, its bytes handed
// over, and a failure as an error. (The worker's `self` stood in for here; the browser itself isn't run.)
import { test } from "node:test";
import assert from "node:assert/strict";

const sent = [];
globalThis.self = {postMessage: (data, transfer = []) => sent.push({data, transfer})};
await import("../src/core/worker.mjs");
const ask = async data => { sent.length = 0; await self.onmessage({data}); return sent[0]; };

test("a preview, the parts and the house in one piece come back with their ids and their buffers handed over", async () => {
  const pre = await ask({id: 1, op: "preview", settings: {}, opts: {}});
  assert.equal(pre.data.id, 1);
  assert.ok(pre.data.result.some(m => m.name === "house" && m.positions.length > 0));
  assert.equal(pre.transfer.length, pre.data.result.length, "every mesh's positions");
  const parts = await ask({id: 2, op: "parts", settings: {}, opts: {}});
  assert.ok(parts.data.result.parts.some(q => q.name === "body"));
  assert.equal(parts.transfer.length, parts.data.result.parts.length);
  const one = await ask({id: 3, op: "stl", settings: {}, opts: {}});
  assert.ok(one.data.result.stl.length > 84 && one.transfer.length === 1);
});

test("a build that fails says why", async () => {
  const bad = await ask({id: 4, op: "nonsense", settings: {}, opts: {}});
  assert.equal(bad.data.id, 4);
  assert.equal(typeof bad.data.error, "string");
});
