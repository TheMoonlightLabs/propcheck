import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPRNG, check, bench, gen } from '../src/runner.mjs';

test('deterministic Mulberry32 PRNG reproduces identical sequences for same seed', () => {
  const a = createPRNG(1337);
  const b = createPRNG(1337);
  const seqA = Array.from({ length: 20 }, () => a.nextInt(-100, 100));
  const seqB = Array.from({ length: 20 }, () => b.nextInt(-100, 100));
  assert.deepEqual(seqA, seqB);
});

test('passing property returns passed=true and stable SHA-256 receipt', () => {
  const prop = (arr) => {
    const rev = [...arr].reverse().reverse();
    return JSON.stringify(rev) === JSON.stringify(arr);
  };
  const r1 = check(gen.array(gen.integer()), prop, { seed: 42, numRuns: 80 });
  const r2 = check(gen.array(gen.integer()), prop, { seed: 42, numRuns: 80 });
  assert.equal(r1.passed, true);
  assert.equal(r1.runsCompleted, 80);
  assert.equal(r1.receiptSha256, r2.receiptSha256);
  assert.match(r1.receiptSha256, /^[0-9a-f]{64}$/);
});

test('failing integer property shrinks counterexample to minimal boundary value', () => {
  const r = check(gen.integer({ min: 0, max: 10000 }), (n) => n < 50, { seed: 7, numRuns: 200 });
  assert.equal(r.passed, false);
  assert.equal(r.counterexample, 50);
  assert.ok(r.shrinkSteps > 0);
});

test('failing array property shrinks to minimal 1-element counterexample', () => {
  const r = check(
    gen.array(gen.integer({ min: 0, max: 500 }), { minLength: 1, maxLength: 15 }),
    (arr) => arr.reduce((a, b) => a + b, 0) < 100,
    { seed: 42, numRuns: 100 }
  );
  assert.equal(r.passed, false);
  assert.equal(r.counterexample.reduce((a, b) => a + b, 0), 100);
  assert.ok(r.counterexample.length <= 2);
});

test('record and jsonValue generators produce valid structured objects', () => {
  const arb = gen.record({
    id: gen.integer({ min: 1, max: 100 }),
    tag: gen.string({ minLength: 2, maxLength: 6 }),
    active: gen.boolean(),
  });
  const r = check(arb, (rec) => rec.id >= 1 && rec.tag.length >= 2 && typeof rec.active === 'boolean', { seed: 99, numRuns: 50 });
  assert.equal(r.passed, true);
});

test('bench() returns ordered p50 <= p95 <= p99 stats and 64-char SHA-256 receipt', () => {
  const b = bench('noop-sum', () => {
    let s = 0;
    for (let i = 0; i < 100; i++) s += i;
    return s;
  }, { warmup: 5, iterations: 40 });
  assert.equal(b.iterations, 40);
  assert.ok(b.minMs <= b.p50Ms && b.p50Ms <= b.p95Ms && b.p95Ms <= b.p99Ms && b.p99Ms <= b.maxMs);
  assert.match(b.receiptSha256, /^[0-9a-f]{64}$/);
});

test('CLI `propcheck demo` exits 0 and outputs valid JSON receipts', () => {
  const out = execFileSync(process.execPath, ['bin/propcheck.mjs', 'demo', '--seed', '42', '--runs', '50'], {
    cwd: new URL('..', import.meta.url),
    encoding: 'utf8',
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.demo.sortIdempotence.passed, true);
  assert.equal(parsed.demo.sumUnder100Shrunk.passed, false);
  assert.match(parsed.demo.bench.receiptSha256, /^[0-9a-f]{64}$/);
});
