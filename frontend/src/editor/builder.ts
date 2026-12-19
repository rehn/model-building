// Builds the house off the page's thread (src/core/worker.mjs), one build at a time. A preview asked for while another
// is being built waits, and only the newest waiting one is built: an older one gives null. Where a worker can't be
// started, the core is run on the page as before.
type Op = "preview" | "parts" | "stl";
type Settings = Record<string, unknown>;
type Job = { op: Op; settings: Settings; opts: object; resolve: (r: unknown) => void; reject: (e: Error) => void };

let worker: Worker | null = null, broken = false, busy = false, next = 1;
const queue: Job[] = [], waiting = new Map<number, Job>();

function start(): Worker | null {
  if (worker || broken || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(new URL("../core/worker.mjs", import.meta.url), { type: "module" });
  } catch { broken = true; return null; }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (job) { if (data.error !== undefined) job.reject(new Error(data.error)); else job.resolve(data.result); }
    busy = false;
    pump();
  };
  // (a worker that fails to load: what it had is built on the page, and so is all after it)
  worker.onerror = e => {
    e.preventDefault();
    broken = true;
    worker?.terminate();
    worker = null;
    const lost = [...waiting.values()];
    waiting.clear();
    busy = false;
    queue.unshift(...lost);
    pump();
  };
  return worker;
}

async function onPage(job: Job) {
  const core = await import("@/core/index.mjs");
  const fn = { preview: core.previewMeshes, parts: core.exportParts, stl: core.exportStl }[job.op] as (s: Settings, o: object) => Promise<unknown>;
  return fn(job.settings, job.opts);
}

function pump() {
  if (busy || !queue.length) return;
  const job = queue.shift()!, w = start();
  busy = true;
  if (w) { const id = next++; waiting.set(id, job); w.postMessage({ id, op: job.op, settings: job.settings, opts: job.opts }); return; }
  onPage(job).then(job.resolve, job.reject).finally(() => { busy = false; pump(); });
}

function run<T>(op: Op, settings: Settings, opts: object): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (op === "preview") for (const old of queue.filter(j => j.op === "preview")) { queue.splice(queue.indexOf(old), 1); old.resolve(null); }
    queue.push({ op, settings, opts, resolve: resolve as (r: unknown) => void, reject });
    pump();
  });
}

/** What the preview draws (the core's previewMeshes), or null when a newer preview was asked for before this one began. */
export const buildPreview = <T>(settings: Settings, opts: object) => run<T | null>("preview", settings, opts);
/** The house as print parts (the core's exportParts). */
export const buildParts = <T>(settings: Settings, opts: object) => run<T>("parts", settings, opts);
/** The house in one piece (the core's exportStl). */
export const buildStl = <T>(settings: Settings, opts: object) => run<T>("stl", settings, opts);
