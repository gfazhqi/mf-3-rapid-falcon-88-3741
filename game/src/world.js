// world.js — deterministic procedural star-system generator.
// Pure data: no canvas, no DOM. Given a seed it returns the same universe
// every time, so a shared seed number reproduces a run exactly.

// mulberry32: small, fast, well-distributed 32-bit PRNG.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small helpers layered on a raw rng.
export function rngRange(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}
export function rngInt(rng, lo, hi) {
  return Math.floor(rngRange(rng, lo, hi + 1));
}
export function rngPick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export const RESOURCE_KINDS = ['ice', 'ore', 'gas'];

const STAR_NAMES = [
  'Alder', 'Bex', 'Cinder', 'Draco', 'Echo', 'Fenn', 'Glim', 'Harrow',
  'Iota', 'Juno', 'Kestrel', 'Lumen', 'Mira', 'Nadir', 'Opal', 'Pyrus',
  'Quill', 'Rho', 'Solace', 'Tarn', 'Umbra', 'Vega', 'Wisp', 'Xen',
];

const STARS = [
  { kind: 'red dwarf', hue: '#ff7a5c' },
  { kind: 'yellow main-sequence', hue: '#ffd479' },
  { kind: 'blue giant', hue: '#9fd0ff' },
  { kind: 'white dwarf', hue: '#e8f0ff' },
  { kind: 'orange subgiant', hue: '#ffab6b' },
];

// Build one star system: a star, 1-4 planets, and 0-3 asteroid belts.
export function makeSystem(rng, index, radius) {
  const star = rngPick(rng, STARS);
  const planetCount = rngInt(rng, 1, 4);

  const planets = [];
  // Planets sit on concentric annuli, each annulus wide enough that two
  // neighbouring orbits never overlap.
  const inner = radius * 0.18;
  const outer = radius * 0.86;
  const gap = (outer - inner) / planetCount;
  for (let i = 0; i < planetCount; i++) {
    const orbit = inner + gap * i + rngRange(rng, gap * 0.25, gap * 0.75);
    const angle = rngRange(rng, 0, Math.PI * 2);
    const size = rngRange(rng, 9, 26);
    const resource = rng() < 0.7 ? rngPick(rng, RESOURCE_KINDS) : null;
    planets.push({
      angle,
      orbit,
      size,
      // Angular speed falls off with orbit radius so outer worlds crawl.
      spin: rngRange(rng, 0.00035, 0.0009) * (1 - i / (planetCount + 1)),
      hue: rngPick(rng, ['#5fa8d3', '#c98a5c', '#8fbf6a', '#b07cc6', '#d6d0a8']),
      name: `${star.kind.split(' ')[0]}-${index}${String.fromCharCode(97 + i)}`,
      resource,
      yield: resource ? rngInt(rng, 8, 22) : 0,
      ringed: rng() < 0.28,
    });
  }

  const fields = [];
  const fieldCount = rngInt(rng, 0, 3);
  for (let i = 0; i < fieldCount; i++) {
    const orbit = rngRange(rng, inner, outer);
    const count = rngInt(rng, 8, 26);
    const rocks = [];
    for (let j = 0; j < count; j++) {
      rocks.push({
        angle: rngRange(rng, 0, Math.PI * 2),
        orbit: orbit + rngRange(rng, -radius * 0.05, radius * 0.05),
        size: rngRange(rng, 2, 7),
        spin: rngRange(rng, 0.0002, 0.0006),
      });
    }
    fields.push({ orbit, rocks });
  }

  return {
    index,
    name: `${rngPick(rng, STAR_NAMES)} ${index + 1}`,
    star,
    radius,
    planets,
    fields,
    worldWidth: radius * 2.6,
    worldHeight: radius * 2.6,
  };
}

// Build a galaxy of `count` systems laid out in a grid, each in its own
// square sector so neighbouring systems never visually overlap.
export function makeGalaxy(seed, count = 5) {
  const rng = makeRng(seed);
  const systems = [];
  const cols = Math.ceil(Math.sqrt(count));
  const sector = 1500;
  for (let i = 0; i < count; i++) {
    const cx = (i % cols) * sector;
    const cy = Math.floor(i / cols) * sector;
    const sys = makeSystem(rng, i, 520);
    sys.originX = cx;
    sys.originY = cy;
    systems.push(sys);
  }
  return { seed, systems, sector };
}

// Nearest system to a world-space point — used to label "you are here".
export function systemAt(galaxy, x, y) {
  let best = galaxy.systems[0];
  let bestD = Infinity;
  for (const sys of galaxy.systems) {
    const dx = x - sys.originX - sys.radius;
    const dy = y - sys.originY - sys.radius;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = sys;
    }
  }
  return best;
}
