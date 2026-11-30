'use strict';

import {add, area, ccw, lerp, wingFloorGeometry} from './dorf-baukoerper.js';
import {centerOf, containsPoint, distanceToEdge, length, segmentClearance} from './dorf-raumplan.js';

export const ITEMS = {
  bed: [1.07, 2.08, 1.22], doubleBed: [1.48, 2.09, 1.36], narrowBed: [.73, 1.84, 1.22],
  table: [1.85, 1.72, .94], smallTable: [1.07, 1.19, .94],
  hearth: [1.46, .65, 2.10], stove: [.68, .56, 1.42],
  cupboard: [1.02, .51, 1.72], wardrobe: [1.22, .56, 1.83],
  shelf: [1.13, .42, 1.61], pantryShelf: [1.25, .46, 1.63],
  sideboard: [1.42, .48, .94], chest: [.88, .47, .49],
  bench: [1.40, .48, .97], settle: [1.67, .64, 1.28], stool: [.44, .43, .49],
  bedside: [.41, .41, .61], washstand: [.72, .44, .88], spinningWheel: [.82, .53, .97],
  desk: [1.22, 1.08, 1.06], bookcase: [1.16, .42, 1.78],
  workbench: [1.55, .74, .97], sewingBench: [1.26, .84, .94], pottersWheel: [1.03, .81, .99],
  rack: [1.18, .42, 1.31], barrels: [1.00, .58, .91],
  barrelRack: [1.15,.63,1.27], linenShelf: [.92,.40,1.56],
  crates: [1.04, .63, .77], sacks: [.88, .58, .64], baskets: [.86, .51, .62],
  counter: [1.56, .56, 1.00], display: [1.35, .51, 1.42], coatRack: [.63, .32, 1.63],
  narrowChest: [.57, .38, .51], smallSeat: [.47,.26,.49],
};

const USES = {
  Stube: ['table', 'stove', 'settle', 'sideboard', 'cupboard', 'bench', 'spinningWheel', 'chest', 'stool'],
  Wohnküche: ['hearth', 'sideboard', 'smallTable', 'pantryShelf', 'washstand', 'stool', 'baskets', 'chest', 'rack'],
  Gaststube: ['settle', 'table', 'hearth', 'counter', 'smallTable', 'bench', 'sideboard', 'barrels', 'stool'],
  Schlafkammer: ['bed', 'bedside', 'chest', 'wardrobe', 'washstand', 'bench', 'baskets', 'stool'],
  Schlafstube: ['doubleBed', 'wardrobe', 'bedside', 'chest', 'washstand', 'spinningWheel', 'bench', 'baskets'],
  Fremdenkammer: ['bed', 'washstand', 'chest', 'bedside', 'bench', 'coatRack', 'stool'],
  Vorratskammer: ['pantryShelf', 'barrels', 'crates', 'baskets', 'sacks', 'chest', 'rack'],
  Speisekammer: ['pantryShelf','sideboard','baskets','sacks','smallSeat','chest'],
  Getränkelager: ['barrelRack','barrels','washstand','crates','stool','shelf'],
  Wäschekammer: ['linenShelf','wardrobe','washstand','spinningWheel','bench','baskets'],
  Werkzeugkammer: ['rack','workbench','chest','crates','shelf','smallSeat'],
  Kammer: ['narrowChest','washstand','smallSeat','rack','bedside','baskets','shelf'],
  Schneiderei: ['sewingBench', 'display', 'rack', 'chest', 'spinningWheel', 'bench', 'baskets', 'cupboard'],
  Tischlerei: ['workbench', 'rack', 'bench', 'crates', 'chest', 'stool', 'shelf', 'baskets'],
  Töpferei: ['pottersWheel', 'display', 'workbench', 'pantryShelf', 'sacks', 'washstand', 'stool', 'crates'],
  Laden: ['counter', 'display', 'cupboard', 'smallTable', 'bench', 'crates', 'barrels', 'coatRack'],
  Kontor: ['desk', 'bookcase', 'chest', 'smallTable', 'cupboard', 'bench', 'crates', 'stool'],
  Lesestube: ['bookcase', 'desk', 'settle', 'sideboard', 'stove', 'smallTable', 'chest', 'stool'],
  Wachstube: ['table', 'rack', 'bench', 'stove', 'chest', 'coatRack', 'barrels', 'stool'],
  Diele: ['coatRack', 'bench', 'narrowChest', 'baskets'],
};

export const pick = (seed, index) => {
  const number = Math.imul(seed + 153, 1836311903) ^ Math.imul(index + 95, 297121507);
  return ((number >>> 0) % 1009) / 1009;
};

function sides(q) {
  return ccw(q).map((a, i, polygon) => {
    const b = polygon[(i + 1) % polygon.length], span = length(a, b);
    const u = [(b[0] - a[0]) / span, (b[1] - a[1]) / span];
    return {a, b, span, u, v: [-u[1], u[0]]};
  }).filter(side => side.span > .1);
}

function boxOutline({center, width, depth, u, v}, padding = 0) {
  const half = width / 2 + padding, deep = depth / 2 + padding;
  return [[-half, -deep], [half, -deep], [half, deep], [-half, deep]].map(([x, z]) =>
    add(add(center, u, x), v, z));
}

function edges(q) {
  return q.map((a, i) => [a, q[(i + 1) % q.length]]);
}

function routeConflict(q, route, margin) {
  return route.some(([a, b]) => containsPoint(a, q) || containsPoint(b, q) ||
    edges(q).some(([c, d]) => segmentClearance(a, b, c, d) < margin));
}

function overlap(a, b, gap) {
  if (a.some(p => containsPoint(p, b)) || b.some(p => containsPoint(p, a))) return true;
  return edges(a).some(([p, q]) => edges(b).some(([r, s]) => segmentClearance(p, q, r, s) < gap));
}

function doorRoutes(room, stair) {
  const routes = room.access.map(({point, into}) => [point, into]);
  const inside = room.access.map(portal => portal.into);
  if (room.hall) {
    const {at, width, run, landing} = stair;
    // Oben führt der Weg um die Treppenöffnung herum zum Fuß des nächsten Laufs.
    const low = at(-landing * .58, width / 2), high = at(run + landing * .53, width / 2);
    const outerLow = at(-landing * .58, width + .45), outerHigh = at(run + landing * .53, width + .45);
    routes.push([low, outerLow], [outerLow, outerHigh], [outerHigh, high]);
    for (const point of inside) {
      const [x, z] = stair.project(point);
      const target = z >= 0
        ? at(Math.max(-landing * .58, Math.min(run + landing * .53, x)), width + .45)
        : x < run / 2 ? low : high;
      if (z < 0 && x > 0 && x < run) {
        const side = at(x < run / 2 ? -landing * .58 : run + landing * .53, -.49);
        routes.push([point, side], [side, target]);
      } else routes.push([point, target]);
    }
    return routes;
  }
  // Ein kurzer Verbindungsweg bleibt zwischen allen Türen frei.
  const linked = inside.slice(0, 1), pending = inside.slice(1);
  while (pending.length) {
    let closest;
    for (const p of linked) {
      pending.forEach((q, j) => {
        const d = length(p, q);
        if (!closest || d < closest.d) closest = {p, q, j, d};
      });
    }
    routes.push([closest.p, closest.q]);
    linked.push(pending.splice(closest.j, 1)[0]);
  }
  return routes;
}

function roomUse(room, rank, floor, roomCount, profile, seed) {
  if (room.hall) return 'Diele';
  if (profile === 'Wache') return rank === 0 ? 'Wachstube' : floor === 0 ? 'Vorratskammer' : 'Schlafkammer';
  const bright = room.windows.length > 0;
  if (floor === 0) {
    if (rank === 0) return profile === 'Gasthaus' ? 'Gaststube' :
      ['Laden', 'Schneiderei', 'Tischlerei', 'Töpferei', 'Kontor'].includes(profile) ? profile : seed % 4 ? 'Wohnküche' : 'Stube';
    if (profile === 'Gasthaus' && rank === 1 && room.size > 10) return 'Wohnküche';
    if (profile === 'Gasthaus') return rank % 2 === 0 ? 'Getränkelager' : 'Speisekammer';
    if (rank === 1 && room.size > 8 && bright) return profile === 'Laden' ? 'Kontor' : 'Stube';
    if (rank > 0 && ['Schneiderei','Tischlerei','Töpferei'].includes(profile)) return 'Werkzeugkammer';
    if (rank > 0 && seed % 3 === 0) return 'Speisekammer';
    return 'Vorratskammer';
  }
  if (!bright && rank > 0) return (floor + rank + seed) % 3 === 0 ? 'Wäschekammer' : 'Vorratskammer';
  if (profile === 'Gasthaus') return 'Fremdenkammer';
  if (rank === 0 && roomCount > 1 && (seed + floor) % 4 === 0 && room.size >= 11) return 'Lesestube';
  if (rank === 1 && profile === 'Laden' && room.size >= 9) return 'Kontor';
  return rank === 0 && room.size > 13 ? 'Schlafstube' : 'Schlafkammer';
}

const fallbacks = {doubleBed: 'bed', table: 'smallTable', hearth: 'stove', wardrobe: 'cupboard',
  settle: 'bench', pantryShelf: 'shelf', sideboard: 'chest', workbench: 'desk', display: 'shelf',
  barrels: 'narrowChest', desk: 'sideboard', bed: 'narrowBed', barrelRack:'barrels', linenShelf:'shelf'};
const lit = new Set(['desk', 'sewingBench', 'pottersWheel', 'workbench', 'table', 'smallTable', 'washstand']);
const beds = new Set(['bed','doubleBed','narrowBed']);

function furnishAlcove(layout, openings, seed, level, use) {
  const {deck,connector} = layout;
  const [a,b,c,d] = deck;
  const width = length(a,b), depth = length(a,d);
  const u = [(b[0]-a[0])/width,(b[1]-a[1])/width];
  const v = [-u[1],u[0]];
  const windows = openings.map(({left,right,bottom})=>({a:lerp(a,b,left),b:lerp(a,b,right),sill:bottom-level}));
  const mouth = lerp(connector[0],connector[1],.5);
  const route = [[mouth,lerp(lerp(a,b,.5),mouth,.65)]];
  const access = [{point:mouth,width:length(connector[0],connector[1])}];
  const items = [];
  const candidates = windows.length ? ['bench','narrowChest'] : ['narrowChest','baskets'];
  for (const kind of candidates) {
    const [width,deep,height]=ITEMS[kind];
    if (depth<deep+.19) continue;
    const attempts=pick(seed,4)<.5?[.23,.77]:[.77,.23];
    for (const t of attempts) {
      const item={kind,center:add(lerp(a,b,t),v,deep/2+.105),width:kind==='bench'?.90:width,depth:deep,height,u,v,seed};
      const q=boxOutline(item,.025);
      if(!q.every(p=>containsPoint(p,deck)) || routeConflict(q,route,.43)) continue;
      items.push(item);
      break;
    }
    if(items.length) break;
  }
  return {polygon:deck,connector,level,use,seed,access,windows,items,size:Math.abs(area(deck)),hall:false};
}

function placeItems(room, stair, seed) {
  const walls = sides(room.polygon);
  const rim = edges(room.polygon);
  const routes = doorRoutes(room, stair);
  const placed = [];
  const stage = centerOf(room.polygon);
  const axes = walls.slice().sort((a, b) => b.span - a.span).slice(0, 2);
  const hall = room.hall;
  const stairs = [stair.at(-.27, -.09), stair.at(0, stair.width + .075),
    stair.at(stair.run, stair.width + .075), stair.at(stair.run + .30, -.09)];
  const away = room.hall ? [.035, .10, .23] : [.055, .12, .29, .54];
  const reserved = new Set();

  function tryPlace(kind, ordinal) {
    if (reserved.has(kind)) return false;
    const [width, depth, height] = ITEMS[kind];
    const candidates = walls.flatMap(({a,b,u,v,span}) => {
      if (span < Math.min(width, depth) * .76) return [];
      return [.13, .24, .36, .47, .58, .70, .83, .91].flatMap(t => away.flatMap(offset => {
        const foot = lerp(a,b,t);
        const arrangements = [{center:add(foot,v,depth/2+offset),u,v,offset}];
        if (beds.has(kind) && span > depth*.86) arrangements.push({
          center:add(foot,v,width/2+offset),u:v,v:u.map(value=>-value),offset:offset+.16,
        });
        return arrangements;
      }));
    });
    if (!hall && ['table','smallTable','stool','baskets','barrels','chest'].includes(kind)) {
      for (const {u,v} of axes) {
        for (const range of [-.35,.35,.72]) {
          candidates.push({center: add(stage, v, range), u, v, offset: .42});
          candidates.push({center: add(stage, u, range), u, v, offset: .42});
        }
      }
    }
    let best;
    for (const candidate of candidates) {
      const {center, u, v, offset} = candidate;
      const item = {kind, center, width, depth, height, u, v, seed: seed + ordinal * 23, styleSeed: seed};
      const q = boxOutline(item, .024);
      if (!q.every(p => containsPoint(p, room.polygon) &&
          rim.every(([a,b]) => distanceToEdge(p, a, b) > .072))) continue;
      if (routeConflict(q, routes, hall ? .43 : .405) || (hall && overlap(q, stairs, .23))) continue;
      if (placed.some(other => overlap(q, other.q, .092))) continue;
      if (height > 1.16 && room.windows.some(({a,b,sill}) => height > sill + .15 &&
          edges(q).some(([c,d]) => segmentClearance(a,b,c,d) < .42))) continue;
      const view = room.windows.length ? Math.min(...room.windows.map(w => length(center, lerp(w.a, w.b, .5)))) : 4;
      const centerCost = kind === 'table' || kind === 'smallTable' ? .19 * length(center, stage) : .18 * offset;
      const score = centerCost + (lit.has(kind) ? .07 * view : -.014 * Math.min(3, view)) +
        pick(seed + ordinal, Math.round((center[0] * 123 + center[1] * 347))) * .16;
      if (!best || score < best.score) best = {item, q, score};
    }
    if (!best) return false;
    placed.push(best);
    reserved.add(kind);
    return true;
  }

  const limit = hall ? Math.min(4, Math.floor(room.size / 6.7)) :
    Math.max(4, Math.min(10, Math.floor(room.size / 2.25) + 2));
  for (const [i, kind] of USES[room.use].entries()) {
    if (placed.length >= limit) break;
    if (!tryPlace(kind, i) && fallbacks[kind] && !tryPlace(fallbacks[kind], i + 15) && beds.has(kind)) {
      tryPlace('narrowBed',i+19);
    }
  }
  if (!hall && placed.length < 3) {
    for (const [i, item] of ['narrowChest','bedside','smallSeat','stool','coatRack','baskets'].entries()) {
      if (placed.length >= 3) break;
      tryPlace(item, i + 29);
    }
  }
  return {items: placed.map(({item}) => item), routes};
}

export function furnishHouse(plan, house, index) {
  const {q, inner, floors, openings, door, stair, storeys, wingFloors} = plan;
  const uses = ['Wohnhaus','Wohnhaus','Tischlerei','Laden','Wohnhaus','Schneiderei','Töpferei','Kontor'];
  const size = Math.abs(area(inner));
  const profile = house.gate ? 'Wache' : size > 68 && index % 3 === 0 ? 'Gasthaus' : uses[index % uses.length];
  return storeys.map((layout, floor) => {
    const level = floors[floor];
    const rooms = layout.rooms.map(room => ({
      ...room, size: Math.abs(area(room.polygon)), access: room.portals.slice(), windows: [], alcoves: [], level,
    }));
    function owner(point) {
      return rooms.find(room => containsPoint(point, room.polygon));
    }
    function outerPortal(a,b) {
      const n = [-(b[1] - a[1]) / length(a,b), (b[0] - a[0]) / length(a,b)];
      const point = lerp(a,b,.5), into = add(point,n,.59);
      const room = owner(into);
      if (room) room.access.push({point, into, direction:n, width:length(a,b)});
    }
    for (const [side, holes] of openings.entries()) {
      for (const hole of holes) {
        if (hole.bottom < level - .05 || hole.bottom > level + plan.rise - .22) continue;
        const from = inner[side], to = inner[(side + 1) % inner.length];
        const a = lerp(from, to, hole.left), b = lerp(from, to, hole.right);
        if (hole.intoWing || hole === door) {
          outerPortal(a,b);
          continue;
        }
        const span = length(a,b);
        const inward = [-(b[1]-a[1])/span,(b[0]-a[0])/span];
        const room = owner(add(lerp(a,b,.5),inward,.16));
        if (room) room.windows.push({a,b,sill:hole.bottom-level});
      }
    }
    const [sideStart, sideEnd] = inner, [wallStart,wallEnd] = q;
    const sideLength=length(wallStart,wallEnd);
    const out=[(wallEnd[1]-wallStart[1])/sideLength,(wallStart[0]-wallEnd[0])/sideLength];
    for (const [wing, levels] of wingFloors) {
      const wingFloor = levels.find(item => item.level === level);
      if (!wingFloor) continue;
      const mid = (wing.left+wing.right)/2;
      const a = lerp(sideStart,sideEnd,mid-.075), b = lerp(sideStart,sideEnd,mid+.075);
      const n = [-(b[1]-a[1])/length(a,b),(b[0]-a[0])/length(a,b)];
      const room = owner(add(lerp(a,b,.5),n,.58));
      if (!room) continue;
      const projection=wing.front-house.front;
      const left=lerp(wallStart,wallEnd,wing.left),right=lerp(wallStart,wallEnd,wing.right);
      const shell=[add(left,out,projection),add(right,out,projection),right,left];
      const geometry=wingFloorGeometry(shell,inner,projection,wing.left,wing.right,sideLength);
      if(geometry) room.alcoves.push({geometry,openings:wingFloor.windows,seed:Math.round(index*591+wing.left*863+floor*31)});
      if(wingFloor.windows.length) room.windows.push({a,b,sill:wingFloor.windows[0].bottom-level});
    }
    const ranked = rooms.filter(room => !room.hall).sort((a,b) => b.size - a.size);
    return rooms.map(room => {
      const seed = index * 397 + room.id * 19 + floor * 67;
      room.use = roomUse(room, ranked.indexOf(room), floor, ranked.length, profile, index + room.id);
      let {items,routes} = placeItems(room, stair, seed);
      if (/Schlaf|Fremden/.test(room.use) && !items.some(item=>beds.has(item.kind))) {
        room.use = room.windows.length ? 'Kammer' : 'Vorratskammer';
        ({items,routes} = placeItems(room,stair,seed));
      }
      const alcoves=room.alcoves.map(({geometry,openings,seed})=>furnishAlcove(geometry,openings,seed,level,room.use));
      return {...room, items, routes, seed, alcoves};
    });
  });
}
