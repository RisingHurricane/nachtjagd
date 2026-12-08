'use strict';

import {createMassing, lerp, rowPlan} from './dorf-baukoerper.js';
import {CHURCH_QUARTER_BLOCKS, CHURCH_QUARTER_ROOF_PITCH, MARKET_EAST_BLOCKS, makeVillageModel,
  planChurchQuarterDetails, planChurchQuarterHouses, planChurchQuarterPassages, planMarketEastDetails} from './dorf-layout.js';
import {planQuarterInteriors} from './dorf-innenraeume.js';
import {createInteriorWalker, WALK_RADIUS} from './dorf-innenrundgang.js';
import {furnishHouse} from './dorf-moebelplan.js';
import {makeFurnishedStorey} from './dorf-moebelmodelle.js';
import {centerOf, containsPoint, distanceToEdge, length} from './dorf-raumplan.js';
import {CANDLE_LIGHT_COLOR, candleFlicker, createCandleFixtures} from '../indoor-candles.js?v=40';

const winter={winter:true};
const roofPitchScale=CHURCH_QUARTER_ROOF_PITCH;

function outline(house) {
  return house.edge ? rowPlan(house,house.front) : house.q;
}

export function prepareWinterQuarter() {
  const village=makeVillageModel();
  const houses=planChurchQuarterHouses(village.HOUSES,winter);
  const blocks=new Set([...CHURCH_QUARTER_BLOCKS,...MARKET_EAST_BLOCKS]);
  const entries=houses.map((house,index)=>({house,index})).filter(({house})=>blocks.has(house.cell));
  const gates=planChurchQuarterPassages(houses);
  const details=planChurchQuarterDetails(houses,gates,winter);
  const east=planMarketEastDetails(houses);
  details.oriels.push(...east.oriels);
  details.ridgeTurrets.push(...east.ridgeTurrets);
  const footprints=entries.map(({house})=>outline(house)).concat(gates.map(outline));
  const near=(p,q,pad)=>containsPoint(p,q)||q.some((a,i)=>distanceToEdge(p,a,q[(i+1)%q.length])<pad);
  const occupied=(x,z,pad=.75)=>footprints.some(q=>near([x,z],q,pad));
  // Die bisherigen Einzelhäuser brauchen auch Platz für Sockel und Außentreppen.
  const replaces=({x,z,bounds})=>z<50&&x<176&&occupied(x,z,10) ||
    footprints.some(q=>q.some(([a,b])=>a>=bounds.x0-1.2&&a<=bounds.x1+1.2&&b>=bounds.z0-1.2&&b<=bounds.z1+1.2));
  return {village,entries,gates,details,occupied,replaces};
}

function shell(plan) {
  const {q,inner,openings,door}=plan;
  return q.flatMap((a,i)=>{
    const j=(i+1)%q.length, b=q[j], c=inner[i], d=inner[j];
    const wallAt=t=>lerp(lerp(a,b,t),lerp(c,d,t),.5);
    const passable=openings[i].filter(opening=>opening===door||opening.intoWing);
    const ends=[0,1,...passable.flatMap(({left,right})=>[left,right])].sort((l,r)=>l-r);
    return ends.slice(1).flatMap((right,k)=>{
      const left=ends[k];
      if(right-left<.001)return [];
      const t=(left+right)/2;
      return [{a:wallAt(left),b:wallAt(right),gaps:passable.filter(o=>o.left<t&&o.right>t)}];
    });
  });
}

function gatePiers(house,ground) {
  const q=outline(house);
  const [a,b,c,d]=q, left=.5-(house.gateHalfSpan??.38),right=1-left;
  const foot=Math.max(...q.flatMap((point,i)=>[ground(...point),ground(...lerp(point,q[(i+1)%4],.5))]));
  const u=[b[0]-a[0],b[1]-a[1]], v=[d[0]-a[0],d[1]-a[1]];
  const denom=u[0]*v[1]-u[1]*v[0];
  const pad=WALK_RADIUS/Math.min(length(a,b),length(d,c));
  return ([x,z],y)=>{
    if(y>foot+3.55||y<foot-2)return false;
    const dx=x-a[0],dz=z-a[1];
    const across=(dx*v[1]-dz*v[0])/denom, forward=(u[0]*dz-u[1]*dx)/denom;
    if(across< -pad||across>1+pad||forward< -.06||forward>1.06)return false;
    return across<left+pad||across>right-pad;
  };
}

function createHouse(entry, plan, height) {
  const {house,index}=entry;
  const center=centerOf(plan.q), radius=Math.max(...plan.q.map(p=>length(p,center)))+4;
  const furnished=furnishHouse(plan,house,index);
  const walk=createInteriorWalker(plan,house,furnished);
  const roomLights=furnished.map((rooms,i)=>rooms.map(room=>({
    room, at:centerOf(room.polygon), y:plan.floors[i]+Math.min(2.14,plan.rise-.23),
    ceiling:plan.floors[i]+plan.rise-.15,
    strength:room.hall ? 1.55 : 1.8, reach:room.hall ? 5.2 : 5.8,
  })));
  const segments=shell(plan), base=Math.min(...plan.q.map(p=>height(...p)))-.5;
  const ceiling=plan.floors.at(-1)+plan.rise;
  const pierCollision=house.gate ? gatePiers(house,height) : null;
  function blocked(p,y) {
    if(y<base-1||y>ceiling+.5)return false;
    if(pierCollision && y<plan.floors[0]-.40)return pierCollision(p,y);
    if(segments.some(wall=>distanceToEdge(p,wall.a,wall.b)<WALK_RADIUS+.10 &&
        !wall.gaps.some(o=>y>=o.bottom-.23&&y+1.66<=o.top+.045)))return true;
    return walk.blockedInside(p,y);
  }
  return {house,index,center,radius,plan,furnished,roomLights,walk,blocked,decor:null};
}

export function createWinterQuarter({THREE,scene,design,height}) {
  const group=new THREE.Group(); group.name='Kirchenviertel'; scene.add(group);
  const opaque=new THREE.Group(), interiors=new THREE.Group(); group.add(opaque,interiors);
  const lights=Array.from({length:2},()=>new THREE.PointLight(CANDLE_LIGHT_COLOR,0,5.8,1.45));
  group.add(...lights);
  let houses=[], renderTargets=[], cells, sample, piers, candleFixtures, visible=new Set(), last=null;
  const key=(x,z)=>Math.floor(x/10)+','+Math.floor(z/10);
  const nearby=(x,z)=>cells.get(key(x,z)) ?? [];
  function replant() {
    const model=createMassing(THREE,height,{...winter,roofPitchScale});
    model.addQuarterDetails(design.details);
    const plans=planQuarterInteriors(design.entries,[design.village.CHURCH_POLY,...design.gates.map(gate=>gate.q)],height,model.openingClearance());
    const body=createMassing(THREE,height,{...winter,roofPitchScale,interiors:plans});
    body.addQuarterDetails(design.details);
    const rebuilt=design.entries.map(entry=>{
      body.addHouse(entry.house,entry.index);
      return createHouse(entry,plans.get(entry.house),height);
    });
    design.gates.forEach(body.addHouse);
    const mesh=body.mesh(), glass=body.glazing();
    for(const part of [opaque,interiors]) {
      for(const child of part.children){child.geometry.dispose();child.material.dispose();}
      part.clear();
    }
    if(candleFixtures) {
      for(const mesh of candleFixtures.children) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose?.(); }
      group.remove(candleFixtures);
    }
    candleFixtures=createCandleFixtures(THREE,rebuilt.flatMap(house=>house.roomLights.flat()));
    group.add(candleFixtures);
    houses=rebuilt;
    piers=design.gates.map(gate=>gatePiers(gate,height));
    mesh.material.name='quarterMasonry';
    mesh.userData.building=true;
    opaque.add(mesh);
    if(glass)opaque.add(glass);
    renderTargets=glass ? [mesh,glass] : [mesh];
    visible=new Set();last=null;
    cells=new Map();
    for(const house of houses) {
      const [x,z]=house.center,r=house.radius;
      for(let i=Math.floor((x-r)/10);i<=Math.floor((x+r)/10);i++) {
        for(let j=Math.floor((z-r)/10);j<=Math.floor((z+r)/10);j++) {
          const tile=key(i*10,j*10);
          if(!cells.has(tile))cells.set(tile,[]);
          cells.get(tile).push(house);
        }
      }
    }
    sample=houses.find(h=>h.index===165) ?? houses[0];
  }
  replant();

  function floor(x,z,feet,roomOnly=false) {
    for(const house of nearby(x,z)) {
      if(feet===undefined&&house.house.gate&&height(x,z)<house.plan.floors[0]-1)continue;
      const surface=house.walk.floorAt([x,z],feet,roomOnly);
      if(surface)return surface.y;
    }
    return null;
  }
  function blocked(x,z,y) {
    const p=[x,z];
    return nearby(x,z).some(house=>house.blocked(p,y)) || piers.some(hits=>hits(p,y));
  }
  function insideHouse(x,y,z) {
    for(const house of nearby(x,z)) {
      const surface=house.walk.floorAt([x,z],y,true);
      if(surface&&y>=surface.y-.24&&y<surface.y+house.plan.rise+.15)return {house,surface};
    }
    return null;
  }
  function indoor(x,y,z) {
    return Number(!!insideHouse(x,y,z));
  }
  function ceiling(x,z,feet) {
    for(const house of nearby(x,z)) {
      const p=[x,z], surface=house.walk.floorAt(p,feet,true);
      if(!surface)continue;
      const {floors,rise,stair}=house.plan;
      const [along,across]=stair.project(p);
      const nextFloor=floors[surface.floor+1];
      if(nextFloor!==undefined&&along>=stair.cutStart&&along<=stair.run&&across>=0&&across<=stair.width)
        return nextFloor+rise-.16;
      return floors[surface.floor]+rise-.16;
    }
    return null;
  }
  function update(x,y,z) {
    const now=performance.now();
    candleFixtures.userData.animationTime.value=now*.001;
    const inside=insideHouse(x,y,z);
    let anchors=[];
    if(inside) {
      const {house,surface}=inside;
      const p=[x,z], hall=house.roomLights[surface.floor][0];
      const room=house.roomLights[surface.floor].find(a=>!a.room.hall&&containsPoint(p,a.room.polygon));
      const landing=surface.flight&&house.roomLights[surface.floor+1]?.[0];
      anchors=[hall,room??landing];
    }
    for(const [i,light] of lights.entries()) {
      const anchor=anchors[i];
      if(anchor){
        light.position.set(anchor.at[0],anchor.y,anchor.at[1]);
        light.distance=anchor.reach;
      }
      const weight=i===0&&anchors[1]?.room&&!anchors[1].room.hall ? .60 : 1;
      const target=anchor ? anchor.strength*weight*candleFlicker(now,...anchor.at) : 0;
      light.intensity+=(target-light.intensity)*.22;
      if(light.intensity<.005)light.intensity=0;
    }
    if(last&&Math.hypot(x-last[0],z-last[1])<2.4)return;
    last=[x,z];
    const next=new Set(houses.filter(h=>length(h.center,last)<30));
    for(const h of visible)if(!next.has(h))for(const mesh of h.decor)mesh.visible=false;
    for(const h of next) {
      if(!h.decor) h.decor=h.furnished.map((rooms,i)=>{
        const mesh=makeFurnishedStorey(THREE,rooms,h.plan.stair,i,h.plan.rise,{hasOpening:i<h.furnished.length-1});
        mesh.userData.building=true;
        interiors.add(mesh);
        return mesh;
      });
      else for(const mesh of h.decor)mesh.visible=true;
    }
    visible=next;
  }
  function getSample(index) {
    const chosen=houses.find(h=>h.index===index) ?? sample;
    const start=chosen.walk.spawn(0,0),flight=chosen.plan.stair;
    const toward=flight.at(flight.run*.5,flight.width*.5);
    return {center:chosen.center,y:chosen.plan.floors[0],start,
      yaw:Math.atan2(toward[0]-start.p[0],toward[1]-start.p[1])};
  }
  return {group,get houses(){return houses;},floor,blocked,indoor,ceiling,update,getSample,replant,targets:()=>renderTargets};
}
