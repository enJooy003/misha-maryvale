// Optional WEBGL=1 selects WebGL shapes. PHASE=0,7,17 limits traffic start offsets.
import {createCompanion} from '../companion.js';
import {createSpace,STEP,createSimulation} from '../physics.js';
import {T,makeWorld} from '../world.js';
import assert from 'node:assert/strict';
globalThis.document={createElement(type){
const c={width:512,height:512}; const ctx=new Proxy({canvas:c,getImageData(x,y,w,h){return {data:new Uint8ClampedArray(4*w*h)}},createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}}}, {get(t,key){return key in t?t[key]:()=>{}}});
c.getContext=()=>ctx;return c;
}};
T.TextureLoader.prototype.load=()=>new T.Texture();
const scene=new T.Scene(),software=!process.env.WEBGL;
const world=makeWorld(scene,{software});
const space=createSpace(world.boxes),c=createCompanion(space);
import {createTraffic} from '../traffic.js';
const traffic=createTraffic(world);
import {createDynamics} from '../dynamics.js';
const sim=createSimulation(world,traffic,c,space,createDynamics(scene,world,software,space));
const {hero,buddy}=sim;
const {hypot}=Math;
import {racePoints} from '../world.js';
import {fresh,interact,tickRace,checkpoint} from '../core.js';
const routes=[[37.4,30],[37.4,0],[38.5,-2],[38.5,-8],[37.5,-31],[31,-37],[0,-37],[-30,-37],[-37,-30],[-37,-20],[-38.5,-18],[-38.5,-13],[-37,-11],[-37,31],[-30,37],[30,37]];
const dirs=Array.from({length:8},(_,i)=>({x:Math.round(Math.sin(i*Math.PI/4)),z:Math.round(Math.cos(i*Math.PI/4))}));
// A test driver plans the directional keys only. No writes to positions or time.
function around(a,x,z,cars){
 const r=a.radius;
 if(space.line(a.x,a.z,x,z,r,cars))return [x,z];
 const seen=new Set(),pending=[{x:a.x,z:a.z,p:null,g:0,score:0}];
 let q;
 for(let budget=250;pending.length&&budget>0;){
   let best=0;
   for(let i=1;i<pending.length;i++)if(pending[i].score<pending[best].score)best=i;
   const node=pending[best];pending[best]=pending.at(-1);pending.pop();
   const key=Math.round(node.x/.7)*512+Math.round(node.z/.7);
   if(seen.has(key))continue;
   seen.add(key);budget--;
   if(hypot(node.x-x,node.z-z)<1.9||space.line(node.x,node.z,x,z,r,cars)){q=node;break;}
   for(const dir of dirs){
     const u=node.x+dir.x*.7,v=node.z+dir.z*.7,k=Math.round(u/.7)*512+Math.round(v/.7);
     if(seen.has(k)||!space.line(node.x,node.z,u,v,r,cars))continue;
     const g=node.g+.7*hypot(dir.x,dir.z);
     pending.push({x:u,z:v,p:node,g,score:g+hypot(x-u,z-v)*1.25});
   }
 }
 while(q&&q.p&&!space.line(a.x,a.z,q.x,q.z,r,cars))q=q.p;
 return q&&q.p?[q.x,q.z]:[x,z];
}
// Every 0.1s, choose one of eight legal WASD chords with Shift, camera fixed north.
const timing=[];
for(const phase of (process.env.PHASE?process.env.PHASE.split(',').map(Number):[0,2,5,8,11,14,17,20,25,32,40,50,59])){
 sim.reset({x:30,z:38,friend:true});
 for(let j=0;j<90*phase;j++)sim.advance(STEP,{x:0,z:0,run:false,amount:0,yaw:0},true);
 const state=Object.assign(fresh(),{stage:2,friend:true});assert(interact(state,'race'));
 const path=routes.slice();
 const times=[];
 let peak=0;
 while(state.race){
  let [tx,tz]=path[0];
  const next=racePoints[state.race.next];
  if(Math.abs(tx-hero.x)+Math.abs(tz-hero.z)<4&&hypot(next.x-tx,next.z-tz)<3){tx=next.x;tz=next.z;}
  const [x,z]=around(hero,tx,tz,sim.cars);
  let best=-Infinity,dir;
  for(let d of dirs){
    const len=hypot(d.x,d.z),vx=d.x/len,vz=d.z/len;
    const h=Math.min(1.3,Math.max(.4,hero.speed*.17+.4));
    const u=hero.x+hero.vx*.12,v=hero.z+hero.vz*.12;
    let score=-hypot(x-u-vx*h*1.35,z-v-vz*h*1.35);
    const cast=space.cast(hero.x,hero.z,vx*h,vz*h,hero.radius,sim.cars);
    score-=3*(1-cast.t);
    if(score>best){best=score;dir={x:vx,z:vz,run:true,amount:1,yaw:0};}
  }
  for(let j=0;j<9&&state.race;j++){
    const dt=sim.advance(STEP,dir,true);
    const d=hypot(hero.x-buddy.x,hero.z-buddy.z);
    if(d<1.239||[hero,buddy].some(a=>!space.clear(a.x,a.z,a.radius,sim.cars)))throw Error('clip');
    peak=Math.max(peak,d);
    if(tickRace(state,dt))break;
    const p=racePoints[state.race.next];
    if(hypot(p.x-hero.x,p.z-hero.z)<3){times.push((65-state.race.left).toFixed(2));checkpoint(state,state.race.next);}
  }
  if(hypot(hero.x-tx,hero.z-tz)<1.7&&path.length>1)path.shift();
 }
 assert(state.stage===3&&state.coins===100,'Race timed out at '+[hero.x,hero.z]);
 console.log('PASS six gates, offset',phase,'time',times[5],'peak dog separation',peak.toFixed(2));
 timing.push(+times[5]);
}
assert(Math.max(...timing)<65);
