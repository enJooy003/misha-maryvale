import assert from 'node:assert/strict';
import {T,makeWorld} from '../world.js';
import {fresh,collect,interact,restore} from '../core.js';
import {createSimulation,createSpace,STEP} from '../physics.js';
import {createCompanion} from '../companion.js';
import {createTraffic} from '../traffic.js';

// Keep the real scene and collision geometry, omitting only image and sign painting.
globalThis.document={createElement(){
  const canvas={width:512,height:512};
  const gradient=()=>({addColorStop(){}});
  const context=new Proxy({canvas,createLinearGradient:gradient,createRadialGradient:gradient,
    getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(4*w*h)})},
    {get:(obj,key)=>obj[key]??(()=>{})});
  canvas.getContext=()=>context;
  return canvas;
}};
T.TextureLoader.prototype.load=()=>new T.Texture();
const scene=new T.Scene(),world=makeWorld(scene,{software:true}),cat=world.buddy;
assert.equal(cat.name,'Belka');
assert.equal(scene.getObjectByName('Belka'),cat);
assert.equal(cat.userData.legs.length,4);
const tail=cat.getObjectByName('Ringed tail').geometry.attributes.position;
const space=createSpace(world.boxes);
const sim=createSimulation(world,createTraffic(world),createCompanion(space),space,{reset(){},step(){},update(){}});
const state=fresh();
for(const id of ['food0','food1','food2'])collect(state,id,'food');
sim.reset(state);
assert.equal(state.friend,false);
assert.deepEqual([sim.buddy.x,sim.buddy.z],[39,18]);
assert.ok(interact(state,'friend'));

// Existing v1 saves encode friendship by stage, without a species or model ID.
const save=restore(JSON.stringify(state));
assert.deepEqual(save,state);
sim.reset(save);
const a=sim.buddy;
assert.ok(Math.hypot(a.x-save.x,a.z-save.z)<3);
function pose(){
  cat.position.set(a.x,a.y,a.z);
  cat.rotation.y=a.yaw;
  cat.userData.animate(a.speed>.05,sim.time,a.speed/3.18,a);
  cat.updateMatrixWorld(true);
  cat.traverse(part=>assert.ok(part.matrixWorld.elements.every(Number.isFinite),part.name));
}
pose();
const initial=tail.array.slice();
for(let i=0;i<180;i++){
  sim.advance(STEP,{x:0,z:-1,yaw:0,run:false,amount:1},save.friend);
  if(i%3===2)pose();
}
assert.ok(a.distance>2);
assert.notDeepEqual(tail.array,initial);
cat.traverse(part=>{
  if(!part.isMesh)return;
  const {attributes,index}=part.geometry;
  for(const [name,attr] of Object.entries(attributes)){
    assert.ok(attr.array.every(Number.isFinite),part.name+' '+name);
  }
  if(index)assert.ok(index.array.every(i=>i<attributes.position.count),part.name);
});
console.log('Belka waits at the park and follows Misha after loading a v1 save. All meshes valid.');
