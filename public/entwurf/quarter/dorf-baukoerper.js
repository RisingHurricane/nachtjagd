'use strict';

import {HOUSE_PLASTER, plasterIndex} from './house-palette.js';

export const area=q=>{let s=0;for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];s+=a[0]*b[1]-b[0]*a[1]}return s/2};
export const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export const add=(a,v,k)=>[a[0]+v[0]*k,a[1]+v[1]*k];
function convex(q){const cr=q.map((a,i)=>{const b=q[(i+1)%q.length],d=q[(i+2)%q.length];return(b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0])});return cr.every(v=>v>-.01)||cr.every(v=>v<.01)}
// Konvexes Vieleck nach innen versetzen; .full: alle Kanten blieben erhalten (Ecke i gehört weiter zu Kante i)
export function inset(q,ds){
  const sg=Math.sign(area(q));
  let L=q.map((a,i)=>{const b=q[(i+1)%q.length],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1,nx=-dz/l*sg,nz=dx/l*sg;return{p:[a[0]+nx*ds[i],a[1]+nz*ds[i]],d:[dx/l,dz/l]}});
  const X=(A,B)=>{const den=A.d[0]*B.d[1]-A.d[1]*B.d[0];if(Math.abs(den)<1e-6)return null;const t=((B.p[0]-A.p[0])*B.d[1]-(B.p[1]-A.p[1])*B.d[0])/den;return[A.p[0]+A.d[0]*t,A.p[1]+A.d[1]*t]};
  for(let guard=0;guard<40&&L.length>=3;guard++){
    const V=L.map((_,i)=>X(L[(i+L.length-1)%L.length],L[i]));const bad=V.findIndex(v=>!v);if(bad>=0){L.splice(bad,1);continue}
    let worst=-1,wl=1e9;for(let i=0;i<L.length;i++){const a=V[i],b=V[(i+1)%L.length],len=(b[0]-a[0])*L[i].d[0]+(b[1]-a[1])*L[i].d[1];if(len<wl){wl=len;worst=i}}
    if(wl>.3){if(!convex(V)||Math.sign(area(V))!==sg)return null;V.full=L.length===q.length;return V}
    L.splice(worst,1);
  }
  return null;
}
export const ccw=q=>area(q)<0?q.slice().reverse():q;

function octagon(center, radius) {
  return Array.from({length: 8}, (_, i) => {
    const angle = Math.PI / 8 + i * Math.PI / 4;
    return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
  });
}

export function cornerTowerPlan({A, Q, P, Y, roundTower, towerSize}) {
  const size = towerSize ?? (roundTower ? 1.45 : 3.65);
  if (roundTower) {
    const center = lerp(A, Y, .125);
    return {q: octagon(center, size), center, size};
  }
  const step = end => lerp(A, end, size / Math.hypot(end[0] - A[0], end[1] - A[1]));
  const left = step(Q), right = step(P);
  const back = [left[0] + right[0] - A[0], left[1] + right[1] - A[1]];
  const center = lerp(A, back, .5);
  return {q: ccw([left, A, right, back].map(p => lerp(center, p, 1.09))), center, size};
}

export function bayTowerPlan({A, Y, bayTower: {radius}}) {
  const center = add(A, [Y[0] - A[0], Y[1] - A[1]], .48 / Math.hypot(Y[0] - A[0], Y[1] - A[1]));
  return {q: octagon(center, radius), center};
}

export function wingFloorGeometry(exterior, inner, projection, left, right, frontageLength) {
  const thickness = Math.min(.16, projection * .24);
  const deck = inset(exterior, exterior.map(() => thickness));
  if (!deck?.full) return null;
  const shoulder = .22 / frontageLength;
  const l = left + shoulder, r = right - shoulder;
  const near = lerp(deck[3], deck[2], (l - left) / (right - left));
  const far = lerp(deck[3], deck[2], (r - left) / (right - left));
  return {deck, connector: [near, far, lerp(inner[0], inner[1], r), lerp(inner[0], inner[1], l)]};
}

const BLOCK = [[135.94, .99], [118.61, 16.49], [106, 16.66], [106, -2.15], [117.49, -9.29], [129.72, -6.32]];

export function makeBlockA() {
  // ---------------------------------------------------------------- Block aufteilen
  // Die Trennwände und Hofkanten sind fest. Nur die Vorderkanten der Häuser verspringen.
  // Kurze Blockkanten (unter 13,5 m) entfallen: die abgeschnittene Ecke wird Teil der Gasse (kleine Aufweitung).
  // So bleiben wenige, lange Hausreihen und nur wenige Ecken.
  let inner=ccw(BLOCK);
  {const full=Math.abs(area(inner));
   for(let guard=0;guard<10&&inner.length>4;guard++){
     let k=-1,ml=13.5;inner.forEach((a,i)=>{const b=inner[(i+1)%inner.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<ml){ml=l;k=i}});if(k<0)break;
     const cand=[k,(k+1)%inner.length].map(i=>inner.filter((_,j)=>j!==i)).sort((x,y)=>Math.abs(area(y))-Math.abs(area(x)))[0];
     if(Math.abs(area(cand))<full*.82)break;inner=cand;}}
  let D=7.5,yard=null;
  for(;D>=6.5;D-=.5){const y=inset(inner,inner.map(()=>D));if(y&&y.full&&Math.abs(area(y))>35){yard=y;break}}
  const HOUSES=[];
  const E=inner.map((A,i)=>{const B=inner[(i+1)%inner.length],L=Math.hypot(B[0]-A[0],B[1]-A[1]),u=[(B[0]-A[0])/L,(B[1]-A[1])/L],n=[-u[1],u[0]];
    const t=p=>(p[0]-A[0])*u[0]+(p[1]-A[1])*u[1];return{A,B,L,u,n,ty0:t(yard[i]),ty1:t(yard[(i+1)%inner.length])}});
  // Maße in Metern. Positive Werte für front liegen vor der bisherigen Straßenflucht.
  const ROWS = [
    [{front: 0, eave: 10.2, rise: 3.9, ledges: [[3.1, .7], [6.25, 1.45]], stair: 'entry',
      cross: {left: .20, right: .84, front: 1.95, back: 2.7, bottom: 6.25, eave: 10.2, rise: 2.65}},
      {front: -1.65, eave: 7.75, rise: 2.55, gate: true,
        cross: {left: .21, right: .79, front: -.55, back: 4.44, bottom: 4.7, eave: 7.75, rise: 1.8}}],
    [{front: -.85, eave: 5.75, rise: 1.5}],
    [{front: -1.25, eave: 10, rise: 3.45, gallery: true,
      cross: {left: .17, right: .67, front: .5, back: 4, bottom: 3.1, eave: 9.1, rise: 2.45}}],
    [{front: 1.1, eave: 6.15, rise: 2.75, stair: 'side',
      bay: {left: .19, right: .66, depth: .8, bottom: 4.85, top: 6.85}}],
    [{front: -.45, eave: 9.5, rise: 3.55,
      cross: {left: .20, right: .82, front: 1.8, back: 3.55, eave: 8.15, rise: 2.65}}],
  ];
  const CORNERS = [
    {style: 'turm', eave: 9.3, rise: 3.4, bay: {left: .52, right: .77, depth: .95, bottom: 4, top: 7.12}},
    {style: 'sattel', eave: 9.1, rise: 2.65, bayTower: {radius: 1.22, bottom: 3.7, eave: 9.9, rise: 2.3}},
    {style: 'sattel', eave: 8.8, rise: 3.8},
    {style: 'turm', eave: 8.2, rise: 2.9, roundTower: true},
    {style: 'mansarde', eave: 7.5, rise: 3.15, bayTower: {radius: 1.04, bottom: 4.1, eave: 8.65, rise: 1.85}},
  ];
  E.forEach((edge, i) => {
    const row = ROWS[i];
    const span = edge.ty1 - edge.ty0;
    const cuts = row.length === 1 ? [edge.ty0, edge.ty1] : [edge.ty0, edge.ty0 + span * .54, edge.ty1];
    row.forEach((house, k) => {
      const a = add(edge.A, edge.u, cuts[k]);
      const b = add(edge.A, edge.u, cuts[k + 1]);
      HOUSES.push({...house, edge, q: [a, b, add(b, edge.n, D), add(a, edge.n, D)],
        kind: house.gate ? 'tor' : 'reihe'});
    });
  });

  inner.forEach((A,i)=>{
    const e=E[i],p=E[(i+inner.length-1)%inner.length];
    const P=add(A,e.u,e.ty0),Q=add(p.A,p.u,p.ty1),Y=yard[i];
    const q=[Q,A,P,Y];if(Math.abs(area(q))<4)return;
    HOUSES.push({...CORNERS[i],q:ccw(q),Q,A,P,Y,kind:'ecke',blockACorner:true});
  });
  return {inner, yard, houses: HOUSES};
}

export function rowPlan(house, front) {
  const [a, b, c, d] = house.q;
  return [add(a, house.edge.n, -front), add(b, house.edge.n, -front), c, d];
}

export function roofSection(q, eavesOnStreet) {
  const [[ax, az], [bx, bz]] = q;
  const dx = bx - ax, dz = bz - az, width = Math.hypot(dx, dz);
  const axis = eavesOnStreet ? [-dz / width, dx / width] : [dx / width, dz / width];
  const project = ([x, z]) => (x - ax) * axis[0] + (z - az) * axis[1];
  const samples = q.map(project), start = Math.min(...samples);
  const span = Math.max(...samples) - start;
  return {span, at: p => (project(p) - start) / span};
}

// Der First läuft von Giebelmitte zu Giebelmitte. Beide Dachseiten sind je eine Ebene.
export function gableSection(q, eavesOnStreet) {
  if (q.length < 4 || q.length > 5 || !convex(q)) return null;
  const sides = q.map((a, i) => {
    const b = q[(i + 1) % q.length], dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    return {mid: lerp(a, b, .5), u: [dx / length, dz / length], length};
  });
  const front = sides[0].u, desired = eavesOnStreet ? front : [-front[1], front[0]];
  let best = null;
  for (let i = 0; i < sides.length; i++) {
    const a = sides[i];
    for (let j = i + 2; j < sides.length; j++) {
      if (i === 0 && j === sides.length - 1) continue;
      const b = sides[j], parallel = -(a.u[0] * b.u[0] + a.u[1] * b.u[1]);
      if (parallel < .48 || Math.min(a.length, b.length) < Math.max(1.9, .47 * Math.max(a.length, b.length))) continue;
      const dx = b.mid[0] - a.mid[0], dz = b.mid[1] - a.mid[1], length = Math.hypot(dx, dz);
      if (length < 2.2) continue;
      const ux = dx / length, uz = dz / length;
      const at = ([x, z]) => (z - a.mid[1]) * ux - (x - a.mid[0]) * uz;
      const samples = q.map(at), left = -Math.min(...samples), right = Math.max(...samples);
      if (Math.min(left, right) < 1 || Math.max(left, right) > 2.15 * Math.min(left, right)) continue;
      const direction = Math.abs(ux * desired[0] + uz * desired[1]);
      const balance = Math.min(left, right) / Math.max(left, right);
      const score = direction * 2 + parallel * .6 + balance * .7 + .24 * Math.min(1.8, length / (left + right));
      if (!best || score > best.score) {
        best = {score, span: left + right, at, mark: t => t <= .5 ? left * (2 * t - 1) : right * (2 * t - 1)};
      }
    }
  }
  return best;
}

const roofProfile = (mansard, [breakPosition, breakHeight] = [.20, .71]) => mansard
  ? [[0, 0], [breakPosition, breakHeight], [.5, 1], [1 - breakPosition, breakHeight], [1, 0]]
  : [[0, 0], [.5, 1], [1, 0]];

export function makeChurchMeshes(THREE, ground, {x, z, w, d}) {
  const material = new THREE.MeshLambertMaterial({color: 0x8f9aa3});
  return [[x, z, w, d, 15.6], [x, z + 12, 7, 7, 33.6]].map(([cx, cz, width, depth, height]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    const base = Math.min(...[-1, 1].flatMap(a => [-1, 1].map(b => ground(cx + a * width / 2, cz + b * depth / 2)))) - .18;
    mesh.position.set(cx, base + height / 2, cz);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

export function createMassing(THREE, ground, {roofPitchScale = 1, interiors, sectionHeight, winter = false} = {}) {
  const B={pos:[],col:[]};
  const glassPositions = [];
  const C=c=>new THREE.Color(c);
  const SOFFIT = C('#9b8971'), TOWER = C(winter ? '#c2baad' : '#c4b49a');
  const HELM = C(winter ? '#f5f8fa' : '#3e464d'), ZINC = C(winter ? '#ebeff2' : '#68747d');
  const STONE = C('#877d6e'), TREAD = C('#c8bba4'), NOSING = C('#ebdfc8'), BAY = C(winter ? '#b9aea0' : '#c0a68c');
  const TIMBER = C('#84684f');
  const OAK = C('#594438'), SANDSTONE = C('#d4c6aa'), FLOOR = C('#b79b76');
  const PLASTER = (winter
    ? HOUSE_PLASTER
    : ['#e9dcc4','#cfae83','#c5c9b9','#d5afa2','#d9c8ae','#aebcb5','#eee4d1','#c4b2a3']).map(C);
  const ROOFS = (winter ? ['#f7f8f8','#edf1f5','#f8f7f4','#f1f4f5']
    : ['#607480','#965f52','#717b73','#778594','#80564a','#525e67','#8c9398']).map(C);
  const _a=new THREE.Vector3(),_b=new THREE.Vector3(),_n=new THREE.Vector3();
  function tri(a,b,c,hint,col){_a.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);_b.set(c[0]-a[0],c[1]-a[1],c[2]-a[2]);_n.crossVectors(_a,_b);if(_n.x*hint[0]+_n.y*hint[1]+_n.z*hint[2]<0)[b,c]=[c,b];B.pos.push(...a,...b,...c);for(let i=0;i<3;i++)B.col.push(col.r,col.g,col.b)}
  function wall(a,b,ya0,yb0,ya1,yb1,out,col){tri([a[0],ya0,a[1]],[b[0],yb0,b[1]],[b[0],yb1,b[1]],out,col);tri([a[0],ya0,a[1]],[b[0],yb1,b[1]],[a[0],ya1,a[1]],out,col)}
  const triangulate = q => THREE.ShapeUtils.triangulateShape(q.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const counts = {reihe: 0, ecke: 0, tor: 0, kompakt: 0, turm: 0, mansarde: 0, sattel: 0,
    cross: 0, stair: 0, bay: 0, bayTower: 0, gallery: 0, steep: 0};
  const outward = (a, b) => [b[1] - a[1], 0, a[0] - b[0]];
  const vertex = (p, height) => [p[0], height, p[1]];

  function horizontal(q, height, normal, color, hole) {
    const points = hole ? q.concat(hole) : q;
    const vector = ([x, z]) => new THREE.Vector2(x, z);
    const indices = hole ? THREE.ShapeUtils.triangulateShape(q.map(vector), [hole.map(vector)]) : triangulate(q);
    for (const [i, j, k] of indices) {
      tri(vertex(points[i], height), vertex(points[j], height), vertex(points[k], height), normal, color);
    }
  }

  function shellWall(plan, a, b, bottom, topA, topB, color) {
    if (!plan) {
      wall(a, b, bottom, bottom, topA, topB, outward(a, b), color);
      return;
    }
    const side = plan.q.findIndex((p, i) => {
      const r = plan.q[(i + 1) % plan.q.length];
      const cross = v => (v[0] - p[0]) * (r[1] - p[1]) - (v[1] - p[1]) * (r[0] - p[0]);
      return Math.abs(cross(a)) + Math.abs(cross(b)) < 1e-5;
    });
    const start = plan.q[side], end = plan.q[(side + 1) % plan.q.length];
    const innerStart = plan.inner[side], innerEnd = plan.inner[(side + 1) % plan.q.length];
    const dx = end[0] - start[0], dz = end[1] - start[1];
    const parameter = p => ((p[0] - start[0]) * dx + (p[1] - start[1]) * dz) / (dx * dx + dz * dz);
    const from = parameter(a), to = parameter(b);
    const outer = t => lerp(start, end, t);
    const inside = t => lerp(innerStart, innerEnd, t);
    const top = t => topA + (topB - topA) * ((t - from) / (to - from));
    const normal = outward(start, end), inward = normal.map(n => -n);
    const band = (l, r, lowL, lowR, highL, highR) => {
      if (r - l < 1e-7) return;
      wall(outer(l), outer(r), lowL, lowR, highL, highR, normal, color);
      wall(inside(r), inside(l), lowR, lowL, highR, highL, inward, color);
      if (sectionHeight === undefined || sectionHeight <= Math.max(lowL, lowR) ||
          sectionHeight >= Math.max(highL, highR)) return;
      let cutL = l, cutR = r;
      if (sectionHeight > Math.min(highL, highR)) {
        const edge = l + (r - l) * (sectionHeight - highL) / (highR - highL);
        if (highR > highL) cutL = edge;
        else cutR = edge;
      }
      horizontal([outer(cutL), outer(cutR), inside(cutR), inside(cutL)], sectionHeight - .003, [0, 1, 0], STONE);
    };
    const cuts = [from, to], holes = [];
    for (const hole of plan.openings[side]) {
      const l = Math.max(from, hole.left), r = Math.min(to, hole.right);
      if (r - l < 1e-7 || hole.bottom < bottom - .01 || hole.top > Math.min(top(l), top(r)) - .009) continue;
      cuts.push(l, r);
      holes.push({...hole, l, r});
      for (const [y, direction] of [[hole.bottom, 1], [hole.top, -1]]) {
        horizontal([outer(l), outer(r), inside(r), inside(l)], y, [0, direction, 0], SOFFIT);
      }
      if (hole.left >= from - 1e-7) wall(inside(l), outer(l), hole.bottom, hole.bottom, hole.top, hole.top, [dx, 0, dz], SOFFIT);
      if (hole.right <= to + 1e-7) wall(outer(r), inside(r), hole.bottom, hole.bottom, hole.top, hole.top, [-dx, 0, -dz], SOFFIT);
    }
    // Vertikale Streifen erlauben unterschiedlich versetzte Öffnungen übereinander.
    cuts.sort((a, b) => a - b);
    holes.sort((a, b) => a.bottom - b.bottom);
    for (let i = 1; i < cuts.length; i++) {
      const l = cuts[i - 1], r = cuts[i], middle = (l + r) / 2;
      if (r - l < 1e-7) continue;
      let low = bottom;
      for (const hole of holes) {
        if (middle <= hole.l || middle >= hole.r) continue;
        band(l, r, low, low, hole.bottom, hole.bottom);
        low = hole.top;
      }
      band(l, r, low, low, top(l), top(r));
    }
  }

  function shellBlock(q, bottom, top, color, plan) {
    q.forEach((a, i) => shellWall(plan, a, q[(i + 1) % q.length], bottom, top, top, color));
  }

  function clipRoof(q, side) {
    const out = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], fa = side(a), fb = side(b);
      if (fa >= 0) out.push(a);
      if (fa * fb < 0) out.push(lerp(a, b, fa / (fa - fb)));
    }
    return out;
  }

  function blockWalls(q, bottom, top, color) {
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      wall(a, b, bottom, bottom, top, top, outward(a, b), color);
    }
    if (sectionHeight > bottom && sectionHeight < top) horizontal(q, sectionHeight - .003, [0, 1, 0], STONE);
  }

  function roofFace(a, b, c, ya, yb, yc, color) {
    const bx = b[0] - a[0], bz = b[1] - a[1];
    const cx = c[0] - a[0], cz = c[1] - a[1];
    const det = bx * cz - bz * cx;
    function height([x, z]) {
      const dx = x - a[0], dz = z - a[1];
      const u = (dx * cz - dz * cx) / det;
      const v = (bx * dz - bz * dx) / det;
      return ya + u * (yb - ya) + v * (yc - ya);
    }
    return {q: ccw([a, b, c]), height, color};
  }

  // Zwei Giebelprofile mit gleicher Trauf- und Firsthöhe verbinden.
  function gabledBlock([a, b, c, d], bottom, eave, rise, wallColor, roofColor, mansard = false, plan, roofOnly = false) {
    const profile = roofProfile(mansard);
    if (!roofOnly) {
      shellWall(plan, b, c, bottom, eave, eave, wallColor);
      shellWall(plan, d, a, bottom, eave, eave, wallColor);
    }
    const faces = [];
    for (let i = 1; i < profile.length; i++) {
      const [t0, h0] = profile[i - 1], [t1, h1] = profile[i];
      const f0 = lerp(a, b, t0), f1 = lerp(a, b, t1);
      const r0 = lerp(d, c, t0), r1 = lerp(d, c, t1);
      const y0 = eave + h0 * rise, y1 = eave + h1 * rise;
      if (!roofOnly) {
        shellWall(plan, f0, f1, bottom, y0, y1, wallColor);
        shellWall(plan, r1, r0, bottom, y1, y0, wallColor);
      }
      const color = mansard && (i === 1 || i === profile.length - 1) ? ZINC : roofColor;
      faces.push(roofFace(f0, f1, r1, y0, y1, y1, color), roofFace(f0, r1, r0, y0, y1, y0, color));
    }
    return faces;
  }

  function visibleRoofPiece(part, face, other) {
    const boundaries = other.q.map((a, i) => {
      const b = other.q[(i + 1) % other.q.length];
      return ([x, z]) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    });
    boundaries.push(p => other.height(p) - face.height(p));
    // Nur der vom jeweils höheren Dach bedeckte Abschnitt fällt weg.
    const visible = [];
    let overlap = part;
    for (const side of boundaries) {
      const outside = clipRoof(overlap, p => -side(p));
      if (Math.abs(area(outside)) > .0001) visible.push(outside);
      overlap = clipRoof(overlap, side);
      if (Math.abs(area(overlap)) <= .0001) return visible;
    }
    return visible;
  }

  function drawRoof(faces, crossing = [], underside = false) {
    for (const face of faces) {
      let pieces = [face.q];
      for (const other of crossing) {
        pieces = pieces.flatMap(part => visibleRoofPiece(part, face, other));
      }
      for (const part of pieces) {
        for (const indices of triangulate(part)) {
          const [a, b, c] = indices.map(i => vertex(part[i], face.height(part[i])));
          tri(a, b, c, [0, 1, 0], face.color);
          if (underside) {
            const below = ([x, y, z]) => [x, y - .095, z];
            tri(below(a), below(b), below(c), [0, -1, 0], SOFFIT);
          }
        }
      }
    }
  }

  function hippedMansard(q, span, eave, rise, [breakPosition, breakHeight], roofColor) {
    const breakDepth = breakPosition * span;
    const breakRise = breakHeight * rise;
    const upperSlope = (rise - breakRise) / (span / 2 - breakDepth);
    const edgeDepths = q.map((a, i) => {
      const [nx, , nz] = outward(a, q[(i + 1) % q.length]);
      const length = Math.hypot(nx, nz);
      return ([x, z]) => ((a[0] - x) * nx + (a[1] - z) * nz) / length;
    });
    return edgeDepths.flatMap(depth => {
      // Jede Dachseite reicht bis zur Winkelhalbierenden mit der Nachbarseite.
      const side = edgeDepths.reduce((part, other) => other === depth
        ? part : clipRoof(part, p => other(p) - depth(p)), q);
      return [
        {q: clipRoof(side, p => breakDepth - depth(p)), height: p => eave + breakRise * depth(p) / breakDepth, color: ZINC},
        {q: clipRoof(side, p => depth(p) - breakDepth), height: p => eave + breakRise + upperSlope * (depth(p) - breakDepth), color: roofColor},
      ].filter(face => area(face.q) > 1e-5);
    });
  }

  function buildPolygon(house, base, eave, color, roofColor, plan) {
    const q = house.q;
    const section = house.shedRoof ? roofSection(q, true) :
      house.gable ?? gableSection(q, house.eavesOnStreet) ?? roofSection(q, house.eavesOnStreet);
    const {span, at, mark = t => t} = section;
    const mansard = house.style === 'mansarde';
    const datum = house.shedRoof ? eave - .35 : eave;
    const rise = (house.shedRoof ? 1 : house.rise) * roofPitchScale;
    if (mansard && house.mansardHip) {
      shellBlock(q, base, eave, color, plan);
      drawRoof(hippedMansard(q, span, eave, rise, house.mansardBreak, roofColor), [], !!plan);
      return;
    }
    const profile = house.shedRoof ? [[0, 0], [1, Math.min(.36 * span, 2.45)]] : roofProfile(mansard, house.mansardBreak);
    const faces = [];
    const regions = convex(q) ? [q] : triangulate(q).map(indices => ccw(indices.map(i => q[i])));
    for (let band = 1; band < profile.length; band++) {
      const [t0, a] = profile[band - 1], [t1, b] = profile[band];
      const start = mark(t0), end = mark(t1);
      const height = p => datum + rise * (a + (b - a) * (at(p) - start) / (end - start));
      const roof = mansard && (band === 1 || band === profile.length - 1) ? ZINC : roofColor;
      for (const region of regions) {
        const part = clipRoof(clipRoof(region, p => at(p) - start), p => end - at(p));
        if (area(part) > 1e-5) faces.push({q: part, height, color: roof});
      }
      // Die Dachfläche sitzt direkt auf den Parzellenwänden. Am First gibt es keine Innenwand.
      q.forEach((p, i) => {
        const r = q[(i + 1) % q.length], from = at(p), to = at(r), delta = to - from;
        if (Math.abs(delta) < 1e-7) {
          if (from >= start - 1e-7 && (from < end - 1e-7 || band === profile.length - 1)) {
            shellWall(plan, p, r, base, height(p), height(r), color);
          }
          return;
        }
        const begins = (start - from) / delta, ends = (end - from) / delta;
        const l = Math.max(0, Math.min(begins, ends)), h = Math.min(1, Math.max(begins, ends));
        if (h - l <= 1e-7) return;
        const left = lerp(p, r, l), right = lerp(p, r, h);
        shellWall(plan, left, right, base, height(left), height(right), color);
      });
    }
    const wings = house.wingFacade
      ? buildWingRoofs(house.cross, house.wingFacade, 0, eave - house.eave, base, color, roofColor, plan) : [];
    drawRoof(faces, wings, !!plan);
    drawRoof(wings, faces, !!plan);
  }

  function buildSteps(point, top, {steps, tread, landing, width, baseHeight}) {
    const half = width / 2;
    const start = baseHeight ?? ground(...point(0, 0));
    const base = start - .35;
    const rise = (top - start) / steps;
    for (let i = 0; i < steps; i++) {
      const left = i * tread;
      const last = i === steps - 1;
      const right = (i + 1) * tread + (last ? landing : 0);
      const bottom = start + i * rise, y = bottom + rise;
      const a = point(left, -half), b = point(left, half);
      const c = point(right, half), d = point(right, -half);
      const step = ccw([a, b, c, d]);
      const frontStrip = left + Math.min(.045, tread / 4);
      const edgeA = point(frontStrip, -half), edgeB = point(frontStrip, half);
      horizontal([a, b, edgeB, edgeA], y, [0, 1, 0], NOSING);
      horizontal([edgeA, edgeB, c, d], y, [0, 1, 0], TREAD);
      for (let j = 0; j < step.length; j++) {
        const p = step[j], q = step[(j + 1) % step.length];
        const front = (p === a && q === b) || (p === b && q === a);
        const back = (p === c && q === d) || (p === d && q === c);
        if (back && !last) continue;
        const low = front && i > 0 ? bottom : base;
        const normal = outward(p, q);
        const stoneTop = front ? y - Math.min(.038, rise / 3) : y;
        wall(p, q, low, low, stoneTop, stoneTop, normal, STONE);
        if (front) wall(p, q, stoneTop, stoneTop, y, y, normal, NOSING);
      }
    }
  }

  function addTerraceStair(stair) {
    const {foot, u, n, low, high} = stair;
    const point = (t, depth) => add(add(foot, u, t), n, depth);
    buildSteps(point, high + .035, {...stair, baseHeight: low});
  }

  function buildRowStair(house, groundLevel) {
    const {u, n} = house.edge;
    const [a, b] = rowPlan(house, house.front);
    if (house.stair === 'entry') {
      const center = lerp(a, b, .36);
      const point = (run, across) => add(add(center, u, across), n, run - 1.63);
      buildSteps(point, ground(...center) + .79, {steps: 4, tread: .29, landing: .5, width: 1.43});
      return;
    }
    const point = (run, across) => add(add(a, u, .32 + run), n, across - .41);
    buildSteps(point, groundLevel + 2.42, {steps: 12, tread: .27, landing: .95, width: .88});
  }

  function buildBay(a, b, groundLevel, shape) {
    const {left, right, depth, bottom, top} = shape;
    const normal = outward(a, b);
    const span = Math.hypot(normal[0], normal[2]);
    const out = [normal[0] / span, normal[2] / span];
    const point = (t, projection) => add(lerp(a, b, t), out, projection);
    const q = [point(left, -.035), point(left + .045, depth), point(right - .045, depth), point(right, -.035)];
    const low = groundLevel + bottom, y = groundLevel + top;
    const heights = [y + .32, y, y, y + .32];
    horizontal(q, low, [0, -1, 0], SOFFIT);
    q.forEach((start, i) => {
      const next = (i + 1) % q.length, end = q[next];
      wall(start, end, low, low, heights[i], heights[next], outward(start, end), BAY);
    });
    drawRoof([
      roofFace(q[0], q[1], q[2], heights[0], heights[1], heights[2], ZINC),
      roofFace(q[0], q[2], q[3], heights[0], heights[2], heights[3], ZINC),
    ]);
  }

  function buildArchway([a, b, c, d], groundLevel, base, color, halfSpan) {
    const crown = groundLevel + 3.65;
    const spring = groundLevel + 2.13;
    const plan = (left, right) => [lerp(a, b, left), lerp(a, b, right), lerp(d, c, right), lerp(d, c, left)];
    blockWalls(plan(0, .5 - halfSpan), base, crown, color);
    blockWalls(plan(.5 + halfSpan, 1), base, crown, color);
    // Der Bogen läuft durch das Haus. Die Laibung besteht aus wenigen ebenen Flächen.
    const steps = 10;
    const profile = Array.from({length: steps + 1}, (_, i) => {
      const angle = Math.PI * i / steps;
      return [.5 - halfSpan * Math.cos(angle), spring + (crown - spring) * Math.sin(angle)];
    });
    for (let i = 1; i <= steps; i++) {
      const [t0, h0] = profile[i - 1], [t1, h1] = profile[i];
      const [a0, b0, c0, d0] = plan(t0, t1);
      wall(a0, b0, h0, h1, crown, crown, outward(a, b), color);
      wall(c0, d0, h1, h0, crown, crown, outward(c, d), color);
      tri(vertex(a0, h0), vertex(b0, h1), vertex(c0, h1), [0, -1, 0], SOFFIT);
      tri(vertex(a0, h0), vertex(c0, h1), vertex(d0, h0), [0, -1, 0], SOFFIT);
    }
    return crown;
  }

  function buildGallery(a, b, groundLevel, {deckHeight = 3.1, hoarding = false, woodwork = false} = {}) {
    const normal = outward(a, b);
    const length = Math.hypot(normal[0], normal[2]);
    const out = [normal[0] / length, normal[2] / length];
    const point = (t, depth) => add(lerp(a, b, t), out, depth);
    const strip = (left, right, inner, outer) => [
      point(left, inner), point(left, outer), point(right, outer), point(right, inner),
    ];
    const deck = groundLevel + deckHeight;
    const eave = deck + 2.45;
    const left = .17, right = .85;
    const platform = strip(left, right, -.035, 1.07);
    blockWalls(platform, deck - .28, deck, TIMBER);
    horizontal(platform, deck - .28, [0, -1, 0], TIMBER);
    horizontal(platform, deck, [0, 1, 0], TIMBER);
    const parapet = strip(left, right, .9, 1.07);
    if (woodwork) {
      const frame = facadeFrame([a, b]);
      balustrade(frame, left, right, .99, deck, OAK);
      corbels(frame, [.23, .5, .78], .92, deck - .28);
    } else {
      blockWalls(parapet, deck, deck + .72, TIMBER);
      horizontal(parapet, deck + .72, [0, 1, 0], TIMBER);
    }
    for (const t of [left + .015, (left + right) / 2, right - .015]) {
      blockWalls(strip(t - .016, t + .016, .88, 1.07), deck, eave, TIMBER);
    }
    if (hoarding) {
      for (let i = 0; i < 6; i++) {
        const start = left + (right - left) * i / 6;
        const end = left + (right - left) * (i + .76) / 6;
        blockWalls(strip(start, end, 1.01, 1.08), deck + .67, eave - .18, TIMBER);
      }
      blockWalls(strip(left, right, 1.01, 1.08), eave - .24, eave, TIMBER);
    }
    const roof = strip(left - .024, right + .024, -.04, 1.17);
    const [r0, r1, r2, r3] = roof;
    const high = eave + .49 + .445 * (roofPitchScale - 1), low = eave + .045;
    const thickness = .17;
    const heights = [high, low, low, high];
    roof.forEach((a, i) => {
      const next = (i + 1) % roof.length, b = roof[next];
      wall(a, b, heights[i] - thickness, heights[next] - thickness, heights[i], heights[next], outward(a, b), TIMBER);
    });
    drawRoof([
      roofFace(r0, r1, r2, high, low, low, ZINC),
      roofFace(r0, r2, r3, high, low, high, ZINC),
    ]);
    // Eine dunkle Unterseite macht den Dachkörper auch aus dem Hof lesbar.
    tri(vertex(r0, high - thickness), vertex(r1, low - thickness), vertex(r2, low - thickness), [0, -1, 0], TIMBER);
    tri(vertex(r0, high - thickness), vertex(r2, low - thickness), vertex(r3, high - thickness), [0, -1, 0], TIMBER);
  }

  function buildRow(house, groundLevel, base, color, roofColor, plan) {
    const [a, b, c, d] = rowPlan(house, house.front);
    if (house.stair) buildRowStair(house, groundLevel);
    if (house.bay) buildBay(a, b, groundLevel, house.bay);
    if (house.gallery) buildGallery(c, d, groundLevel);
    let q = [a, b, c, d];
    let bottom = house.gate ? buildArchway(q, groundLevel, base, color, house.gateHalfSpan ?? .38) : base;
    let front = house.front;
    for (const [height, projection] of house.ledges ?? []) {
      const level = groundLevel + height;
      const next = rowPlan(house, projection);
      blockWalls(q, bottom, level, color);
      horizontal([q[0], q[1], next[1], next[0]], level, [0, -1, 0], SOFFIT);
      q = next;
      bottom = level;
      front = projection;
    }
    if (house.gate && house.gateRoof) {
      const top = groundLevel + house.eave;
      blockWalls(q, bottom, top, color);
      finishTower(q, lerp(lerp(q[0], q[1], .5), lerp(q[3], q[2], .5), .5),
        top, top + house.rise * roofPitchScale, house.gateRoof);
      for (const link of house.links ?? []) {
        const elevations = link.q.map(p => ground(...p));
        const cap = Math.max(...elevations) + link.height;
        blockWalls(link.q, Math.min(...elevations) - .32, cap, color);
        horizontal(link.q, cap, [0, 1, 0], STONE);
      }
      return;
    }
    const cross = house.cross;
    const main = cross || house.eavesOnStreet ? [q[1], q[2], q[3], q[0]] : q;
    const mainRoof = gabledBlock(main, bottom, groundLevel + house.eave, house.rise * roofPitchScale, color, roofColor, false, plan);
    if (!cross) {
      drawRoof(mainRoof, [], !!plan);
      return;
    }
    const [start, end] = house.q;
    const wingRoofs = buildWingRoofs(cross, {a: start, b: end, n: house.edge.n}, front, groundLevel, base, color, roofColor, plan);
    drawRoof(mainRoof, wingRoofs, !!plan);
    drawRoof(wingRoofs, mainRoof, !!plan);
  }

  function buildWingRoofs(cross, {a, b, n}, front, groundLevel, base, color, roofColor, plan) {
    const point = (t, depth) => add(lerp(a, b, t), n, depth);
    const wings = Array.isArray(cross) ? cross : [cross];
    return wings.flatMap(definition => {
      const {left, right, front: projection, back, bottom, eave, rise} = definition;
      const a1 = point(left, -projection), b1 = point(right, -projection);
      const wing = [a1, b1, point(right, back), point(left, back)];
      const footing = Array.isArray(cross) ? Math.min(base, ground(...a1) - .32, ground(...b1) - .32) : base;
      const wingBase = bottom === undefined ? footing : groundLevel + bottom;
      if (wingBase > base && projection > front) {
        horizontal([a1, b1, point(right, -front), point(left, -front)], wingBase, [0, -1, 0], SOFFIT);
        if (Array.isArray(cross)) {
          const support = (t, distance) => point(left + t * (right - left), -front - distance);
          corbels(support, [.21, .79], projection - front, wingBase);
        }
      }
      const levels = plan?.wingFloors.get(definition);
      const top = groundLevel + eave, roofRise = rise * roofPitchScale;
      if (!levels) return gabledBlock(wing, wingBase, top, roofRise, color, roofColor);

      const exterior = [a1, b1, point(right, -front), point(left, -front)];
      const frontageLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const layout = wingFloorGeometry(exterior,plan.inner,projection-front,left,right,frontageLength);
      if (!layout) return gabledBlock(wing,wingBase,top,roofRise,color,roofColor);
      const {deck,connector} = layout;
      const shell = {q: exterior, inner: deck, openings: [levels.flatMap(level => level.windows), [], [], []]};
      if(winter) for(const opening of shell.openings[0]) glazedWindow(a1,b1,deck[0],deck[1],opening);
      const center = lerp(a1, b1, .5);
      shellWall(shell, a1, center, wingBase, top, top + roofRise, color);
      shellWall(shell, center, b1, wingBase, top + roofRise, top, color);
      shellWall(shell, b1, exterior[2], wingBase, top, top, color);
      shellWall(shell, exterior[3], a1, wingBase, top, top, color);
      for (const {level} of levels) {
        slab(deck,level-.19,level,FLOOR);
        slab(connector,level-.19,level,FLOOR);
      }
      return gabledBlock(wing, wingBase, top, roofRise, color, roofColor, false, undefined, true);
    });
  }

  function drawHelm(q, center, top, peak) {
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length];
      tri(vertex(a, top), vertex(b, top), vertex(center, peak), outward(a, b), HELM);
    });
  }

  function finishTower(q, center, top, peak, shape) {
    if (shape === 'zinnen') {
      horizontal(q, top, [0, 1, 0], STONE);
      for (let i = 0; i < q.length; i++) {
        const a = q[i], b = q[(i + 1) % q.length];
        for (const [start, end] of [[.03, .20], [.41, .59], [.80, .97]]) {
          const p = lerp(a, b, start), r = lerp(a, b, end);
          const tooth = [p, r, lerp(center, r, .83), lerp(center, p, .83)];
          blockWalls(tooth, top, top + 1.04, TOWER);
          horizontal(tooth, top + 1.04, [0, 1, 0], TOWER);
        }
      }
      return;
    }
    if (shape === 'zwiebel') {
      const rings = [[1.10, .26], [.82, .57], [.43, .78], [.17, .91]];
      let lower = q, bottom = top;
      for (const [radius, height] of rings) {
        const upper = q.map(p => lerp(center, p, radius));
        const level = top + (peak - top) * height;
        for (let i = 0; i < q.length; i++) {
          const j = (i + 1) % q.length, normal = outward(lower[i], lower[j]);
          tri(vertex(lower[i], bottom), vertex(lower[j], bottom), vertex(upper[j], level), normal, HELM);
          tri(vertex(lower[i], bottom), vertex(upper[j], level), vertex(upper[i], level), normal, HELM);
        }
        lower = upper;
        bottom = level;
      }
      drawHelm(lower, center, bottom, peak);
      return;
    }
    drawHelm(q, center, top, peak);
  }

  function facadeFrame([a, b]) {
    const [x, , z] = outward(a, b), length = Math.hypot(x, z);
    return (t, depth) => add(lerp(a, b, t), [x / length, z / length], depth);
  }

  function facadeStrip(point, left, right, inner, outer) {
    return [point(left, outer), point(right, outer), point(right, inner), point(left, inner)];
  }

  function slab(q, base, top, color) {
    blockWalls(q, base, top, color);
    horizontal(q, base, [0, -1, 0], color);
    horizontal(q, top, [0, 1, 0], color);
  }

  function glazedWindow(a, b, insideA, insideB, {left,right,bottom,top}) {
    const from=lerp(lerp(a,b,left),lerp(insideA,insideB,left),.51);
    const to=lerp(lerp(a,b,right),lerp(insideA,insideB,right),.51);
    const width=Math.hypot(to[0]-from[0],to[1]-from[1]);
    const face=facadeFrame([from,to]), border=Math.min(.038/width,.10);
    const frame=OAK;
    const bar=(l,r,y0,y1)=>slab(facadeStrip(face,l,r,-.042,.032),y0,y1,frame);
    bar(0,border,bottom,top);
    bar(1-border,1,bottom,top);
    bar(border,1-border,bottom,bottom+.045);
    bar(border,1-border,top-.045,top);
    const sections=width>.73 ? [[border,.5-border/2],[.5+border/2,1-border]] : [[border,1-border]];
    if(sections.length===2) bar(.5-border/2,.5+border/2,bottom+.045,top-.045);
    for(const [l,r] of sections){
      const p=face(l,0), q=face(r,0);
      const c0=vertex(p,bottom+.042), c1=vertex(q,bottom+.042);
      const c2=vertex(q,top-.042), c3=vertex(p,top-.042);
      glassPositions.push(...c0,...c1,...c2,...c0,...c2,...c3);
    }
  }

  function inclinedPrism(points, y, height, color) {
    points.forEach((a,i) => {
      const j = (i+1)%4, b=points[j];
      wall(a,b,y[i],y[j],y[i]+height,y[j]+height,outward(a,b),color);
    });
    for (const [offset,direction] of [[0,-1],[height,1]]) {
      const [a,b,c,d]=points.map((p,i)=>vertex(p,y[i]+offset));
      tri(a,b,c,[0,direction,0],color);
      tri(a,c,d,[0,direction,0],color);
    }
  }

  function balustrade(frame, left, right, depth, deck, material) {
    for (const y of [.09, .73]) {
      slab(facadeStrip(frame, left, right, depth - .075, depth + .075), deck + y, deck + y + .095, material);
    }
    const width = Math.hypot(...frame(right, 0).map((v, i) => v - frame(left, 0)[i]));
    const posts = Math.max(3, Math.round(width / .23));
    for (let i = 0; i < posts; i++) {
      const t = left + (right - left) * ((i + .5) / posts);
      const half = Math.min(.024, .037 / width) * (right - left);
      blockWalls(facadeStrip(frame, t - half, t + half, depth - .037, depth + .037), deck + .1, deck + .74, material);
    }
  }

  function buildPartition({a, b, openings}, level, ceiling) {
    const point = facadeFrame([a, b]);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const board = .060;
    const panel = (left, right, low, top, material, inside = -board, outside = board) => {
      if (right - left > 1e-6 && top - low > 1e-6) slab(facadeStrip(point, left, right, inside, outside), low, top, material);
    };
    const plaster = PLASTER[4];
    const lintel = Math.min(level + 2.08, ceiling - .055);
    const trim = .075 / length;
    let cursor = 0;
    for (const [i,{left,right}] of openings.entries()) {
      panel(cursor, left, level, ceiling, plaster);
      panel(cursor, left, level + .003, level + .105, TIMBER, -.077, .077);
      panel(left, right, lintel, ceiling, plaster);
      panel(left - trim, right + trim, lintel, lintel + .053, OAK, -.093, .093);
      panel(left - trim, left, level, lintel, OAK, -.092, .092);
      panel(right, right + trim, level, lintel, OAK, -.092, .092);
      panel(left, right, level, level + .018, TIMBER);
      const leafWidth=right-left-.064/length;
      const before=left-cursor, after=(openings[i+1]?.left??1)-right;
      // Wo neben dem Rahmen Platz ist, liegt der geöffnete Flügel an der Wand.
      const facesLeft=before>=after;
      if(Math.max(before,after)>leafWidth+trim*1.55){
        const hinge=facesLeft?left-.014/length:right+.014/length;
        const tip=hinge+(facesLeft?-leafWidth:leafWidth);
        const start=Math.min(hinge,tip),end=Math.max(hinge,tip);
        for(let j=0;j<5;j++){
          const a=start+(end-start)*j/5,b=start+(end-start)*(j+1)/5;
          panel(a,b-.005/length,level+.05,lintel-.035,j%2?OAK:TIMBER,.062,.090);
        }
        for(const y of [level+.37,lintel-.38]){
          panel(start,end,y,y+.072,OAK,.088,.107);
          const iron=.12/length;
          panel(facesLeft ? hinge-iron : hinge,facesLeft ? hinge : hinge+iron,y+.018,y+.047,HELM,.099,.113);
        }
        const handle=tip+(hinge-tip)*.13;
        panel(handle-.027/length,handle+.027/length,level+.99,level+1.073,HELM,.087,.118);
      }
      cursor = right;
    }
    panel(cursor, 1, level, ceiling, plaster);
    panel(cursor, 1, level + .003, level + .105, TIMBER, -.077, .077);
  }

  function buildStoreys({inner, floors, rise, stair, storeys}, house) {
    const {at, cutStart, run, width, steps, tread, riser} = stair;
    const rect = (l, r, a, b) => [at(l, a), at(l, b), at(r, b), at(r, a)];
    const sloped = (l,r,a,b,low,high,height,color) =>
      inclinedPrism(rect(l,r,a,b),[low,low,high,high],height,color);

    for (const [i, level] of floors.entries()) {
      const underside = level - (i === 0 && house.gate ? .07 : .19);
      const hole = i ? stair.opening : undefined;
      horizontal(inner, underside, [0, -1, 0], SOFFIT, hole);
      horizontal(inner, level, [0, 1, 0], FLOOR, hole);
      for (const wall of storeys[i].walls) buildPartition(wall, level, level + rise - .19);
      if (hole) {
        blockWalls(hole.slice().reverse(), underside, level, TIMBER);
        for (const [l, r, a, b] of [
          [cutStart, run, -.052, .008],
          [cutStart, run, width - .008, width + .052],
          ...(i === floors.length - 1 ? [[cutStart - .056, cutStart + .008, -.045, width + .045]] : []),
        ]) {
          slab(rect(l, r, a, b), level + .86, level + .93, OAK);
          const posts = Math.max(2, Math.ceil(Math.max(r - l, b - a) / .48));
          for (let j = 0; j <= posts; j++) {
            const u = l + .023 + (r - l - .046) * j / posts;
            const v = a + .023 + (b - a - .046) * j / posts;
            blockWalls(rect(u - .022, u + .022, v - .022, v + .022), level, level + .88, TIMBER);
          }
        }
      }
      if (i === floors.length - 1) continue;
      for (let step = 1; step < steps; step++) {
        const a = (step - 1) * tread, b = step * tread, top = level + step * riser;
        slab(rect(a, b, .007, width - .007), top - riser, top, FLOOR);
        slab(rect(a - .022, a + .032, .003, width - .003), top - .033, top + .006, TIMBER);
      }
      for (const offset of [.034, width - .115]) {
        sloped(0, run, offset, offset + .078, level - .14, level + rise - riser - .14, .16, OAK);
      }
      const rail = width - .024;
      const railLength = run - .065;
      sloped(.045, railLength, rail, rail + .052, level + riser + .79,
        level + rise - riser + .80, .060, OAK);
      for (let step = 1; step < steps; step += 2) {
        const u = (step - .50) * tread, surface = level + step * riser;
        blockWalls(rect(u - .025, u + .025, rail + .002, rail + .047), surface - .010, surface + .82, TIMBER);
      }
    }
  }

  function buildGateEntry(frame, {left,right,accessStair}, top) {
    const {footY,distance,steps,tread,landing}=accessStair;
    const rise=(top-footY)/steps;
    const strip=(l,r,from,to)=>facadeStrip(frame,l,r,from,to);
    slab(strip(left,right,-.25,landing),top-.19,top,SOFFIT);
    for(let i=1;i<steps;i++){
      const end=distance-(i-1)*tread, y=footY+i*rise;
      slab(strip(left,right,end-tread,end),y-.082,y, TIMBER);
      slab(strip(left,right,end-.047,end+.013),y-.029,y+.005,FLOOR);
    }
    const beam=(a,b,from,to,y0,y1,h,color)=>
      inclinedPrism(strip(a,b,from,to),[y1,y1,y0,y0],h,color);
    for(const t of [.08,.84]){
      const a=left+(right-left)*t,b=a+(right-left)*.085;
      beam(a,b,landing-.05,distance,top-.21,footY-.05,.20,OAK);
      beam(a,b,landing,distance-.16,top+.93,footY+rise+.92,.064,OAK);
      slab(strip(a,b,.045,landing),top+.93,top+.994,OAK);
      for(let i=1;i<steps;i+=3){
        const depth=distance-(i-.54)*tread,y=footY+i*rise;
        slab(strip(a,b,depth-.035,depth+.035),y-.023,y+.94,TIMBER);
      }
      for(const dep of [.11,.83]) slab(strip(a,b,dep-.038,dep+.038),top-.09,top+.96,TIMBER);
      for(const fraction of [.26,.61]){
        const dep=landing+(distance-landing)*fraction, railY=top-(top-footY)*fraction;
        const footing=Math.min(ground(...frame((a+b)/2,dep))-.13,railY-.19);
        slab(strip(a-.014,b+.016,dep-.09,dep+.09),footing,railY-.12,OAK);
      }
    }
    counts.stair++;
  }

  function buildInterior(plan, house) {
    const {q, floors, door} = plan;
    if(winter) plan.openings.forEach((holes,side)=>{
      const next=(side+1)%q.length;
      for(const opening of holes) if(opening!==door&&!opening.intoWing) {
        glazedWindow(q[side],q[next],plan.inner[side],plan.inner[next],opening);
      }
    });
    buildStoreys(plan, house);
    if (door) {
      const side = [q[door.side], q[(door.side + 1) % q.length]];
      const frame = facadeFrame(side);
      const level = floors[0];
      const span = Math.hypot(side[1][0]-side[0][0],side[1][1]-side[0][1]);
      const trim = .075/span, material = door.accessStair ? TIMBER : SANDSTONE;
      for(const [left,right] of [[door.left-trim,door.left],[door.right,door.right+trim]]){
        slab(facadeStrip(frame,left,right,-.012,.049),level,door.top+.063,material);
      }
      slab(facadeStrip(frame,door.left,door.right,-.012,.065),door.top,door.top+.063,material);
      if (door.accessStair) {
        buildGateEntry(frame,door,level);
        return;
      }
      const {steps,landing,tread,rise}=door.entry;
      slab(facadeStrip(frame,door.left,door.right,-.026,landing),level-.14,level,STONE);
      if (steps) counts.stair++;
      for (let i = 0; i < steps; i++) {
        const start=landing+i*tread,top=level-(i+1)*rise;
        const step=facadeStrip(frame,door.left,door.right,start,start+tread);
        const base=Math.min(...step.map(p=>ground(...p)),top-.13)-.012;
        slab(step,base,top,STONE);
        slab(facadeStrip(frame,door.left,door.right,start+tread-.04,start+tread),top-.032,top+.004,TREAD);
      }
    }
  }

  function buildHouseBands(plan, house, index) {
    const {q, openings, floors, rise} = plan;
    const timber = [1, 38, 41, 42].includes(house.cell) ? index % 3 !== 0 : index % 5 === 1;
    q.forEach((a, side) => {
      const b = q[(side + 1) % q.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 3.5 || !openings[side].some(hole => hole !== plan.door && !hole.intoWing)) return;
      const frame = facadeFrame([a, b]);
      for (const level of floors.slice(1, timber ? floors.length : 2)) {
        slab(facadeStrip(frame, .022, .978, -.012, timber ? .066 : .073), level - .12, level - .018,
          timber ? OAK : SANDSTONE);
        if (!timber) continue;
        const holes = openings[side].filter(hole => hole.bottom < level + rise && hole.top > level);
        for (const t of [.045, .30, .51, .72, .955]) {
          const half = .057 / length;
          if (holes.some(hole => t + half + .012 > hole.left && t - half - .012 < hole.right)) continue;
          blockWalls(facadeStrip(frame, t - half, t + half, -.007, .052), level - .019, level + rise - .12, OAK);
        }
      }
    });
  }

  function corbels(point, positions, depth, top) {
    for (const t of positions) {
      for (let step = 0; step < 3; step++) {
        const q = facadeStrip(point, t - .043, t + .043, -.035, depth * (.36 + .2 * step));
        slab(q, top - (.78 - .26 * step), top - (.52 - .26 * step), STONE);
      }
    }
  }

  function curvedRib(q, spring, rise, thickness, color) {
    const [a, b, c, d] = q;
    let last;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, p = lerp(a, b, t), r = lerp(d, c, t);
      const y = spring + rise * Math.sin(Math.PI * t);
      if (last) {
        const [u, v, low] = last;
        wall(u, p, low, y, low + thickness, y + thickness, outward(a, b), color);
        wall(r, v, y, low, y + thickness, low + thickness, outward(c, d), color);
        for (const [offset, normal] of [[0, [0, -1, 0]], [thickness, [0, 1, 0]]]) {
          tri(vertex(u, low + offset), vertex(p, y + offset), vertex(r, y + offset), normal, color);
          tri(vertex(u, low + offset), vertex(r, y + offset), vertex(v, low + offset), normal, color);
        }
      }
      last = [p, r, y];
    }
  }

  const surfaceLevel = q => Math.max(...q.map(p => ground(...p)));

  function buildAltan({side, depth = 1.4, height = 3.05}) {
    const balcony = facadeFrame(side);
    const deck = surfaceLevel(side) + height;
    slab(facadeStrip(balcony, 0, 1, -.08, depth), deck - .26, deck, TOWER);
    for (const t of [.07, .93]) {
      const foot = facadeStrip(balcony, t - .052, t + .052, depth - .36, depth - .03);
      const base = ground(...balcony(t, depth - .20));
      blockWalls(foot, base - .25, deck, TOWER);
      slab(facadeStrip(balcony, t - .067, t + .067, depth - .41, depth), base - .07, base + .22, STONE);
      slab(facadeStrip(balcony, t - .068, t + .068, depth - .40, depth + .015), deck - .48, deck - .27, SANDSTONE);
      slab(facadeStrip(balcony, t - .042, t + .042, 0, depth), deck, deck + .82, TOWER);
    }
    balustrade(balcony, 0, 1, depth - .09, deck, SANDSTONE);
  }

  function buildOverhang({side, height = 4.15, depth = .95, timber = false}) {
    const bay = facadeFrame(side);
    const bayBase = surfaceLevel(side) + height;
    const projection = facadeStrip(bay, 0, 1, -.06, depth);
    slab(projection, bayBase, bayBase + 2.3, TOWER);
    corbels(bay, [.12, .38, .62, .88], depth, bayBase);
    if (timber) {
      for (const t of [.10, .34, .66, .90]) {
        slab(facadeStrip(bay, t - .017, t + .017, depth - .01, depth + .045), bayBase, bayBase + 2.29, TIMBER);
      }
      slab(facadeStrip(bay, 0, 1, depth - .01, depth + .04), bayBase + .78, bayBase + .92, TIMBER);
    }
    slab(facadeStrip(bay, -.025, 1.025, -.02, depth + .08), bayBase + 2.3, bayBase + 2.48, ZINC);
  }

  function buildArcade({side, bays, depth = 1.62}) {
    const arcadeFrame = facadeFrame(side);
    const arcadeLevel = surfaceLevel(side);
    for (let i = 0; i < bays; i++) {
      const arch = facadeStrip(arcadeFrame, i / bays, (i + 1) / bays, depth - .42, depth);
      const base = Math.min(...arch.map(p => ground(...p))) - .32;
      buildArchway(arch, arcadeLevel - .36, base, TOWER, .39);
      curvedRib(facadeStrip(arcadeFrame, (i + .11) / bays, (i + .89) / bays, depth - .021, depth + .10),
        arcadeLevel + 1.77, 1.52, .16, SANDSTONE);
    }
    slab(facadeStrip(arcadeFrame, 0, 1, -.06, depth + .09), arcadeLevel + 3.29, arcadeLevel + 3.53, STONE);
  }

  function buildBridge({q, height = 4.45}) {
    const bridgeLevel = surfaceLevel(q) + height;
    slab(q, bridgeLevel - .33, bridgeLevel, TIMBER);
    const [a, b, c, d] = q;
    drawRoof(gabledBlock([b, c, d, a], bridgeLevel, bridgeLevel + 2.24, .95, TOWER, ZINC));
    for (const facade of [[a, b], [c, d]]) {
      const frame = facadeFrame(facade);
      for (const t of [.17, .50, .83]) {
        blockWalls(facadeStrip(frame, t - .045, t + .045, -.025, .07), bridgeLevel, bridgeLevel + 2.22, TIMBER);
      }
      slab(facadeStrip(frame, 0, 1, -.025, .08), bridgeLevel + .91, bridgeLevel + 1.08, TIMBER);
    }
  }

  function buildRidgeTurret({house, radius, offset = .5, scale = 1}) {
    const q=house.edge ? rowPlan(house,house.front) : house.q;
    const samples=q.flatMap((p,i)=>[p,lerp(p,q[(i+1)%q.length],.5)]);
    const ridgeFoot=surfaceLevel(samples)+house.eave+house.rise*roofPitchScale-.72;
    let ridgeCenter=lerp(lerp(q[0],q[3],.5),lerp(q[1],q[2],.5),offset);
    if(winter && !house.edge) {
      const section=house.gable??gableSection(q,house.eavesOnStreet)??roofSection(q,house.eavesOnStreet);
      const middle=section.mark?.(.5)??.5;
      const intersections=q.flatMap((a,i)=>{
        const b=q[(i+1)%q.length], left=section.at(a)-middle, right=section.at(b)-middle;
        return left*right<0 ? [lerp(a,b,left/(left-right))] : Math.abs(left)<1e-6 ? [a] : [];
      });
      if(intersections.length>=2)ridgeCenter=lerp(intersections[0],intersections.at(-1),offset);
    }
    const lantern = octagon(ridgeCenter, radius);
    slab(lantern, ridgeFoot, ridgeFoot + 2.35 * scale, TIMBER);
    finishTower(lantern, ridgeCenter, ridgeFoot + 2.35 * scale, ridgeFoot + 3.85 * scale);
  }

  function buildWatchTurret(center, foot, radius, scale = 1) {
    const turret = octagon(center, radius), corbel = octagon(center, radius * .51);
    for (let i = 0; i < turret.length; i++) {
      const j = (i + 1) % turret.length, normal = outward(turret[i], turret[j]);
      tri(vertex(corbel[i], foot), vertex(corbel[j], foot), vertex(turret[j], foot + .65 * scale), normal, TOWER);
      tri(vertex(corbel[i], foot), vertex(turret[j], foot + .65 * scale), vertex(turret[i], foot + .65 * scale), normal, TOWER);
    }
    slab(turret, foot + .65 * scale, foot + 2.9 * scale, TOWER);
    finishTower(turret, center, foot + 2.9 * scale, foot + 4.42 * scale);
  }

  function buildFrieze(side, spring, bays) {
    const face = facadeFrame(side), step = .8 / bays;
    for (let i = 0; i < bays; i++) {
      const left = .105 + step * i, right = left + step * .845;
      curvedRib(facadeStrip(face, left, right, -.015, .16), spring, .36, .14, TOWER);
      for (const t of [left, right]) {
        slab(facadeStrip(face, t - .009, t + .009, -.015, .16), spring - .24, spring + .035, TOWER);
      }
    }
  }

  function buildOriel({side, along, level, width, depth}) {
    const face=facadeFrame(side), span=Math.hypot(side[1][0]-side[0][0],side[1][1]-side[0][1]);
    const half=Math.min(width/(2*span),along-.04,.96-along);
    const bottom=surfaceLevel(side)+level;
    const top=bottom+1.76;
    const at=(t,d)=>face(along+t*half,d);
    const [a,b,c,d]=[at(-1,-.11),at(1,-.11),at(.82,depth),at(-.82,depth)];
    const q=ccw([a,b,c,d]);
    slab(q,bottom-.15,bottom+.09,TOWER);
    const opening={left:.12,right:.88,bottom:bottom+.74,top:top-.13};
    const outer=[d,c,b,a], inner=inset(outer,outer.map(()=>.08));
    shellBlock(outer,bottom+.09,top,BAY,{q:outer,inner,openings:[[opening],[],[],[]]});
    glazedWindow(d,c,inner[0],inner[1],opening);
    corbels((t,d)=>at(t*2-1,d),[.20,.80],depth,bottom-.11);
    const low=top+.06, high=top+.42;
    drawRoof([roofFace(a,b,c,high,high,low,ZINC),roofFace(a,c,d,high,low,low,ZINC)]);
    for(const x of [-.74,.74]) {
      const r=.032/(span*half);
      slab(facadeStrip(at,x-r,x+r,depth-.025,depth+.025),bottom+.28,top-.08,OAK);
    }
    slab(facadeStrip(at,-.79,.79,depth-.025,depth+.07),bottom+.66,bottom+.74,TOWER);
  }

  function addQuarterDetails({altane=[], galleries=[], overhangs=[], arcades=[], bridges=[], braces=[],
    ridgeTurrets=[], watches=[], friezes=[], oriels=[], streetGate, churchGate}) {
    for (const {side: [a, b], floor} of galleries) buildGallery(a, b, surfaceLevel([a, b]), {deckHeight: floor, woodwork: true});
    altane.forEach(buildAltan);
    overhangs.forEach(buildOverhang);
    arcades.forEach(buildArcade);
    bridges.forEach(buildBridge);
    for (const {q, height = 3.85, rise = .84} of braces) curvedRib(q, surfaceLevel(q) + height, rise, .49, TOWER);
    ridgeTurrets.forEach(buildRidgeTurret);
    for (const {side, along, height, radius, scale} of watches) {
      buildWatchTurret(facadeFrame(side)(along, .22), surfaceLevel(side) + height, radius, scale);
    }
    for (const {side, height, bays} of friezes) buildFrieze(side, surfaceLevel(side) + height, bays);
    oriels.forEach(buildOriel);

    if(!streetGate||!churchGate)return;
    const gateGround = gate => Math.max(...gate.q.flatMap((p, i) => [p, lerp(p, gate.q[(i + 1) % 4], .5)]).map(p => ground(...p)));
    const streetLevel = gateGround(streetGate);
    const gateFace = facadeFrame(streetGate.q.slice(0, 2));
    for (const t of [.058, .942]) {
      const bottom = ground(...gateFace(t, .51)) - .32;
      slab(facadeStrip(gateFace, t - .048, t + .048, -.06, .61), bottom, streetLevel + 2.35, TOWER);
      slab(facadeStrip(gateFace, t - .042, t + .042, -.05, .36), streetLevel + 2.35, streetLevel + 3.75, TOWER);
    }
    buildGallery(streetGate.q[0], streetGate.q[1], streetLevel, {deckHeight: 6.5, hoarding: true});
    corbels(gateFace, [.20, .42, .62, .82], 1.02, streetLevel + 6.21);
    const walkTop = streetLevel + streetGate.eave;
    for (let i = 0; i < 4; i++) {
      const frame = facadeFrame([streetGate.q[i], streetGate.q[(i + 1) % 4]]);
      slab(facadeStrip(frame, .025, .975, -.36, -.065), walkTop - .03, walkTop + .37, STONE);
    }
    buildWatchTurret(gateFace(.92, .26), streetLevel + 7.9, .76);

    const churchTop = gateGround(churchGate) + churchGate.eave;
    const gateCenter = lerp(lerp(churchGate.q[0], churchGate.q[1], .5), lerp(churchGate.q[3], churchGate.q[2], .5), .5);
    for (const corner of churchGate.q) {
      const center = lerp(gateCenter, corner, .94), base = churchTop - 1.15;
      const q = octagon(center, .27);
      slab(q, base, churchTop + .54, TOWER);
      drawHelm(q, center, churchTop + .54, churchTop + 1.55);
    }
    buildFrieze(churchGate.q.slice(0, 2), churchTop - 1.41, 5);
    buildGallery(churchGate.q[2], churchGate.q[3], gateGround(churchGate), {deckHeight: 6.91, hoarding: true});
    corbels(facadeFrame(churchGate.q.slice(2)), [.21, .43, .65, .81], 1.03, churchTop - 3.66);
    for (const gate of [streetGate, churchGate]) {
      const side = gate.q.slice(0, 2), frame = facadeFrame(side);
      const level = gateGround(gate);
      const left = .5 - gate.gateHalfSpan, right = .5 + gate.gateHalfSpan;
      curvedRib(facadeStrip(frame, left, right, -.035, .12), level + 2.13, 1.52, .19, SANDSTONE);
      for (const [a, b] of [[left - .035, left], [right, right + .035]]) {
        const local = Math.min(ground(...frame(a, .04)), ground(...frame(b, .04)));
        blockWalls(facadeStrip(frame, a, b, -.035, .12), local - .13, level + 2.17, SANDSTONE);
      }
    }
  }

  function buildBayTower(house, groundLevel) {
    const {radius, bottom, eave, rise} = house.bayTower;
    const {q, center} = bayTowerPlan(house);
    const foot = octagon(center, radius * .48);
    const low = groundLevel + bottom, shoulder = low + .65, top = groundLevel + eave;
    horizontal(foot, low, [0, -1, 0], SOFFIT);
    q.forEach((a, i) => {
      const j = (i + 1) % q.length, b = q[j], out = outward(a, b);
      tri(vertex(foot[i], low), vertex(foot[j], low), vertex(b, shoulder), out, BAY);
      tri(vertex(foot[i], low), vertex(b, shoulder), vertex(a, shoulder), out, BAY);
    });
    blockWalls(q, shoulder, top, BAY);
    drawHelm(q, center, top, top + rise * roofPitchScale);
  }

  function buildTower(house, base, eave) {
    const {roundTower} = house;
    const {q, center, size} = cornerTowerPlan(house);
    const top = eave + (house.towerHeight ?? (roundTower ? 3.6 : 4.65));
    const peak = top + (house.towerRise ?? (house.towerSize ? size * 1.35 : roundTower ? 3.5 : 4.3)) * roofPitchScale;
    blockWalls(q, base, top, TOWER);
    finishTower(q, center, top, peak, house.towerCap);
  }

  function addHouse(house, i) {
    counts[house.kind]++;
    if (house.style) counts[house.style]++;
    for (const feature of ['cross', 'stair', 'bay', 'bayTower', 'gallery', 'steep']) {
      if (house[feature]) counts[feature]++;
    }
    const footprint = house.edge ? rowPlan(house, house.front) : house.q;
    const elevations = footprint.flatMap((p, j) => [p, lerp(p, footprint[(j + 1) % footprint.length], .5)])
      .map(([x, z]) => ground(x, z));
    const groundLevel = Math.max(...elevations), base = Math.min(...elevations) - .32;
    const color = winter ? PLASTER[plasterIndex(i)] : house.color ? C(house.color) : PLASTER[i % PLASTER.length];
    const roofColor = !winter && house.roofColor ? C(house.roofColor) : ROOFS[i % ROOFS.length];
    const plan = interiors?.get(house);
    if (plan) {
      buildInterior(plan, house);
      buildHouseBands(plan, house, i);
    }
    if (house.edge) {
      buildRow(house, groundLevel, base, color, roofColor, plan);
      return;
    }
    const eave = groundLevel + house.eave;
    if (!house.blockACorner) {
      buildPolygon(house, base, eave, color, roofColor, plan);
      if (house.A && house.style === 'turm') buildTower(house, base, eave);
      if (house.A && house.bayTower) buildBayTower(house, groundLevel);
      return;
    }
    const lQA = Math.hypot(house.A[0] - house.Q[0], house.A[1] - house.Q[1]);
    const lAP = Math.hypot(house.P[0] - house.A[0], house.P[1] - house.A[1]);
    const q = lQA >= lAP ? [house.A, house.P, house.Y, house.Q] : house.q;
    buildPolygon({...house, q}, base, eave, color, roofColor);
    if (house.style === 'turm') buildTower(house, base, eave);
    if (house.bay) buildBay(house.A, house.P, groundLevel, house.bay);
    if (house.bayTower) buildBayTower(house, groundLevel);
  }

  function mesh() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
    geo.computeVertexNormals();
    const result = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({vertexColors: true}));
    result.castShadow = result.receiveShadow = true;
    return result;
  }

  function glazing() {
    if(!glassPositions.length) return null;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(glassPositions,3));
    geometry.computeVertexNormals();
    const material=new THREE.MeshPhongMaterial({
      name:'quarterGlass', color:'#b0c5ce', specular:'#e3edf4', shininess:65,
      side:THREE.DoubleSide,transparent:true,opacity:.24,depthWrite:false,
    });
    return new THREE.Mesh(geometry,material);
  }

  function openingClearance() {
    const tile = value => Math.floor(value / 3);
    const cells = new Map();
    // Die bereits erzeugten Anbauten und Bögen bleiben echte Hindernisse bei der Fensterplanung.
    for (let i = 0; i < B.pos.length; i += 9) {
      const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = B.pos.slice(i, i + 9);
      const low = Math.min(y0, y1, y2), high = Math.max(y0, y1, y2);
      if (high - low < 1e-6) continue;
      const triangle = {low, high, points: [new THREE.Vector3(x0, y0, z0),
        new THREE.Vector3(x1, y1, z1), new THREE.Vector3(x2, y2, z2)]};
      for (let x = tile(Math.min(x0, x1, x2)); x <= tile(Math.max(x0, x1, x2)); x++) {
        for (let z = tile(Math.min(z0, z1, z2)); z <= tile(Math.max(z0, z1, z2)); z++) {
          const key = x + ',' + z;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(triangle);
        }
      }
    }
    const ray = new THREE.Ray(), hit = new THREE.Vector3();
    return ([x0, z0], [x1, z1], y) => {
      const distance = Math.hypot(x1 - x0, z1 - z0);
      ray.origin.set(x0, y, z0);
      ray.direction.set((x1 - x0) / distance, 0, (z1 - z0) / distance);
      for (let x = tile(Math.min(x0, x1)); x <= tile(Math.max(x0, x1)); x++) {
        for (let z = tile(Math.min(z0, z1)); z <= tile(Math.max(z0, z1)); z++) {
          for (const triangle of cells.get(x + ',' + z) ?? []) {
            if (y <= triangle.low || y >= triangle.high) continue;
            if (ray.intersectTriangle(...triangle.points, false, hit) && ray.origin.distanceTo(hit) < distance) return false;
          }
        }
      }
      return true;
    };
  }

  const triangleCount = () => B.pos.length / 9;
  return {addHouse, addQuarterDetails, addTerraceStair, counts, mesh, glazing, openingClearance, triangleCount};
}
