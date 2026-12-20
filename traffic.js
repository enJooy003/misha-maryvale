// Cars use metres and seconds. Positive p always points along the lane,
// regardless of its world axis or which side of the street it is on.
const HALF_LENGTH=2.4, HALF_WIDTH=1.2, EDGE=234, LOOP=EDGE*2;
const wrap=p=>p>=EDGE?p-LOOP:p<-EDGE?p+LOOP:p;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const GREEN=9, AMBER=2.6, CLEAR=1.55, HALF=GREEN+AMBER+CLEAR;
const lamp=t=>t<GREEN?'green':t<GREEN+AMBER?'yellow':'red';

// Safe headway includes the distance a leader can travel while it brakes.
// As the remaining distance vanishes the speed falls smoothly towards zero.
function approach(metres,brake,lag,leader=0){
  if(metres<=0&&leader===0)return 0;
  const a=brake*lag;
  return Math.max(0,Math.sqrt(Math.max(0,a*a+leader*leader+2*brake*metres))-a);
}

export function createTraffic(world){
  let clock=0,zLight,xLight;
  const cars=world.traffic.map(car=>{
    const axis=car.axis||'z',side=axis==='z'?'x':'z',dir=car.direction;
    const origin=car.mesh.position,lane=origin[side],road=Math.round(lane/32)*32;
    const metrics=car.mesh.userData;
    const w=axis==='z'?2*HALF_WIDTH:2*HALF_LENGTH,d=axis==='z'?2*HALF_LENGTH:2*HALF_WIDTH;
    const body={x:origin.x,z:origin.z,vx:0,vz:0,w,d,minY:0,maxY:metrics.height||1.8,
      kind:'traffic',axis,direction:dir,braking:false,speed:car.speed};
    car.w=w;car.d=d;car.body=body;
    return {car,axis,side,dir,lane,road,body,start:wrap(origin[axis]*dir),
      cruise:car.speed,velocity:axis==='z'?'vz':'vx',halfRoad:road===0?5.5:6,
      drive:metrics.drive,leaders:[],junctions:[]};
  });
  const bodies=cars.map(c=>c.body);
  const junctions=[];
  // Interlocks persist through a phase change when a car is waiting for
  // a dog inside the intersection. Cross traffic waits at the painted line.
  for(const z of [-32,32])for(const x of [-32,0,32]){
    const j={x,z,busyX:false,busyZ:false};
    junctions.push(j);
    for(const c of cars)if(c.road===j[c.side]){
      const centre=j[c.axis]*c.dir;
      const offset=c.axis==='x'&&x===0?6.76:7.26;
      c.junctions.push({j,line:centre-offset-HALF_LENGTH,exit:centre+4.05+HALF_LENGTH,pass:false});
    }
  }
  for(const c of cars)c.leaders=cars.filter(o=>o!==c&&o.axis===c.axis&&o.lane===c.lane&&o.dir===c.dir);
  function signal(axis='z'){return axis==='x'?xLight:zLight}
  function updateSignals(){
    const z=lamp(clock),x=lamp((clock+HALF)%(2*HALF));
    if(z===zLight&&x===xLight)return;
    zLight=z;xLight=x;world.setSignal?.(z,x);
  }
  function place(c){
    const b=c.body;
    b[c.axis]=c.p*c.dir;b[c.velocity]=c.v*c.dir;
    b.speed=c.car.speed=c.v;
    c.car.mesh.position[c.axis]=b[c.axis];
    // The player is confined to +/-78. Wrap beyond the far fog bank only.
    c.car.mesh.visible=Math.abs(c.p)<216;
    c.drive?.(c.travel,c.pitch,c.heave,b.braking);
  }
  function reset(dogs=[]){
    clock=0;updateSignals();
    for(const c of cars){
      c.p=c.start;c.v=c.cruise;c.a=c.pitch=c.heave=c.pitchV=c.heaveV=c.travel=0;
      c.wait=c.hazard=0;c.stop=Infinity;c.body.braking=false;
      for(const q of c.junctions)q.pass=false;
      // A save may resume exactly where a car normally starts. Move the
      // vehicle back before the first frame; never displace the player.
      for(const dog of dogs){
        const ahead=dog[c.axis]*c.dir-c.p;
        if(Math.abs(dog[c.side]-c.road)>c.halfRoad+(dog.radius||.62)||ahead< -HALF_LENGTH-1||ahead>11)continue;
        c.p=Math.min(c.p,dog[c.axis]*c.dir-HALF_LENGTH-2.65);
        c.v=0;c.hazard=.62;c.body.braking=true;
      }
      place(c);
    }
  }
  function plan(c,dt,dogs){
    let target=c.cruise,limit=Infinity;
    const front=c.p+HALF_LENGTH;
    const light=signal(c.axis);
    for(const q of c.junctions){
      const dist=q.line-c.p;
      if(dist<0||dist>27){q.pass=false;continue}
      const blocked=c.axis==='z'?q.j.busyX:q.j.busyZ;
      // A driver already too close to brake comfortably may finish on
      // amber, but cannot begin crossing on a red light.
      if(light==='yellow'&&!q.pass&&!blocked&&c.v>1.1){
        const left=GREEN+AMBER-clock%HALF;
        q.pass=dist<c.v*c.v/7.6+.24*c.v&&dist<c.v*(left-.09);
      }
      if(!blocked&&(light==='green'||light==='yellow'&&q.pass))continue;
      target=Math.min(target,approach(dist-.46,2.95,.49));
      limit=Math.min(limit,dist-.035);
    }
    for(const o of c.leaders){
      const separation=o.p-c.p;
      const gap=(separation>0?separation:separation+LOOP)-HALF_LENGTH*2;
      if(gap>37)continue;
      target=Math.min(target,approach(gap-1.42,3.35,1.08,o.v));
      limit=Math.min(limit,gap-.21);
    }
    let yielding=false;
    for(const dog of dogs){
      const gap=dog[c.axis]*c.dir-front;
      if(gap>26||gap< -HALF_LENGTH*2-1.05)continue;
      const across=dog[c.side]-c.road;
      const lateral=dog[c.side]-c.lane;
      const radius=dog.radius||.62;
      const sideSpeed=(c.axis==='z'?dog.vx:dog.vz)||0;
      const along=((c.axis==='z'?dog.vz:dog.vx)||0)*c.dir;
      const until=clamp(gap/Math.max(1,c.v-along)+.28,.22,1.85);
      // A dog at the curb running towards the lane is detected before
      // its centre enters the road. Standing on a sidewalk stays safe.
      const approaching=lateral*sideSpeed<0&&Math.abs(lateral)-Math.abs(sideSpeed)*until<HALF_WIDTH+radius+.9;
      const inRoad=Math.abs(across)<c.halfRoad+radius;
      if(!inRoad&&!approaching)continue;
      const alongside=Math.abs(lateral)<HALF_WIDTH+radius+.46;
      if(gap< -radius-.3&&!alongside)continue;
      const closing=clamp(-along,0,7);
      const buffer=radius+1.93+Math.min(5,closing*.87);
      const remaining=gap-buffer;
      target=Math.min(target,approach(remaining,2.87,.52));
      // Once a driver commits to stopping, don't inch after a dog walking
      // along the lane. Hold the original stop point until it is clear.
      if(gap<12+closing||target<c.v-.2){
        yielding=true;
        c.stop=Math.min(c.stop,c.p+remaining);
      }
      // In an unavoidable last-frame cut-in, cap travel at the nearest
      // safe point. A dog crossing or walking alongside never gets pushed.
      if(alongside||gap>=0)limit=Math.min(limit,gap-radius-.19);
    }
    c.hazard=yielding?.59:Math.max(0,c.hazard-dt);
    if(c.hazard>0)target=Math.min(target,approach(c.stop-c.p,2.87,.52));
    else c.stop=Infinity;
    if(c.hazard>0&&c.v<.16){target=0;c.wait=.18}
    if(c.wait>0){c.wait=Math.max(0,c.wait-dt);target=0}
    const desired=clamp((target-c.v)*4.7,-8.6,2.36);
    // Limit changes in acceleration under routine driving. Emergency
    // braking has its own much faster pressure buildup.
    const jerk=desired< -5.3?38:desired<0?12:8.5;
    c.a+=clamp(desired-c.a,-jerk*dt,jerk*dt);
    let next=clamp(c.v+c.a*dt,0,c.cruise);
    let travel=(c.v+next)*.5*dt;
    if(travel>=Math.max(0,limit)){
      travel=Math.max(0,limit);next=0;
    }
    if(next<.015&&target<.015)next=0;
    if(next===0&&c.v>0)c.wait=.29;
    c.next=next;c.advance=travel;
    c.body.braking=next<.12||c.a<-.67||next<c.v-5*dt;
  }
  function step(dt,dogs=[]){
    if(!(dt>0))return;
    clock=(clock+dt)%(2*HALF);updateSignals();
    for(const j of junctions)j.busyX=j.busyZ=false;
    for(const c of cars)for(const q of c.junctions)if(c.p>q.line&&c.p<q.exit){
      if(c.axis==='x')q.j.busyX=true;else q.j.busyZ=true;
    }
    // Sample all vehicles first to avoid order-dependent reaction times.
    for(const c of cars)plan(c,dt,dogs);
    for(const c of cars){
      const accel=clamp((c.next-c.v)/dt,-9,3);
      c.p=wrap(c.p+c.advance);c.travel+=c.advance;c.v=c.next;
      if(c.v===0&&c.a<0)c.a=0;
      // Damped chassis response to longitudinal load transfer and small
      // road undulations. Unsprung wheels stay in contact with the asphalt.
      const ripple=Math.sin(1.7*c.p)+.48*Math.sin(2.87*c.p+c.lane);
      const pitch=accel*.00305+ripple*.0014,heave=ripple*.003;
      c.pitchV+=dt*((pitch-c.pitch)*133-15*c.pitchV);c.pitch+=dt*c.pitchV;
      c.heaveV+=dt*((heave-c.heave)*157-17*c.heaveV);c.heave+=dt*c.heaveV;
      place(c);
    }
  }
  reset();
  return {step,reset,bodies,signal};
}
