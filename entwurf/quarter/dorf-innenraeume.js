'use strict';

import {add, bayTowerPlan, cornerTowerPlan, inset, lerp, rowPlan} from './dorf-baukoerper.js';
import {containsPoint as contains, distanceToEdge, findStraightStair, planStorey} from './dorf-raumplan.js';

const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const noise = (house, side, floor, bay = 0) =>
  ((Math.imul(house + 71, 7919) ^ Math.imul(side + 31, 104729) ^
    Math.imul(floor + 11, 15485863) ^ Math.imul(bay + 5, 32452843)) >>> 0) % 997 / 997;

function facade(q, i) {
  const a = q[i], b = q[(i + 1) % q.length], length = distance(a, b);
  const normal = [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
  return {length, point: (t, offset = 0) => add(lerp(a, b, t), normal, offset)};
}

function entryProfile(face, t, half, floor, ground) {
  const landing = .32, tread = .25;
  for (let steps = 0; steps <= 15; steps++) {
    const distance = landing + steps * tread;
    const foot = ground(...face.point(t, distance + .06));
    const rise = (floor - foot) / (steps + 1);
    const minimum = steps ? -.02 : -.12;
    if (rise > .191 || rise < minimum) continue;
    const sample = [-half * .65, 0, half * .65];
    const clear = Array.from({length: steps}, (_, i) => {
      const top = floor - (i + 1) * rise, depth = landing + (i + .49) * tread;
      return sample.every(offset => ground(...face.point(t + offset, depth)) <= top + .065);
    }).every(Boolean);
    if (clear) return {tread, landing, distance, steps, rise};
  }
  return null;
}

function gateEntrances(facades, {archHalf, floor, ground, blocked, clear, openingClear, unobstructed}) {
  // Die Treppe landet seitlich über einem Pfeiler und hält die Bogendurchfahrt frei.
  return [2, 0].flatMap(side => {
    const face = facades[side], half = .49 / face.length;
    return [.145, .149, .86, .90].flatMap(t => {
      if (Math.abs(t - .5) < archHalf + half + .028 ||
          blocked(face, t, half, floor, floor + 2.08) ||
          !openingClear(side, t, half, floor, floor + 2.08)) return [];
      const landing = .94, tread = .232;
      let distance = 5.6, steps = 20;
      for (let i = 0; i < 8; i++) {
        steps = Math.ceil((floor - ground(...face.point(t, distance))) / .195);
        distance = landing + (steps - 1) * tread;
      }
      const footY = ground(...face.point(t, distance));
      const samples = Array.from({length: Math.ceil((distance + .7) / .19) + 1}, (_, i) => i * .19);
      if (!clear(face, t, half + .13 / face.length, samples)) return [];
      const accessible = !unobstructed || samples.every(depth => [0, half * .8, -half * .8].every(offset => {
        const level = floor - (floor - footY) * Math.max(0, depth - landing) / (distance - landing);
        return [.12, 1.01, 1.76].every(height =>
          unobstructed(face.point(t + offset, depth + .08), face.point(t + offset, depth - .055), level + height));
      }));
      if (!accessible) return [];
      return [{side, left: t - half, right: t + half, bottom: floor - .035, top: floor + 2.075,
        entrance: face.point(t, -.85), accessStair: {footY, distance, steps, tread, landing}}];
    });
  });
}

export function planQuarterInteriors(entries, obstacles, ground, unobstructed) {
  const footprints = entries.map(({house}) => house.edge ? rowPlan(house, house.front) : house.q);
  return new Map(entries.map(({house, index}, entry) => {
    const q = footprints[entry];
    const inner = [.26, .21, .16, .12].map(thickness => inset(q, q.map(() => thickness))).find(p => p?.full);
    if (!inner) throw new Error(`Keine Innenwand für Haus ${index}`);
    const neighbors = footprints.filter((_, i) => entry !== i).concat(obstacles);
    const facades = q.map((_, i) => facade(q, i));
    const groundLevel = Math.max(...facades.flatMap(({point}) => [ground(...point(0)), ground(...point(.5))]));
    const firstFloor = groundLevel + (house.gate ? 3.73 : .06);
    const eave = groundLevel + house.eave;
    const floorCount = Math.max(2, Math.round((eave - firstFloor) / 2.7));
    const rise = (eave - firstFloor) / floorCount;
    const floors = Array.from({length: floorCount}, (_, floor) => firstFloor + floor * rise);
    const wingSide = house.wingFacade ? facade([house.wingFacade.a, house.wingFacade.b], 0)
      : house.edge ? facade(house.q, 0) : null;
    const wingFloors = new Map();
    const wings = (house.cross ? [].concat(house.cross) : []).filter(wing => wingSide && !wing.dormer && wing.front > house.front)
      .map(wing => {
        const low = groundLevel + (wing.bottom ?? -1), high = groundLevel + wing.eave;
        wingFloors.set(wing, floors.flatMap(level => {
          const top = Math.min(high - .16, level + rise - .22, level + 2.18);
          return level >= low - .03 && top >= level + 1.98 ? [{level, top}] : [];
        }));
        return {low, high, q: [wingSide.point(wing.left, -.16), wingSide.point(wing.right, -.16),
          wingSide.point(wing.right, wing.front), wingSide.point(wing.left, wing.front)]};
      });
    if (house.A && house.style === 'turm') {
      wings.push({q: cornerTowerPlan(house).q, low: -Infinity, high: Infinity});
    }
    if (house.A && house.bayTower) {
      wings.push({q: bayTowerPlan(house).q, low: groundLevel + house.bayTower.bottom,
        high: groundLevel + house.bayTower.eave + house.bayTower.rise});
    }
    if (house.edge && house.bay) {
      const {left, right, depth, bottom, top} = house.bay, {point} = facades[0];
      wings.push({q: [point(left, -.08), point(right, -.08), point(right, depth), point(left, depth)],
        low: groundLevel + bottom, high: groundLevel + top + .32});
    }
    if (house.stair === 'side') {
      const {point, length} = facades[0];
      const left = .32 / length, right = (.32 + 12 * .27 + .95) / length;
      wings.push({q: [point(left, -.86), point(right, -.86), point(right, .045), point(left, .045)],
        low: -Infinity, high: groundLevel + 2.42});
    }
    const blocked = (face, t, half, low, high) => wings.some(w => high > w.low && low < w.high &&
      [t - half, t, t + half].some(s => [-.33, .03, .25].some(depth => contains(face.point(s, depth), w.q))));
    const clear = (face, t, half, depths) => [t - half, t, t + half].every(s =>
      depths.every(depth => !neighbors.some(q => contains(face.point(s, depth), q))));
    const openingClear = (side, t, half, bottom, top) => !unobstructed ||
      [-.7, 0, .7].every(du => {
        const s = t + du * half, a = facades[side].point(s, .38);
        const b = lerp(inner[side], inner[(side + 1) % q.length], s);
        return [.20, .50, .80].every(dy => unobstructed(a, b, bottom + dy * (top - bottom)));
      });

    const doors = !house.gate ? facades.flatMap((face, side) => [.22, .34, .46, .58, .70, .82].flatMap(t => {
      const half = (house.wideInterior ? .54 : .48) / face.length;
      if (face.length < 2 || !clear(face, t, half + .09 / face.length, [.15, .50, 1.12]) ||
          blocked(face, t, half, firstFloor, firstFloor + 2.12) ||
          !openingClear(side, t, half, firstFloor, firstFloor + 2.12)) return [];
      const height = firstFloor - ground(...face.point(t, .2));
      const entry = entryProfile(face, t, half, firstFloor, ground);
      if (!entry) return [];
      const outside = Math.max(1.12, entry.distance + .44);
      if (!clear(face, t, half, [outside * .64, outside])) return [];
      return [{side, left: t - half, right: t + half, bottom: firstFloor - .035, top: firstFloor + 2.09,
        entry,
        entrance: face.point(t, -.85), score: Math.abs(height) * 3 + noise(index, side, 0) * .34 +
          (clear(face, t, half, [2.5]) ? 0 : .65)}];
    })).sort((a, b) => a.score - b.score) : gateEntrances(facades, {
      archHalf: house.gateHalfSpan ?? .38, floor: firstFloor, ground, blocked, clear, openingClear, unobstructed,
    });
    const protectedEdges = floors.map(level => [...wingFloors].flatMap(([wing, levels]) => {
      const shoulder = .22 / facades[0].length;
      return levels.some(item => item.level === level)
        ? [[lerp(inner[0], inner[1], wing.left + shoulder), lerp(inner[0], inner[1], wing.right - shoulder)]] : [];
    }));
    const wingApproaches = [...wingFloors].filter(([,levels])=>levels.length).map(([wing])=>{
      const t=(wing.left+wing.right)/2;
      return [lerp(inner[0],inner[1],t),facades[0].point(t,-1.08)];
    });
    let door, stair, storeys;
    for (const candidate of doors) {
      const flight = findStraightStair(inner, rise, candidate.entrance, wingApproaches, house.wideInterior);
      if (!flight) continue;
      const layouts = floors.map((_, floor) => {
        const reserved = protectedEdges[floor].slice();
        if (floor === 0) {
          const a = inner[candidate.side], b = inner[(candidate.side + 1) % inner.length];
          reserved.push([lerp(a, b, candidate.left), lerp(a, b, candidate.right)]);
        }
        return planStorey(inner, flight, reserved, index + floor * 3, house.wideInterior);
      });
      if (layouts.some(layout => !layout)) continue;
      door = candidate;
      stair = flight;
      storeys = layouts;
      break;
    }
    if (!storeys) throw new Error(`Keine geradläufige Treppe mit Raumanschlüssen für Haus ${index}`);
    for (const [wing, levels] of wingFloors) {
      const width = (wing.right - wing.left) * wingSide.length;
      const toFacade = t => wing.left + t * (wing.right - wing.left);
      for (const [floor, entry] of levels.entries()) {
        const sill = entry.level + (floor ? .83 : 1.02);
        const top = Math.min(sill + 1.04, entry.top - .06);
        const half = Math.min(.39 / width, .15);
        entry.windows = (width >= 3.9 ? [.30, .69] : [.51]).flatMap((center, bay) => {
          const t = center + (noise(index, Math.round(wing.left * 10), floor, bay) - .5) * .14;
          const clear = [t - half, t, t + half].every(s => {
            const along = toFacade(s);
            const outside = wingSide.point(along, wing.front + .38);
            return !neighbors.some(q => contains(outside, q)) &&
              (!unobstructed || [sill + .12, (sill + top) / 2, top - .12].every(y =>
                unobstructed(outside, wingSide.point(along, wing.front - .17), y)));
          });
          return clear && top - sill > .53 ? [{left: t - half, right: t + half, bottom: sill, top}] : [];
        });
      }
    }
    const openings = facades.map((face, side) => {
      const result = door?.side === side ? [door] : [];
      if (side === 0) {
        for (const [wing, levels] of wingFloors) {
          const shoulder = .22 / face.length;
          for (const {level, top} of levels) {
            result.push({left: wing.left + shoulder, right: wing.right - shoulder,
              bottom: level - .012, top, intoWing: true});
          }
        }
      }
      if (face.length < 1.72) return result;
      const street = clear(face, .5, 0, [1.6, 3.1]);
      // Breite, freie Straßenfronten erhalten wiederkehrende Fensterachsen.
      const ordered = street && face.length >= 3.55 &&
        [.25, .5, .75].filter(t => clear(face, t, .065, [.4, 1.25, 3.15])).length >= 2;
      const innerA = inner[side], innerB = inner[(side + 1) % q.length];
      const bays = Math.max(1, Math.round((face.length - .35) / (street ? 2.42 : 2.83)));
      for (const [floor, level] of floors.entries()) {
        const sill = floor === 0 && !house.gate ? 1.08 : .78;
        for (let bay = 0; bay < bays; bay++) {
          const random = noise(index, side, floor, bay);
          if (!street && random < .28) continue;
          const aligned = (bay + .5) / bays;
          const varied = (bay + .5 + (random - .5) * .46) / bays;
          const candidates = ordered ? [aligned, aligned - .16 / bays, aligned + .16 / bays] : [varied, aligned];
          for (const t of candidates) {
            const bottom = level + sill + (ordered ? 0 : (random - .5) * .26);
            const insidePoint = lerp(innerA, innerB, t);
            const [run, across] = stair.project(insidePoint);
            const nearStair = run > -.02 && run < stair.run + .30 && across >= -.30 && across < stair.width + .30;
            const width = nearStair ? .49 : ordered ? Math.min(1.05, face.length / bays * .42) :
              .68 + .30 * noise(index, side, floor + 4, bay);
            const half = width / (2 * face.length);
            const top = Math.min(bottom + (nearStair ? .84 : ordered ? 1.19 : 1.07 + .24 * random), level + rise - .24);
            if (top - bottom < .48 || t - half < .22 / face.length || t + half > 1 - .22 / face.length ||
                !clear(face, t, half, [.10, .37, .86]) ||
                storeys[floor].walls.some(wall => distanceToEdge(insidePoint, wall.a, wall.b) < width / 2 + .17) ||
                result.some(hole => t + half + .06 > hole.left && t - half - .06 < hole.right &&
                  hole.bottom < top && hole.top > bottom) ||
                blocked(face, t, half, bottom, top) || !openingClear(side, t, half, bottom, top)) continue;
            result.push({left: t - half, right: t + half, bottom, top});
            break;
          }
        }
      }
      return result;
    });
    return [house, {q, inner, floors, rise, stair, door, openings, wingFloors, storeys}];
  }));
}
