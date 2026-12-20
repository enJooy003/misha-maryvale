// Planar rigid contacts are swept rather than sampled at the end of a frame.
// An expanded box has four flat sides and four circular corners. This keeps
// the same clearances in doorways, along fences, and on diagonal approaches.
export const STEP = 1/90;
export const DOG_RADIUS = .62;
const LIMIT=78, CELL=5, SLOP=.0002, EPS=1e-8;
const {floor,abs,sqrt,max,min,hypot,sin,cos,atan2}=Math;
const clamp=(v,lo,hi)=>max(lo,min(hi,v));
const wrap=a=>atan2(sin(a),cos(a));

function overlaps(x,z,r,b){
  const u=abs(x-b.x), v=abs(z-b.z);
  if(b.r)return u*u+v*v<(r+b.r)**2-EPS;
  return max(0,u-b.w*.5)**2+max(0,v-b.d*.5)**2<r*r-EPS;
}
function circleHit(out,x,z,dx,dz,cx,cz,r){
  const a=dx*dx+dz*dz, u=x-cx, v=z-cz, b=u*dx+v*dz;
  if(b>=-EPS||a<EPS*EPS)return;
  const h=b*b-a*(u*u+v*v-r*r);
  if(h<=0)return;
  const t=(-b-sqrt(h))/a;
  if(t < -1e-5 || t>=out.t)return;
  out.t=max(0,t);out.nx=(u+dx*t)/r;out.nz=(v+dz*t)/r;
}
function hit(out,x,z,dx,dz,b,r){
  if(b.r){circleHit(out,x,z,dx,dz,b.x,b.z,r+b.r);return;}
  const u=x-b.x,v=z-b.z,w=b.w*.5,d=b.d*.5;
  if(abs(u)>w+r+abs(dx)||abs(v)>d+r+abs(dz))return;
  if(abs(dx)>EPS){
    const nx=dx>0?-1:1, t=(nx*(w+r)-u)/dx;
    if(t>=-EPS&&t<out.t&&abs(v+t*dz)<=d){out.t=max(0,t);out.nx=nx;out.nz=0;}
  }
  if(abs(dz)>EPS){
    const nz=dz>0?-1:1,t=(nz*(d+r)-v)/dz;
    if(t>=-EPS&&t<out.t&&abs(u+t*dx)<=w){out.t=max(0,t);out.nx=0;out.nz=nz;}
  }
  // Test corner disks only when the path reaches their quadrant.
  for(let i=-1;i<=1;i+=2)if(i*u+max(0,i*dx)>=w){
    for(let j=-1;j<=1;j+=2)if(j*v+max(0,j*dz)>=d)
      circleHit(out,u,v,dx,dz,w*i,d*j,r);
  }
}

export function createSpace(boxes){
  const cells=new Map(), seen=new Int32Array(boxes.length);
  const key=(a,b)=>a*128+b;
  let seq=0;
  boxes.forEach((b,i)=>{
    const rx=b.r||b.w*.5,rz=b.r||b.d*.5;
    for(let a=floor((b.x-rx)/CELL);a<=floor((b.x+rx)/CELL);a++)
      for(let d=floor((b.z-rz)/CELL);d<=floor((b.z+rz)/CELL);d++){
        const k=key(a,d);
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(i);
      }
  });
  const result={t:1,nx:0,nz:0};
  function scan(x,z,x1,z1,r,extra,ray){
    const dx=x1-x,dz=z1-z;
    if(++seq>=2147483647){seen.fill(0);seq=1;}
    const ax=floor((min(x,x1)-r)/CELL),az=floor((min(z,z1)-r)/CELL);
    const bx=floor((max(x,x1)+r)/CELL),bz=floor((max(z,z1)+r)/CELL);
    for(let a=ax;a<=bx;a++)for(let d=az;d<=bz;d++){
      const group=cells.get(key(a,d));
      if(!group)continue;
      for(const i of group){
        if(seen[i]===seq)continue;
        seen[i]=seq;
        const b=boxes[i];
        if(!ray){if(overlaps(x,z,r,b))return false;}
        else hit(result,x,z,dx,dz,b,r);
      }
    }
    if(extra)for(const b of extra){
      if(!ray){if(overlaps(x,z,r,b))return false;}
      else hit(result,x,z,dx,dz,b,r);
    }
    return true;
  }
  function clear(x,z,r=DOG_RADIUS,extra){
    return abs(x)<=LIMIT&&abs(z)<=LIMIT&&scan(x,z,x,z,r,extra,false);
  }
  function cast(x,z,dx,dz,r,extra){
    result.t=1;result.nx=result.nz=0;
    if(abs(x+dx)>LIMIT){
      const nx=dx>0?-1:1;
      result.t=max(0,(-nx*LIMIT-x)/dx);result.nx=nx;
    }
    if(abs(z+dz)>LIMIT){
      const nz=dz>0?-1:1,t=(-nz*LIMIT-z)/dz;
      if(t<result.t){result.t=max(0,t);result.nz=nz;result.nx=0;}
    }
    scan(x,z,x+dx,z+dz,r,extra,true);
    return result;
  }
  function line(x,z,x1,z1,r=DOG_RADIUS,extra){
    return clear(x,z,r,extra)&&cast(x,z,x1-x,z1-z,r,extra).t>=1;
  }
  function nearby(x,z,r=DOG_RADIUS,extra){
    // Saves from earlier versions can be inside an obstacle added later.
    if(clear(x,z,r,extra))return {x,z};
    let phase=0;
    for(let radius=.16;radius<=24;radius+=.16){
      const count=Math.ceil(radius*19);
      for(let j=0;j<count;j++){
        const angle=phase+j*2*Math.PI/count;
        const px=x+radius*cos(angle),pz=z+radius*sin(angle);
        if(clear(px,pz,r+.12,extra))return {x:px,z:pz};
      }
      phase+=.31;
    }
    return {x:0,z:40};
  }
  function move(a,dx,dz,extra,other=null){
    const r=a.radius,x0=a.x,z0=a.z;
    for(let i=0;i<5 && dx*dx+dz*dz>1e-12;i++){
      const c=cast(a.x,a.z,dx,dz,r,extra);
      if(other)circleHit(c,a.x,a.z,dx,dz,other.x,other.z,r+other.radius);
      if(c.t>=1){a.x+=dx;a.z+=dz;break;}
      const t=max(0,c.t-SLOP/hypot(dx,dz));
      a.x+=dx*t;a.z+=dz*t;
      dx*=1-c.t;dz*=1-c.t;
      const into=min(0,c.nx*dx+c.nz*dz);
      dx-=into*c.nx;dz-=into*c.nz;
      const impact=min(0,a.vx*c.nx+a.vz*c.nz);
      a.vx-=impact*c.nx;a.vz-=impact*c.nz;
    }
    if(!clear(a.x,a.z,r,extra)||other&&hypot(a.x-other.x,a.z-other.z)<r+other.radius-.00001){
      a.x=x0;a.z=z0;a.vx=a.vz=0;
    }
  }
  return {boxes,clear,line,nearby,move,cast};
}

export function createDogBody(x,z,yaw,groundHeight){
  return {
    x,z,y:groundHeight(x,z),yaw,cameraYaw:yaw,vx:0,vz:0,vy:0,radius:DOG_RADIUS,
    speed:0,distance:0,forward:0,turn:0,accel:0,grounded:true,groundHeight,
    jump:0,crouch:0,land:0,bark:0,loadTime:0,recovery:0,landingSpeed:0,queue:0
  };
}
export function queueJump(a){
  // A tap near touchdown can queue the next stride; no impulses in midair.
  if(!a.loadTime)a.queue=.155;
}
function vertical(a,dt){
  const base=a.groundHeight(a.x,a.z);
  a.queue=max(0,a.queue-dt);
  a.recovery=max(0,a.recovery-dt);
  a.bark=max(0,a.bark-dt*3.6);
  a.land=a.recovery>0?a.landingSpeed*sin(Math.PI*(a.recovery/.195)**2):0;
  if(a.queue>0 && a.grounded && !a.recovery && !a.loadTime){
    a.loadTime=.089;a.queue=0;
  }
  if(a.loadTime>0){
    a.loadTime=max(0,a.loadTime-dt);
    a.crouch=sin((1-a.loadTime/.089)*Math.PI*.61);
    if(!a.loadTime){
      a.vy=3.12+min(.37,a.speed*.061);
      a.grounded=false;a.crouch=0;
    }
  }
  if(!a.grounded){
    a.y+=a.vy*dt-4.905*dt*dt;
    a.vy-=9.81*dt;
    if(a.y<=base){
      a.landingSpeed=clamp(-a.vy*.305,.12,1);
      a.recovery=.195;a.vy=0;a.grounded=true;
    }
  }
  if(a.grounded)a.y=base;
  a.jump=max(0,a.y-base);
}

// Velocity commands are in world metres/second. Braking, steering and the
// take-off impulse are applied independently of the browser paint interval.
export function stepDog(a,targetX,targetZ,dt,space,cars,other){
  const target=hypot(targetX,targetZ), oldSpeed=a.speed;
  const air=!a.grounded,turnLimit=air?1.8:10.4-5*min(1,a.speed/6.9);
  let desiredTurn=0;
  if(target>.04){
    const delta=wrap(atan2(-targetX,-targetZ)-a.yaw);
    desiredTurn=clamp(delta/dt,-turnLimit,turnLimit);
    const align=cos(delta);
    if(!air&&align<.8){
      // A dog plants the outside paw to pivot before pushing off again.
      const traction=clamp((align+.18)/.98,0,1);
      targetX*=traction;targetZ*=traction;
    }
  }
  const angle=desiredTurn*dt;
  a.yaw=wrap(a.yaw+angle);
  a.turn+=(desiredTurn-a.turn)*(1-Math.exp(-dt*13));
  const dvx=targetX-a.vx,dvz=targetZ-a.vz;
  const braking=dvx*a.vx+dvz*a.vz<-.002;
  const rate=air?1.65:braking?16.8:13.9;
  const gain=min(1,rate*dt/max(.001,hypot(dvx,dvz)));
  a.vx+=dvx*gain;a.vz+=dvz*gain;
  const x=a.x,z=a.z;
  space.move(a,a.vx*dt,a.vz*dt,cars,other);
  const dx=a.x-x,dz=a.z-z;
  a.speed=hypot(dx,dz)/dt;
  a.forward=(-dx*sin(a.yaw)-dz*cos(a.yaw))/dt;
  a.distance+=hypot(dx,dz);
  a.accel+=(clamp((a.speed-oldSpeed)/dt,-21,16)-a.accel)*(1-Math.exp(-dt*15));
  vertical(a,dt);
}

export function createSimulation(world,traffic,companion,space,dynamics){
  const {groundHeight}=world;
  const hero=createDogBody(0,40,0,groundHeight), buddy=createDogBody(39,18,.6,groundHeight);
  const dogs=[hero,buddy],cars=traffic.bodies;
  let stamina=100,winded=false,fast=false,clock=0,bank=0;
  function findSlot(start){
    // Restore Belka on the same side of any wall as Misha.
    for(const d of [1.73,1.42,2.1,1.29])for(let n=0;n<32;n++){
      const a=2.72+Math.ceil(n/2)*(n%2?1:-1)*Math.PI/16;
      const x=start.x+cos(a)*d,z=start.z+sin(a)*d;
      if(space.clear(x,z,DOG_RADIUS+.04)&&space.line(start.x,start.z,x,z,DOG_RADIUS))return {x,z};
    }
    return space.nearby(start.x-1.6,start.z+.72,DOG_RADIUS,[{...start,r:DOG_RADIUS}]);
  }
  function reset(state){
    const start=space.nearby(state.x,state.z);
    const belka=state.friend?findSlot(start):
      space.nearby(39,18);
    Object.assign(hero,createDogBody(start.x,start.z,0,groundHeight));
    Object.assign(buddy,createDogBody(belka.x,belka.z,.6,groundHeight));
    if(hypot(hero.x-buddy.x,hero.z-buddy.z)<2*DOG_RADIUS){
      const free=space.nearby(hero.x,hero.z,DOG_RADIUS,[{x:buddy.x,z:buddy.z,r:buddy.radius}]);
      hero.x=free.x;hero.z=free.z;hero.y=groundHeight(hero.x,hero.z);
    }
    bank=clock=0;stamina=100;fast=winded=false;
    companion.reset();traffic.reset(dogs);dynamics.reset();
  }
  function tick(dt,control,friend){
    clock+=dt;
    hero.cameraYaw=control.yaw;
    if(stamina<=0)winded=true;
    if(stamina>=36)winded=false;
    const wantsRun=control.run&&!winded&&control.amount>.2;
    const pace=(wantsRun?6.9:3.18)*control.amount;
    const dx=control.x*pace,dz=control.z*pace;
    // Leave room for the player to turn even in a one-dog-wide alley.
    let ux=0,uz=0;
    if(friend){
      const goal=companion.steer(dt,hero,buddy,cars);
      ux=goal.x;uz=goal.z;
      const x=buddy.x-hero.x,z=buddy.z-hero.z,l=hypot(x,z);
      if(l<1.88 && (x*dx+z*dz)>0){
        const away=(1.88-l)*9/l;
        ux+=x*away;uz+=z*away;
        const k=min(1,7.6/max(.001,hypot(ux,uz)));ux*=k;uz*=k;
      }
    }
    if(!friend||(hero.speed<.12&&buddy.speed<.1&&hypot(ux,uz)<.1)){
      const dx=buddy.x-hero.x,dz=buddy.z-hero.z;
      if(dx*dx+dz*dz<39){
        const wanted=atan2(dx,dz);
        buddy.yaw=wrap(buddy.yaw+clamp(wrap(wanted-buddy.yaw),-dt*3.4,dt*3.4));
      }
    }
    stepDog(buddy,ux,uz,dt,space,cars,hero);
    stepDog(hero,dx,dz,dt,space,cars,buddy);
    traffic.step(dt,dogs);
    dynamics.step(dt,clock,dogs,cars);
    fast=wantsRun&&hero.speed>3.32;
    stamina=clamp(stamina+(fast?-14:19)*dt,0,100);
  }
  function advance(dt,control,friend){
    bank+=min(.25,dt);
    let elapsed=0;
    while(bank+1e-10>=STEP){
      tick(STEP,control,friend);
      bank-=STEP;elapsed+=STEP;
    }
    dynamics.update(clock);
    return elapsed;
  }
  return {advance,reset,hero,buddy,dogs,cars,get fast(){return fast},get stamina(){return stamina},get time(){return clock}};
}
