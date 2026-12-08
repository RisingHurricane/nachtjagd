'use strict';

globalThis.NachtjagdSouthDistrict = (() => {
  const {data,createVillageWalker,walkingHeight}=NachtjagdSouthData;
  const [minX,minZ,maxX,maxZ]=data.bounds;
  const contains=(x,z)=>x>=minX && x<=maxX && z>=minZ && z<=maxZ;
  const insideBox=(x,z,[x0,z0,x1,z1],margin=0)=>x>=x0-margin&&x<=x1+margin&&z>=z0-margin&&z<=z1+margin;
  function inPolygon(q,x,z) {
    let inside=false, a=q[q.length-1];
    for(const b of q) {
      if((a[1]>z)!==(b[1]>z) && x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
      a=b;
    }
    return inside;
  }
  function bytes(encoded) {
    const raw=atob(encoded), buffer=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)buffer[i]=raw.charCodeAt(i);
    return buffer;
  }
  function fixed(encoded) {
    const buffer=bytes(encoded), view=new DataView(buffer.buffer);
    const values=new Int16Array(buffer.length/2);
    for(let i=0;i<values.length;i++)values[i]=view.getInt16(i*2,true);
    return values;
  }
  const heights=fixed(data.terrain), width=maxX-minX+1;
  function plannedGround(x,z) {
    x=Math.max(minX,Math.min(maxX,x));z=Math.max(minZ,Math.min(maxZ,z));
    const ix=Math.min(maxX-1,Math.floor(x)), iz=Math.min(maxZ-1,Math.floor(z));
    const i=(iz-minZ)*width+ix-minX, dx=x-ix,dz=z-iz;
    const a=heights[i],c=heights[i+width+1];
    const edgeX=x===minX || x===maxX, edgeZ=z===minZ || z===maxZ;
    if(edgeX||edgeZ) {
      const v=edgeX?z:x, n=Math.min(edgeX?maxZ-5:maxX-5,Math.floor(v/5)*5), t=(v-n)/5;
      const start=edgeX?(n-minZ)*width+x-minX:(z-minZ)*width+n-minX;
      return (heights[start]*(1-t)+heights[start+(edgeX?5*width:5)]*t)/data.scale;
    }
    return (dz>dx ? a*(1-dz)+heights[i+width]*(dz-dx)+c*dx :
      a*(1-dx)+heights[i+1]*(dx-dz)+c*dz)/data.scale;
  }
  function place({THREE,scene,anchor}) {
    const shift=anchor-data.anchor;
    const candles=globalThis.NachtjagdCandles;
    const root=new THREE.Group();
    root.name='Südviertel';
    const stone=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const glass=new THREE.MeshLambertMaterial({
      color:0xa9d1d8,side:THREE.DoubleSide,transparent:true,opacity:.26,depthWrite:false,
    });
    const solids=[], rayTargets=[];
    const rayBounds=new THREE.Box3(), rayPoint=new THREE.Vector3();
    for(const [kind,points,colors] of data.meshes) {
      const values=fixed(points), positions=new Float32Array(values.length);
      for(let i=0;i<values.length;i+=3){
        positions[i]=values[i]/data.scale;
        positions[i+1]=values[i+1]/data.heightScale+data.heightOrigin+shift;
        positions[i+2]=values[i+2]/data.scale;
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
      if(kind!=='glass')geometry.setAttribute('color',new THREE.BufferAttribute(bytes(colors),3,true));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh=new THREE.Mesh(geometry,kind==='glass'?glass:stone);
      mesh.name='Südviertel '+kind;
      mesh.userData.southDistrict=true;
      mesh.castShadow=kind==='stone'||kind==='roof';
      mesh.receiveShadow=kind!=='glass';
      root.add(mesh);
      if(kind!=='terrain')solids.push(mesh);
      if(kind!=='glass') {
        rayTargets.push(mesh);
        rayBounds.union(geometry.boundingBox);
      }
    }
    scene.add(root);
    function rayDistance(raycaster) {
      const {ray,far}=raycaster;
      if(!rayBounds.containsPoint(ray.origin)
          && (!ray.intersectBox(rayBounds,rayPoint)||rayPoint.distanceToSquared(ray.origin)>far*far))return far;
      ray.at(far,rayPoint);
      const x0=Math.min(ray.origin.x,rayPoint.x),x1=Math.max(ray.origin.x,rayPoint.x);
      const z0=Math.min(ray.origin.z,rayPoint.z),z1=Math.max(ray.origin.z,rayPoint.z);
      const nearby=rayTargets.filter(({geometry:{boundingBox:box}})=>
        box.min.x<=x1&&box.max.x>=x0&&box.min.z<=z1&&box.max.z>=z0);
      return raycaster.intersectObjects(nearby,false)[0]?.distance??far;
    }
    const lightColor=candles?.CANDLE_LIGHT_COLOR ?? 0xffc890;
    const hallLight=new THREE.PointLight(lightColor,0,5.8,1.45);
    const roomLight=new THREE.PointLight(lightColor,0,6.0,1.45);
    root.add(hallLight,roomLight);
    let candleFixtures=null;
    if(candles) {
      const fixtures=data.houses.flatMap(house=>house.lights.flatMap((fixture,index)=>{
        const top=house.lights[index+1] ? house.first+index*2.68 : house.eave;
        return [fixture.hall,...fixture.rooms.map(room=>room.point)].map(at=>({
          at, y:fixture.y+shift, ceiling:top+shift-.15,
        }));
      }));
      candleFixtures=candles.createCandleFixtures(THREE,fixtures);
      root.add(candleFixtures);
    }
    const maze=data.maze, bottom=maze.level+shift;
    const houseAt=(x,z)=>data.houses.find(({q})=>inPolygon(q,x,z));
    const shaftAt=(x,z)=>maze.shafts.find(s=>inPolygon(s.opening,x,z));
    function ground(x,z) {return plannedGround(x,z)+shift;}
    function surface(x,z,limit) {
      const shaft=shaftAt(x,z);
      if(shaft && (limit<shaft.base+shift-.035 || inPolygon(shaft.stair,x,z)))return bottom;
      if(limit<maze.top+shift+.20 && insideBox(x,z,maze.bounds,.26))return bottom;
      return (walkingHeight(data.routes,plannedGround,x,z,true) ?? houseAt(x,z)?.base ??
        walkingHeight(data.routes,plannedGround,x,z) ?? plannedGround(x,z))+shift;
    }
    const walker=createVillageWalker({ground:surface,bounds:{minX,minZ,maxX,maxZ},meshes:solids,occupied:houseAt,lazyMeshIndex:true});
    function floor(x,z,feet) {
      const limit=Number.isFinite(feet) && feet>=bottom-1 && feet<=ground(x,z)+25 ? feet+.26 : ground(x,z)+.75;
      return walker.floorAt(x,z,limit);
    }
    function indoor(x,y,z) {
      if(!contains(x,z))return 0;
      const shaft=shaftAt(x,z);
      if((shaft&&y>=bottom-.2&&y<shaft.base+shift-.15) ||
          (y>=bottom-.2&&y<maze.top+shift-.28&&insideBox(x,z,maze.bounds)))return 1;
      const house=houseAt(x,z);
      return Number(!!house && y>=house.base+shift-.30 && y<house.eave+shift);
    }
    function inHouse(x,y,z) {
      const house=houseAt(x,z);
      return Number(!!house && y>=house.base+shift-.22 && y<house.eave+shift);
    }
    function update(x,y,z) {
      const now=performance.now();
      if(candleFixtures)candleFixtures.userData.animationTime.value=now*.001;
      const house=houseAt(x,z);
      const active=house && y>=house.base+shift-.22 && y<house.eave+shift;
      let hallTarget=0, roomTarget=0;
      if(active) {
        const first=house.first+shift;
        const index=y<first-.10 ? 0 : 1+Math.floor((y-first+.1)/2.68);
        const fixture=house.lights[Math.min(index,house.lights.length-1)];
        hallLight.position.set(fixture.hall[0],fixture.y+shift,fixture.hall[1]);
        hallTarget=1.7*(candles?.candleFlicker(now,...fixture.hall) ?? 1);
        const room=fixture.rooms.find(entry=>inPolygon(entry.q,x,z));
        if(room) {
          roomLight.position.set(room.point[0],fixture.y+shift,room.point[1]);
          roomTarget=1.9*(candles?.candleFlicker(now,...room.point) ?? 1);
        }
      }
      hallLight.intensity+=(hallTarget-hallLight.intensity)*.22;
      roomLight.intensity+=(roomTarget-roomLight.intensity)*.22;
      if(hallLight.intensity<.005)hallLight.intensity=0;
      if(roomLight.intensity<.005)roomLight.intensity=0;
    }
    const houseEntry=index=>data.houses.find(house=>house.index===index)?.doors[0];
    return {root,ground,floor,blocked:walker.blocked,indoor,inHouse,update,ceiling:walker.ceilingAt,rayDistance,houseEntry,shift,
      maze, lamps:maze.lamps.map(({x,y,z})=>({x,y:y+shift,z}))};
  }
  return {contains,plannedGround,place,count:data.houses.length,bounds:data.bounds};
})();
