import {createTraffic} from '../traffic.js';
import {makeWorld,T} from '../world.js';
import assert from 'node:assert/strict';
globalThis.document={createElement(type){
const c={width:512,height:512}; const ctx=new Proxy({canvas:c,getImageData(x,y,w,h){return {data:new Uint8ClampedArray(4*w*h)}},createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}}}, {get(t,key){return key in t?t[key]:()=>{}}});
c.getContext=()=>ctx;return c;
}};
T.TextureLoader.prototype.load=()=>new T.Texture();
const scene=new T.Scene(),world=makeWorld(scene,{software:false}),sim=createTraffic(world),{bodies}=sim;
const dog=(x,z,vx=0,vz=0)=>({x,z,vx,vz,radius:.62});
console.log('cars',bodies.length);
for(const c of bodies) {
  const horizontal=c.axis==='x';
  for(const s of world.boxes){
    if(((horizontal?Math.abs(s.z-c.z):Math.abs(s.x-c.x)))< (horizontal?s.d:s.w)*.5+1.2)throw Error('lane contact '+JSON.stringify([s,c]));
  }
}
function check(n,scenario,period=0) {
  const d=1/90;
  let minGap=Infinity,minDogGap=Infinity,redCount=0,stops=0,minAcceleration=0,minV=Infinity,maxV=0,maxPitch=0;
  let dogs=scenario(0);
  sim.reset(dogs);
  for(let i=0;i<90*n;i++){
    const previous=bodies.map(c=>({...c}));
    dogs=scenario(i*d);
    sim.step(d,dogs);
    for(let k=0;k<bodies.length;k++){
      const c=bodies[k],p=previous[k],ap=(c.speed-p.speed)/d;
      if(p.speed>.01&&c.speed===0)stops++;
      minAcceleration=Math.min(minAcceleration,ap);
      minV=Math.min(minV,c.speed);maxV=Math.max(maxV,c.speed);
      maxPitch=Math.max(maxPitch,Math.abs(world.traffic[k].mesh.children[0].rotation.x));
      for(let j=0;j<k;j++){
        const o=bodies[j];
        const gap=Math.max(Math.abs(c.x-o.x)-(c.w+o.w)/2,Math.abs(c.z-o.z)-(c.d+o.d)/2);
        if(gap<-.00001)throw Error('vehicle overlap t='+i/90+JSON.stringify([c,o]));
        minGap=Math.min(minGap,gap);
      }
      for(const dog of dogs){
        const dx=Math.abs(dog.x-c.x)-c.w/2,dz=Math.abs(dog.z-c.z)-c.d/2;
        const gap=Math.hypot(Math.max(0,dx),Math.max(0,dz))-dog.radius;
        minDogGap=Math.min(minDogGap,gap);
      }
      if(sim.signal(c.axis)==='red'){
        for(const road of (c.axis==='x'?[-32,0,32]:[-32,32])){
          const stop=road*c.direction-(road===0?6.76:7.26)-2.4;
          if(c[c.axis]*c.direction>stop&&p[c.axis]*c.direction<=stop)redCount++;
        }
      }
    }
    if(period===1&&i%90===0)console.log(i/90,sim.signal(),sim.signal('x'),'z0',bodies[0].z.toFixed(2),bodies[0].speed.toFixed(2),'z2',bodies[2].z.toFixed(2),bodies[2].speed.toFixed(2),'x7',bodies[7].x.toFixed(2),bodies[7].speed.toFixed(2));
  }
  assert(redCount===0&&minGap>=0&&minDogGap>=0);
  console.log({n,minGap,minDogGap,minAcceleration,maxPitch,stops,minV,maxV,redCount});
}
check(300,()=>[]);
check(90,()=>[dog(1.47,2),dog(-12,33.54)]);
const first=bodies[0],player=dog(0,40),belka=dog(39,18),list=[player,belka],dt=1/90;
function steps(t){for(let i=0;i<Math.round(90*t);i++)sim.step(dt,list)}
sim.reset(list);steps(6.7);const z0=first.z;assert.equal(first.speed,0);assert(first.braking);assert(first.z<37);
console.log('Misha stop',z0);
player.x=6.01;steps(2);assert.equal(first.z,z0);player.x=7.1;belka.x=0;belka.z=40;steps(2);assert.equal(first.z,z0);
console.log('Belka holds car',first.speed);
belka.x=8;steps(2);assert(first.z>z0+.5);console.log('resumed',first.z,first.speed);
player.x=-10;player.z=31;player.vx=4;belka.x=39;belka.z=18;
sim.reset(list);steps(1.8);
for(let i=0;i<2*90;i++){player.x+=player.vx*dt;sim.step(dt,list)}
player.vx=0;steps(2);
assert(first.z+2.4<player.z-.62);assert.equal(first.speed,0);console.log('cut-in stop',first.z,player.z);
assert(world.traffic[0].mesh.children.find(c=>c.name==='vehicle-brake').visible);
console.log('brake lights',world.traffic[0].mesh.children.find(c=>c.name==='vehicle-brake').visible);
console.log('wheel roll',world.traffic[0].mesh.children.filter(c=>c.name.includes('Axle')).map(c=>c.rotation.x));
player.x=-1.47;player.z=21;player.vz=1.5;sim.reset(list);
let stop=false;
for(let i=0;i<520;i++){player.z+=player.vz*dt;sim.step(dt,list);if(first.speed===0)stop=true}
assert(stop);console.log('jogging dog yields',stop);
console.log('done')
