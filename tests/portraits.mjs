import assert from 'node:assert/strict';
import * as T from '../vendor/three.js';
import {dog} from '../character.js';

const actor=dog(),{legs,animate,tail,setBare,setStyle}=actor.userData;
const head=actor.getObjectByName('Head'),wardrobe=actor.getObjectByName('Wardrobe');
const harness=actor.getObjectByName('Maryvale harness'),gold=actor.getObjectByName('Gold edition');
const p=new T.Vector3(),pose={sit:1};
const y=part=>part.getWorldPosition(p).y;
const height=y(tail);
let first;
for(const hill of [false,true,false]){
  actor.rotation.y=hill?-.07:Math.PI+.523;
  animate(false,0,0,pose);
  setBare(!hill);
  setStyle(hill);
  assert.equal(wardrobe.visible,hill);
  assert.equal(gold.visible,hill);
  for(let i=0;i<270;i++){
    animate(false,4.87+i/15,0,pose);
    actor.updateMatrixWorld(true);
    assert.ok(y(tail)<height-.14);
    assert.ok(y(head)>.47&&y(head)<.59);
    for(const limb of legs){
      assert.ok(limb.userData.planted);
      assert.ok(Math.abs(y(limb.userData.foot)-.033)<.011);
    }
    if(i===0){
      if(!hill&&first)assert.ok(head.matrixWorld.equals(first));
      if(!hill)first=head.matrixWorld.clone();
    }
  }
}
setBare(false);
setStyle(false);
animate(false,0);
actor.updateMatrixWorld(true);
assert.ok(wardrobe.visible&&harness.visible&&!gold.visible);
assert.ok(Math.abs(y(tail)-height)<.00001);
console.log('Seated posture, four ground contacts, repeated scene changes and harness restored');
