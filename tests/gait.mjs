import {cat} from "../belka.js";
import {dog} from '../character.js';
import * as T from '../vendor/three.js';
import {createDogBody,queueJump,stepDog} from '../physics.js';
import {groundHeight} from '../streets.js';
import assert from 'node:assert/strict';
const space={move(a,dx,dz){a.x+=dx;a.z+=dz}},r=x=>Number(x.toFixed(5)),flat=()=>0;
for(const d of [dog(),cat()]) {
const legs=d.userData.legs,pt=new T.Vector3(),minH=new T.Box3();
for(const [v,doTurn,doJump,ground,start] of [[0,0,0,flat,28],[1,0,0,flat,28],[3.18,0,0,flat,28],[6.9,0,0,flat,28],[7.6,0,0,flat,28],[2,1,0,flat,28],[3.18,0,1,flat,28],[.5,0,0,groundHeight,27],[3.18,1,1,groundHeight,26],[4,2,0,flat,26]]){
let maxslide=0,steps=[0,0,0,0],maxdown=1,maxup=0,contacts=0,checks=0,worst=0,flying=0;
for(const interval of [1,2,3,6,9,16,22]){
 const last=legs.map(()=>[false,new T.Vector3()]);
 const a=createDogBody(8,start,0,ground);
 for(let k=0;k<601;k++){
 const rot=doTurn===2?Math.PI*Math.floor(k/100):doTurn?Math.sin(k/58)*2.9:0;
 if(k%182===110&&doJump)queueJump(a);
 const vv=doTurn&&k>250&&k<360?0:v;
 if(k>0)stepDog(a,-vv*Math.sin(rot),-vv*Math.cos(rot),1/90,space,[],null);
 if(k%interval!==0)continue;
 d.position.set(a.x,a.y,a.z);d.rotation.y=a.yaw;d.userData.animate(true,k/90,1,a);d.updateMatrixWorld(true);
 let n=0;
 if(k<110)continue;
for(let i=0;i<4;i++){
 let foot=legs[i].userData.foot;
 foot.getWorldPosition(pt);
 const h=minH.setFromObject(foot,true).min.y-legs[i].userData.pawGround;
 assert(Number.isFinite(h)&&h>-.025&&h<.83);
 maxdown=Math.min(maxdown,h);maxup=Math.max(maxup,h);
 const touch=legs[i].userData.planted;
 if(touch){n++;contacts++;worst=Math.max(worst,h)}
 if(interval===1&&touch&&!last[i][0])steps[i]++;
 const shift=Math.hypot(pt.x-last[i][1].x,pt.z-last[i][1].z);
 if(touch&&last[i][0]&&interval===1)maxslide=Math.max(maxslide,shift);
 last[i][0]=touch;last[i][1].copy(pt);checks++;
 }
 if(n===0&&a.grounded&&interval===1)flying++;
 }
}
console.log([d.name,v,doTurn,doJump,ground===flat?'flat':'curb',steps.join(','),'samples',checks,'slip',r(maxslide),'min',r(maxdown),'max',r(maxup),'contact lift',r(worst),'flight',flying].join(' '));
}
}
