# PropCheck v0.1.0

Zero-dependency Node.js 22 ESM **Property-Based Testing (PBT)**, **Minimal Counterexample Shrinking**, **Reproducible Micro-Benchmarking**, and **Deterministic SHA-256 Verification Receipts**.

## Why PropCheck?
Shallow `HTTP 200 /health` checks and hand-picked happy-path unit tests miss boundary bugs. PropCheck generates deterministic randomized inputs from a single `uint32` seed (Mulberry32 PRNG), automatically shrinks failing inputs to their minimal counterexample, and emits a canonical SHA-256 verification receipt anyone can reproduce.

## Quickstart
```bash
node bin/propcheck.mjs demo --seed 42 --runs 100
node bin/propcheck.mjs run ./my-properties.mjs --seed 1337
npm test
```

## Library API
```js
import { check, bench, gen } from './src/runner.mjs';

const result = check(
  gen.array(gen.integer({ min: 0, max: 500 }), { minLength: 1 }),
  (arr) => arr.reduce((a, b) => a + b, 0) < 100,
  { seed: 42, numRuns: 100 }
);
// result.passed === false
// result.counterexample === [100] (minimal shrunk counterexample)
// result.receiptSha256 === "<64-hex>"
```

## Interactive Playground
Live zero-upload browser playground on GitHub Pages (`/docs/index.html`).
