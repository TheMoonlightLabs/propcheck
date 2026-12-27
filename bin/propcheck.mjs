#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, bench, gen } from '../src/runner.mjs';

function parseArgs(argv) {
  const args = { cmd: argv[0] || 'demo', file: null, seed: 42, runs: 100 };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--seed' && argv[i + 1]) args.seed = Number(argv[++i]);
    else if (argv[i] === '--runs' && argv[i + 1]) args.runs = Number(argv[++i]);
    else if (!args.file && !argv[i].startsWith('--')) args.file = argv[i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.cmd === 'demo') {
    const passRes = check(
      gen.array(gen.integer({ min: -500, max: 500 })),
      (arr) => {
        const s1 = [...arr].sort((a, b) => a - b);
        const s2 = [...s1].sort((a, b) => a - b);
        return JSON.stringify(s1) === JSON.stringify(s2);
      },
      { seed: args.seed, numRuns: args.runs }
    );

    const failRes = check(
      gen.array(gen.integer({ min: 0, max: 500 }), { minLength: 1, maxLength: 20 }),
      (arr) => arr.reduce((a, b) => a + b, 0) < 100,
      { seed: args.seed, numRuns: args.runs }
    );

    const benchRes = bench('Array.sort(100 ints)', () => {
      const a = Array.from({ length: 100 }, (_, i) => (i * 37) % 100);
      a.sort((x, y) => x - y);
    });

    console.log(JSON.stringify({ demo: { sortIdempotence: passRes, sumUnder100Shrunk: failRes, bench: benchRes } }, null, 2));
    return;
  }

  if (args.cmd === 'run' && args.file) {
    const mod = await import(pathToFileURL(path.resolve(args.file)).href);
    const props = mod.properties || mod.default;
    if (!props || typeof props !== 'object') {
      console.error('Module must export `properties` object of { name: { arbitrary, predicate } }');
      process.exit(1);
    }
    const results = {};
    let allPassed = true;
    for (const [name, spec] of Object.entries(props)) {
      const r = check(spec.arbitrary, spec.predicate, { seed: args.seed, numRuns: args.runs });
      results[name] = r;
      if (!r.passed) allPassed = false;
    }
    console.log(JSON.stringify({ seed: args.seed, runs: args.runs, allPassed, results }, null, 2));
    process.exit(allPassed ? 0 : 1);
  }

  console.log('Usage:\n  propcheck demo [--seed N] [--runs N]\n  propcheck run <file.mjs> [--seed N] [--runs N]');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
