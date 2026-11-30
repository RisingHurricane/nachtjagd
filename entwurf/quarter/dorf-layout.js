import { add, area, ccw, gableSection, inset, lerp, makeBlockA, roofSection } from './dorf-baukoerper.js';
import { planHillside } from './dorf-terrassen.js';

const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const hash = (a, b) => {
  const f = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return f - Math.floor(f);
};
const center = q => q.reduce((p, v) => add(p, v, 1 / q.length), [0, 0]);
const edgesOf = q => q.map((a, i) => edge(a, q[(i + 1) % q.length]));
const turnTo = (q, i) => q.slice(i).concat(q.slice(0, i));

function edge(a, b) {
  const l = length(a, b);
  const u = l > 0 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : [0, 0];
  return {a, b, l, u, n: [-u[1], u[0]]};
}

function clean(q) {
  const distinct = q.filter((p, i) => length(p, q[(i + 1) % q.length]) > 1e-6);
  if (distinct.length < 3) return distinct;
  return distinct.filter((p, i) => {
    const a = distinct[(i + distinct.length - 1) % distinct.length], b = distinct[(i + 1) % distinct.length];
    const u = minus(p, a), v = minus(b, p);
    return Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-6;
  });
}

function clip(q, origin, normal) {
  const out = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    const da = dot(minus(a, origin), normal), db = dot(minus(b, origin), normal);
    if (da >= 0) out.push(a);
    if (da * db < 0) out.push(lerp(a, b, da / (da - db)));
  }
  return clean(out);
}

function along(edge, p) {
  return dot(minus(p, edge.a), edge.u);
}

function boundaryOf(edge, bounds) {
  return bounds.find(b => dot(b.u, edge.u) > .99999 &&
    Math.abs(dot(minus(edge.a, b.a), b.n)) < 1e-5 &&
    along(b, edge.a) >= -1e-4 && along(b, edge.b) <= b.l + 1e-4);
}

function frontage(q, bounds) {
  return edgesOf(q).map((face, i) => ({...face, i, outer: boundaryOf(face, bounds)}))
    .sort((a, b) => frontageScore(b) - frontageScore(a))[0];
}

function frontageScore(face) {
  return face.l + (face.outer ? 100 : 0) + (face.outer?.road >= 2.6 ? 100 : 0);
}

function rectangular(q) {
  return q.length === 4 && edgesOf(q).every((side, i, all) =>
    Math.abs(dot(side.u, all[(i + 1) % 4].u)) < 1e-5);
}

function cornerAngle(prev, p, next) {
  const a = minus(prev, p), b = minus(next, p);
  const cosine = dot(a, b) / (Math.hypot(...a) * Math.hypot(...b));
  const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
  return dot([-a[1], a[0]], b) > 0 ? Math.PI * 2 - angle : angle;
}

function acuteCost(q) {
  const limit = 70 * Math.PI / 180;
  return q.reduce((sum, p, i) => {
    const angle = cornerAngle(q[(i + q.length - 1) % q.length], p, q[(i + 1) % q.length]);
    return sum + Math.max(0, 1 - angle / limit) ** 2;
  }, 0);
}

function divide(q, origin, axis, minArea) {
  function split(point, n) {
    const left = clip(q, point, [-n[0], -n[1]]), right = clip(q, point, n);
    const leftArea = area(left), rightArea = area(right);
    return Math.min(leftArea, rightArea) >= minArea ? {left, right, leftArea} : null;
  }
  const plain = split(origin, axis);
  if (!plain) return null;
  const intersections = plain.left.filter(p => Math.abs(dot(minus(p, origin), axis)) < 1e-5);
  if (intersections.length < 2) return plain;
  const pivot = center(intersections);
  let best = plain, score = acuteCost(plain.left) + acuteCost(plain.right);
  for (const degrees of [-30, -20, -10, 10, 20, 30]) {
    const turn = degrees * Math.PI / 180, sin = Math.sin(turn), cos = Math.cos(turn);
    const n = [cos * axis[0] - sin * axis[1], sin * axis[0] + cos * axis[1]];
    const candidate = split(pivot, n);
    if (!candidate) continue;
    const cost = acuteCost(candidate.left) + acuteCost(candidate.right) +
      .22 * Math.abs(candidate.leftArea - plain.leftArea) / area(q) + Math.abs(degrees) * .0005;
    if (cost < score) {
      score = cost;
      best = candidate;
    }
  }
  return best;
}

function joinPlots(a, b) {
  // Gemeinsam genutzte Kanten auf beiden Seiten gleich unterteilen und paarweise entfernen.
  const id = p => p.map(v => Math.round(v * 1e5)).join(',');
  const boundary = new Map();
  for (const [poly, other] of [[a, b], [b, a]]) {
    for (const side of edgesOf(poly)) {
      const points = other.filter(p => Math.abs(dot(minus(p, side.a), side.n)) < 1e-6 &&
        along(side, p) > 1e-6 && along(side, p) < side.l - 1e-6);
      points.sort((p, q) => along(side, p) - along(side, q));
      const parts = [side.a, ...points, side.b];
      for (let i = 1; i < parts.length; i++) {
        const from = id(parts[i - 1]), to = id(parts[i]), opposite = to + '>' + from;
        if (!boundary.delete(opposite)) boundary.set(from + '>' + to, {point: parts[i - 1], from, to});
      }
    }
  }
  const byStart = new Map([...boundary.values()].map(side => [side.from, side]));
  if (byStart.size !== boundary.size || !byStart.size) return null;
  const start = byStart.keys().next().value, outline = [];
  let current = start;
  do {
    const side = byStart.get(current);
    if (!side || outline.length === boundary.size) return null;
    outline.push(side.point);
    current = side.to;
  } while (current !== start);
  if (outline.length !== boundary.size) return null;
  const q = clean(outline);
  return Math.abs(area(q) - area(a) - area(b)) <= 1e-4 ? q : null;
}

function mergePointedPlots(plots) {
  // Nur direkt benachbarte Parzellen zusammenlegen, deren Baufläche exakt erhalten bleibt.
  const result = plots.slice();
  for (let i = 0; i < result.length; i++) {
    const a = result[i];
    if (a.gate || a.gallery || acuteCost(a.poly) < .018) continue;
    let best = null;
    for (let j = 0; j < result.length; j++) {
      const b = result[j];
      if (i === j || b.gate || b.gallery) continue;
      const combined = area(a.poly) + area(b.poly);
      if (combined > 165) continue;
      const q = joinPlots(a.poly, b.poly);
      if (!q || q.length > 7 || acuteCost(q) >= acuteCost(a.poly)) continue;
      const gain = acuteCost(a.poly) + acuteCost(b.poly) - acuteCost(q) - Math.max(0, q.length - 5) * .02;
      if (gain > (best?.gain ?? .022)) best = {j, q, gain};
    }
    if (!best) continue;
    result[Math.min(i, best.j)] = {poly: best.q};
    result.splice(Math.max(i, best.j), 1);
    i = Math.min(i, best.j) - 1;
  }
  return result;
}

function chamferStreetCorners(q, bounds) {
  const outline = [], paving = [];
  for (let i = 0; i < q.length; i++) {
    const p = q[i], prev = bounds[(i + q.length - 1) % q.length], next = bounds[i];
    if (Math.max(prev.road, next.road) <= 0 || cornerAngle(prev.a, p, next.b) >= 72 * Math.PI / 180) {
      outline.push(p);
      continue;
    }
    const depth = Math.min(2.6, .37 * prev.l, .37 * next.l);
    const a = add(p, prev.u, -depth), b = add(p, next.u, depth);
    outline.push(a, b);
    paving.push([a, p, b]);
  }
  return {outline, paving};
}

function roofProportions(house) {
  const {q} = house;
  if (house.shedRoof) return;
  const front = house.ledges?.at(-1)[1] ?? house.front;
  const ridgeAlongStreet = house.cross || house.eavesOnStreet;
  const across = (house.gable?.span ?? roofSection(q, ridgeAlongStreet).span) + (house.edge && ridgeAlongStreet ? front : 0);
  const loc = center(q), r = hash(loc[0] + 170, loc[1] - 21);
  const degrees = r < .36 ? 48 + 20 * r : 32 + 17 * (r - .36);
  house.rise = Math.min(6.35, Math.max(1.5, across / 2 * Math.tan(degrees * Math.PI / 180)));
  house.steep = house.rise >= across / 2;
  if (house.cross) house.cross.rise = Math.min(house.cross.rise, house.eave + house.rise - house.cross.eave - .22);
}

function styleHouse(poly, cell, bounds) {
  const q = clean(ccw(poly)), loc = center(q), face = frontage(q, bounds);
  const d = length(loc, [91, 39]), r = hash(loc[0], loc[1]);
  const kind = rectangular(q) ? 'reihe' : 'kompakt';
  const ordered = turnTo(q, face.i);
  const eavesOnStreet = r < .62;
  const gable = kind === 'kompakt' ? gableSection(ordered, eavesOnStreet) : null;
  const shedRoof = kind === 'kompakt' && !gable;
  const regularEave = d < 47 ? 8.75 + r * 2.25 : d < 78 ? 6.35 + r * 2.85 : 5.15 + r * 2.15;
  const eave = shedRoof ? Math.min(7.6, Math.max(4.75, regularEave - .9)) : regularEave;
  const type = eave >= 8.85 ? 'buerger' : eave >= 6.25 ? 'haus' : 'klein';
  const rise = Math.min(3.85, Math.max(1.4, face.l * (.34 + r * .12)));
  const house = {q: ordered, kind, cell, type, eave, rise, front: 0};
  if (kind === 'reihe') {
    house.edge = edge(ordered[0], ordered[1]);
    house.road = face.outer?.road ?? 0;
  } else {
    house.eavesOnStreet = eavesOnStreet;
    house.gable = gable;
    house.shedRoof = shedRoof;
    const sides = edgesOf(ordered);
    for (let i = 0; i < ordered.length; i++) {
      const prev = sides[(i + sides.length - 1) % sides.length], next = sides[i];
      const streets = [boundaryOf(prev, bounds), boundaryOf(next, bounds)];
      if (Math.min(prev.l, next.l) < 2.25 || streets.some(side => !side || side.road < 3)) continue;
      house.corner = {A: next.a, Q: prev.a, P: next.b, Y: loc,
        clearance: Math.min(...streets.map(s => s.road))};
      break;
    }
  }
  return house;
}

function divideBand(poly, axis) {
  const values = poly.map(p => along(axis, p));
  const min = Math.min(...values), span = Math.max(...values) - min;
  const count = Math.max(1, Math.round(span / 8.1));
  const result = [];
  let rest = poly;
  for (let i = 1; i < count; i++) {
    const cut = add(axis.a, axis.u, min + span * i / count);
    const halves = divide(rest, cut, axis.u, 18);
    if (!halves) continue;
    result.push(halves.left);
    rest = halves.right;
  }
  return [...result, rest];
}

function compactBlock(q, bounds) {
  const front = frontage(q, bounds);
  const depth = Math.max(...q.map(p => dot(minus(p, front.a), front.n)));
  if (depth < 12 || area(q) < 115) return divideBand(q, front);
  const cut = add(front.a, front.n, Math.min(depth * .56, 8.1));
  const halves = divide(q, cut, front.n, 28);
  if (!halves) return divideBand(q, front);
  return [...divideBand(halves.left, front), ...divideBand(halves.right, frontage(halves.right, bounds))];
}

function courtyardBlock(q, bounds) {
  for (const depth of [7.35, 6.55, 5.75]) {
    const yard = inset(q, q.map(() => depth));
    if (!yard?.full || area(yard) < 42 || !inset(yard, yard.map(() => 2.1))) continue;
    const band = bounds.map((side, i) => {
      const start = along(side, yard[i]), end = along(side, yard[(i + 1) % q.length]);
      return {...side, start, end, merge: end - start < 3.65};
    });
    if (!band.some(side => side.road >= 2.6 && side.end - side.start >= 4.6)) continue;
    const rows = [];
    const corners = band.map((side, i) => {
      const j = (i + 1) % q.length, prev = band[(i + q.length - 1) % q.length];
      const first = add(side.a, side.u, side.start), last = add(side.a, side.u, side.end);
      if (!side.merge) {
        const span = side.end - side.start, n = Math.max(1, Math.round(span / 7.25));
        if (!rows.some(row => row.width >= 4.6 && row.road >= 2.6) && side.road >= 2.6 && span / n < 4.6) {
          rows.push({poly: [first, last, yard[j], yard[i]], width: span, road: side.road});
        } else {
          for (let k = 0; k < n; k++) {
            rows.push({poly: [lerp(first, last, k / n), lerp(first, last, (k + 1) / n),
              lerp(yard[i], yard[j], (k + 1) / n), lerp(yard[i], yard[j], k / n)], width: span / n, road: side.road});
          }
        }
      }
      const a = add(prev.a, prev.u, prev.end);
      return side.merge ? [a, q[i], last, yard[j], yard[i]] : [a, q[i], first, yard[i]];
    });
    const gate = rows.filter(row => row.road >= 2.6 && row.width >= 4.6)
      .sort((a, b) => b.road - a.road || a.width - b.width)[0];
    if (!gate) continue;
    const gallery = rows.find(row => row !== gate && row.width > 5.5);
    return {yard, plots: [...rows.map(row => ({poly: row.poly, gate: row === gate, gallery: row === gallery})),
      ...corners.map(poly => ({poly}))]};
  }
  return insetCourtyard(q, bounds) ?? {plots: compactBlock(q, bounds).map(poly => ({poly}))};
}

// In größeren, spitzwinkligen Blöcken wird ein rechteckiger Hof aus vier Bändern ausgespart.
function insetCourtyard(q, bounds) {
  if (area(q) < 215) return null;
  const front = frontage(q, bounds);
  if ((front.outer?.road ?? 0) < 2.6 || front.l < 8.5) return null;
  const safe = inset(q, q.map(() => 4.8));
  if (!safe) return null;
  const middle = center(safe), alongCenter = along(front, middle), safeEdges = edgesOf(safe);
  const inSafe = p => safeEdges.every(side => dot(minus(p, side.a), side.n) >= -.001);
  function rectangle(width, depth) {
    const forward = add(middle, front.n, -depth / 2), back = add(middle, front.n, depth / 2);
    return [add(forward, front.u, -width / 2), add(forward, front.u, width / 2),
      add(back, front.u, width / 2), add(back, front.u, -width / 2)];
  }
  const candidates = [11.2, 9.6, 8, 6.8, 5.6].flatMap(w => [7.5, 6.1, 5].map(d => ({w, d})))
    .sort((a, b) => b.w * b.d - a.w * a.d);
  const size = candidates.find(({w, d}) => w * d >= 34 && alongCenter - w / 2 >= .3 &&
    alongCenter + w / 2 <= front.l - .3 && rectangle(w, d).every(inSafe));
  if (!size) return null;
  const yard = rectangle(size.w, size.d), [a, b, c] = yard;
  const revU = [-front.u[0], -front.u[1]], revN = [-front.n[0], -front.n[1]];
  const left = clip(q, a, revU), right = clip(q, b, front.u);
  const core = clip(clip(q, a, front.u), b, revU);
  const entryBand = clip(core, a, revN), rear = clip(core, c, front.n);
  if (!rectangular(entryBand)) return null;
  const entries = divideBand(entryBand, front);
  const gate = entries.find(poly => frontage(poly, bounds).l >= 4.6) ?? entries[0];
  const plots = entries.map(poly => ({poly, gate: poly === gate}));
  for (const band of [left, right, rear]) {
    for (const poly of divideBand(band, frontage(band, bounds))) {
      plots.push({poly, gallery: band === rear && rectangular(poly) && !plots.some(plot => plot.gallery)});
    }
  }
  return {yard, plots};
}

function refineRow(house) {
  if (!house.edge || !house.road) return;
  const loc = center(house.q), r = hash(loc[1], loc[0]), detail = hash(loc[0] - 21, loc[1] + 4);
  const {l, n} = house.edge;
  const depth = dot(minus(house.q[3], house.q[0]), n);
  const room = Math.max(0, Math.min(1.35, (house.road - 2.6) / 2));
  house.front = house.gate ? -.95 : r < .62 ? -(.32 + r * 1.75) : Math.min(room, (r - .62) * 2.8);
  if (depth + house.front < 4.2) house.front = Math.min(room, Math.max(house.front, 4.2 - depth, 0));
  const roofFront = house.front;
  const dRoof = depth + roofFront;
  const wingFront = Math.min(room, roofFront + 1.15);
  if (l >= 4.65 && dRoof >= 5.05 && wingFront - roofFront > .44 && (detail < .47 || house.gate)) {
    house.cross = {left: .18, right: .77, front: wingFront, back: (depth - roofFront) / 2,
      bottom: house.gate ? 4.65 : 3.1,
      eave: house.eave - .45, rise: Math.min(2.55, house.rise * .82)};
  }
  if (!house.gate && l >= 4.8 && detail > .63) {
    if (detail > .84 && room - house.front >= 1.63) house.stair = 'entry';
    else if (l > 5.45 && room - house.front >= .86 && !house.cross) house.stair = 'side';
  }
  const projection = Math.min(.92, room - house.front);
  if (detail > .36 && detail < .72 && projection >= .5 && l >= 4.12 && house.eave > 6.1 &&
      !house.gate && !house.cross) {
    house.bay = {left: .27, right: .74, depth: projection, bottom: 3.15, top: Math.min(6.15, house.eave - .6)};
  }
  house.eavesOnStreet = r > .64;
}

const TOWER_SPOTS = [[72, 27], [112, 52], [127, 58], [153, 67], [42, 60], [60, 92], [16, 40], [168, 30]];
const BAY_SPOTS = [[67, 43], [110, 35], [128, 54], [147, 74], [57, 30], [88, 78], [140, 44], [26, 46]];
function nearestCorner(houses, point, wide = false) {
  return houses.filter(house => house.corner && !house.A && (!wide || house.corner.clearance >= 4.5))
    .map(house => ({house, distance: length(house.corner.A, point)}))
    .sort((a, b) => a.distance - b.distance)[0]?.house;
}

function placeTowers(houses) {
  for (const point of TOWER_SPOTS) {
    const house = nearestCorner(houses, point);
    if (!house || length(house.corner.A, point) > 28) continue;
    Object.assign(house, house.corner, {style: 'turm', roundTower: true, towerSize: 1.32});
  }
  for (const point of BAY_SPOTS) {
    const house = nearestCorner(houses, point, true);
    if (!house || length(house.corner.A, point) > 25 || house.eave < 6.4) continue;
    Object.assign(house, house.corner, {bayTower: {radius: .94, bottom: 3.35, eave: house.eave + .4, rise: 1.78}});
  }
}

export function planVillage(cells, insetAt, roadAt) {
  const blockA = makeBlockA();
  const houses = blockA.houses.map(house => ({...house, cell: 34, type: house.eave >= 8.85 ? 'buerger' : house.eave >= 6.25 ? 'haus' : 'klein'}));
  const yards = [blockA.yard], cornerPaving = [];
  for (const cell of cells) {
    if (cell.i === 34) continue;
    const original = edgesOf(cell.q).map((line, i) => ({...line, setback: insetAt(cell, i), road: roadAt(cell, i)}));
    const outline = inset(cell.q, original.map(line => line.setback));
    if (!outline) continue;
    const raw = clean(ccw(outline));
    if (raw.length < 3 || area(raw) < 5) continue;
    function edgeRoad(line) {
      const source = original.find(other => dot(line.u, other.u) > .99999 &&
        Math.abs(dot(minus(line.a, other.a), other.n) - other.setback) < .001);
      return source?.road;
    }
    const {outline: q, paving} = chamferStreetCorners(raw, edgesOf(raw).map(line => ({...line, road: edgeRoad(line) ?? 0})));
    cornerPaving.push(...paving);
    const bounds = edgesOf(q).map(line => ({...line, road: edgeRoad(line) ?? 2.6}));
    const {yard, plots} = courtyardBlock(q, bounds);
    if (yard) yards.push(yard);
    for (const {poly, gate, gallery} of mergePointedPlots(plots)) {
      const house = styleHouse(poly, cell.i, bounds);
      if (gate && house.edge) {
        Object.assign(house, {gate: true, kind: 'tor', gateHalfSpan: Math.min(.38, 1.87 / house.edge.l)});
      }
      if (gallery && house.edge) house.gallery = true;
      refineRow(house);
      roofProportions(house);
      houses.push(house);
    }
  }
  placeTowers(houses.slice(blockA.houses.length));
  return {houses, yards, cornerPaving, blockA};
}

export function planDetached(poly, type, eave, rot) {
  const q = ccw(poly);
  const house = {q, kind: 'kompakt', type, eave, rot, front: 0,
    rise: Math.min(3.3, length(q[0], q[1]) * .39), eavesOnStreet: type === 'scheune'};
  if (type === 'haus') {
    Object.assign(house, {edge: edge(q[0], q[1]), road: 6});
    refineRow(house);
  }
  roofProportions(house);
  return house;
}

export function streetPaving({p, w}) {
  return p.slice(1).map((b, i) => {
    const a = p[i], len = length(a, b);
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-u[1], u[0]];
    const start = add(a, u, -w * .45), end = add(b, u, w * .45);
    return [add(start, n, -w / 2), add(end, n, -w / 2), add(end, n, w / 2), add(start, n, w / 2)];
  });
}

export const CHURCH_QUARTER_ROOF_PITCH = 1.42;
export const CHURCH_QUARTER_BLOCKS = [33, 43, 7, 35, 38, 42, 41, 1, 3, 5];
export const MARKET_EAST_BLOCKS = [9, 11, 13];
export const CHURCH_QUARTER_OUTLINE = [[2,20],[24,-16],[65,-24],[108,-16],[109,34],[50,56],[8,60],[2,51]];

// Lokale Grundrissstudie am Rand des Viertels. Je eine Quadratseite
// stößt an die vorhandene Häuserzeile.
export function planChurchQuarterHouses(houses, {winter=false}={}) {
  const [eastSquare, churchRow, , , eastNeighbor, westSquare] = houses.filter(house => house.cell === 33);
  const [laneRow, westNeighbor, outerWestSquare, outerEastSquare] = houses.filter(house => house.cell === 38);
  const [cornerHouse, , redEdgeHouse] = houses.filter(house => house.cell === 41);
  const [blueEdgeHouse] = houses.filter(house => house.cell === 42);
  const [, , mansardHouse] = houses.filter(house => house.cell === 43);

  function square(house, a, b) {
    const {l, n} = edge(a, b);
    const {cell, type, eave, eavesOnStreet} = house;
    const rise = Math.min(house.rise, .57 * l);
    const q = [add(a, n, -l), add(b, n, -l), b, a];
    return {q, cell, type, eave, rise, eavesOnStreet, front: 0, kind: 'reihe',
      gable: roofSection(q, eavesOnStreet), steep: rise >= l / 2};
  }

  function alignWall(house, index, a, b) {
    const q = house.q.slice();
    q.splice(index, 2, a, b);
    return {...house, q, gable: gableSection(q, house.eavesOnStreet)};
  }

  function withCrossGables(house, facade, wings) {
    const q = turnTo(house.q, facade);
    const frontage = edge(q[0], q[1]);
    const regular = house.kind === 'reihe';
    const gable = regular ? roofSection(q, true) : gableSection(q, true) ?? roofSection(q, true);
    const depth = regular ? dot(minus(q[3], q[0]), frontage.n) : roofSection(q, true).span;
    const back = Math.min(regular ? 3.9 : 3.2, .44 * depth);
    const mainRise = Math.min(house.rise, .57 * gable.span);
    const cross = wings.map(({left, right, projection, eaveDrop, bottom, dormer}) => {
      const rise = Math.min(.45 * (right - left) * frontage.l, regular ? Infinity : .78 * house.rise);
      if (dormer) {
        const setback = .78;
        const roofBase = house.eave + 2 * mainRise * CHURCH_QUARTER_ROOF_PITCH * setback / depth - .24;
        return {left, right, front: -setback, back, bottom: roofBase, eave: roofBase + 1.48, rise, dormer};
      }
      return {left, right, front: projection, back, bottom, eave: house.eave - eaveDrop, rise};
    });
    return {...house, q, eavesOnStreet: true, gable, rise: mainRise, cross,
      ...(regular ? {edge: frontage} : {wingFacade: frontage})};
  }

  const eastJoin = churchRow.q[3], eastEnd = churchRow.q[0];
  const eastStart = [eastNeighbor.q[1][0], eastJoin[1]];
  const westJoin = laneRow.q[2], westEnd = laneRow.q[3];
  const {u} = edge(westJoin, westEnd);
  const westStart = add(westJoin, u, dot(minus(westNeighbor.q[1], westJoin), u));
  const redWall = edge(redEdgeHouse.q[2], redEdgeHouse.q[1]);
  // Die gemeinsame Wand bleibt an Ort und Stelle. Der Giebel an der
  // Gassenkreuzung rückt auf die Länge der kürzeren Traufseite zurück.
  const [, laneCorner, partyCorner, backCorner] = cornerHouse.q;
  const cornerPlan = [laneCorner, partyCorner, backCorner, add(backCorner, minus(laneCorner, partyCorner), 1)];
  const cornerGable = roofSection(cornerPlan, true);
  const replacements = new Map([
    [westSquare, square(westSquare, eastStart, eastJoin)],
    [eastSquare, square(eastSquare, eastJoin, eastEnd)],
    [eastNeighbor, alignWall(eastNeighbor, 1, eastStart, eastJoin)],
    [outerWestSquare, withCrossGables(square(outerWestSquare, westStart, westJoin), 0, [
      {left: .11, right: .43, projection: 1.35, eaveDrop: .8},
      {left: .54, right: .85, projection: 1.6, eaveDrop: 1.16, bottom: 3.75},
    ])],
    [outerEastSquare, withCrossGables(square(outerEastSquare, westJoin, westEnd), 0, [
      {left: .17, right: .56, projection: 1.55, eaveDrop: .74},
      {left: .66, right: .90, dormer: true},
    ])],
    [westNeighbor, alignWall(westNeighbor, 1, westStart, westJoin)],
    [redEdgeHouse, withCrossGables(square(redEdgeHouse, redWall.a, add(redWall.a, redWall.u, 10.2)), 3, [
      {left: .12, right: .43, projection: 1.65, eaveDrop: 1.15},
      {left: .51, right: .69, dormer: true},
      {left: .76, right: .92, dormer: true},
    ])],
    [blueEdgeHouse, square(blueEdgeHouse, blueEdgeHouse.q[3], blueEdgeHouse.q[2])],
    [cornerHouse, {...cornerHouse, q: cornerPlan, kind: 'reihe', eavesOnStreet: true, gable: cornerGable,
      rise: cornerHouse.rise * cornerGable.span / cornerHouse.gable.span}],
    [mansardHouse, {...mansardHouse, style: 'mansarde', mansardHip: true, mansardBreak: [.16, .78], roofColor: '#84929c'}],
  ]);
  const single = (projection, bottom) => [{left: .19, right: .79, projection, eaveDrop: .68, bottom}];
  const pair = (first, second, bottom) => [
    {left: .10, right: .43, projection: first, eaveDrop: .56},
    {left: .53, right: .89, projection: second, eaveDrop: .92, bottom},
  ];
  const dormer = (left, right) => ({left, right, dormer: true});
  if(winter) {
    const corner=houses.filter(house=>house.cell===13).at(-1);
    const [a,b,c,d,e]=corner.q;
    // Die beinahe doppelte Ecke ist zu kurz für eine eigene Laibungswand.
    const q=[a,lerp(b,c,.5),d,e];
    replacements.set(corner,{...corner,q,gable:gableSection(q,corner.eavesOnStreet)??roofSection(q,corner.eavesOnStreet)});
  }
  const additions = [
    // Block, Haus im Block, Fassadenseite und Vorsprünge.
    [1, 0, 0, single(1.55)], [1, 1, 0, single(1.22, 3.25)], [1, 3, 0, single(1.24, 3.55)],
    [3, 0, 0, single(1.12, 3.55)], [5, 1, 0, single(1.44, 3.4)], [7, 1, 0, single(1.28, 4.35)],
    [33, 0, 0, [dormer(.15, .43), dormer(.57, .85)]],
    [33, 5, 0, [{left: .12, right: .56, projection: 1.50, eaveDrop: .68}, dormer(.66, .88)]],
    [35, 3, 0, pair(1.22, 1.30, 3.8)], [41, 0, 0, [dormer(.31, .69)]], [41, 1, 2, single(1.65, 2.85)],
    [42, 0, 1, [dormer(.33, .67)]], [42, 1, 0, pair(1.44, 1.67, 3.9)],
  ];
  if(winter) additions.push(
    [1, 2, 0, [dormer(.25,.64)]], [3, 2, 0, [dormer(.18,.44),dormer(.53,.81)]],
    [5, 2, 0, [dormer(.33,.68)]], [7, 2, 0, [dormer(.20,.43),dormer(.57,.80)]],
    [35, 6, 0, [dormer(.15,.47),dormer(.59,.85)]], [43, 1, 0, [dormer(.34,.69)]],
    [9, 0, 4, [dormer(.24,.70)]], [9, 1, 0, [dormer(.12,.35),dormer(.60,.84)]],
    [9, 2, 1, [{left:.24,right:.60,projection:.80,eaveDrop:.96,bottom:3.20}]],
    [11, 0, 0, [dormer(.32,.66)]], [11, 1, 0, [dormer(.18,.37),dormer(.62,.83)]],
    [11, 2, 3, [dormer(.32,.69)]],
    [11, 3, 0, [{left:.23,right:.71,projection:.72,eaveDrop:.75,bottom:3.60}]],
    [13, 0, 0, [dormer(.28,.69)]], [13, 1, 0, [dormer(.14,.39),dormer(.60,.85)]],
    [13, 2, 2, [{left:.42,right:.76,projection:.83,eaveDrop:.68,bottom:3.60}]],
    [13, 3, 0, [dormer(.28,.67)]], [13, 4, 0, [dormer(.29,.70)]],
  );
  for (const [cell, lot, facade, wings] of additions) {
    const house = houses.filter(other => other.cell === cell)[lot];
    replacements.set(house, withCrossGables(replacements.get(house) ?? house, facade, wings));
  }
  for (const [cell, style] of [
    [1, {towerHeight: 5.7, towerRise: 2.3}],
    [5, {roundTower: false, towerSize: 2.0, towerHeight: 4.9, towerRise: 2.75}],
    [43, {towerCap: 'zwiebel', towerHeight: 4.3, towerRise: 2.95}],
  ]) {
    const house = houses.find(other => other.cell === cell && other.style === 'turm');
    replacements.set(house, {...house, ...style});
  }
  return houses.map(house => {
    const shaped=replacements.get(house) ?? house;
    return winter && MARKET_EAST_BLOCKS.includes(shaped.cell) ? {...shaped,wideInterior:true} : shaped;
  });
}

export function planMarketEastDetails(houses) {
  const lots=houses.filter(house=>house.cell===9);
  const north=houses.filter(house=>house.cell===11);
  const east=houses.filter(house=>house.cell===13);
  const side=({q},i)=>[q[i],q[(i+1)%q.length]];
  return {
    oriels:[{side:side(lots[0],0),along:.61,level:4.92,width:1.65,depth:.63},
      {side:side(lots[1],0),along:.35,level:5.6,width:1.55,depth:.68},
      {side:side(north[1],0),along:.69,level:5.15,width:1.55,depth:.57},
      {side:side(north[2],0),along:.59,level:4.85,width:1.37,depth:.51},
      {side:side(east[0],0),along:.66,level:4.80,width:1.52,depth:.60},
      {side:side(east[3],0),along:.35,level:5.05,width:1.52,depth:.62}],
    ridgeTurrets:[{house:lots[1],radius:.59,offset:.56,scale:.78},
      {house:north[2],radius:.54,offset:.72,scale:.70},
      {house:east[1],radius:.57,offset:.54,scale:.74}],
  };
}

export function planChurchQuarterPassages(houses) {
  const gates = [
    {name: 'Hauptstraßentor', center: [26.2, 44.6], toward: [16, -5], width: 5.4, depth: 3.35,
      eave: 9.5, rise: 0, gateRoof: 'zinnen', viewDistance: 11.8, color: '#ad9c82'},
    {name: 'Kirchplatztor', center: [77.1, 30.5], toward: [0, -1], width: 5.4, depth: 3.6,
      eave: 10.3, rise: 2.9, gateRoof: 'pyramide', viewDistance: 15.0, color: '#c6b392'},
  ];
  function portal(q, gate) {
    const width = Math.min(length(q[0], q[1]), length(q[2], q[3]));
    return {...gate, q, edge: edge(q[0], q[1]), front: 0, gate: true, kind: 'tor',
      gateHalfSpan: 1.7 / width, roofColor: '#778594'};
  }
  const [streetGate, churchGate] = gates.map(({center, toward, width, depth, ...gate}) => {
    const heading = edge([0, 0], toward).u;
    const across = [heading[1], -heading[0]];
    const a = add(add(center, heading, -depth / 2), across, -width / 2);
    const b = add(a, across, width);
    const q = [a, b, add(b, heading, depth), add(a, heading, depth)];
    return portal(q, gate);
  });
  const atX = (a, b, x) => lerp(a, b, (x - a[0]) / (b[0] - a[0]));
  const atZ = (a, b, z) => lerp(a, b, (z - a[1]) / (b[1] - a[1]));
  const [, streetHouse, eastHouse] = houses.filter(house => house.cell === 3);
  const [westHouse] = houses.filter(house => house.cell === 41);
  const [, churchHouse] = houses.filter(house => house.cell === 43);

  // Die zwei Turmflanken gehen über kurze Mauerstücke in die Häuserzeilen über.
  function link(gate, edgeIndex, start, end, [a, b], height) {
    const front = gate.q[edgeIndex], back = gate.q[(edgeIndex + 1) % gate.q.length];
    const p = lerp(front, back, start), r = lerp(front, back, end);
    gate.links = [{q: ccw([p, r, atX(a, b, r[0]), atX(a, b, p[0])]), height}];
  }
  link(streetGate, 1, .53, .94, streetHouse.q.slice(0, 2), 4.1);
  link(churchGate, 2, .04, .14, churchHouse.q.slice(1, 3), 4.9);

  // Der niedrige Bogen überspannt die Gasse von Hauswand zu Hauswand.
  const west = z => atZ(westHouse.q[0], westHouse.q[3], z);
  const east = z => atZ(eastHouse.q[0], eastHouse.q[1], z);
  const arch = portal([west(25.85), east(25.85), east(28.4), west(28.4)], {
    name: 'Westlicher Gassenbogen', eave: 4.55, rise: 1.05, eavesOnStreet: true,
    viewDistance: 9.4, color: '#b9a88f',
  });
  return [streetGate, churchGate, arch];
}

export function planChurchQuarterDetails(houses, [streetGate, churchGate], {winter=false}={}) {
  const lot = (cell, index) => houses.filter(house => house.cell === cell)[index];
  const side = ({q}, index) => [q[index], q[(index + 1) % q.length]];
  const part = ([a, b], left, right) => [lerp(a, b, left), lerp(a, b, right)];
  const face = (cell, index, facade) => side(lot(cell, index), facade);
  function span(a, b, from, to, axis = 1) {
    const at = ([p, q], value) => lerp(p, q, (value - p[axis]) / (q[axis] - p[axis]));
    return ccw([at(a, from), at(b, from), at(b, to), at(a, to)]);
  }
  const courtHouse = lot(35, 3), courtWing = courtHouse.cross[1];
  const courtConnection = part(face(35, 3, 0), courtWing.left, courtWing.right)
    .map(p => add(p, courtHouse.wingFacade.n, -courtWing.front));
  const courtyardGate = lot(35, 0);
  const gateFront = courtyardGate.q.slice(0, 2).map(p => add(p, courtyardGate.edge.n, -courtyardGate.front));
  return {
    altane: [
      {side: part(face(3, 1, 0), .11, .52)},
      {side: part(face(1, 0, 1), .18, .65), height: 2.9, depth: 1.18},
      {side: part(face(5, 3, 0), .48, .89), height: 3.1, depth: 1.04},
      {side: part(face(33, 0, 1), .18, .63), height: 3.5, depth: 1.12},
      {side: part(face(42, 2, 1), .21, .82), height: 2.9, depth: 1.12},
    ],
    galleries: [
      {side: face(35, 1, 2)}, {side: face(42, 2, 0)},
      {side: face(35, 6, 0), floor: 3.45}, {side: face(7, 0, 0), floor: 3.85},
      {side: part(face(33, 4, 0), .34, .91), floor: 3.25},
      {side: part(face(41, 1, 3), .07, .49), floor: 3.65},
      {side: part(face(33, 2, 0), .53, .96), floor: 3.34},
      {side: face(35, 5, 2), floor: 3.26},
    ],
    overhangs: [
      {side: part(face(33, 3, 0), .12, .82)},
      {side: part(face(38, 1, 3), .14, .87), timber: true, depth: .79},
      {side: part(face(3, 2, 1), .08, .87), height: 3.85, timber: true},
      {side: part(face(5, 2, 0), .21, .75), height: 3.35, depth: .94},
      {side: part(face(42, 3, 0), .13, .86), height: 4.1, timber: true},
      {side: part(face(43, 0, 0), .19, .72), height: 4.55, depth: .66},
      {side: part(face(35, 1, 0), .15, .77), height: 3.58, depth: .73, timber: true},
      {side: part(face(33, 2, 3), .18, .73), height: 4.45, depth: .72, timber: true},
    ],
    arcades: [
      {side: [lot(5, 1).q[0], lot(3, 0).q[1]], bays: 6},
      {side: part(face(7, 2, 0), .07, .87), bays: 4, depth: 1.53},
      {side: face(1, 3, 0), bays: 3, depth: 1.59},
    ],
    bridges: [
      {q: span(face(38, 3, 1), face(33, 5, 3), -11.9, -9.65)},
      {q: span(face(38, 0, 0), courtConnection, 47.78, 49.30, 0), height: 4.36},
      {q: span(face(42, 0, 3), face(41, 2, 1), 19.10, 21.18, 0), height: 4.22},
      {q: span(gateFront, face(7, 0, 3), 20.30, 22.25), height: 5.1},
    ],
    braces: [
      {q: span(face(38, 0, 3), face(33, 4, 0), -2.95, -2.18)},
      {q: span(face(7, 0, 0), face(43, 2, 2), 21.31, 22.15), height: 4.24, rise: 1.02},
      {q: span(face(41, 1, 3), face(1, 0, 1), 15.16, 15.96, 0), height: 3.95},
      {q: span(face(33, 2, 0), face(43, 0, 3), 73.05, 73.89, 0), height: 4.1},
    ],
    ridgeTurrets: [
      {house: lot(33, 0), radius: .81},
      {house: lot(38, 3), radius: .58, offset: .68, scale: .75},
      {house: lot(41, 0), radius: .57, scale: .73},
      {house: lot(42, 0), radius: .59, offset: .59, scale: .82},
      ...(winter ? [
        {house:lot(1,2),radius:.52,offset:.78,scale:.66},
        {house:lot(7,1),radius:.55,offset:.72,scale:.76},
        {house:lot(35,6),radius:.64,offset:.72,scale:.78},
      ] : []),
    ],
    watches: [
      {side: face(41, 1, 0), along: .10, height: 5.05, radius: .70, scale: .80},
      {side: face(38, 0, 0), along: .13, height: 5.95, radius: .66, scale: .85},
      {side: face(7, 1, 0), along: .89, height: 8.75, radius: .68, scale: .91},
    ],
    friezes: [
      {side: face(43, 0, 3), height: 7.82, bays: 4},
      {side: face(5, 0, 1), height: 8.85, bays: 4},
      {side: face(3, 3, 0), height: 5.87, bays: 3},
    ],
    oriels: winter ? [
      {side: face(1, 0, 1), along: .72, level:4.5, width:1.55, depth:.70},
      {side: face(3, 2, 1), along: .58, level:5.05, width:1.42, depth:.66},
      {side: face(5, 3, 0), along: .25, level:5.82, width:1.58, depth:.76},
      {side: face(33, 4, 0), along: .22, level:5.05, width:1.38, depth:.68},
      {side: face(35, 6, 0), along: .72, level:5.85, width:1.72, depth:.74},
      {side: face(42, 3, 0), along: .71, level:5.15, width:1.58, depth:.72},
    ] : [],
    streetGate,
    churchGate,
  };
}

// Gemeinsame Dorfdaten in Spielkoordinaten (Meter).
export function makeVillageModel() {
  const OUTLINE=[[-5,51],[-5,39],[-15,15],[0,-14],[36,-30],[76,-26],[115,-18],[150,-28],[180,-10],[198,18],[185,39],[185,51],[198,76],[186,105],[150,124],[121,112],[109,112],[80,126],[42,118],[10,109],[-14,83]];
  const GATES=[[-5,45],[185,45],[115,112]];
  const CHURCH={x:91,z:9,w:23,d:34};
  const WELL={x:96,z:40};
  // Wegenetz aus Voronoi-Zellen: jede Zelle ist ein Baublock, die Grenzen zwischen den Zellen sind Gassen.
  // Die Zellen sind unregelmäßig, deshalb laufen die Gassen nie parallel. Die Hauptstraßen entstehen, weil links und
  // rechts der Straße je ein Zellkern spiegelbildlich liegt: die Grenze zwischen beiden folgt genau der Straße.
  let seed=20261125;const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);const between=(a,b)=>a+(b-a)*rnd();
  function inside(x,z){let c=false;for(let i=0,j=OUTLINE.length-1;i<OUTLINE.length;j=i++){const[a,b]=OUTLINE[i],[e,f]=OUTLINE[j];if((b>z)!==(f>z)&&x<(e-a)*(z-b)/(f-b)+a)c=!c}return c}
  function segDist(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)}
  function edgeDist(x,z){let m=1e9;for(let i=0,j=OUTLINE.length-1;i<OUTLINE.length;j=i++)m=Math.min(m,segDist(x,z,OUTLINE[i],OUTLINE[j]));return m}
  function inPoly(x,z,q){let c=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const[a,b]=q[i],[e,f]=q[j];if((b>z)!==(f>z)&&x<(e-a)*(z-b)/(f-b)+a)c=!c}return c}
  const polyDist=(x,z,q)=>Math.min(...q.map((a,i)=>segDist(x,z,a,q[(i+1)%q.length])));
  // Konvexes Vieleck schneiden und Ursprung seiner Kanten erhalten.
  // Wie clip, merkt sich aber für jede Kante, woher sie stammt (Nachbarzelle, Platz, Kirche)
  function clipT(q,t,o,n,tag){const oq=[],ot=[],f=p=>(p[0]-o[0])*n[0]+(p[1]-o[1])*n[1];
    for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length],fa=f(a),fb=f(b);
      if(fa>=0){oq.push(a);ot.push(t[i]);if(fb<0){oq.push(lerp(a,b,fa/(fa-fb)));ot.push(tag)}}
      else if(fb>=0){oq.push(lerp(a,b,fa/(fa-fb)));ot.push(t[i])}}
    return[oq,ot]}

  // Plätze und Kirche: Hindernisse, an deren Rand die Blöcke abgeschnitten werden (w = Abstand der Häuser)
  const PLAZA_POLY=[[74,28],[108,27],[111,40],[106,52],[78,51],[72,40]];
  const PLAZA2={poly:[[127,59],[144,56],[153,66],[147,77],[131,75],[125,67]],x:140,z:67};
  const CHURCH_POLY=[[79.5,-8],[102.5,-8],[102.5,26],[79.5,26]];
  const OBST=[{q:PLAZA_POLY,w:0},{q:PLAZA2.poly,w:0},{q:CHURCH_POLY,w:3.5}];
  // Straßen: Mittellinien, leicht geschwungen
  const STREETS=[
    {kind:'street',w:6,p:[[-5,45],[12,49],[28,44],[44,48],[58,41],[72,40]]},
    {kind:'street',w:6,p:[[111,40],[124,44],[138,37],[154,41],[170,48],[185,45]]},
    {kind:'street',w:5.5,p:[[104,52],[106,67],[113,86],[109,100],[115,112]]},
    {kind:'street',w:5.5,p:[[106,67],[88,76],[70,79],[52,88],[34,85],[14,92]]}
  ];
  // Bebaubarer Kern (konvex); außerhalb liegen Höfe und Gärten
  const CORE_POLY=[[8,60],[12,20],[26,-2],[50,-10],[80,-12],[108,-8],[140,-8],[162,0],[174,20],[176,60],[164,84],[138,96],[108,100],[72,100],[38,96],[16,84]];
  const SEEDS=[];
  const streetDist=(x,z)=>Math.min(...STREETS.flatMap(s=>s.p.slice(1).map((b,i)=>segDist(x,z,s.p[i],b))));
  const free=(x,z,r)=>inPoly(x,z,CORE_POLY)&&SEEDS.every(s=>Math.hypot(s.x-x,s.z-z)>=(r+s.r)/2)&&OBST.every(o=>!inPoly(x,z,o.q)&&polyDist(x,z,o.q)>5);
  // Zellkerne paarweise an den Straßen: nur Abstand zu Plätzen und 7 m zu anderen Kernen, damit die Straße durchgehend offen bleibt
  const okStreet=(x,z)=>inPoly(x,z,CORE_POLY)&&SEEDS.every(s=>Math.hypot(s.x-x,s.z-z)>=5.5)&&OBST.every(o=>!inPoly(x,z,o.q)&&polyDist(x,z,o.q)>4);
  STREETS.forEach((s,si)=>{
    // gleichmäßig entlang der ganzen Straße, auch über die Knicke hinweg
    const segs=s.p.slice(1).map((b,i)=>{const a=s.p[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);return{a,b,len}});
    const total=segs.reduce((n,g)=>n+g.len,0);
    for(let T=between(2,5);T<total;T+=between(10,12)){
      let t=T,g=segs[0];for(g of segs){if(t<=g.len)break;t-=g.len}
      const u=[(g.b[0]-g.a[0])/g.len,(g.b[1]-g.a[1])/g.len],n=[-u[1],u[0]],p=lerp(g.a,g.b,Math.min(1,t/g.len)),off=between(8,10);
      const L=[p[0]+n[0]*off,p[1]+n[1]*off],R=[p[0]-n[0]*off,p[1]-n[1]*off];
      if(okStreet(...L)&&okStreet(...R)){SEEDS.push({x:L[0],z:L[1],r:9,street:si,side:1},{x:R[0],z:R[1],r:9,street:si,side:-1})}
    }
  });
  // übrige Zellkerne frei verteilt; wenige große Zellen bekommen einen Innenhof
  for(let k=0;k<4000;k++){
    const x=between(5,180),z=between(-15,102),r=k<600?between(30,36):between(13,19);   // zuerst große Zellen mit Innenhof
    if(streetDist(x,z)>11&&free(x,z,r))SEEDS.push({x,z,r});
  }
  // Geisterkerne außen herum begrenzen die Randzellen, damit der Rand unregelmäßig ausfranst
  {const cx=CORE_POLY.reduce((n,p)=>n+p[0],0)/CORE_POLY.length,cz=CORE_POLY.reduce((n,p)=>n+p[1],0)/CORE_POLY.length;
   CORE_POLY.forEach((a,i)=>{const b=CORE_POLY[(i+1)%CORE_POLY.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
     for(let t=0;t<len;t+=between(11,15)){const p=lerp(a,b,t/len),dx=p[0]-cx,dz=p[1]-cz,l=Math.hypot(dx,dz),o=between(7,12);SEEDS.push({x:p[0]+dx/l*o,z:p[1]+dz/l*o,r:12,ghost:true})}})}
  // Zellen berechnen
  const CELLS=[];
  SEEDS.forEach((s,i)=>{
    if(s.ghost)return;
    let q=[[s.x-70,s.z-70],[s.x+70,s.z-70],[s.x+70,s.z+70],[s.x-70,s.z+70]],t=['box','box','box','box'];
    SEEDS.forEach((o,j)=>{if(i===j||q.length<3||Math.hypot(o.x-s.x,o.z-s.z)>100)return;[q,t]=clipT(q,t,[(s.x+o.x)/2,(s.z+o.z)/2],[s.x-o.x,s.z-o.z],j)});
    for(const ob of OBST){
      if(q.length<3)break;
      const sg=Math.sign(area(ob.q));let best=null,bd=-1e9;
      ob.q.forEach((a,k)=>{const b=ob.q[(k+1)%ob.q.length],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),n=[dz/l*sg,-dx/l*sg],d=(s.x-a[0])*n[0]+(s.z-a[1])*n[1];if(d>bd){bd=d;best={o:a,n}}});
      if(bd<60&&q.some(([x,z])=>(x-best.o[0])*best.n[0]+(z-best.o[1])*best.n[1]<0))[q,t]=clipT(q,t,best.o,best.n,ob);
    }
    if(q.length>=3)CELLS.push({seed:s,i,q,t});
  });
  // Gassenbreiten aus Entwurf H für dieselben Zellkerne.
  const LANES = {
    '0,4': 2.9974, '0,30': 2.9446, '1,41': 3.4012, '3,41': 3.7604,
    '3,35': 3.4926, '4,30': 3.2434, '5,35': 2.9698, '5,7': 3.0722,
    '6,26': 2.7704, '6,40': 3.4666, '7,35': 3.4968, '7,43': 3.2275,
    '8,17': 2.9987, '8,19': 2.8314, '9,34': 2.8288, '9,46': 3.388,
    '11,46': 2.635, '12,14': 2.8969, '13,46': 2.6231, '13,37': 3.3328,
    '14,39': 2.733, '16,45': 3.193, '18,20': 3.143, '18,22': 3.4648,
    '20,23': 3.1223, '21,32': 3.4414, '22,45': 3.4772, '23,44': 2.6368,
    '26,45': 3.6925, '26,40': 2.6904, '28,30': 3.1092, '28,40': 2.7949,
    '30,40': 2.6283, '32,39': 2.6519, '33,43': 3.0087, '33,38': 2.6862,
    '35,43': 2.8988, '35,41': 3.2146, '35,42': 2.7539, '35,38': 3.1743,
    '38,42': 3.7892, '41,42': 2.7005,
  };
  const BLOCK_A = 34, GATE_NEIGHBOR = 46;
  function baseWidthBetween(i, j) {
    const a = SEEDS[i], b = SEEDS[j];
    if (a.ghost || b.ghost) return 0;
    if (a.street !== undefined && a.street === b.street && a.side !== b.side) return STREETS[a.street].w;
    return LANES[[Math.min(i, j), Math.max(i, j)].join(',')] ?? 0;
  }
  const terrain = planHillside(CELLS, [
    {name: 'Marktplatz', point: [91, 39], poly: [[75, 34], [109, 34], [111, 40], [106, 52], [78, 51], [72, 40]], drop: 1.25},
    {name: 'Südlicher Platz', point: [PLAZA2.x, PLAZA2.z], poly: PLAZA2.poly},
  ], baseWidthBetween);
  const ground = terrain.ground;
  const widthBetween = (i, j) => terrain.route(i, j)?.width ?? baseWidthBetween(i, j);
  const atGateLane = (i, j) => Math.min(i, j) === BLOCK_A && Math.max(i, j) === GATE_NEIGHBOR;
  function edgeInset(cell, i) {
    const tag = cell.t[i];
    if (typeof tag !== 'number') return tag === 'box' ? 0 : tag.w;
    // Block A bleibt maßgleich. Der gegenüberliegende Block gibt der Tordurchfahrt eine Gasse.
    if (atGateLane(cell.i, tag)) return cell.i === BLOCK_A ? 0 : 5.5;
    return widthBetween(cell.i, tag) / 2;
  }
  function roadAt(cell, i) {
    const tag = cell.t[i];
    if (typeof tag !== 'number') return tag === 'box' ? 6 : tag.w || 7;
    if (atGateLane(cell.i, tag)) return 3.55;
    if (SEEDS[tag].ghost) return 6;
    if (terrain.route(cell.i, tag)?.stair) return 2.6;
    return widthBetween(cell.i, tag);
  }
  const {houses: HOUSES, yards: YARDS, cornerPaving, blockA} = planVillage(CELLS, edgeInset, roadAt);
  const PLAZA = {x: 91, z: 39, w: 34, d: 24};

  // Rand: Höfe mit Wohnhaus, Scheune und Schuppen, mit Abstand zu den Blöcken
  const CORE=CELLS.map(c=>c.q).concat(OBST.map(o=>o.q));
  const nearCore=(x,z,m)=>CORE.some(q=>inPoly(x,z,q)||q.some((a,i)=>segDist(x,z,a,q[(i+1)%q.length])<m));
  const corners=(h)=>{const c=Math.cos(h.rot),s=Math.sin(h.rot),o=[];for(const[a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const lx=a*h.w/2,lz=b*h.d/2;o.push([h.x+lx*c+lz*s,h.z-lx*s+lz*c])}return o};
  function rectDist(px,pz,r){const c=Math.cos(r.rot),s=Math.sin(r.rot),dx=px-r.x,dz=pz-r.z,lx=dx*c-dz*s,lz=dx*s+dz*c;const qx=Math.max(0,Math.abs(lx)-r.w/2),qz=Math.max(0,Math.abs(lz)-r.d/2);return Math.hypot(qx,qz)}
  const FARMS=[];
  function farmClear(h,pad,own){
    const pts=corners(h).concat([[h.x,h.z]]);
    for(const[x,z]of pts){if(!inside(x,z)||edgeDist(x,z)<2.5||nearCore(x,z,6))return false;for(const s of STREETS)for(let i=0;i<s.p.length-1;i++)if(segDist(x,z,s.p[i],s.p[i+1])<s.w/2+2)return false}
    for(const o of FARMS){if(o===own)continue;for(const[x,z]of pts)if(rectDist(x,z,o)<pad)return false;for(const[x,z]of corners(o))if(rectDist(x,z,h)<pad)return false}
    return true;
  }
  // Startwert der lockeren Randbebauung aus Entwurf H.
  seed = 2291277523;
  for(let k=0;k<900;k++){
    const x=between(-15,198),z=between(-30,126);if(!inside(x,z))continue;
    const rot=between(-.3,.3)+(rnd()<.5?0:Math.PI/2),house={x,z,w:between(7,9),d:between(8,10),rot,type:'haus',floors:between(1.5,2)};
    if(!farmClear(house,5))continue;FARMS.push(house);
    const bw=between(9,11),barn={x:x+Math.cos(rot)*(house.w+bw)/2,z:z-Math.sin(rot)*(house.w+bw)/2,w:bw,d:between(12,14),rot,type:'scheune',floors:1.6};
    if(farmClear(barn,4,house))FARMS.push(barn);   // Scheune schließt direkt an das eigene Wohnhaus an
  }
  for (const farm of FARMS) HOUSES.push(planDetached(corners(farm), farm.type, farm.floors * 3, farm.rot));
  return {
    OUTLINE, GATES, CHURCH, WELL, PLAZA_POLY, PLAZA2, CHURCH_POLY, OBST,
    STREETS, CELLS, HOUSES, YARDS, cornerPaving, blockA, PLAZA, terrain, ground, edgeDist, inPoly,
  };
}
