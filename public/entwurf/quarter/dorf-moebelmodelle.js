'use strict';

import {add, ccw, lerp} from './dorf-baukoerper.js';
import {centerOf, clipPlan, containsPoint, distanceToEdge, length} from './dorf-raumplan.js';
import {pick} from './dorf-moebelplan.js';

const WOODS = [
  ['#9b6b42','#704627','#c18b52'], ['#855c40','#5a3928','#ad8154'],
  ['#b08959','#825d36','#d1ae76'], ['#775238','#4f3528','#a77a52'],
  ['#a67d57','#75523c','#cfa575'],
];
const CLOTH = ['#963f38','#4a6663','#675979','#98743f','#597052','#536783','#a86b53'];
const POTTERY = ['#ad6245','#778375','#9a8654','#cdc0a0','#587580','#8d5046'];
const LINEN = '#e4d5b7', CANVAS = '#c2a379', COAL = '#36302d', IRON = '#3e4341';
const BRASS = '#ad8750', STONE = '#9d8d78', JOINT = '#625744', LEATHER = '#765044';

class FurnitureMesh {
  constructor(THREE) {
    this.THREE = THREE;
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.colorCache = new Map();
    this.shapes = new Map();
    this.vector = new THREE.Vector3();
    this.normal = new THREE.Vector3();
  }

  shape(name, build) {
    if (!this.shapes.has(name)) {
      const base = build();
      const geo = base.index ? base.toNonIndexed() : base;
      this.shapes.set(name, {position: geo.attributes.position, normal: geo.attributes.normal});
      if (geo !== base) base.dispose();
      geo.dispose();
    }
    return this.shapes.get(name);
  }

  color(code) {
    if (!this.colorCache.has(code)) this.colorCache.set(code, new this.THREE.Color(code));
    return this.colorCache.get(code);
  }

  append(shape, position, size, rotation, material) {
    const rgb = this.color(material);
    const {vector, normal} = this;
    for (let i = 0; i < shape.position.count; i++) {
      vector.fromBufferAttribute(shape.position, i).multiply(size).applyQuaternion(rotation).add(position);
      normal.fromBufferAttribute(shape.normal, i).divide(size).applyQuaternion(rotation).normalize();
      this.positions.push(vector.x, vector.y, vector.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(rgb.r, rgb.g, rgb.b);
    }
  }

  plane(polygon, y, material, direction=1) {
    if (polygon.length < 3) return;
    const {THREE} = this;
    const q = ccw(polygon);
    const indices = THREE.ShapeUtils.triangulateShape(q.map(([x,z]) => new THREE.Vector2(x,z)), []);
    const rgb = this.color(material);
    for (const [a,b,c] of indices) {
      for (const i of direction>0?[a,c,b]:[a,b,c]) {
        this.positions.push(q[i][0], y, q[i][1]);
        this.normals.push(0,direction,0);
        this.colors.push(rgb.r,rgb.g,rgb.b);
      }
    }
  }

  mesh() {
    const {THREE} = this;
    const geometry = new THREE.BufferGeometry();
    for (const [name, data] of [['position',this.positions],['normal',this.normals],['color',this.colors]]) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data,3));
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({vertexColors:true}));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

function tools(model, {center, u, v, seed, styleSeed = seed}, base) {
  const {THREE} = model;
  const Y = new THREE.Vector3(0,1,0);
  const point = (x,y,z) => new THREE.Vector3(center[0] + u[0]*x + v[0]*z, base+y, center[1] + u[1]*x + v[1]*z);
  const turn = angle => new THREE.Quaternion().setFromAxisAngle(Y, -Math.atan2(u[1],u[0])-angle);
  const boxForm = model.shape('box', () => new THREE.BoxGeometry());
  const ballForm = model.shape('ball', () => new THREE.SphereGeometry(.5,12,7));
  const [wood,dark,edge] = WOODS[Math.floor(pick(styleSeed,4)*WOODS.length)];
  const cloth = CLOTH[Math.floor(pick(styleSeed,8)*CLOTH.length)];
  const clay = POTTERY[Math.floor(pick(seed,11)*POTTERY.length)];
  const put = (shape,x,y,z,w,h,d,color,angle=0) =>
    model.append(shape,point(x,y,z),new THREE.Vector3(w,h,d),turn(angle),color);
  const box = (x,y,z,w,h,d,color=wood,angle=0) => put(boxForm,x,y,z,w,h,d,color,angle);
  const ball = (x,y,z,w,h,d,color) => put(ballForm,x,y,z,w,h,d,color);
  const cylinder = (x,y,z,w,h,d,color=wood,taper=1,sides=12) =>
    put(model.shape('cyl'+taper+'-'+sides,()=>new THREE.CylinderGeometry(.5*taper,.5,1,sides)),x,y,z,w,h,d,color);
  const horizontalCylinder = (x,y,z,diameter,length,color,taper=1) => {
    const shape = model.shape('barrel'+taper,()=>new THREE.CylinderGeometry(.5*taper,.5,1,14));
    const rotation=turn(0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2));
    model.append(shape,point(x,y,z),new THREE.Vector3(diameter,length,diameter),rotation,color);
  };
  const hoop = (x,y,z,r,t,color,vertical=false,angle=0) => {
    const ring = model.shape('hoop'+t, () => new THREE.TorusGeometry(1,t,6,18));
    const q = turn(angle);
    if (!vertical) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2));
    model.append(ring,point(x,y,z),new THREE.Vector3(r,r,r),q,color);
  };
  const beam = (a,b,w,d,color=wood) => {
    const from=point(...a), to=point(...b), path=to.clone().sub(from), span=path.length();
    if (span < 1e-5) return;
    const q=new THREE.Quaternion().setFromUnitVectors(Y,path.normalize());
    model.append(boxForm,from.lerp(to,.5),new THREE.Vector3(w,span,d),q,color);
  };

  function post(x,z,h,width=.058,y=0) {
    cylinder(x,y+h*.47,z,width*.84,h*.91,width*.84,dark,1,8);
    for (const k of [.13,.76]) cylinder(x,y+h*k,z,width*1.16,Math.min(.053,h*.19),width*1.16,edge,1,8);
    box(x,y+h*.94,z,width,.055,width,wood);
  }

  function crock(x,y,z,r,h,color=clay,handle=false) {
    cylinder(x,y+h*.18,z,r*1.78,h*.31,r*1.78,color,1.14);
    ball(x,y+h*.47,z,r*2,h*.63,r*2,color);
    cylinder(x,y+h*.78,z,r*1.43,h*.42,r*1.43,color,.81);
    hoop(x,y+h*.99,z,r*.57,.115,LINEN);
    cylinder(x,y+h*.985,z,r*1.045,.012,r*1.045,dark);
    if (handle) hoop(x+r*.75,y+h*.67,z,r*.42,.18,color,true);
  }

  function cup(x,y,z,r=.052,color=LINEN) {
    cylinder(x,y+.046,z,r*1.56,.092,r*1.56,color,1.24,10);
    hoop(x,y+.093,z,r*.94,.115,color);
    cylinder(x,y+.087,z,r*1.55,.007,r*1.55,dark,1,10);
    hoop(x+r*.87,y+.055,z,r*.45,.18,color,true);
  }

  function bowl(x,y,z,r=.118,color=clay,food=false) {
    cylinder(x,y+.027,z,r*1.37,.049,r*1.37,color,1.42);
    hoop(x,y+.053,z,r*.95,.10,color);
    cylinder(x,y+.046,z,r*1.74,.008,r*1.74,dark);
    if (food) {
      for (let i=0;i<5;i++) {
        const angle=i*2.39;
        ball(x+r*.57*Math.cos(angle),y+.074+(i%2)*.014,z+r*.53*Math.sin(angle),r*.56,r*.53,r*.56,
          ['#a44733','#a98648','#ce9a51','#7e873e','#b77a47'][i]);
      }
    }
  }

  function book(x,y,z,w,d,color=cloth,angle=0) {
    box(x,y+.013,z,w,.020,d,color,angle);
    box(x,y+.033,z,w*.92,.021,d*.91,LINEN,angle);
    box(x,y+.050,z,w,.015,d,color,angle);
  }

  function chair(x,z,angle=0,withoutBack=false,scale=1) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const at = (dx,dz) => [x+(dx*c-dz*s)*scale,z+(dx*s+dz*c)*scale];
    const seat = .438*scale;
    for (const dx of [-.167,.167]) {
      for (const dz of [-.161,.161]) {
        const [px,pz]=at(dx,dz);
        post(px,pz,seat+(dz<0&&!withoutBack?.397*scale:0),.046*scale);
      }
    }
    box(x,seat,z,.403*scale,.053*scale,.384*scale,edge,angle);
    box(x,seat+.036*scale,z,.340*scale,.036*scale,.327*scale,withoutBack?wood:cloth,angle);
    if (!withoutBack) {
      const [px,pz]=at(0,-.162);
      box(px,.79*scale,pz,.38*scale,.083*scale,.055*scale,wood,angle);
      for (const d of [-.09,0,.09]) {
        const [xx,zz]=at(d,-.163);
        box(xx,.663*scale,zz,.027*scale,.243*scale,.035*scale,dark,angle);
      }
    }
  }

  return {box,ball,cylinder,horizontalCylinder,hoop,beam,post,crock,cup,bowl,book,chair,wood,dark,edge,cloth,clay};
}

function bed(k,w,d,double) {
  const {box,ball,post,wood,dark,edge,cloth}=k;
  const face=d/2-.088;
  for (const x of [-w/2+.074,w/2-.074]) {
    post(x,-face,double?1.28:1.14,.089);
    post(x,face,.63,.077);
  }
  box(0,.31,0,w-.095,.226,d-.083,dark);
  box(0,.46,-.015,w-.115,.112,d-.137,LINEN);
  box(0,.72,-face,w-.135,.58,.073,wood);
  box(0,double?1.21:1.075,-face,w-.094,.075,.117,edge);
  box(0,.54,face,w-.13,.132,.069,wood);
  for (const fraction of [-.30,-.15,0,.15,.30]) {
    box(w*fraction,.823,-face+.044,.021,.314,.018,edge);
    ball(w*fraction,1.055,-face+.045,.032,.036,.025,BRASS);
  }
  const a=d*.47;
  box(0,.533,d*.161,w-.129,.054,d*.63,cloth);
  for (const x of [-w/2+.079,w/2-.079]) box(x,.437,.15,x<0?.038:.040,.193,d*.63,cloth);
  for (const z of [a-.046,a-.109,-d*.107]) box(0,.564,z,w-.161,.011,.026,LINEN);
  for (const x of double?[-w*.208,w*.208]:[.02]) {
    ball(x,.579,-d*.306,double?w*.385:w*.685,.132,.378,LINEN);
    box(x,.618,-d*.266,double?w*.29:w*.54,.012,.019,CANVAS);
  }
  box(-w*.198,.575,d*.257,w*.271,.063,.306,CANVAS,.048);
}

function table(k,w,d,small,seed) {
  const {box,post,chair,crock,cup,bowl,ball,beam,wood,dark,edge,cloth}=k;
  const length=w-.14, deep=small?.48:.709;
  const top=.755;
  for (const x of [-length/2+.087,length/2-.087]) {
    for (const z of [-deep/2+.06,deep/2-.06]) post(x,z,top-.036,.074);
  }
  box(0,top,0,length,.065,deep,edge);
  for (const z of [-deep*.26,deep*.24]) box(0,top+.033,z,length-.04,.006,.014,dark);
  box(0,top-.09,0,length-.137,.105,deep-.147,wood);
  box(0,top+.034,0,length*.34,.009,deep+.021,cloth);
  bowl(length*.17,top+.040,.085,.112,LINEN,true);
  crock(-length*.20,top+.043,-.105,.061,.19);
  cup(length*.34,top+.037,-.126,.045);
  ball(-length*.31,top+.072,.126,.203,.080,.13,'#bd8d54');
  if (!small) {
    chair(-length*.22,d*.326,Math.PI);
    chair(length*.23,d*.326,Math.PI);
    chair(length*.10,-d*.326,0);
    const x=-length*.39;
    beam([x,top+.041,-.115],[x+.098,top+.043,-.129],.011,.013,IRON);
    if (seed%3===0) cup(-.02,top+.032,-.194,.052);
  } else chair(.082,d*.312,Math.PI,false,.79);
}

function hearth(k,w,d,h) {
  const {box,ball,beam,hoop,cylinder}=k;
  const front=d/2-.068, base=.085, opening=w*.54;
  box(0,base/2,0,w,.085,d,STONE);
  box(0,.488,-d*.285,w*.84,.91,.120,JOINT);
  for (const x of [-w*.382,w*.382]) {
    for (let i=0;i<5;i++) {
      box(x,.15+i*.143,.009,w*.21,.137,d*.87,i%2?'#b7a38b':STONE);
      box(x+(i%2?-.024:.033),.213+i*.143,front+.007,w*.175,.009,.022,'#ad9880');
    }
    box(x,.864,.009,w*.246,.097,d*.88,'#c1ae91');
  }
  // Keilsteine überspannen eine offene Feuerstelle mit gemauertem Rücksprung.
  const spring=.58, r=opening/2;
  for (let i=0;i<11;i++) {
    const angle=(i+.5)*Math.PI/11;
    const x=Math.cos(angle)*(r+.054), y=spring+Math.sin(angle)*(r*.59+.063);
    beam([x,y-.072*Math.sin(angle),front],[x,y+.073*Math.sin(angle),front],.105,.125,i===5?'#c4ac89':STONE);
  }
  box(0,1.013,.018,w*.99,.103,d*.96,STONE);
  box(0,1.08,.028,w*.976,.043,d*.94,'#c5ad94');
  for (let j=0;j<5;j++) {
    const y=1.15+j*.135, outer=w*(.89-j*.113);
    box(0,y,-d*.075,outer,.141,d*(.82-j*.07),j%2?'#9a8270':'#a38c79');
  }
  box(0,(h+1.64)/2,-d*.19,w*.34,h-1.64,d*.52,'#a7947b');
  box(0,.111,front-.095,opening*.88,.019,.31,COAL);
  for (let j=0;j<4;j++) {
    const x=(-1.5+j)*.104;
    beam([x-.09,.147+j*.013,-.095],[x+.089,.156+j*.008,.108],.062,.061,'#694839');
    ball(x,.181+j*.014,.025,.082,.055,.058,j%2?'#e19045':'#b45938');
  }
  hoop(w*.30,.43,front-.033,.054,.15,IRON,true);
  cylinder(-w*.43,.122,d*.23,.11,.041,.11,IRON);
}

function stove(k,w,d,h) {
  const {box,cylinder,hoop,beam,wood,dark,clay}=k;
  for (const x of [-w*.30,w*.30]) for (const z of [-d*.31,d*.31]) cylinder(x,.12,z,.088,.24,.088,IRON,.76,8);
  box(0,.257,0,w*.94,.095,d*.92,IRON);
  const ceramic=clay;
  for (let i=0;i<5;i++) {
    const y=.34+i*.139;
    box(0,y,0,w*.86,.132,d*.81,i%2?ceramic:'#748077');
    box(0,y+.060,d*.404,w*.83,.011,.015,dark);
    for (const x of [-w*.28,0,w*.28]) box(x,y,d*.407,.064,.063,.022,ceramic);
  }
  box(0,1.006,0,w*.96,.078,d*.93,IRON);
  box(0,.493,d*.423,w*.52,.24,.032,IRON);
  hoop(.09,.49,d*.462,.048,.18,BRASS,true);
  box(0,.441,d*.452,w*.44,.012,.022,dark);
  const z=-d*.21;
  cylinder(0,(h+1)/2,z,.19,h-1,.19,IRON);
  hoop(0,h-.011,z,.102,.14,IRON);
  for (const x of [-w*.135,w*.135]) beam([x,.235,d*.392],[x,.233,d*.451],.023,.021,wood);
}

function panel(k,x,y,z,w,h,knob=0) {
  const {box,ball,wood,dark,edge}=k;
  box(x,y,z,w,h,.05,wood);
  box(x,y,z+.025,w*.73,h*.75,.025,dark);
  box(x,y,z+.043,w*.61,h*.66,.012,edge);
  for (const dx of [-w*.414,w*.414]) box(x+dx,y,z+.03,.037,h*.84,.029,wood);
  for (const dy of [-h*.409,h*.409]) box(x,y+dy,z+.03,w*.84,.044,.032,wood);
  ball(x+knob,y+.04,z+.065,.047,.043,.042,BRASS);
}

function cupboard(k,w,d,h,kind,seed) {
  const {box,ball,hoop,post,crock,bowl,cup,book,wood,dark,edge,cloth,clay}=k;
  const open=['shelf','pantryShelf','bookcase','display','linenShelf'].includes(kind);
  const chest=kind==='sideboard', tall=kind==='wardrobe'||kind==='cupboard';
  const support=chest?.10:.12;
  const front=d*.389;
  for (const x of [-w*.405,w*.405]) {
    for (const z of [-d*.35,d*.35]) post(x,z,support+.027,.063);
    box(x,(h+support)/2,-d*.018,.085,h-support-.09,d*.80,wood);
  }
  box(0,(h+support)/2,-d*.355,w*.87,h-support-.082,.055,dark);
  box(0,support+.021,0,w*.87,.058,d*.86,wood);
  box(0,h-.057,0,w*.961,.077,d*.92,edge);
  box(0,h-.115,front,w*.875,.043,.046,wood);
  const positions=open?(kind==='display'?[.54,.94,1.24]:[.40,.77,1.13,1.49].filter(y=>y<h-.12)):[];
  for (const [index,y] of positions.entries()) {
    box(0,y,-d*.01,w*.874,.039,d*.82,edge);
    box(0,y-.003,front,w*.86,.034,.031,dark);
    const t=y+.022;
    if (kind==='bookcase') {
      for (let j=0;j<8;j++) {
        const lx=w*(-.34+j*.088);
        const dh=.143+pick(seed+index,j)*.101;
        box(lx,t+dh/2,-.003,.073,dh,.185,CLOTH[(seed+j+index)%CLOTH.length]);
        box(lx,t+dh*.72,.092,.066,.012,.009,BRASS);
        if (j===6) book(lx+.045,t,.068,.116,.082);
      }
    } else if (kind==='linenShelf') {
      for(const [i,x] of [-w*.25,w*.21].entries()){
        for(let fold=0;fold<3;fold++){
          const shade=[LINEN,cloth,CANVAS][(fold+i+index)%3];
          box(x,t+.023+fold*.048,-d*.015,w*(.30-fold*.018),.045,d*(.69-fold*.034),shade);
          box(x,t+.043+fold*.048,d*.325,w*.25,.007,.008,LINEN);
        }
      }
    } else if (index%3===0) {
      for (const x of [-w*.29,-w*.02,w*.26]) crock(x,t,-.018,.069+pick(seed,index)*.02,.19+pick(seed+index,5)*.058);
    } else if (index%3===1) {
      bowl(-w*.26,t,-.011,.112,clay,true);
      for (const x of [0,w*.16,w*.30]) cup(x,t,-.02,.045);
    } else {
      for (const x of [-w*.23,w*.19]) {
        box(x,t+.041,0,w*.31,.082,d*.64,cloth);
        box(x,t+.089,-.01,w*.27,.021,d*.62,LINEN);
      }
    }
  }
  if (tall || chest) {
    const panelH=chest?.47:h-support-.29;
    for (const side of [-1,1]) panel(k,w*.222*side,support+.041+panelH/2,front,w*.414,panelH,-side*w*.12);
    if (chest) {
      for (const x of [-w*.224,w*.224]) {
        box(x,h-.167,front+.026,w*.408,.119,.058,wood);
        hoop(x,h-.17,front+.062,.041,.19,BRASS,true);
      }
      crock(-w*.285,h-.018,-d*.11,.078,.183);
      bowl(w*.177,h-.015,-.009,.116,clay,seed%2===0);
    }
  }
  if (open && kind!=='display') panel(k,0,.242,front,w*.84,.236,.011);
}

function bench(k,w,d,settle) {
  const {box,ball,post,wood,dark,edge,cloth}=k;
  for (const x of [-w*.408,w*.408]) {
    for (const z of [-d*.346,d*.346]) post(x,z,settle&&z<0?1.12:.45,.068);
    box(x,.388,0,.098,.19,d*.83,wood);
  }
  box(0,.461,.016,w*.94,.062,d*.87,edge);
  box(0,.507,.037,w*.75,.036,d*.66,settle?cloth:wood);
  box(0,.32,.036,w*.86,.114,.051,dark);
  box(0,settle?1.187:.90,-d*.358,w*.967,.072,.088,edge);
  for (let j=0;j<(settle?8:4);j++) {
    const n=settle?8:4;
    box(w*((j+.50)/n-.5)*.83,settle?.842:.730,-d*.346,w/n*.65,settle?.55:.28,.055,wood);
  }
  if (settle) {
    for (const x of [-w*.432,w*.432]) {
      box(x,.75,0,.095,.052,d*.87,wood);
      box(x,.613,d*.26,.055,.23,.063,dark);
    }
    ball(w*.281,.58,-.09,.29,.153,.265,LINEN);
  }
}

function chest(k,w,d,h,seed) {
  const {box,ball,hoop,wood,dark,edge,cloth}=k;
  for (const x of [-w*.396,w*.396]) for (const z of [-d*.35,d*.35]) box(x,.044,z,.062,.088,.059,dark);
  box(0,h*.481,0,w*.93,h*.74,d*.91,wood);
  box(0,h*.868,0,w*.98,h*.185,d*.97,edge);
  for (const x of [-w*.343,w*.343]) {
    box(x,h*.504,d*.463,.071,h*.76,.027,IRON);
    box(x,h*.965,0,.072,.021,d*.99,IRON);
    for (const y of [h*.26,h*.69]) ball(x,y,d*.483,.033,.033,.021,BRASS);
  }
  box(0,h*.716,d*.476,.131,.098,.024,IRON);
  hoop(0,h*.638,d*.516,.038,.19,BRASS,true);
  if (seed%4===0) {
    box(w*.13,h+.028,0,w*.38,.058,d*.59,cloth);
    box(w*.13,h+.061,.006,w*.34,.015,d*.54,LINEN);
  }
}

function smallStand(k,w,d,h,kind) {
  const {box,hoop,post,cup,crock,bowl,wood,dark,edge,cloth}=k;
  for (const x of [-w*.35,w*.35]) {
    for (const z of [-d*.36,d*.36]) post(x,z,h-.105,.042);
  }
  const stand=h-.11;
  box(0,stand,0,w*.978,.045,d*.944,edge);
  box(0,stand-.088,-.01,w*.844,.135,d*.826,dark);
  box(0,.193,-.010,w*.744,.041,d*.71,wood);
  if (kind==='washstand') {
    const r=Math.min(w*.22,.137);
    bowl(-w*.192,stand+.03,.02,r,'#c4ba9b');
    crock(w*.28,stand+.026,-.04,.065,.179,k.clay,true);
    box(-w*.37,.54,.016,.019,.235,d*.561,cloth);
    box(w*.137,.224,0,w*.33,.026,d*.53,LINEN);
  } else {
    box(0,stand-.071,d*.405,w*.72,.088,.038,wood);
    hoop(0,stand-.064,d*.449,.039,.17,BRASS,true);
    cup(-w*.195,stand+.023,-.040,.044,k.clay);
    const tr=w*.174;
    box(tr,stand+.029,.066,.073,.012,.078,BRASS);
    box(tr,stand+.052,.066,.033,.062,.034,LINEN);
    box(tr,stand+.087,.066,.011,.018,.012,COAL);
  }
}

function writingDesk(k,w,d,seed) {
  const {box,beam,ball,post,chair,book,crock,wood,dark,edge,cloth}=k;
  const z=-d*.197, y=.797, deep=d*.47;
  for (const x of [-w*.40,w*.40]) for (const p of [z-deep*.37,z+deep*.37]) post(x,p,y-.052,.072);
  box(0,y,z,w*.974,.061,deep,edge);
  box(0,y-.101,z,w*.854,.126,deep*.86,wood);
  for (const x of [-w*.207,w*.207]) {
    box(x,y-.105,z+deep*.451,w*.378,.087,.041,dark);
    ball(x,y-.099,z+deep*.49,.043,.043,.034,BRASS);
  }
  box(w*.08,y+.044,z+.065,w*.51,.022,deep*.618,LEATHER);
  box(w*.087,y+.057,z+.035,w*.319,.009,deep*.396,LINEN,-.08);
  for (let i=0;i<5;i++) box(w*.091,y+.063,z+.022+i*.016,w*(.195+(i%2)*.052),.003,.004,CANVAS,-.08);
  book(-w*.278,y+.039,z-.071,w*.21,deep*.38,cloth,-.23);
  crock(w*.326,y+.032,z-.092,.032,.079,IRON);
  beam([w*.32,y+.103,z-.09],[w*.24,y+.291,z-.164],.012,.013,LINEN);
  const lx=-w*.387,lz=z+.024;
  box(lx,y+.063,lz,.081,.043,.067,BRASS);
  box(lx,y+.17,lz,.028,.173,.028,LINEN);
  ball(lx,y+.271,lz,.021,.041,.022,'#e6af58');
  chair(w*.07,d*.267,Math.PI+((seed%5)-2)*.077);
}

function workbench(k,w,d,kind,seed) {
  const {box,beam,ball,post,chair,cylinder,hoop,crock,book,wood,dark,edge,cloth}=k;
  const sewing=kind==='sewingBench';
  const z=sewing?-d*.178:-d*.05, y=.79, deep=d*(sewing?.54:.77);
  for (const x of [-w*.398,w*.398]) {
    for (const p of [z-deep*.32,z+deep*.32]) post(x,p,y-.067,.086);
    box(x,.214,z,.073,.090,deep*.83,dark);
  }
  box(0,.215,z,w*.773,.095,.079,wood);
  box(0,y,z,w*.981,.112,deep,edge);
  box(0,y-.104,z,w*.88,.087,deep*.842,wood);
  if (sewing) {
    box(w*.092,y+.062,z,w*.52,.021,deep*.82,cloth,.07);
    box(w*.28,y+.068,z+.06,w*.29,.025,deep*.66,LINEN,.036);
    for(let j=0;j<5;j++) box(w*.116+j*.038,y+.078,z-.041,.012,.008,deep*.71,CLOTH[(seed+j)%CLOTH.length],-.11);
    for(let j=0;j<4;j++){
      const x=-w*.35+j*.093;
      cylinder(x,y+.099,z-.105,.050,.087,.050,CLOTH[(seed+j+2)%CLOTH.length],1,10);
      cylinder(x,y+.15,z-.105,.067,.016,.067,CANVAS,1,10);
    }
    beam([-.052,y+.08,z+.118],[.045,y+.09,z+.154],.018,.016,IRON);
    beam([-.039,y+.079,z+.16],[.044,y+.079,z+.142],.015,.013,IRON);
    hoop(.065,y+.084,z+.137,.025,.17,BRASS);
    chair(w*.062,d*.265,Math.PI,false,.86);
  } else {
    box(w*.32,y+.038,z+deep*.44,w*.29,.139,.096,IRON);
    box(w*.32,y+.044,z+deep*.49,w*.24,.049,.071,wood);
    beam([w*.320,y-.008,z+deep*.48],[w*.383,y+.106,z+deep*.485],.027,.026,IRON);
    ball(w*.383,y+.106,z+deep*.485,.041,.044,.041,BRASS);
    for(let j=0;j<3;j++){
      const x=-w*.32+j*.09;
      box(x,y+.066,z-.01,.048,.028,deep*.66,j%2?wood:CANVAS,-.13+j*.07);
    }
    for(const [j,angle] of [-.33,.048,.21].entries()){
      const x=w*(-.06+.087*j);
      beam([x,y+.08,z-.012],[x+angle*.14,y+.082,z+.119],.021,.023,IRON);
      box(x+angle*.155,y+.085,z+.139,.038,.037,.073,dark,angle);
    }
    book(w*.333,y+.059,z-.11,w*.14,.134,LEATHER);
  }
}

function pottersWheel(k,w,d) {
  const {box,beam,post,chair,cylinder,hoop,crock,bowl,wood,dark,edge,clay}=k;
  const x=-w*.12,z=-d*.091;
  for(const i of [-1,1]) for(const j of [-1,1]) {
    const px=x+i*.249, pz=z+j*.205;
    beam([px,0,pz],[x+i*.19,.686,z+j*.168],.070,.065,wood);
    post(px,pz,.152,.075);
  }
  cylinder(x,.126,z,.564,.072,.564,dark,1,16);
  cylinder(x,.404,z,.075,.57,.075,IRON,1,10);
  cylinder(x,.699,z,.535,.074,.535,edge,1,18);
  hoop(x,.734,z,.246,.033,dark);
  for(let j=0;j<4;j++) hoop(x,.735,z,.2-j*.035,.016,dark);
  crock(x,.741,z,.107,.245,clay);
  box(w*.336,.36,d*.088,.248,.045,.233,wood);
  bowl(w*.336,.386,d*.085,.08,clay);
  chair(w*.18,d*.310,Math.PI,true,.68);
}

function spinning(k,w,d) {
  const {box,beam,hoop,cylinder,post,wood,dark,edge,cloth}=k;
  for(const x of [-w*.34,w*.34]) for(const z of [-d*.31,d*.31]) post(x,z,.23,.053);
  box(0,.218,0,w*.91,.064,d*.78,wood);
  for(const x of [-w*.22,w*.16]) beam([x,.23,0],[w*.035,.674,-.012],.049,.061,dark);
  const x=w*.038,y=.647,z=-d*.02,r=.281;
  hoop(x,y,z,r,.087,edge,true);
  hoop(x,y,z-.004,r*.90,.049,dark,true);
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5;
    beam([x,y,z],[x+r*.94*Math.cos(a),y+r*.94*Math.sin(a),z],.022,.023,wood);
  }
  hoop(x,y,z+.016,.044,.267,dark,true);
  box(-w*.283,.42,0,.055,.38,.056,wood);
  cylinder(-w*.316,.63,0,.075,.15,.075,cloth,1,10);
  beam([-w*.31,.63,0],[x,.665,z],.011,.012,LINEN);
  box(w*.22,.177,d*.236,.126,.027,d*.397,edge,.08);
}

function counter(k,w,d,seed) {
  const {box,crock,bowl,cup,beam,wood,dark,edge}=k;
  box(0,.06,0,w*.91,.12,d*.86,dark);
  box(0,.48,0,w*.91,.77,d*.78,wood);
  for (const x of [-w*.29,0,w*.29]) {
    box(x,.464,d*.409,w*.258,.605,.033,dark);
    box(x,.464,d*.432,w*.218,.530,.021,edge);
  }
  box(0,.912,0,w*.99,.089,d*.97,edge);
  box(0,.844,d*.416,w*.91,.047,.044,dark);
  bowl(-w*.309,.967,.01,.125,k.clay,true);
  crock(w*.292,.965,-.054,.092,.238,k.clay,true);
  cup(-w*.112,.965,-.051,.049);
  box(w*.076,.988,-.031,.157,.046,.15,IRON);
  beam([w*.074,.997,-.031],[w*.074,1.175,-.031],.024,.023,BRASS);
  beam([w*.074-.109,1.175,-.031],[w*.074+.109,1.175,-.031],.017,.016,IRON);
  for(const sign of [-1,1]) {
    beam([w*.074+sign*.106,1.174,-.034],[w*.074+sign*.109,1.078,-.034],.008,.008,IRON);
    bowl(w*.074+sign*.11,1.026,-.033,.064,seed%2?BRASS:IRON);
  }
}

function storage(k,w,d,kind,seed) {
  const {box,ball,cylinder,hoop,beam,wood,dark,edge,cloth}=k;
  const shades=[dark,wood,edge,'#936644','#ad7951','#6d4d38','#a87958'];
  if(kind==='barrels'){
    for(const [i,scale] of [1,.69].entries()){
      const x=i?w*.263:-w*.235,z=i?.024:-.015,r=Math.min(w*.249,d*.414)*scale,h=.861*scale;
      for(const [y,a,b] of [[.15,.85,1],[.49,1,1],[.81,1,.81]]){
        cylinder(x,h*y,z,2*r*a,h*.334,2*r*a,shades[(i+y*100|0)%shades.length],b/a,14);
      }
      cylinder(x,h*.97,z,r*1.57,.032,r*1.57,edge,1,14);
      for(const t of [.15,.325,.65,.88]) hoop(x,h*t,z,r*(t<.32||t>.70?.9:1),.083,IRON);
      for(let j=0;j<14;j++){
        const a=(j+.5)*2*Math.PI/14;
        const vx=Math.cos(a)*r,vz=Math.sin(a)*r;
        beam([x+vx*.887,h*.142,z+vz*.887],[x+vx*.974,h*.429,z+vz*.974],.014,.013,shades[(seed+j)%shades.length]);
        beam([x+vx*.976,h*.475,z+vz*.976],[x+vx*.893,h*.88,z+vz*.893],.014,.013,shades[(seed+j)%shades.length]);
      }
      hoop(x,h*.967,z,r*.76,.064,dark);
      box(x+r*.134,h*.985,z,.067,.018,.033,wood,.13);
    }
  }else if(kind==='crates'){
    for(const [i,[x,z,w2,d2,y,h,angle]] of [
      [-w*.176,-d*.055,w*.63,d*.79,0,.349,-.038],[w*.274,d*.063,w*.44,d*.65,0,.259,.06],
      [-w*.163,-d*.115,w*.47,d*.578,.354,.33,.085],
    ].entries()){
      box(x,y+h/2,z,w2,h,d2,wood,angle);
      for(const t of [.16,.42,.68,.86]){
        box(x,y+h*t,z+d2*.501,w2*.97,.028,.026,shades[(seed+i+(t*12|0))%shades.length],angle);
      }
      for(const side of [-1,1]) box(x+side*w2*.342,y+h*.490,z+d2*.507,.052,h*.96,.042,edge,angle);
      box(x,y+h+.011,z,w2*.98,.027,d2*1.011,edge,angle);
      beam([x-w2*.38,y+h+.027,z-d2*.392],[x+w2*.356,y+h+.027,z+d2*.351],.034,.031,dark);
      box(x+w2*.112,y+h*.58,z+d2*.536,.077,.061,.009,CANVAS,angle);
    }
  }else if(kind==='sacks'){
    for(const [i,scale] of [1,.71,.58].entries()){
      const mat=['#ae9572','#ba9b75','#c2ac83'][i],x=w*(-.245+i*.259),z=i%2?d*.153:-d*.11;
      ball(x,.233*scale,z,w*.464*scale,.477*scale,d*.681*scale,mat);
      ball(x,.430*scale,z,.183*scale,.196*scale,.173*scale,mat);
      cylinder(x,.516*scale,z,.126*scale,.081*scale,.126*scale,mat,.88,10);
      hoop(x,.485*scale,z,.063*scale,.172,LEATHER);
      beam([x+.068,.49*scale,z],[x+.14,.444*scale,z+.036],.012,.012,LEATHER);
      for(const dx of [-.045,.051]) beam([x+dx,.18*scale,z+d*.266*scale],[x+dx*.65,.359*scale,z+d*.211*scale],.010,.011,LINEN);
    }
  }else{
    for(const [i,scale] of [1,.78].entries()){
      const x=w*(i?.253:-.239),z=i?.02:-.018,r=Math.min(w*.239,d*.463)*scale,h=.274*scale;
      cylinder(x,h*.48,z,r*1.46,h*.956,r*1.46,'#aa8554',1.36,14);
      cylinder(x,h*.924,z,r*1.78,.025,r*1.78,dark,1,14);
      for(let j=0;j<5;j++) hoop(x,.046*scale+j*.049*scale,z,r*(.73+j*.064),.062,shades[(j+2)%shades.length]);
      for(let j=0;j<12;j++){
        const angle=j*Math.PI/6, dx=Math.cos(angle)*r,dz=Math.sin(angle)*r;
        beam([x+dx*.71,.024,z+dz*.71],[x+dx,.251*scale,z+dz],.014,.015,edge);
      }
      hoop(x,h*.97,z,r*.98,.122,edge);
      hoop(x,h*.876,z,r*.84,.073,wood,true);
      if((seed+i)%2===0){
        box(x,h+.02,z,r*1.39,.081,r*1.43,cloth,.095);
        box(x+r*.33,h-.015,z+r*.66,r*.78,.154,.043,LINEN,.089);
      }else{
        for(let j=0;j<5;j++) ball(x+r*.53*Math.cos(j*2.4),h+.018,z+r*.54*Math.sin(j*2.4),r*.56,r*.54,r*.57,j%2?'#976745':'#bb9254');
      }
    }
  }
}

function barrelRack(k,w,d) {
  const {box,beam,hoop,post,horizontalCylinder,ball,wood,dark,edge}=k;
  const front=d*.38;
  for (const x of [-w*.413,w*.413]){
    for(const z of [-front,front]) post(x,z,1.23,.072);
    for(const y of [.12,.604,1.14]) box(x,y,0,.084,.072,d*.91,wood);
  }
  for(const y of [.16,.71,1.22]) box(0,y,-d*.031,w*.96,.068,d*.87,edge);
  for(const x of [-w*.422,w*.422]){
    beam([x,.151,-front*.95],[x,.61,front*.83],.043,.043,dark);
    beam([x,.651,front*.85],[x,1.145,-front*.94],.043,.043,dark);
  }
  for(const [i,[x,y,r]] of [[-w*.234,.418,.205],[w*.215,.411,.193],[0,.944,.182]].entries()){
    for(const [z,scale,taper] of [[-.138,.90,1.11],[0,1,1],[.133,1,.90]]){
      horizontalCylinder(x,y,z,r*2*scale,.143,i%2?wood:edge,taper);
    }
    for(const z of [-.205,-.112,.112,.207]) hoop(x,y,z,r*(Math.abs(z)>.2?.895:1),.086,IRON,true);
    horizontalCylinder(x,y,.220,r*1.57,.024,dark,1);
    for(let n=0;n<5;n++){
      const off=(n-2)*r*.29;
      box(x,y+off,.237,r*1.35*Math.sqrt(1-(off/r)**2),.011,.008,n%2?wood:edge);
    }
    if(i===0){
      beam([x,y-.088,.231],[x,y-.088,.291],.031,.033,BRASS);
      beam([x,y-.088,.289],[x,y-.134,.289],.019,.021,IRON);
      ball(x,y-.068,.277,.033,.028,.023,BRASS);
    }else ball(x,y,.240,.043,.041,.020,wood);
  }
}

function hangingRack(k,w,d,coat=false) {
  const {box,ball,beam,post,hoop,wood,dark,edge,cloth}=k;
  const rail=coat?1.44:1.16;
  for(const sign of [-1,1]){
    const x=w*.385*sign;
    box(x,.071,0,.104,.137,d*.85,dark);
    post(x,-d*.231,rail+.069,.072);
  }
  box(0,rail,-d*.20,w*.949,.069,.078,wood);
  box(0,rail+.094,-d*.25,w*.913,.041,.097,edge);
  box(0,.266,-d*.135,w*.846,.053,.098,dark);
  for(const [i,fx] of [-.32,-.115,.093,.28].entries()){
    const x=fx*w;
    beam([x,rail-.026,-d*.167],[x,rail-.086,d*.122],.023,.019,IRON);
    ball(x,rail-.072,d*.155,.04,.041,.039,BRASS);
    if(coat&&i!==2){
      const hang=i===0?.36:.50,color=i===0?cloth:i===1?CANVAS:'#73634e';
      box(x,rail-hang*.51,-d*.026,.104,hang,.057,color,(i-1)*.18);
      box(x+.024,rail-hang*.58,d*.042,.052,hang*.8,.033,LINEN,.09);
      continue;
    }
    if(i===0||i===3){
      const s=coat?.73:1;
      beam([x,rail-.081,d*.113],[x+.025,rail-.32*s,d*.095],.025,.022,IRON);
      hoop(x+.025,rail-.328*s,d*.095,.060*s,.21,BRASS,true);
    }else if(!coat){
      beam([x,rail-.091,d*.108],[x-.052,rail-.344,d*.107],.033,.029,wood);
      box(x-.049,rail-.348,d*.11,.101,.083,.017,i%2?IRON:LEATHER,-.21);
    }
  }
  if(coat) ball(w*.322,rail+.051,d*.096,.173,.125,.157,'#916445');
}

function drawItem(model,item,base) {
  const k=tools(model,item,base),{kind,width:w,depth:d,height:h,seed}=item;
  switch(kind){
    case 'bed': case 'doubleBed': case 'narrowBed': bed(k,w,d,kind==='doubleBed'); break;
    case 'table': case 'smallTable': table(k,w,d,kind==='smallTable',seed); break;
    case 'hearth': hearth(k,w,d,h); break;
    case 'stove': stove(k,w,d,h); break;
    case 'cupboard': case 'wardrobe': case 'shelf': case 'pantryShelf': case 'sideboard':
    case 'bookcase': case 'display': case 'linenShelf': cupboard(k,w,d,h,kind,seed); break;
    case 'bench': case 'settle': bench(k,w,d,kind==='settle'); break;
    case 'chest': case 'narrowChest': chest(k,w,d,h,seed); break;
    case 'stool': k.chair(0,0,.019,true); break;
    case 'smallSeat': {
      for(const x of [-w*.35,w*.35]) for(const z of [-d*.29,d*.29]) k.post(x,z,.42,.043);
      k.box(0,.426,0,w*.96,.058,d*.94,k.edge);
      k.box(0,.465,.01,w*.86,.035,d*.80,k.cloth);
      k.box(0,.205,.018,w*.79,.042,.053,k.dark);
      break;
    }
    case 'bedside': case 'washstand': smallStand(k,w,d,h,kind); break;
    case 'spinningWheel': spinning(k,w,d); break;
    case 'desk': writingDesk(k,w,d,seed); break;
    case 'workbench': case 'sewingBench': workbench(k,w,d,kind,seed); break;
    case 'pottersWheel': pottersWheel(k,w,d); break;
    case 'counter': counter(k,w,d,seed); break;
    case 'coatRack': case 'rack': hangingRack(k,w,d,kind==='coatRack'); break;
    case 'barrels': case 'crates': case 'sacks': case 'baskets': storage(k,w,d,kind,seed); break;
    case 'barrelRack': barrelRack(k,w,d); break;
  }
}

const PLANKS = ['#b78d62','#bd956a','#a9845f','#c09b73','#a47d57','#c6a279','#b5916c'];
const SLATES = ['#908977','#a39983','#9a9383','#ab9b81','#897e6c','#b2a994'];
const WALL_DARK = '#70604d';

function deckParts(room, stair, hasOpening) {
  const local = room.polygon.map(stair.project);
  return room.hall && hasOpening ? [
    clipPlan(local,1,0,-1), clipPlan(local,1,stair.width,1),
    clipPlan(clipPlan(clipPlan(local,1,0,1),1,stair.width,-1),0,stair.cutStart,-1),
    clipPlan(clipPlan(clipPlan(local,1,0,1),1,stair.width,-1),0,stair.run,1),
  ].filter(p => p.length > 2) : [local];
}

function floorFinish(model, room, stair, upper) {
  const parts = deckParts(room,stair,upper);
  const stone = ['Wohnküche','Vorratskammer','Speisekammer','Getränkelager','Wachstube'].includes(room.use);
  const palette = stone ? SLATES : PLANKS, depth = stone ? .47 : .233, span = stone ? .56 : 2.74;
  const world = ([u,v]) => stair.at(u,v);
  const y = room.level + .009;
  for (const q of parts) {
    const zs = q.map(p=>p[1]), xs = q.map(p=>p[0]);
    const min = Math.min(...xs), max = Math.max(...xs);
    for(let row=Math.floor(Math.min(...zs)/depth);row<=Math.floor(Math.max(...zs)/depth);row++){
      const left=row*depth+.006;
      const board=clipPlan(clipPlan(q,1,left,1),1,left+depth-.012,-1);
      if(board.length<3) continue;
      const offset=stone ? (row%2)*.28 : (pick(room.seed,row)*span);
      for(let j=Math.floor((min-offset)/span);j<=(max-offset)/span;j++){
        const from=offset+j*span+.004;
        const plank=clipPlan(clipPlan(board,0,from,1),0,from+span-.010,-1);
        model.plane(plank.map(world),y,palette[Math.floor(pick(room.seed+row*11,j)*palette.length)]);
      }
    }
  }
}

function ceilingFinish(model, room, stair, rise, hasOpening) {
  const top = room.level+rise-.195;
  const paint = ['#b9a68b','#aa9376','#bea788'];
  const world = ([u,v])=>stair.at(u,v);
  for(const q of deckParts(room,stair,hasOpening)){
    model.plane(q.map(world),top,paint[Math.floor(pick(room.seed,73)*paint.length)],-1);
    if(rise<2.36) continue;
    const coords=q.map(p=>p[0]);
    const stride=room.hall?1.03:.93;
    const first=Math.floor((Math.min(...coords)+.22)/stride)*stride;
    const last=Math.max(...coords)-.24;
    for(let u=first;u<last;u+=stride){
      const width=room.hall?.105:.135;
      const strip=clipPlan(clipPlan(q,0,u-width/2,1),0,u+width/2,-1);
      if(strip.length<3) continue;
      const zs=strip.map(p=>p[1]), lo=Math.min(...zs), hi=Math.max(...zs);
      if(hi-lo<.65) continue;
      const p=stair.at(u,lo), tail=stair.at(u,hi);
      const basis=tools(model,{center:p,u:stair.u,v:stair.v.map(n=>-n),seed:room.seed},room.level);
      basis.beam([0,top-room.level-.062,0],[0,top-room.level-.062,-length(p,tail)],width,.12,basis.dark);
    }
  }
}

function rug(model,room,axes) {
  if(room.hall || !['Stube','Gaststube','Schlafstube','Fremdenkammer','Lesestube','Kontor'].includes(room.use)) return;
  const furniture = room.items.find(item=>['smallTable','table','desk','bench','settle'].includes(item.kind));
  const center=furniture?.center??centerOf(room.polygon), u=furniture?.u??axes.u, v=furniture?.v??axes.v;
  const p=(x,z)=>add(add(center,u,x),v,z);
  let w=Math.min(1.00,Math.sqrt(room.size)*.24), d=Math.min(1.25,w*1.23);
  const fits=()=>[p(-w,-d),p(w,-d),p(w,d),p(-w,d)].every(point=>containsPoint(point,room.polygon));
  for(let i=0;i<5&&!fits();i++){
    w*=.79;d*=.79;
  }
  if(w<.45 || !fits()) return;
  const paint=(x,z,width,depth,y,color)=>model.plane([p(x,z),p(x+width,z),p(x+width,z+depth),p(x,z+depth)],room.level+y,color);
  const wool=CLOTH[Math.floor(pick(room.seed,18)*CLOTH.length)];
  paint(-w,-d,w*2,d*2,.016,WALL_DARK);
  paint(-w+.075,-d+.088,w*2-.15,d*2-.176,.019,wool);
  for(const x of [-w+.114,w-.137]) paint(x,-d+.11,.025,d*2-.22,.022,CANVAS);
  for(const z of [-d+.146,d-.17]) paint(-w+.116,z,w*2-.232,.026,.022,CANVAS);
  for(let j=-1;j<=1;j++){
    const z=j*d*.44;
    model.plane([p(0,z-.20),p(w*.38,z),p(0,z+.20),p(-w*.38,z)],room.level+.024,LINEN);
    model.plane([p(0,z-.12),p(w*.25,z),p(0,z+.12),p(-w*.25,z)],room.level+.025,darkRug(wool));
  }
  for(const z of [-d-.030,d-.010]){
    for(let i=0;i<21;i++) paint(-w+.04+i*(w*2-.09)/20,z,.013,.034,.018,CANVAS);
  }
}

const darkRug = color => color==='#963f38' ? '#6b302b' : '#56504b';

function roomDetails(model,room,rise) {
  const polygon=ccw(room.polygon);
  const rim=polygon.map((a,i)=>[a,polygon[(i+1)%polygon.length]]).sort((a,b)=>length(...b)-length(...a));
  const [p,q]=rim[0], direction=[(q[0]-p[0])/length(p,q),(q[1]-p[1])/length(p,q)];
  rug(model,room,{u:direction,v:[-direction[1],direction[0]]});
  const wallPieces = [];
  const keep = room.hall ? 2 : room.items.length < 3 ? 4 : 3;
  const woodLining = /Schlaf|Stube|Kontor|Laden|Fremden|Wäsche/.test(room.use) || room.use==='Kammer';
  for (const [side,[a,b]] of rim.entries()) {
    const span=length(a,b);
    if(span<.83) continue;
    const u=[(b[0]-a[0])/span,(b[1]-a[1])/span],v=[-u[1],u[0]];
    const battens=Math.max(2,Math.ceil(span/(woodLining?.37:.53)));
    const bay=span/battens;
    if(!room.hall) for(let n=0;n<battens;n++){
      const p=lerp(a,b,(n+.5)/battens);
      if(room.access.some(portal=>length(p,portal.point)<portal.width/2+bay/2+.13)) continue;
      const k=tools(model,{center:add(p,v,.071),u,v,seed:room.seed+side*36+1},room.level);
      if(woodLining){
        const paint=room.use==='Kontor'||room.use==='Lesestube'?'#697667':k.wood;
        k.box(0,.269,0,bay-.027,.521,.048,paint);
        k.box(0,.292,.026,bay-.076,.392,.012,room.use==='Kontor'?'#778375':k.dark);
        k.box(0,.539,0,bay-.004,.062,.075,k.edge);
      }else{
        k.box(0,.126,0,bay-.018,.246,.035,n%2?'#938773':'#a39882');
        k.box(0,.255,.003,bay-.007,.024,.041,'#b0a18a');
      }
    }
    if(wallPieces.length>=keep) continue;
    for(const t of [.50,.25,.77,.38,.63]){
      if(Math.min(t,1-t)*span<.30) continue;
      const at=lerp(a,b,t),center=add(at,v,.10);
      if(room.access.some(portal=>length(center,portal.point)<portal.width/2+.35)||
        room.windows.some(window=>distanceToEdge(center,window.a,window.b)<.40)||
        room.items.some(item=>item.height>1.22&&length(center,item.center)<.43)||
        wallPieces.some(piece=>length(piece.center,center)<1.0)) continue;
      const place={center,u,v,seed:room.seed+side*36+wallPieces.length};
      wallPieces.push(place);
      if(wallPieces.length>=keep) break;
    }
  }
  for(const [i,place] of wallPieces.entries()){
    const k=tools(model,place,room.level);
    const {box,ball,beam,hoop,cylinder,cup,crock,book,wood,dark,edge,cloth}=k;
    if(i===0){
      const y=Math.min(1.63,rise-.49);
      box(0,y,-.056,.105,.25,.063,dark);
      beam([0,y-.09,-.052],[0,y-.014,.113],.029,.025,IRON);
      cylinder(0,y+.012,.11,.096,.031,.096,BRASS,1,12);
      cylinder(0,y+.105,.11,.044,.156,.044,LINEN,.92,9);
      ball(0,y+.199,.11,.032,.064,.033,'#e6ab58');
      hoop(0,y-.029,.109,.049,.112,IRON);
    }else if(i%3===1){
      const y=room.items.length<3?1.48:1.59;
      box(0,y,0,.47,.049,.202,edge);
      for(const x of [-.163,.163]) beam([x,y-.146,-.082],[x,y-.036,.052],.034,.034,dark);
      if(/Schlaf|Kammer|Stube/.test(room.use)){
        crock(-.113,y+.025,.010,.047,.125,k.clay);
        book(.112,y+.027,.017,.103,.121,cloth);
      }else{
        cup(-.125,y+.026,.008,.045);
        for(const x of [0,.114]) crock(x,y+.024,.011,.038,.149,k.clay,x!==0);
      }
    }else{
      const y=1.51;
      box(0,y,-.061,.41,.069,.055,wood);
      for(const x of [-.14,.02,.13]){
        beam([x,y-.009,-.039],[x,y-.058,.037],.020,.024,IRON);
        if(room.use==='Wohnküche'||room.use==='Vorratskammer'){
          beam([x,y-.073,.035],[x-.009,y-.201,.042],.026,.029,'#9b955b');
          ball(x,y-.194,.043,.059,.15,.048,'#69754f');
          ball(x-.024,y-.165,.052,.056,.11,.044,'#849061');
        }else{
          box(x,y-.20,.04,.091,.22,.045,x<0?LINEN:cloth,-x*.77);
        }
      }
    }
  }
}

export function makeFurnishedStorey(THREE, rooms, stair, floor, rise, ceiling=null) {
  const mesh = new FurnitureMesh(THREE);
  for (const room of rooms) {
    floorFinish(mesh,room,stair,floor>0);
    roomDetails(mesh,room,rise);
    for (const item of room.items) drawItem(mesh,item,room.level);
    if(ceiling) ceilingFinish(mesh,room,stair,rise,ceiling.hasOpening);
    for (const alcove of room.alcoves) {
      floorFinish(mesh,alcove,stair,false);
      floorFinish(mesh,{...alcove,polygon:alcove.connector},stair,false);
      roomDetails(mesh,alcove,rise);
      for (const item of alcove.items) drawItem(mesh,item,room.level);
    }
  }
  return mesh.mesh();
}
