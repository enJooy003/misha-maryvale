import {makeWorld,T,foods,bones,racePoints} from '../world.js';
import {createSimulation,createSpace,STEP,queueJump,DOG_RADIUS} from '../physics.js';
import {createTraffic} from '../traffic.js';
import {createCompanion} from '../companion.js';
import {strict as assert} from 'node:assert';
// Use the shipped geometry with a no-op canvas for procedural sign paints.
globalThis.document={createElement(){
  const c={width:512,height:512};
  const ctx=new Proxy({canvas:c,getImageData(x,y,w,h){return {data:new Uint8ClampedArray(4*w*h)}},
    createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}}},
    {get(t,key){return key in t?t[key]:()=>{}}});
  c.getContext=()=>ctx;return c;
}};
T.TextureLoader.prototype.load=()=>new T.Texture();
const wait={x:0,z:0,run:false,amount:0,yaw:0};
const dummy={reset(){},step(){},update(){}};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const goal=(a,b,run=true)=>{
  const yaw=Math.atan2(a.x-b.x,a.z-b.z);
  return {x:-Math.sin(yaw),z:-Math.cos(yaw),yaw,amount:1,run};
};
function checkReachable(space){
  const step=.5,N=313,seen=new Uint8Array(N*N);
  const stack=[80*N],centre=Math.floor(N*N/2);
  let count=0;
  seen[centre+stack[0]]=1;
  while(stack.length){
    const id=centre+stack.pop(),ix=id%N,iz=Math.floor(id/N);
    const x=(ix-156)*step,z=(iz-156)*step;
    count++;
    for(const offset of [1,-1,N,-N]){
      const next=id+offset;
      if(seen[next]||next<0||next>=N*N)continue;
      const x1=(next%N-156)*step,z1=(Math.floor(next/N)-156)*step;
      if(Math.abs(x1-x)>step||!space.line(x,z,x1,z1,DOG_RADIUS)||!space.clear(x1,z1))continue;
      seen[next]=1;stack.push(next-centre);
    }
  }
  const targets=[...foods,...bones,...racePoints,{x:39,z:18},{x:-39,z:38},{x:30,z:38}];
  for(const p of targets){
    let reached=false;
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      const x=Math.round(p.x/step)+i,z=Math.round(p.z/step)+j;
      if(seen[centre+x+z*N]&&space.line(x*step,z*step,p.x,p.z,.035))reached=true;
    }
    assert(reached,'Unreachable '+JSON.stringify(p));
  }
  console.log('PASS',count,'reachable cells,',targets.length,'mission and collection sites');
}
function allClear(sim,space){
  for(const a of sim.dogs)assert(space.clear(a.x,a.z,a.radius,sim.cars),'Dog inside obstacle '+[a.x,a.z,sim.time]);
  assert(dist(...sim.dogs)>=DOG_RADIUS*2-.0001,'Dogs overlap');
  for(let i=0;i<sim.cars.length;i++){
    const a=sim.cars[i];
    for(let j=0;j<i;j++){
      const b=sim.cars[j];
      assert(Math.abs(a.x-b.x)>=(a.w+b.w)*.5-.001||Math.abs(a.z-b.z)>=(a.d+b.d)*.5-.001,'Car overlap '+[i,j,sim.time,a.x,a.z,b.x,b.z]);
    }
  }
}
function stop(sim,space,dogIndex){
  sim.reset({x:1.47,z:2,friend:false});
  if(dogIndex===1){
    Object.assign(sim.hero,{x:0,z:40});
    Object.assign(sim.buddy,{x:1.47,z:2});
  }
  const car=sim.cars.find(c=>Math.abs(c.x-1.47)<.01&&c.z>2);
  assert(car,'No approaching vehicle');
  const speeds=[];
  for(let n=0;n<6/STEP;n++){
    sim.advance(STEP,wait,false);allClear(sim,space);
    if(n%45===0)speeds.push(+car.speed.toFixed(2));
  }
  assert(speeds[0]>2&&speeds.some(v=>v>0&&v<speeds[0]));
  assert(car.speed<.01&&car.z>2+car.d/2+DOG_RADIUS);
  const stop=car.z;
  for(let n=0;n<2/STEP;n++)sim.advance(STEP,wait,false);
  assert(Math.abs(car.z-stop)<.005);
  if(dogIndex===0){
    for(let n=0;n<2/STEP;n++){
      if(n===10)queueJump(sim.hero);
      sim.advance(STEP,goal(sim.hero,car),false);allClear(sim,space);
    }
    assert(Math.abs(car.z-sim.hero.z-car.d*.5-DOG_RADIUS)<.01);
    for(let n=0;n<2/STEP;n++){
      sim.advance(STEP,{x:-1,z:0,amount:1,run:true,yaw:0},false);allClear(sim,space);
    }
    for(let n=0;n<4/STEP;n++){sim.advance(STEP,wait,false);allClear(sim,space)}
    assert(car.z<stop-3,'Car failed to resume');
  }
  console.log('PASS brake and hold',dogIndex?'Belka':'Misha',speeds.join(' '),'clear gap',+(stop-2-car.d*.5-DOG_RADIUS).toFixed(2));
}
function randomWalk(sim,space){
  let seed=36512;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  let ticks=0;
  for(let i=0;i<28;i++){
    const z=rand()*142-71;
    sim.reset({x:[-32,32,0,1.47][i%4],z,friend:true});
    let target={x:rand()*90-45,z:rand()*135-67.5};
    for(let t=0;t<27/STEP;t++){
      if(t%129===0)target={x:rand()*96-48,z:rand()*128-64};
      if(t%236===53)queueJump(sim.hero);
      sim.advance(STEP,goal(sim.hero,target),true);
      allClear(sim,space);ticks++;
    }
  }
  console.log('PASS',ticks,'ticks with live traffic, running, jumps and companion');
}
for(const software of [true,false]){
  const world=makeWorld(new T.Scene(),{software}),space=createSpace(world.boxes);
  const sim=createSimulation(world,createTraffic(world),createCompanion(space),space,dummy);
  console.log(software?'Canvas':'WebGL',world.boxes.length,'colliders and',sim.cars.length,'cars');
  checkReachable(space);
  stop(sim,space,0);stop(sim,space,1);
  if(software)randomWalk(sim,space);
}
