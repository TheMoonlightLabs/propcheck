/**
 * PropCheck core property runner, minimal counterexample shrinker,
 * reproducible micro-benchmarker, and SHA-256 verification receipts.
 */
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createPRNG, normalizeSeed } from './prng.mjs';
import * as gen from './generators.mjs';

export { createPRNG, normalizeSeed, gen };

/**
 * Canonical key-sorted JSON serialization for deterministic SHA-256 receipts.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

export function sha256Receipt(payload) {
  return crypto.createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

function evalPredicate(predicate, input) {
  try {
    const res = predicate(input);
    return { ok: res !== false, error: res === false ? 'Property returned false' : null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Run a property-based test with deterministic PRNG seeding, automated counterexample
 * shrinking, and a canonical SHA-256 verification receipt.
 */
export function check(arbitrary, predicate, options = {}) {
  const seed = normalizeSeed(options.seed ?? 42);
  const numRuns = options.numRuns ?? 100;
  const maxShrinks = options.maxShrinks ?? 200;
  const rng = createPRNG(seed);
  const t0 = performance.now();

  let runsCompleted = 0;
  let initialCounterexample = null;
  let minimalCounterexample = null;
  let failureError = null;
  let shrinkSteps = 0;

  for (let i = 0; i < numRuns; i++) {
    const input = arbitrary.generate(rng);
    runsCompleted = i + 1;
    const res = evalPredicate(predicate, input);
    if (!res.ok) {
      initialCounterexample = input;
      minimalCounterexample = input;
      failureError = res.error;

      // Greedy depth-first shrinking toward minimal counterexample
      let improved = true;
      while (improved && shrinkSteps < maxShrinks) {
        improved = false;
        for (const candidate of arbitrary.shrink(minimalCounterexample)) {
          if (shrinkSteps >= maxShrinks) break;
          const cRes = evalPredicate(predicate, candidate);
          if (!cRes.ok) {
            minimalCounterexample = candidate;
            failureError = cRes.error;
            shrinkSteps++;
            improved = true;
            break;
          }
        }
      }
      break;
    }
  }

  const durationMs = Number((performance.now() - t0).toFixed(3));
  const passed = initialCounterexample === null;

  const receiptPayload = {
    tool: 'propcheck/0.1.0',
    kind: 'pbt_check',
    arbitrary: arbitrary.name ?? 'custom',
    seed,
    numRuns,
    runsCompleted,
    passed,
    counterexample: minimalCounterexample,
    shrinkSteps,
    error: failureError,
  };

  return {
    passed,
    seed,
    numRuns,
    runsCompleted,
    initialCounterexample,
    counterexample: minimalCounterexample,
    shrinkSteps,
    error: failureError,
    durationMs,
    receiptSha256: sha256Receipt(receiptPayload),
    receiptPayload,
  };
}

/**
 * Reproducible micro-benchmark returning p50/p95/p99 latency stats & SHA-256 receipt.
 */
export function bench(name, fn, options = {}) {
  const warmup = options.warmup ?? 20;
  const iterations = options.iterations ?? 200;
  for (let i = 0; i < warmup; i++) fn();

  const samples = new Array(iterations);
  for (let i = 0; i < iterations; i++) {
    const s = performance.now();
    fn();
    samples[i] = performance.now() - s;
  }
  samples.sort((a, b) => a - b);

  const pct = (p) => Number(samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))].toFixed(4));
  const mean = Number((samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(4));

  const stats = {
    name,
    iterations,
    warmup,
    minMs: Number(samples[0].toFixed(4)),
    p50Ms: pct(50),
    p95Ms: pct(95),
    p99Ms: pct(99),
    maxMs: Number(samples[samples.length - 1].toFixed(4)),
    meanMs: mean,
  };

  const receiptPayload = {
    tool: 'propcheck/0.1.0',
    kind: 'benchmark',
    ...stats,
  };

  return {
    ...stats,
    receiptSha256: sha256Receipt(receiptPayload),
    receiptPayload,
  };
}
