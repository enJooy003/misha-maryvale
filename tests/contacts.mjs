import {strict as assert} from 'node:assert';
import {createSpace,createDogBody,queueJump,stepDog,STEP,DOG_RADIUS} from '../physics.js';
const terrain=(x,z)=>z<0?.12:0;
const body=(x=0,z=0)=>createDogBody(x,z,0,terrain);
const obstacles=[
  {x:0,z:-3,w:8,d:.05}, // a narrow barrier
  {x:5,z:0,r:.06},       // a pole
  {x:-4,z:4,w:3,d:4},
  {x:5,z:-5,w:1,d:8}
];
const space=createSpace(obstacles);
const a=body();
a.vz=-80;space.move(a,0,-12);
assert(a.z>-3 && a.z< -2.35 && a.vz===0);
assert(!space.line(0,0,0,-8,.1));
assert(space.line(0,0,0,-1,.1));
const b=body();
b.vx=100;space.move(b,13,0);assert(b.x<4.321 && b.x>4.31);
const c=body(-2,0);
space.move(c,5,-4);
assert(Math.abs(c.x-3)<.001 && c.z> -2.36 && c.z<-2.35);
assert(space.clear(c.x,c.z));
assert(space.line(-4,-2.35,3.8,-2.35));
const spawn=space.nearby(-4,4);
assert(space.clear(spawn.x,spawn.z));
assert(Math.hypot(spawn.x+4,spawn.z-4)<=2.41);
const car={x:1,z:0,w:2.4,d:4.8};
const d=body(-5,0);
space.move(d,10,0,[car]);assert(d.x<-.819 && d.x>-.83);
const jump=body(0,2);
let peak=0,lift=0,landed=0;
queueJump(jump);
for(let i=0;i<180;i++){
  stepDog(jump,0,-6.9,STEP,space,[],null);
  if(!jump.grounded)lift+=STEP;
  if(i===21)queueJump(jump);
  if(jump.land>0)landed++;
  peak=Math.max(peak,jump.y);
}
assert(jump.grounded && jump.vy===0 && lift>.62 && lift<.75 && landed>0);
assert(peak>.5 && peak<.64);
assert(jump.z>-2.36 && jump.z<-2.35 && jump.y===.12);
const pair=[body(1.7,0),body(-1.7,0)];
for(let i=0;i<180;i++){
  stepDog(pair[0],-6,0,STEP,space,[],pair[1]);stepDog(pair[1],6,0,STEP,space,[],pair[0]);
  assert(Math.hypot(pair[0].x-pair[1].x,pair[0].z-pair[1].z)>=2*DOG_RADIUS-1e-6);
}
// Independent brute-force samples as a check on the swept-circle broad phase.
let seed=17, rays=0;
const random=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
for(let i=0;i<12000;i++){
  const x=random()*18-9,z=random()*18-9,x1=random()*18-9,z1=random()*18-9;
  if(!space.clear(x,z))continue;
  const r=space.cast(x,z,x1-x,z1-z,DOG_RADIUS);
  const t=r.t;
  for(let n=0;n<40;n++)assert(space.clear(x+(x1-x)*t*n/40,z+(z1-z)*t*n/40));
  if(t<.99999)assert(!space.clear(x+(x1-x)*(t+1e-5),z+(z1-z)*(t+1e-5)));
  rays++;
}
console.log('PASS contacts, sliding, sprint, vertical impulse, dog separation and',rays,'swept rays');
