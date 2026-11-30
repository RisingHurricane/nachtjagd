'use strict';

import {add, area, lerp} from './dorf-baukoerper.js';

export const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
export const centerOf = q => q.reduce(([x, z], [a, b]) => [x + a / q.length, z + b / q.length], [0, 0]);

export function containsPoint([x, z], q) {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const [a, b] = q[j], [c, d] = q[i];
    if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) inside = !inside;
  }
  return inside;
}

export function distanceToEdge(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return length(p, lerp(a, b, t));
}

export function segmentClearance(a, b, c, d) {
  const endToEnd = Math.min(distanceToEdge(a, c, d), distanceToEdge(b, c, d),
    distanceToEdge(c, a, b), distanceToEdge(d, a, b));
  return (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ? 0 : endToEnd;
}

export function clipPlan(q, axis, value, sign) {
  const clipped = [];
  for (const [i, a] of q.entries()) {
    const b = q[(i + 1) % q.length], va = sign * (a[axis] - value), vb = sign * (b[axis] - value);
    if (va >= -1e-8) clipped.push(a);
    if (va * vb < -1e-10) clipped.push(lerp(a, b, va / (va - vb)));
  }
  return clipped.filter((p, i) => i === 0 || length(p, clipped[i - 1]) > 1e-6)
    .filter((p, i) => i === 0 || i !== clipped.length - 1 || length(p, clipped[0]) > 1e-6);
}

function interval(q, axis, value) {
  const points = [];
  const other = 1 - axis;
  for (const [i, a] of q.entries()) {
    const b = q[(i + 1) % q.length], l = a[axis] - value, r = b[axis] - value;
    if (Math.abs(l) < 1e-7) points.push(a[other]);
    if (l * r < 0) points.push(lerp(a, b, l / (l - r))[other]);
  }
  return points.length ? [Math.min(...points), Math.max(...points)] : null;
}

const polygonArea = polygon => Math.abs(area(polygon));

function doorFits(q, point, along, into, width) {
  for (const depth of [.08, .30]) {
    for (const offset of [-width * .47, width * .47]) {
      if (!containsPoint(add(add(point, along, offset), into, depth), q)) return false;
    }
  }
  const landing = add(point, into, .57);
  return containsPoint(landing, q) && q.every((a, i) =>
    distanceToEdge(landing, a, q[(i + 1) % q.length]) > .305);
}

function doorPositions(min, max, width, accepts) {
  const first = min + width / 2 + .18, last = max - width / 2 - .18;
  if (last < first) return [];
  const steps = Math.max(2, Math.ceil((last - first) / .11));
  return Array.from({length: steps + 1}, (_, i) => first + (last - first) * i / steps).filter(accepts);
}

export function findStraightStair(inner, rise, entrance, passages=[], wide=false) {
  const angles = inner.flatMap((a, i) => inner.slice(i + 1).flatMap(b => {
    if (length(a, b) < 2.1) return [];
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return [angle, angle + Math.PI];
  }));
  const orientations = [...new Map(angles.map(angle => [String(Math.round(angle * 90)), angle])).values()];
  const profiles = [
    ...(wide ? [
      {width: 1.16, tread: .26, maxRiser: .182, bypass: 1.12, landing: 1.06},
      {width: 1.08, tread: .255, maxRiser: .185, bypass: 1.04, landing: 1.00},
    ] : []),
    {width: .98, tread: .255, maxRiser: .185, bypass: .98, landing: .92},
    {width: .89, tread: .24, maxRiser: .196, bypass: .91, landing: .86},
    {width: .84, tread: .22, maxRiser: .202, bypass: .87, landing: .80},
    {width: .80, tread: .205, maxRiser: .211, bypass: .82, landing: .74},
  ];
  for (const {width, tread, maxRiser, bypass, landing} of profiles) {
    const steps = Math.ceil(rise / maxRiser), riser = rise / steps, run = tread * (steps - 1);
    const cutStart = tread * Math.max(0, Math.floor((rise - .19 - 1.99) / riser));
    let best;
    for (const direction of orientations) {
      const u = [Math.cos(direction), Math.sin(direction)], v = [u[1], -u[0]];
      const base = inner[0];
      const component = ([x, z], axis) => (x - base[0]) * axis[0] + (z - base[1]) * axis[1];
      const sinceBase = p => [component(p,u),component(p,v)];
      const local = inner.map(sinceBase);
      const approaches = passages.map(segment=>segment.map(sinceBase));
      const xs = local.map(p => p[0]), ys = local.map(p => p[1]);
      const before = Math.min(...xs) + landing + .055, after = Math.max(...xs) - run - landing - .055;
      const first = Math.min(...ys) + .09, last = Math.max(...ys) - width - bypass - .12;
      if (before > after || first > last) continue;
      for (let across = first; across <= last + .001; across += .16) {
        const divider = across + width + bypass + .065;
        const room = clipPlan(local, 1, divider, 1);
        const wall = interval(local, 1, divider);
        const roomArea = polygonArea(room);
        if (!wall || wall[1] - wall[0] < 2.60 || roomArea < 5.4) continue;
        for (let start = before; start <= after + .001; start += .17) {
          const top = start + run;
          const envelope = [
            [start - landing, across - .045], [top + landing, across - .045],
            [top + landing, across + width + bypass], [start - landing, across + width + bypass],
          ];
          if (!envelope.every(p => containsPoint(p, local))) continue;
          const runBounds = [[start,across],[top,across],[top,across+width],[start,across+width]];
          if (approaches.some(([a,b])=>containsPoint(a,runBounds) || containsPoint(b,runBounds) ||
              runBounds.some((p,j)=>segmentClearance(a,b,p,runBounds[(j+1)%4])<.34))) continue;
          const e = entrance && sinceBase(entrance);
          if (e && e[0] > start - .20 && e[0] < top + .18 && e[1] > across - .20 && e[1] < across + width + .16) continue;
          const approach = e ? length(e, [start - landing * .5, across + width * .65]) : 0;
          const score = Math.min(roomArea, 28) * .06 - .19 * (across - first) - .15 * approach
            - .04 * Math.abs(start - (after + before) / 2);
          if (best && score <= best.score) continue;
          const at = (along, offset) => add(add(base, u, start + along), v, across + offset);
          const project = p => [component(p, u) - start, component(p, v) - across];
          const opening = [at(cutStart, 0), at(cutStart, width), at(run, width), at(run, 0)];
          best = {at, project, opening, u, v, width, tread, riser, steps, cutStart, run, landing, bypass,
            divider: divider - across, score};
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function stripLayout(local, divider, sign, protectedEdges, seed, wide) {
  const q = clipPlan(local, 1, divider, sign);
  const bounds = interval(local, 1, divider);
  const space = polygonArea(q);
  if (!bounds || space < 5.4 || bounds[1] - bounds[0] < 2.60) return null;
  const [start, end] = bounds;
  const span = end - start;
  const allowable = (a, b) => protectedEdges.every(([c, d]) => segmentClearance(a, b, c, d) >= .15);
  if (!allowable([start, divider], [end, divider])) return null;

  const maxRooms = Math.min(4, Math.max(1, Math.floor(space / (seed % 3 === 0 ? 11.8 : 14.2))),
    Math.max(1, Math.floor(span / 2.35)));
  for (let count = maxRooms; count >= 1; count--) {
    for (const offset of [0, .055, -.055, .12, -.12]) {
      const cuts = Array.from({length: count - 1}, (_, i) => start + span * ((i + 1) / count + offset));
      const partitions = cuts.map(value => ({value, interval: interval(q, 0, value)}));
      if (partitions.some(({value, interval: range}) => !range || range[1] - range[0] < 1.65 ||
          !allowable([value, range[0]], [value, range[1]]))) continue;
      const rooms = [];
      const limits = [-Infinity, ...cuts, Infinity];
      for (let i = 0; i < count; i++) {
        const polygon = clipPlan(clipPlan(q, 0, limits[i], 1), 0, limits[i + 1], -1);
        rooms.push({polygon, min: Math.max(start, limits[i]), max: Math.min(end, limits[i + 1])});
      }
      if (rooms.some(({polygon, min, max}) => polygonArea(polygon) < 5.4 || max - min < 1.64)) continue;
      const hallDoors = [];
      let valid = true;
      for (const [i,{polygon,min,max}] of rooms.entries()) {
        const width = wide && max-min>2.65 ? 1.02 : max-min>2 ? .90 : .84;
        const positions = doorPositions(min,max,width,x =>
          doorFits(polygon,[x,divider],[1,0],[0,sign],width) &&
          doorFits(local,[x,divider],[1,0],[0,-sign],width));
        if (rooms.length === 1) {
          if (!positions.length || positions.at(-1) - positions[0] < width + .34) {
            valid = false;
            break;
          }
          for (const position of [positions[0], positions.at(-1)]) hallDoors.push({position,width,room:i});
        } else {
          const near = min + (max-min)*(.47+((seed+i)%5-2)*.054);
          const best = positions.sort((a,b)=>Math.abs(a-near)-Math.abs(b-near))[0];
          if (best === undefined) {
            valid = false;
            break;
          }
          hallDoors.push({position:best,width,room:i});
        }
      }
      if (!valid) continue;
      const crossDoors = partitions.map(({value, interval:[a,b]},i) => {
        const width = wide && b-a>=2.65 ? 1.00 : b-a>=2 ? .89 : .83;
        const options = doorPositions(a,b,width,z =>
          doorFits(rooms[i].polygon,[value,z],[0,1],[-1,0],width) &&
          doorFits(rooms[i+1].polygon,[value,z],[0,1],[1,0],width));
        const near = a+(b-a)*(.48+((seed+i)%3)*.025);
        const best = options.sort((a,b)=>Math.abs(a-near)-Math.abs(b-near))[0];
        return best === undefined ? null : {position:best-a,width};
      });
      if (crossDoors.some(door=>!door)) continue;
      return {divider, start, end, rooms, partitions, hallDoors, crossDoors};
    }
  }
  return null;
}

export function planStorey(inner, stair, protectedEdges, seed, wide=false) {
  const local = inner.map(stair.project);
  const protectedLines = protectedEdges.map(edge => edge.map(stair.project));
  let first;
  for (const offset of [0, .14, .28, .42, .60, .76, -.025, 1.0, 1.22]) {
    first = stripLayout(local, stair.divider + offset, 1, protectedLines, seed, wide);
    if (first) break;
  }
  if (!first) return null;
  const second = stripLayout(local, -1.03, -1, protectedLines, seed + 1, wide);
  const strips = second ? [first, second] : [first];
  const hallLocal = clipPlan(clipPlan(local, 1, first.divider, -1), 1, second?.divider ?? -Infinity, 1);
  const world = ([u, v]) => stair.at(u, v);
  const rooms = [{id: 0, polygon: hallLocal.map(world), portals: [], hall: true}];
  const walls = [];

  function addWall(a, b, openings) {
    const side = {a: world(a), b: world(b), openings: []};
    const span = length(a, b);
    const along = [(side.b[0] - side.a[0]) / span, (side.b[1] - side.a[1]) / span];
    const normal = [-along[1], along[0]];
    for (const {position, width, joins} of openings) {
      const t = position / span;
      const point = lerp(side.a, side.b, t);
      const opening = {left: (position - width / 2) / span, right: (position + width / 2) / span,
        joins, point, width};
      side.openings.push(opening);
      for (const id of joins) {
        const {polygon, portals} = rooms[id];
        const direction = containsPoint(add(point, normal, .28), polygon) ? normal : normal.map(v => -v);
        portals.push({...opening, into: add(point, direction, .57), direction});
      }
    }
    side.openings.sort((a, b) => a.left - b.left);
    walls.push(side);
  }

  for (const {divider, start, end, rooms: pieces, partitions, hallDoors, crossDoors} of strips) {
    const firstId = rooms.length;
    for (const {polygon} of pieces) {
      rooms.push({id: rooms.length, polygon: polygon.map(world), portals: [], hall: false});
    }
    const doors = hallDoors.map(({position,width,room}) => ({position:position-start,width,joins:[0,firstId+room]}));
    addWall([start, divider], [end, divider], doors);
    for (const [i, {value, interval: [a, b]}] of partitions.entries()) {
      addWall([value, a], [value, b], [{...crossDoors[i], joins: [firstId + i, firstId + i + 1]}]);
    }
  }
  return {rooms, walls, stair};
}
