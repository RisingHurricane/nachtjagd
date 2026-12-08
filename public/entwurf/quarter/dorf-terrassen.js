import {add, area, ccw, lerp} from './dorf-baukoerper.js';

export const TERRAIN_BOUNDS = {minX: -24, maxX: 213, minZ: -42, maxZ: 138};
const {minX, maxX, minZ, maxZ} = TERRAIN_BOUNDS;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const normal = (a, b) => [a[1] - b[1], b[0] - a[0]];
const unit = v => {const n = Math.hypot(...v); return [v[0] / n, v[1] / n];};
const key = (a, b) => [Math.min(a, b), Math.max(a, b)].join(',');
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const smooth = t => {const f = clamp(t, 0, 1); return f * f * (3 - 2 * f);};
const mix = (a, b, t) => a + (b - a) * t;

function clipPlan(q, origin, n) {
  const out = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    const da = dot(sub(a, origin), n), db = dot(sub(b, origin), n);
    if (da >= -1e-8) out.push(a);
    if (da * db < 0 && Math.min(Math.abs(da), Math.abs(db)) > 1e-8) out.push(lerp(a, b, da / (da - db)));
  }
  return out;
}

export function overlapPlan(q, boundary) {
  let part = q;
  for (let i = 0; i < boundary.length && part.length >= 3; i++) {
    const a = boundary[i], b = boundary[(i + 1) % boundary.length];
    part = clipPlan(part, a, normal(a, b));
  }
  return part.length >= 3 ? part : [];
}

function segmentDistance(point, a, b) {
  const length2 = dot(sub(b, a), sub(b, a));
  const t = length2 ? clamp(dot(sub(point, a), sub(b, a)) / length2, 0, 1) : 0;
  return length(point, lerp(a, b, t));
}

function sharedEdges(cells) {
  const byId = new Map(cells.map(c => [c.i, c]));
  const pairs = [];
  for (const cell of cells) {
    cell.t.forEach((id, i) => {
      if (typeof id !== 'number' || id <= cell.i || !byId.has(id)) return;
      const other = byId.get(id), index = other.t.indexOf(cell.i);
      if (index < 0) return;
      const a = cell.q[i], b = cell.q[(i + 1) % cell.q.length], l = length(a, b);
      if (l < .1) return;
      const u = unit(sub(b, a));
      const ext = [other.q[index], other.q[(index + 1) % other.q.length]].map(p => dot(sub(p, a), u));
      const start = Math.max(0, Math.min(...ext)), end = Math.min(l, Math.max(...ext));
      if (end - start < .5) return;
      const p = add(a, u, start), q = add(a, u, end);
      pairs.push({i: cell.i, j: id, a: p, b: q, l: end - start, middle: lerp(p, q, .5)});
    });
  }
  return pairs;
}

function hillside(x, z) {
  const distance = Math.hypot((x - 91) * .79, z - 9);
  const churchSideRise = 2.8 * smooth((75 - z) / 64);
  return 39.7 + 13.5 * (1 - smooth((distance - 24) / 106)) + churchSideRise;
}

function terraceDistance(point, polygon) {
  let outside = false, distance = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    outside ||= dot(sub(point, a), normal(a, b)) < 0;
    distance = Math.min(distance, segmentDistance(point, a, b));
  }
  return outside ? distance : 0;
}

const STAIR_TARGETS = [
  {at: [49.3, 79.8], name: 'Westliche Hangtreppe'},
  {at: [120.6, 52.3], name: 'Marktstiege Ost'},
];
const LANE_TARGETS = [[34, 48], [114, 60], [159, 31], [75, 92]];

// Wege und Gelände verwenden dieselben Dreiecke, damit Pflaster und Laufhöhe bündig bleiben.
function heightMesh(sample) {
  const width = maxX - minX + 1, depth = maxZ - minZ + 1;
  const heights = new Float32Array(width * depth);
  const height = (x, z) => heights[(z - minZ) * width + x - minX];
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) heights[(z - minZ) * width + x - minX] = sample(x, z);
  }
  function at(x, z, ix, iz, upper) {
    const dx = x - ix, dz = z - iz;
    const a = height(ix, iz), c = height(ix + 1, iz + 1);
    if (upper) return a * (1 - dz) + height(ix, iz + 1) * (dz - dx) + c * dx;
    return a * (1 - dx) + height(ix + 1, iz) * (dx - dz) + c * dz;
  }
  function ground(x, z) {
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const ix = Math.min(maxX - 1, Math.floor(x)), iz = Math.min(maxZ - 1, Math.floor(z));
    return at(x, z, ix, iz, z - iz > x - ix);
  }
  function project(polygon, positions, offset) {
    const q = ccw(polygon);
    const xs = q.map(p => p[0]), zs = q.map(p => p[1]);
    const fromX = Math.max(minX, Math.floor(Math.min(...xs))), toX = Math.min(maxX, Math.ceil(Math.max(...xs)));
    const fromZ = Math.max(minZ, Math.floor(Math.min(...zs))), toZ = Math.min(maxZ, Math.ceil(Math.max(...zs)));
    for (let z = fromZ; z < toZ; z++) {
      for (let x = fromX; x < toX; x++) {
        const a = [x, z], b = [x + 1, z], c = [x + 1, z + 1], d = [x, z + 1];
        const tile = overlapPlan(q, [a, b, c, d]);
        if (!tile.length) continue;
        for (const upper of [false, true]) {
          const part = clipPlan(tile, a, upper ? [-1, 1] : [1, -1]);
          if (part.length < 3 || area(part) < 1e-6) continue;
          for (let i = 1; i < part.length - 1; i++) {
            for (const [px, pz] of [part[0], part[i + 1], part[i]]) {
              positions.push(px, at(px, pz, x, z, upper) + offset, pz);
            }
          }
        }
      }
    }
  }
  return {ground, project};
}

export function planHillside(cells, plazas, existingWidth) {
  const pads = plazas.map(({name, point, poly, drop = 0}) => ({name, point, poly: ccw(poly), y: hillside(...point) - drop}));
  function natural(x, z) {
    let y = hillside(x, z);
    for (const pad of pads) y = mix(pad.y, y, smooth(terraceDistance([x, z], pad.poly) / 9));
    return y;
  }
  const pairs = sharedEdges(cells).map(pair => ({...pair, width: existingWidth(pair.i, pair.j)}));
  const widths = new Map(), stairs = [], lanes = [];
  const run = 6, landing = .9;
  function stairProfile(foot, u) {
    const n = [-u[1], u[0]];
    const low = natural(...foot), high = natural(...add(foot, u, run));
    const steps = clamp(Math.round((high - low) / .125), 3, 15);
    return {foot, u, n, low, high, steps, tread: run / steps, landing, run, middle: add(foot, u, (run + landing) / 2)};
  }
  const profiles = pairs.flatMap(pair => {
    if (pair.l < 10.5 || pair.width < 2.6 || pair.i === 34 || pair.j === 34) return [];
    const a = lerp(pair.a, pair.b, .5 - (run + landing) / (2 * pair.l));
    const b = lerp(pair.a, pair.b, .5 + (run + landing) / (2 * pair.l));
    const [foot, end] = natural(...a) <= natural(...b) ? [a, b] : [b, a];
    const stair = stairProfile(foot, unit(sub(end, foot)));
    if (stair.high - stair.low < .45 || stair.high - stair.low > 1.85) return [];
    return [{...stair, pair}];
  });
  for (const target of STAIR_TARGETS) {
    const stair = profiles.filter(s => stairs.every(used => length(used.middle, s.middle) > 13))
      .sort((a, b) => length(a.middle, target.at) - length(b.middle, target.at))[0];
    if (!stair) continue;
    const {pair} = stair, width = Math.max(3.45, pair.width);
    widths.set(key(pair.i, pair.j), {width, stair: true});
    stairs.push({...stair, name: target.name, width: width - .7});
  }
  // Seitlich an der Kirche vorbei bleibt der Weg auch hinter dem oberen Podest offen.
  stairs.push({...stairProfile([105.1, 35], [0, -1]), name: 'Kirchstiege', width: 3.2});
  for (const target of LANE_TARGETS) {
    const choices = pairs.filter(pair => pair.l >= 6 &&
      pair.i !== 34 && pair.j !== 34 && pair.i !== 46 && pair.j !== 46 &&
      !widths.has(key(pair.i, pair.j)) && pair.width === 0);
    choices.sort((a, b) => length(a.middle, target) - length(b.middle, target));
    const pair = choices[0];
    if (!pair || length(pair.middle, target) > 28) continue;
    const width = lanes.length % 2 ? 2.2 : 1.9;
    widths.set(key(pair.i, pair.j), {width});
    lanes.push({...pair, width, name: `Enge Gasse ${lanes.length + 1}`});
  }
  function surfaceHeight(x, z) {
    let height = natural(x, z);
    for (const {foot, u, n, width, low, high, run, landing} of stairs) {
      const delta = sub([x, z], foot), t = dot(delta, u), side = Math.abs(dot(delta, n));
      if (t < -1.35 || t > run + landing + 1.35 || side > width / 2 + .9) continue;
      const along = smooth((t + 1.35) / 1.35) * smooth((run + landing + 1.35 - t) / 1.35);
      const across = 1 - smooth((side - width / 2 - .16) / .74);
      const ramp = mix(low, high, clamp(t / run, 0, 1)) - .062;
      height = mix(height, ramp, along * across);
    }
    return height;
  }
  return {
    stairs, lanes, pads,
    route(i, j) {return widths.get(key(i, j));},
    ...heightMesh(surfaceHeight),
  };
}
