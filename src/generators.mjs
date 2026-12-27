/**
 * Composable PropCheck arbitraries with built-in counterexample shrinkers.
 */

const ASCII_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_- !@#';

export function integer({ min = -1000, max = 1000 } = {}) {
  return {
    name: `integer(${min}..${max})`,
    generate(rng) {
      return rng.nextInt(min, max);
    },
    *shrink(value) {
      if (value === 0) return;
      const target = min <= 0 && max >= 0 ? 0 : (Math.abs(min) <= Math.abs(max) ? min : max);
      if (value === target) return;
      yield target;
      let cur = value;
      while (Math.abs(cur - target) > 1) {
        const half = target + Math.trunc((cur - target) / 2);
        if (half === cur || half === target) break;
        if (half >= min && half <= max) yield half;
        cur = half;
      }
      const step = value > target ? value - 1 : value + 1;
      if (step !== target && step >= min && step <= max) yield step;
    },
  };
}

export function float({ min = -1000, max = 1000 } = {}) {
  return {
    name: `float(${min}..${max})`,
    generate(rng) {
      return rng.nextFloat(min, max);
    },
    *shrink(value) {
      if (value === 0) return;
      if (min <= 0 && max >= 0) yield 0;
      const trunc = Math.trunc(value);
      if (trunc !== value && trunc >= min && trunc <= max) yield trunc;
      const half = value / 2;
      if (Math.abs(half) > 1e-6 && half >= min && half <= max) yield half;
    },
  };
}

export function boolean() {
  return {
    name: 'boolean',
    generate(rng) {
      return rng.nextBoolean();
    },
    *shrink(value) {
      if (value === true) yield false;
    },
  };
}

export function string({ minLength = 0, maxLength = 24, chars = ASCII_CHARS } = {}) {
  return {
    name: `string(${minLength}..${maxLength})`,
    generate(rng) {
      const len = rng.nextInt(minLength, maxLength);
      let out = '';
      for (let i = 0; i < len; i++) {
        out += chars[rng.nextInt(0, chars.length - 1)];
      }
      return out;
    },
    *shrink(value) {
      if (value.length <= minLength) return;
      if (minLength === 0 && value.length > 0) yield '';
      const half = Math.max(minLength, Math.floor(value.length / 2));
      if (half < value.length) yield value.slice(0, half);
      for (let i = 0; i < value.length; i++) {
        if (value.length - 1 >= minLength) {
          yield value.slice(0, i) + value.slice(i + 1);
        }
      }
    },
  };
}

export function array(elemArb, { minLength = 0, maxLength = 16 } = {}) {
  return {
    name: `array(${elemArb.name})`,
    generate(rng) {
      const len = rng.nextInt(minLength, maxLength);
      const out = new Array(len);
      for (let i = 0; i < len; i++) out[i] = elemArb.generate(rng);
      return out;
    },
    *shrink(arr) {
      if (arr.length > minLength) {
        if (minLength === 0) yield [];
        const half = Math.max(minLength, Math.floor(arr.length / 2));
        if (half < arr.length) yield arr.slice(0, half);
        for (let i = 0; i < arr.length; i++) {
          yield [...arr.slice(0, i), ...arr.slice(i + 1)];
        }
      }
      for (let i = 0; i < arr.length; i++) {
        for (const shrunk of elemArb.shrink(arr[i])) {
          const next = arr.slice();
          next[i] = shrunk;
          yield next;
        }
      }
    },
  };
}

export function oneOf(...arbs) {
  if (arbs.length === 0) throw new RangeError('oneOf requires at least one arbitrary');
  return {
    name: `oneOf(${arbs.map((a) => a.name).join('|')})`,
    generate(rng) {
      return rng.pick(arbs).generate(rng);
    },
    *shrink(value) {
      for (const arb of arbs) {
        try {
          for (const s of arb.shrink(value)) yield s;
        } catch {
          // ignore mismatched shrinker
        }
      }
    },
  };
}

export function record(shape) {
  const keys = Object.keys(shape);
  return {
    name: `record({${keys.join(',')}})`,
    generate(rng) {
      const out = {};
      for (const k of keys) out[k] = shape[k].generate(rng);
      return out;
    },
    *shrink(obj) {
      for (const k of keys) {
        for (const shrunk of shape[k].shrink(obj[k])) {
          yield { ...obj, [k]: shrunk };
        }
      }
    },
  };
}

export function jsonValue({ maxDepth = 2 } = {}) {
  const prim = oneOf(integer({ min: -100, max: 100 }), boolean(), string({ maxLength: 8 }));
  if (maxDepth <= 0) return prim;
  const sub = jsonValue({ maxDepth: maxDepth - 1 });
  return oneOf(prim, array(sub, { maxLength: 4 }));
}
