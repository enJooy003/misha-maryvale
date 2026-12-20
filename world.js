import {cat} from "./belka.js?v=0.7.0";
import * as T from './vendor/three.js';
import {dog} from './character.js?v=0.7.0';
import {cityMaterials,signArt,printMaterial} from './materials.js?v=0.7.0';
import {Streets,avenues,groundHeight,welcome,storefront} from './streets.js?v=0.7.0';
import {addLandscape} from './landscape.js?v=0.7.0';
import {car,headlightFill} from './vehicles.js?v=0.7.0';
export {T,dog};
const mats=new Map();
const mat=color=>{if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.82}));return mats.get(color)};
function mesh(parent,geometry,x,y,z,color){
  const m=new T.Mesh(geometry,typeof color==='string'?mat(color):color);m.position.set(x,y,z);
  m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
export function box(parent,x,y,z,w,h,d,color){return mesh(parent,new T.BoxGeometry(w,h,d),x,y,z,color)}
function sphere(parent,x,y,z,rx,ry,rz,color,detail=10){const m=mesh(parent,new T.SphereGeometry(1,detail,7),x,y,z,color);m.scale.set(rx,ry,rz);return m}
function cone(parent,x,y,z,r,h,color,vertices=8){return mesh(parent,new T.ConeGeometry(r,h,vertices),x,y,z,color)}
function cyl(parent,x,y,z,rt,rb,h,color){return mesh(parent,new T.CylinderGeometry(rt,rb,h,14),x,y,z,color)}
export function label(parent,text,x,y,z,width=5,color='#fff2cf',bg='#20333b'){
  const m=mesh(parent,new T.PlaneGeometry(width,width/5),x,y,z,printMaterial(signArt(text,bg,color,1)));
  m.userData.sign=true;m.castShadow=false;return m;
}
const east=Math.PI/2,west=-east,north=Math.PI;
const lots=[
  [-58,-58,24,24,10.5,0,'DESERT MOTEL'],[-15,-58,13,25,11.3,east,'SUNDOWN'],[16,-60,14,22,14.4,west,'RECORDS'],[58,-58,25,25,16.3,0,'PALM HOTEL'],
  [-58,-8,25,25,8.1,east,'SERVICE'],[-58,18,24,13,5.1,east,'LAUNDRY'],[58,-8,25,24,13.8,west,'MARKET'],[58,17,25,15,8.1,west,'LA FONDA'],
  [-58,58,24,24,10.8,north,'FURNITURE'],[-15.6,58,13,26,8.4,east,'CASA DEL SOL'],[15.6,58,13,26,5.1,north,'ROADHOUSE'],[58,58,25,24,9,north,'COFFEE'],
  [-15.6,17.4,13.4,12,8.3,east,'MERCADO'],[15.5,8,12.6,10.5,5.2,west,'BARBER'],[-15.6,-1.6,13.4,15.2,5.8,east,'SUNSET AUTO'],[15.6,-16.3,13.2,12.3,8.3,west,'MOTEL 67'],
  [-15.9,-21.6,12.8,6.65,5.15,east,'TACOS'],[18,21.6,9,5,4.87,0,'CANTINA'],
  [-54,-74.7,16,6.7,6,0,'PANADERIA'],[57,76,15,6,6.5,north,'ARIZONA']
];
export const buildings=lots.map(p=>p.slice(0,5));
export const foods=[{id:'food0',x:7,z:39},{id:'food1',x:18,z:38},{id:'food2',x:29,z:38}];
export const bones=[[-18,39],[-38,10],[-38,-23],[-15,-38],[12,-38],[38,-16],[39,5],[13,17],[-13,-15],[58,33],[-58,-32],[6,66]].map(([x,z],i)=>({id:'bone'+i,x,z}));
export const racePoints=[{x:38,z:0},{x:38,z:-32},{x:0,z:-38},{x:-38,z:-12},{x:-38,z:32},{x:30,z:38}];

function streetscape(scene,s,boxes,software){
  const palms=[],plants=[],planters=[[-18.6,-12.78],[18,-3.9]];
  function solid(kind,x,z,r,minY,h){
    boxes.push({kind,x,z,r,w:r*2,d:r*2,minY,maxY:minY+h});
  }
  function palm(x,z,h,species){palms.push([x,z,h,groundHeight(x,z),species])}
  function cactus(x,z,h){
    // Keep a clear gap at the doghouse approach for reunions with Belka.
    if(x < -38 && x > -41 && z>38 && z<40.5)x-=1.4;
    // Agaves in the two stone planters sit on their soil, not below it.
    for(const [cx,cz] of planters){
      if(Math.hypot(x-cx,z-cz)<2.78){plants.push([x,z,h,.67]);return}
    }
    plants.push([x,z,h,groundHeight(x,z)]);
  }
  for(const row of [
    [-7.5,23,9.6,0],[-6.3,14,9.65,1],[-7.8,6.9,8.95,0],[-6.9,-4,16.65,0],[-7.5,-11.8,9.1,1],[-6.75,-19,11.5,0],
    [12.35,21.6,11.8,0],[6.85,15.4,7.35,1],[8.1,5,14.4,0],[6.4,-5.7,7.8,1],[7.35,-15,12.1,0],[6.8,-23,10.4,0],
    [-7.7,42.4,10.7,1],[9.6,43.56,9.7,0],
  ])palm(...row);
  for(const sign of [-1,1]){
    for(const z of [-71,-57,-43,56,70])palm(sign*(6.55+s.random()*.98),z,8+s.random()*6);
    for(const z of [-73,-51,-20,-4,13,23,52,70])palm(sign*(40.1+s.random()*2.2),z,7+s.random()*6);
    for(const x of [-65,-49,-20,20,47,63]){
      const z=sign*(39.75+s.random()*1.25);palm(x,z,7+s.random()*7);
    }
    for(const z of [-67,-47,-16,4,22,44,63]){
      const x=sign*23.82;palm(x,z,7+s.random()*3);
    }
  }
  for(const [x,z,width=8,depth=3.5] of [[-18,-13],[17,-3],[17.7,15.5],[-16,8.56,7,1.22],[-44,38],[42,41],[19.3,42.4],[-19.8,42.45,7.44],[43.05,.05,3],[-42,-3,7.44],[-45,-42],[46,-41.6],[14,-41],[-15,-42.7]]){
    for(let i=0;i<8;i++){const dx=x+(s.random()-.5)*width,dz=z+(s.random()-.5)*depth;if(groundHeight(dx,dz)>.1)cactus(dx,dz,.37+s.random()*.97);}
  }
  for(const [x,z] of [[-6.95,23.1],[11.3,22.58],[7.06,11.7],[-7.3,6.8],[-7.75,-11.7],[7.1,-15.6],[8.2,43.2],[-7.25,43.2]]){
    s.flat(x,.141,z,2.4,1.8,'#dbbb9d','earth',4);
    for(let i=0;i<6;i++)cactus(x+2*s.random()-1,z+1.6*s.random()-.8,.2+s.random()*.63);
  }
  const trees=[
    [-7.3,12.1,4.85],[6.58,9.3,5.74],[7.3,-1.7,5.1],[-7.14,-14.5,4.87],[10.61,18.8,5.23],
    [6.9,-51,4.7],[-7.28,-48,5.3],[-7.86,49,6.1],[12.35,40.5,4.57],[-19.48,24.95,5.57],
    [-42.1,-43.1,5.93],[-24.1,-21.7,5.1],[40.88,-22.3,5.43],[23.36,-41.7,5.72],
    [-41.38,23.2,6.2],[-24,44.1,4.6],[40.01,13.3,6.08],[41.13,42.01,5.32]
  ].map(([x,z,h])=>[x,z,h,groundHeight(x,z)]);
  // Irregular desert plantings under the sign and at the approaches to the plaza.
  const beds=[[-11.8,24.45,5.85],[-6.98,21.75,1.35],[10.15,23.98,3.8],[7.99,13.92,1.62],
    [13.03,39.12,3.5],[-10.8,39.5,4.92],[-6.8,-23.9,1.34],[9.96,-23.97,4.84],
    [-6.91,44.82,1.4],[39.64,2.9,1.87],[-43.37,-18.54,2.38]];
  for(const [x,z,width] of beds){
    s.flat(x,.139,z,width,1.06,'#cfb397','earth',1.22);
    s.flat(x,.143,z,width*1.41,1.8,'#ffffff','shade');
    for(let i=0;i<Math.round(width*2.4);i++){
      const xx=x+(s.random()-.5)*width,zz=z+s.random()*.77-.38;
      cactus(xx,zz,.34+s.random()**1.36*1.14);
    }
  }
  addLandscape(scene,{palms,plants,trees,software,solid});
  // Lamps bend over the driving lanes; signal masts and street-name blades
  // articulate the nearest junction without blocking the centre sightline.
  const lights={x:[],z:[]};
  // Two changing batches, separate from the baked streets and the always-on
  // lights. Only update their vertex colours at an actual phase transition.
  s.mats.lenses=s.mats.lit;
  function arm(axis,height){
    const metal='#505155';
    s.box(1.64,height-.18,0,3.8,.097,.097,metal);
    s.box(3.21,height-.89,0,.52,1.33,.25,'#302f2b');
    s.box(3.21,height-.89,.153,.39,1.21,.1,'#383633');
    s.box(3.21,height-.89,-.153,.39,1.21,.1,'#383633');
    for(const q of [-1,1])for(let i=0;i<3;i++){
      const cy=height-.51-.386*i,first=s.material('lenses').color.length;
      const ring=(a,r,d)=>[3.21+q*Math.cos(a)*r,cy+Math.sin(a)*r,q*d];
      if(software)s.box(3.21,cy,.222*q,.25,.24,.046,'#ffffff','lenses');
      else for(let j=0;j<12;j++){
        const a=Math.PI*j/6,b=Math.PI*(j+1)/6;
        s.quad('metal',ring(a,.154,.208),ring(b,.154,.208),ring(b,.123,.229),ring(a,.123,.229),'#2d2927');
        s.quad('lenses',ring(a,.121,.23),ring(b,.121,.23),ring(b,.05,.246),ring(a,.05,.246),'#ffffff');
        s.quad('lenses',ring(a,.05,.246),ring(b,.05,.246),ring(b,0,.248),ring(a,0,.248),'#ffffff');
        if(j<6)s.quad('metal',ring(a,.154,.208),ring(a,.145,.422),ring(b,.145,.422),ring(b,.154,.208),'#303332');
      }
      const halo=s.material('signal').color.length;
      s.face(3.21,cy,.269*q,.84,.83,'#ffffff','signal');
      lights[axis].push({i,first,end:s.material('lenses').color.length,halo});
    }
  }
  function lamp(x,z,side,signal=false){
    s.set(x,z,side<0?Math.PI:0);
    const metal='#505155',height=signal?5.8:7.8;
    s.obstacle(boxes,signal?'signal':'lamp',0,0,.49,.49,.095,height+.07);
    s.pole(0,.1,0,.19,.61,'#696359',.145);s.pole(0,.65,0,.106,height-.58,metal,.064);
    s.box(0,.24,0,.49,.3,.49,'#b3a68e');
    s.flat(0,.135,0,1.34,.83,'#ffffff','shade');
    if(signal){
      s.box(.02,4.64,.01,.238,.117,.23,'#817259');
      s.box(.02,5.56,.01,.238,.104,.23,'#817259');
      arm('z',height);
      s.box(.61,3.92,.1,2.02,.405,.1,'#3f5040');s.sign(.61,3.92,.158,1.98,.396,signArt('67th Ave','#22534d','#e9eee2',1));
      s.set(x,z,-side*Math.PI/2);
      arm('x',height-.12);
    }else{
      s.box(.81,height-.03,0,1.76,.08,.102,metal);s.box(1.67,height-.1,0,.88,.18,.38,'#585856');
      s.box(1.69,height-.199,0,.78,.045,.326,'#f8e4bc','lit');
      s.face(1.69,height-.28,.19,2.15,1.28,'#ffb777','glow');
      s.flat(2.4,.017,0,6.6,9.3,'#ac8150','glow');
    }
    s.set(0,0);
  }
  for(const x of [-6.25,6.25])for(const z of [-68,-44,1,46,69])lamp(x,z,-Math.sign(x));
  for(const x of [-39.4,39.4])for(const z of [-72,-44,-7,11,49,71])lamp(x,z,-Math.sign(x));
  for(const cx of [-32,0,32])for(const cz of [-32,32]){
    const offset=cx===0?6.25:7;
    lamp(cx-offset,cz-7,1,true);
    lamp(cx+offset,cz+(cx===0&&cz===32?8.5:7),-1,true);
  }
  // Wires span both cross streets. Their supports stay behind the curbs.
  const utilityRow=[-74,-53,-41,-20,1,21,44,66];
  for(const side of [-1,1])for(let j=0;j<utilityRow.length;j++){
    const x=side*24.95,z=utilityRow[j];
    solid('pole',x,z,.151,.12,8.6);
    s.pole(x,.12,z,.151,8.6,'#64503f',.09);s.box(x,8.15,z,2.2,.116,.122,'#6b5545');
    if(j===0)continue;
    for(const dx of [-.9,.9])for(let i=0;i<7;i++){
      const vertex=(t,off)=>[x+dx+off,8.28-.69*Math.sin(Math.PI*t)+off,z+(utilityRow[j-1]-z)*t];
      const p=vertex(i/7,0),q=vertex((i+1)/7,0),a=vertex((i+1)/7,.025),b=vertex(i/7,.025);
      s.quad('solid',p,q,a,b,'#393435');s.quad('solid',p,b,a,q,'#393435');
    }
  }
  // Fire hydrants, benches, street bins and textured grates.
  for(const [x,z] of [[-6.3,39.3],[6.38,20.5],[23.6,24],[-41.5,-18],[-23,-24],[41.4,-19],[-6.8,-42],[39.8,42]]){
    solid('hydrant',x,z,.235,.12,.81);
    s.pole(x,.121,z,.135,.66,'#963e28',.145);s.pole(x,.7,z,.191,.12,'#ffc471',.18);s.pole(x,.81,z,.17,.12,'#ae452b',.085);
    s.box(x,.57,z,.47,.147,.175,'#c45b37');s.flat(x,.136,z,.97,.64,'#ffffff','shade');
  }
  for(const [x,z] of [[-11.4,-12],[12.18,-5.3],[13,42],[-12.5,41],[-43,-10],[43,9],[24.15,10.5]]){
    boxes.push({kind:'bench',x,z:z-.011,w:2.49,d:.7,minY:.1,maxY:1.37});
    solid('bin',x+1.93,z,.335,.12,.93);
    s.flat(x,.14,z,3.2,1.95,'#ffffff','shade');
    for(let i=0;i<4;i++){s.box(x,.64,z-.29+i*.15,2.49,.082,.135,'#87573c');s.box(x,.82+i*.16,z+.237,2.49,.125,.082,'#905d3e');}
    for(const q of [-1,1]){s.box(x+q*.96,.37,z,.091,.54,.42,'#303335');s.box(x+q*.96,.98,z+.28,.08,.75,.11,'#303335')}
    s.pole(x+1.93,.12,z,.31,.89,'#374e47');s.pole(x+1.93,.96,z,.335,.09,'#252d30',.32);
  }
  for(const [x,z] of planters){
    s.pole(x,.12,z,2.7,.54,'#b69e85',2.76,20);s.pole(x,.51,z,2.88,.18,'#d7c6a9',2.81,20);
    s.flat(x,.67,z,3.97,3.97,'#927864','earth',3);solid('planter',x,z,2.88,.12,.57);
  }
  return lights;
}

function connectSignals(meshes,lights){
  const lamps=meshes.lenses.geometry.attributes.color,glow=meshes.signal.geometry.attributes.color;
  for(const mesh of [meshes.lenses,meshes.signal]){
    mesh.userData.dynamic=true;
    mesh.name='Signal '+(mesh===meshes.signal?'halo':'lenses');
    mesh.receiveShadow=false;
    mesh.geometry.attributes.color.setUsage(T.DynamicDrawUsage);
  }
  const colors=['red','yellow','green'],on=['#ff3118','#ffbf24','#22ff86'].map(c=>new T.Color(c));
  const off=['#461e1b','#402e1e','#163029'].map(c=>new T.Color(c)),black=new T.Color(0);
  const last={};
  function set(axis,color){
    if(last[axis]===color)return;
    const active=colors.indexOf(color);
    for(const {i,first,end,halo} of lights[axis]){
      const c=active===i?on[i]:off[i],bloom=active===i?on[i]:black;
      for(let j=first;j<end;j+=3)c.toArray(lamps.array,j);
      for(let j=halo;j<halo+12;j+=3)bloom.toArray(glow.array,j);
    }
    last[axis]=color;
    lamps.needsUpdate=glow.needsUpdate=true;
  }
  function setSignal(z,x='red'){set('z',z);set('x',x)}
  setSignal('red','red');
  return setSignal;
}
function shelter(scene,boxes){
  const g=new T.Group();g.position.set(-39,.12,43);
  const wood=new T.MeshStandardMaterial({color:'#94775b',roughness:.77});
  box(g,0,.76,0,3.05,1.55,2.59,wood);
  const roof=cone(g,0,1.94,0,2.54,1.15,'#703e2f',4);roof.rotation.y=Math.PI/4;
  box(g,0,.53,-1.32,1.11,1.1,.07,'#261e20');
  for(const x of [-.62,.62])box(g,x,.63,-1.37,.13,1.2,.11,'#f2d2a4');
  box(g,0,1.23,-1.36,1.36,.1,.1,'#e0c398');
  label(g,'MISHA',0,1.57,-1.44,1.77,'#ffe6a7','#603f30').rotation.y=Math.PI;
  scene.add(g);boxes.push({kind:'shelter',x:-39,z:42.935,w:3.05,d:2.73,minY:.1,maxY:2.64});return g;
}
function collectables(scene,software){
  const pickups=[];
  for(const f of foods){
    const g=new T.Group();cyl(g,0,.174,0,.416,.53,.32,'#954833');cyl(g,0,.338,0,.443,.45,.071,'#d8b381');
    cyl(g,0,.373,0,.383,.37,.036,'#674230');
    for(let i=0;i<(software?5:12);i++)sphere(g,Math.sin(i*2.7)*.244,.39+Math.cos(i)*.035,Math.cos(i*2.7)*.231,.119,.086,.117,i%2?'#a46737':'#7b492a',6);
    g.position.set(f.x,groundHeight(f.x,f.z),f.z);scene.add(g);pickups.push({...f,type:'food',mesh:g});
  }
  const boneGeo=new T.SphereGeometry(.142,7,5),shaft=new T.CylinderGeometry(.098,.098,.78,9);shaft.rotateZ(Math.PI/2);
  const gold=new T.MeshStandardMaterial({color:'#efba53',emissive:'#5c3109',roughness:.28,metalness:.25});
  for(const b of bones){
    const g=new T.Group();mesh(g,shaft,0,0,0,gold);
    for(const x of [-.384,.384])for(const z of [-.093,.093])mesh(g,boneGeo,x,0,z,gold);
    g.position.set(b.x,.8,b.z);scene.add(g);pickups.push({...b,type:'bone',mesh:g});
  }
  return pickups;
}
export function makeWorld(scene,{software=false}={}){
  const boxes=[],traffic=[];
  const sun=new T.DirectionalLight('#ffce91',3.3);
  sun.position.set(-62,38,-55);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-76,right:76,top:76,bottom:-76,near:1,far:196});sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00032;sun.shadow.normalBias=.027;
  scene.background=new T.Color('#b6c8df');scene.fog=new T.Fog('#d5b9a2',44,151);
  scene.add(new T.HemisphereLight('#cfdeff','#805746',1.22),sun);
  const surfaces=cityMaterials(software),s=new Streets(scene,surfaces,software);
  avenues(s);lots.forEach((b,i)=>storefront(s,b,i,boxes));welcome(s,boxes);
  const lights=streetscape(scene,s,boxes,software),setSignal=connectSignals(s.finish(),lights);
  const colors=['#963b31','#ced1c8','#26435c','#c99963','#7e858a','#2e353f','#a6573c','#e4dfd4','#536865'];
  const parked=[[-4.27,19,0],[4.28,7,1],[-4.18,-9,2],[4.23,-18,0],[-4.05,52,1],[4.2,62,2],[-36.4,-16,0],[36.46,-5,1],[-27.6,12,2],[27.73,54,0],[-36.52,-58,1],[36.46,65,2]];
  parked.forEach(([x,z,style],i)=>{
    const g=car(colors[(i+2)%colors.length],style,software);g.position.set(x,0,z);g.rotation.y=x<0?Math.PI:0;scene.add(g);
    boxes.push({x,z,w:2.4,d:4.8,kind:'parked',minY:0,maxY:[1.49,1.79,1.35][style]});
  });
  const driving=[
    [-1.47,9,0,6.8,1,1],[1.47,15,1,7.1,-1,5],[1.47,-14,0,6.1,-1,6],
    [-33.54,-42,2,7.4,1,8],[30.46,-48,1,6.4,1,2],[33.54,48,0,7.2,-1,3],[-30.46,65,0,7.3,-1,4],
    [12,33.54,0,6.3,1,0],[-13,30.46,1,7,-1,7],[-70,-30.46,2,7.6,1,5],[70,-33.54,0,6.7,-1,4]
  ];
  // A second wave starts upstream, beyond the fog.
  for(const [x,z,style,speed,direction,id] of driving.slice()){
    const across=Math.abs(z)===33.54||Math.abs(z)===30.46;
    driving.push([x-(across?direction*182:0),z-(across?0:direction*182),(style+1)%3,speed,direction,(id+4)%colors.length]);
  }
  for(const [x,z,style,speed,direction,id] of driving){
    const axis=Math.abs(z)===33.54||Math.abs(z)===30.46?'x':'z';
    const g=car(colors[id],style,software,true);g.position.set(x,0,z);
    g.rotation.y=axis==='x'?-direction*Math.PI/2:direction===1?Math.PI:0;
    scene.add(g);traffic.push({mesh:g,speed,direction,axis});
  }
  const home=shelter(scene,boxes),pickups=collectables(scene,software),buddy=cat();
  buddy.position.set(39,groundHeight(39,18),18);buddy.rotation.y=.6;scene.add(buddy);
  const buddyLabel=label(scene,'БЕЛКА',39,1.6,18,1.68,'#fff3d7','#3c706c');
  const marker=new T.Group();
  const ring=mesh(marker,new T.TorusGeometry(1.4,.043,8,56),0,0,0,new T.MeshBasicMaterial({color:'#ffcb63',toneMapped:false,transparent:true,opacity:.83}));
  ring.rotation.x=Math.PI/2;scene.add(marker);
  const raceGate=new T.Group();mesh(raceGate,new T.TorusGeometry(2.5,.099,8,48,Math.PI),0,.2,0,new T.MeshBasicMaterial({color:'#72f2d5'}));scene.add(raceGate);raceGate.visible=false;
  const barkRing=mesh(scene,new T.RingGeometry(.9,1,48),0,.25,0,new T.MeshBasicMaterial({color:'#fff0b3',transparent:true,opacity:0,side:T.DoubleSide}));barkRing.rotation.x=-Math.PI/2;
  return {boxes,traffic,pickups,home,buddy,buddyLabel,marker,raceGate,barkRing,sun,groundHeight,setSignal,setTime(index){
    surfaces.setTime(index);headlightFill.visible=index!==0;headlightFill.opacity=index===2?.94:.48;
  }};
}
