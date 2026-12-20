import {makeWorld,T} from '../world.js';
import assert from 'node:assert/strict';
globalThis.document={createElement(type){
const c={width:512,height:512}; const ctx=new Proxy({canvas:c,getImageData(x,y,w,h){return {data:new Uint8ClampedArray(4*w*h)}},createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}}}, {get(t,key){return key in t?t[key]:()=>{}}});
c.getContext=()=>ctx;return c;
}};
T.TextureLoader.prototype.load=()=>new T.Texture();
import {createDynamics} from '../dynamics.js';
import {createSimulation,createSpace,STEP} from '../physics.js';
import {createTraffic} from '../traffic.js';
import {createCompanion} from '../companion.js';
function evalScene(software){
 const scene=new T.Scene(),world=makeWorld(scene,{software}),space=createSpace(world.boxes);
 const d=createDynamics(scene,world,software,space),tr=createTraffic(world);
 const sim=createSimulation(world,tr,createCompanion(space),space,d);
 const b=scene.getObjectByName('Fetch ball'),p=b.position;
 
 const start=performance.now();
 let n=0,faults=0,under=0,high=0,wall=0,maxSpeed=0;
 const ctrl={x:0,z:-1,yaw:0,run:false,amount:0};
 for(let shot=0;shot<80;shot++){
   let ang=shot*Math.PI*2/80;
   ctrl.x=Math.sin(ang);ctrl.z=Math.cos(ang);
   sim.reset({x:1.65-ctrl.x*2,z:37.6-ctrl.z*2,friend:false});
   for(let i=0;i<900;i++){
      const x0=p.x,y0=p.y,z0=p.z;
      ctrl.amount=i<(shot%3===0?53:140)?1:0;ctrl.run=shot%3===0;
      sim.advance(STEP,ctrl,false);n++;
      if(!space.clear(p.x,p.z,.103,sim.cars)){
        if(faults<3)console.log('fault',shot,i,p.toArray(),sim.cars.filter(k=>Math.hypot(k.x-p.x,k.z-p.z)<3).map(k=>[k.x,k.z,k.vx,k.vz]));
        if(!space.clear(p.x,p.z,.103))wall++;
        faults++;
      }
      if(p.y<world.groundHeight(p.x,p.z)+.10299)under++;
      high=Math.max(p.y,high);
      maxSpeed=Math.max(Math.hypot(x0-p.x,z0-p.z,y0-p.y)/STEP,maxSpeed);
      assert([p.x,p.y,p.z,b.quaternion.length()].every(Number.isFinite));
    }
 }
 assert(faults===0&&under===0&&high>.2);
 console.log({software,solids:world.boxes.length,n,faults,wall,under,high,maxSpeed,ms:(performance.now()-start)/n});
}
evalScene(false);evalScene(true);
