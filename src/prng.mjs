/**
 * Deterministic Mulberry32 PRNG and seed hashing for PropCheck.
 * Every sequence is 100% reproducible from a single 32-bit unsigned integer seed.
 */

const UINT32_MOD = 0x100000000; // 2^32

/**
 * Avalanche-mix a 32-bit integer using MurmurHash3 fmix32 finalizer.
 * @param {number} value
 * @returns {number} Unsigned 32-bit integer
 */
function fmix32(value) {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministically hash an integer, float, bigint, or string into a uint32 seed.
 * @param {number | string | bigint} input
 * @returns {number} Unsigned 32-bit integer in [0, 0xFFFFFFFF]
 */
export function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    if (Number.isInteger(input) && input >= -0x80000000 && input <= 0xffffffff) {
      return fmix32(input >>> 0);
    }
    // Hash IEEE-754 representation deterministically via string form
    return hashString(String(input));
  }
  if (typeof input === 'bigint') {
    return hashString(input.toString(10));
  }
  return hashString(String(input ?? '0'));
}

/**
 * FNV-1a 32-bit string hash followed by fmix32 avalanche.
 * @param {string} str
 * @returns {number}
 */
function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return fmix32(h);
}

/**
 * Normalize a user-supplied seed into a canonical unsigned 32-bit integer.
 * Integers in [-2^31, 2^32-1] preserve their uint32 value; strings/floats are hashed.
 * @param {number | string | bigint} seed
 * @returns {number}
 */
export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isInteger(seed) && Number.isSafeInteger(seed)) {
    return seed >>> 0;
  }
  return hashSeed(seed);
}

/**
 * Raw Mulberry32 step returning [nextState, uint32Output].
 * @param {number} state
 * @returns {[number, number]}
 */
function mulberry32Step(state) {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), nextState | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const output = ((t ^ (t >>> 14)) >>> 0);
  return [nextState, output];
}

/**
 * Create a lightweight Mulberry32 float generator yielding values in [0, 1).
 * @param {number | string | bigint} [seed=0]
 * @returns {() => number}
 */
export function mulberry32(seed = 0) {
  let state = hashSeed(normalizeSeed(seed));
  return function nextFloat() {
    let out;
    [state, out] = mulberry32Step(state);
    return out / UINT32_MOD;
  };
}

/**
 * Create a deterministic PRNG instance backed by Mulberry32.
 * @param {number | string | bigint} [seed=0]
 */
export function createPRNG(seed = 0) {
  const canonicalSeed = normalizeSeed(seed);
  const initialState = hashSeed(canonicalSeed);
  return createPRNGFromState(canonicalSeed, initialState);
}

/**
 * Internal constructor allowing exact state cloning.
 * @param {number} canonicalSeed
 * @param {number} initialState
 */
function createPRNGFromState(canonicalSeed, initialState) {
  let state = initialState >>> 0;

  function nextUint32() {
    let out;
    [state, out] = mulberry32Step(state);
    return out;
  }

  function next() {
    return nextUint32() / UINT32_MOD;
  }

  function nextInt(min, max) {
    if (!Number.isInteger(min) || !Number.isInteger(max)) {
      throw new TypeError(`nextInt bounds must be integers, got [${min}, ${max}]`);
    }
    if (min > max) {
      throw new RangeError(`nextInt requires min <= max, got min=${min}, max=${max}`);
    }
    if (min === max) {
      return min;
    }

    const span = max - min + 1;
    if (span <= UINT32_MOD) {
      // Rejection sampling to avoid modulo bias
      const limit = UINT32_MOD - (UINT32_MOD % span);
      let r = nextUint32();
      while (r >= limit) {
        r = nextUint32();
      }
      return min + (r % span);
    }

    // For spans exceeding 2^32, combine two 32-bit draws into 53-bit float
    const hi = nextUint32() >>> 5; // 27 bits
    const lo = nextUint32() >>> 6; // 26 bits
    const unit = (hi * 67108864 + lo) / 9007199254740992; // 2^26, 2^53
    return min + Math.floor(unit * span);
  }

  function nextFloat(min = 0, max = 1) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      throw new TypeError(`nextFloat bounds must be finite numbers, got [${min}, ${max}]`);
    }
    if (min > max) {
      throw new RangeError(`nextFloat requires min <= max, got min=${min}, max=${max}`);
    }
    if (min === max) {
      return min;
    }
    return min + next() * (max - min);
  }

  function nextBoolean(probabilityTrue = 0.5) {
    return next() < probabilityTrue;
  }

  function pick(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new RangeError('pick requires a non-empty array');
    }
    return items[nextInt(0, items.length - 1)];
  }

  function fork(salt = 0) {
    const derivedSeed = hashSeed((nextUint32() ^ hashSeed(salt)) >>> 0);
    return createPRNG(derivedSeed);
  }

  function clone() {
    return createPRNGFromState(canonicalSeed, state);
  }

  return {
    seed: canonicalSeed,
    get state() {
      return state;
    },
    nextUint32,
    next,
    nextInt,
    nextFloat,
    nextBoolean,
    pick,
    fork,
    clone,
  };
}
