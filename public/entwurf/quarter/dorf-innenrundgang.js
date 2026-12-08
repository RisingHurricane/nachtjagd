'use strict';

import {add, lerp, wingFloorGeometry} from './dorf-baukoerper.js';
import {centerOf, containsPoint, distanceToEdge, length} from './dorf-raumplan.js';

export const WALK_RADIUS = .22;
const WALL_CLEARANCE = WALK_RADIUS + .06;
const STEP = .24;
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const ring = Array.from({length:8},(_,i) => [Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);

function solids({walls}) {
  return walls.flatMap(({a,b,openings}) => {
    const segments = [];
    let cursor = 0;
    for (const {left,right} of openings) {
      segments.push([lerp(a,b,cursor),lerp(a,b,left)]);
      cursor = right;
    }
    segments.push([lerp(a,b,cursor),b]);
    return segments.filter(([from,to]) => length(from,to) > 1e-5);
  });
}

function wingDecks({q, inner, wingFloors}, house, level) {
  const [a,b] = q, span = length(a,b);
  const out = [(b[1]-a[1])/span,(a[0]-b[0])/span];
  return [...wingFloors].flatMap(([wing,floors]) => {
    if (!floors.some(floor => floor.level === level)) return [];
    const projection = wing.front - house.front;
    const left = lerp(a,b,wing.left), right = lerp(a,b,wing.right);
    const exterior = [add(left,out,projection),add(right,out,projection),right,left];
    const layout = wingFloorGeometry(exterior,inner,projection,wing.left,wing.right,span);
    return layout ? [layout.deck,layout.connector] : [];
  });
}

function entranceApproach({q,inner,door,floors}) {
  const profile=door?.accessStair ?? door?.entry;
  if (!profile) return null;
  const {distance,landing}=profile;
  const isGate=!!door.accessStair;
  const floor=floors[0];
  const footY=isGate ? profile.footY : floor-(profile.steps+1)*profile.rise;
  const pathLength=isGate ? distance : distance+.06;
  const next=(door.side+1)%q.length;
  const a=q[door.side],b=q[next],span=length(a,b);
  const out=[(b[1]-a[1])/span,(a[0]-b[0])/span];
  const near=lerp(a,b,door.left),far=lerp(a,b,door.right);
  const insideNear=lerp(inner[door.side],inner[next],door.left);
  const insideFar=lerp(inner[door.side],inner[next],door.right);
  const approach=[add(near,out,pathLength+.265),add(far,out,pathLength+.265),far,near];
  const threshold=[near,far,add(insideFar,out,-.05),add(insideNear,out,-.05)];
  const progress=p=>(p[0]-a[0])*out[0]+(p[1]-a[1])*out[1];
  const start=isGate || profile.steps>0 ? landing : landing*.72;
  const height=value=>floor+(footY-floor)*clamp((value-start)/(pathLength-start),0,1);
  return {parts:[approach,threshold],progress,height,landing:start};
}

function blockedByItem([x,z], item) {
  const dx=x-item.center[0],dz=z-item.center[1];
  const v=Math.max(0,Math.abs(dx*item.u[0]+dz*item.u[1])-item.width/2);
  const w=Math.max(0,Math.abs(dx*item.v[0]+dz*item.v[1])-item.depth/2);
  return v*v+w*w < (WALK_RADIUS+.026)**2;
}

export function createInteriorWalker(plan, house, furnished) {
  const {inner, floors, storeys, stair, rise} = plan;
  const approach=entranceApproach(plan);
  const plans = floors.map((level, i) => ({
    parts:[inner,...wingDecks(plan,house,level),...(i===0&&approach?approach.parts:[])],
    walls:solids(storeys[i]),
    items:furnished[i].flatMap(room=>[...room.items,...room.alcoves.flatMap(alcove=>alcove.items)]),
  }));

  function clear(p, index) {
    const {parts,walls,items}=plans[index];
    const within = q => parts.some(polygon => containsPoint(q,polygon));
    return within(p) && ring.every(([x,z]) => within([p[0]+x*WALK_RADIUS,p[1]+z*WALK_RADIUS])) &&
      !walls.some(([a,b])=>distanceToEdge(p,a,b)<WALL_CLEARANCE) &&
      !items.some(item=>blockedByItem(p,item));
  }

  function surfaces(p) {
    const [u,v]=stair.project(p), {cutStart,width,run}=stair;
    const besideOpening=v>-WALK_RADIUS && v<width+WALK_RADIUS;
    const centerOfFlight=v>WALK_RADIUS+.014 && v<width-WALK_RADIUS-.022;
    const result=[];
    const outside=approach && containsPoint(p,approach.parts[0]) ? approach.progress(p) : null;
    for(const [floor,y] of floors.entries()){
      if(floor===0 && outside!==null && outside>approach.landing){
        result.push({y:approach.height(outside),floor,flight:true});
        continue;
      }
      if(floor<floors.length-1 && centerOfFlight && u>=0 && u<run){
        result.push({y:y+rise*clamp(u/run,0,1),floor,flight:true});
      }
      const approachingNextRun=floor<floors.length-1 && centerOfFlight && u<0;
      const aboveHole=floor>0 && besideOpening && u>cutStart-WALK_RADIUS && u<run && !approachingNextRun;
      const insideRiser=floor<floors.length-1 && besideOpening && u>=0 && u<run && (!centerOfFlight || u>WALK_RADIUS*.5);
      if(!aboveHole && !insideRiser) result.push({y,floor,flight:false});
    }
    return result;
  }

  function moveTo(previous,p) {
    const candidates=surfaces(p).filter(({y})=>Math.abs(y-previous.y)<=STEP)
      .sort((a,b)=>Math.abs(a.y-previous.y)-Math.abs(b.y-previous.y) || Number(b.flight)-Number(a.flight));
    const found=candidates.find(surface=>clear(p,surface.floor));
    return found?{...found,p}:null;
  }

  function move(position, dx, dz) {
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.052));
    const x=dx/steps,z=dz/steps;
    let next=position;
    for(let i=0;i<steps;i++){
      next=moveTo(next,[next.p[0]+x,next.p[1]+z]) ??
        moveTo(next,[next.p[0]+x,next.p[1]]) ?? moveTo(next,[next.p[0],next.p[1]+z]) ?? next;
    }
    return next;
  }

  function stand(p, floor) {
    if (floor < 0 || floor >= floors.length || !clear(p,floor)) return null;
    const surface=surfaces(p).find(s=>s.floor===floor && !s.flight);
    return surface ? {...surface,p} : null;
  }

  function floorAt(p, feet, roomOnly=false) {
    const candidates=surfaces(p).filter(surface=>{
      const parts=roomOnly ? plans[surface.floor].parts.filter(part=>!approach?.parts.includes(part)) : plans[surface.floor].parts;
      return parts.some(part=>containsPoint(p,part)) && (feet===undefined || surface.y <= feet+.30);
    });
    if(feet===undefined) return candidates.sort((a,b)=>a.y-b.y)[0] ?? null;
    return candidates.sort((a,b)=>b.y-a.y)[0] ?? null;
  }

  function blockedInside(p, feet) {
    const surface=floorAt(p,feet,true);
    if(!surface || feet>surface.y+rise+.15) return false;
    const {walls,items}=plans[surface.floor];
    return walls.some(([a,b])=>distanceToEdge(p,a,b)<WALL_CLEARANCE) ||
      items.some(item=>blockedByItem(p,item));
  }

  function spawn(floor, roomId=0) {
    const room=furnished[floor]?.[roomId];
    if(!room) return null;
    const center=centerOf(room.polygon);
    const candidates=room.hall ? [
      stair.at(-stair.landing*.60,stair.width*.5), stair.at(-stair.landing*.48,stair.width+.42),
    ] : [];
    candidates.push(...room.access.map(door=>door.into),center);
    for(const [a,b] of room.routes) candidates.push(lerp(a,b,.5));
    for(const point of candidates){
      const position=stand(point,floor);
      if(position) return position;
    }
    return null;
  }

  return {move,stand,spawn,floorAt,blockedInside};
}
