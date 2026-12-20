import * as T from './vendor/three.js';

const {sin,cos,hypot,min,max,abs,sqrt,PI}=Math;
const R=.103, G=9.81, SHELL=.62;
const clamp=(v,a,b)=>min(b,max(a,v));
const tau=2*PI;

// A recessed continuous seam follows the surface of the ball. A single
// vertex-coloured mesh keeps the seam rolling correctly in Canvas too.
function fetchBall(software){
  const n=software?18:32, m=software?5:10;
  const p=[],c=[],i=[],normals=[];
  for(let j=0;j<=n;j++){
    const a=j*tau/n,tilt=.84*sin(a*2);
    const seam=.065*sqrt(1+(1.68*cos(2*a)/cos(tilt))**2);
    const k=p.length/3,rows=m*2+4;
    for(let b=0;b<rows;b++){
      const side=b<=m+1?-1:1;
      const t=side<0?m+1-b:b-m-2;
      const lat=tilt+side*(seam+(t?(.029+(PI/2-side*tilt-seam-.029)*(t-1)/m):0));
      const x=cos(a)*cos(lat),y=sin(lat),z=sin(a)*cos(lat);
      const r=t?R:R*.986;
      p.push(r*x,r*y,r*z);normals.push(x,y,z);
      const paint=new T.Color(t===0?'#fff5d4':t===1?'#ba4619':'#ff750e');
      paint.multiplyScalar(.96+.069*sin(17*b+a*11));
      c.push(paint.r,paint.g,paint.b);
      if(j&&b){
        const q=k+b;
        i.push(q-rows-1,q-rows,q-1,q-1,q-rows,q);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
  geo.setIndex(i);
  const ball=new T.Mesh(geo,new T.MeshStandardMaterial({roughness:.89,vertexColors:true}));
  ball.name='Fetch ball';ball.receiveShadow=ball.castShadow=true;
  const v=[0,0,0],rgba=[.025,.011,.017,.89],ids=[];
  for(let layer=1;layer<=3;layer++)for(let j=0;j<20;j++){
    const a=tau*j/20,k=v.length/3,prev=j?k-1:k+19;
    v.push(layer/3*cos(a),0,layer/3*sin(a));
    rgba.push(.025,.011,.017,[0,.72,.24,0][layer]);
    if(layer===1)ids.push(0,k,prev);else ids.push(k-20,k,prev,prev,prev-20,k-20);
  }
  const shadow=new T.BufferGeometry();
  shadow.setAttribute('position',new T.Float32BufferAttribute(v,3));
  shadow.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
  shadow.setIndex(ids);
  const blob=new T.Mesh(shadow,new T.MeshBasicMaterial({transparent:true,vertexColors:true,
    depthWrite:false,toneMapped:false,side:T.DoubleSide}));
  blob.name='Fetch ball shadow';blob.renderOrder=1;
  ball.userData.dynamic=blob.userData.dynamic=true;
  return {ball,blob};
}

function toy(scene,space,terrain,software){
  const {ball,blob}=fetchBall(software);
  scene.add(ball,blob);
  const p=ball.position,axis=new T.Vector3(),dq=new T.Quaternion();
  let vx,vz,vy,wx,wz,wy;
  function reset(){
    const a=space.nearby(1.65,37.6,R);
    p.set(a.x,terrain(a.x,a.z)+R,a.z);
    ball.rotation.set(.37,.65,-.33);vx=vz=vy=wx=wz=wy=0;
    update();
  }
  function update(){
    const h=terrain(p.x,p.z),lift=max(0,p.y-h-R);
    const sun=scene.userData.sunVector;
    const cast=software&&sun?.y?min(.2,lift+.07):0;
    blob.position.set(p.x-(sun?.x||0)*cast/(sun?.y||1),h+.015,p.z-(sun?.z||0)*cast/(sun?.y||1));
    blob.scale.setScalar(R*(1.79+lift*.87));
    blob.material.opacity=(software?.94:.81)/(1+lift*5);
  }
  // Impulses are relative to the obstacle, so a car can bat a resting
  // ball away. Moving paws direct part of the impulse into a short arc.
  function hit(nx,nz,dx,dz,bounce,lob){
    const closing=(dx-vx)*nx+(dz-vz)*nz;
    if(closing<=0)return;
    const j=(1+bounce)*closing;
    vx+=j*nx;vz+=j*nz;
    const drag=clamp(((vx-dx)*nz-(vz-dz)*nx-wy*R)*.3,-.25*j,.25*j);
    vx-=drag*nz;vz+=drag*nx;wy+=drag/(SHELL*R);
    if(lob&&closing>.4){
      vy=max(vy,min(3.1,.28+.44*closing));
      wx+=nz*j*1.6;wz-=nx*j*1.6;
    }
  }
  // First resolve overlap caused by a moving body, with static walls still
  // constraining the displacement. Then sweep the free part of the path.
  function push(nx,nz,depth,body,dog){
    const {t}=space.cast(p.x,p.z,nx*depth,nz*depth,R);
    p.x+=nx*depth*t;p.z+=nz*depth*t;
    const dx=body.vx||0,dz=body.vz||0;
    // The front bumper is convex. A strike anywhere off the centre
    // sends the ball towards a shoulder instead of towing it for a block.
    if(!dog&&dx*nx+dz*nz>.1){
      const offset=(p.x-body.x)*nz-(p.z-body.z)*nx;
      const angle=Math.sign(offset||1)*min(.44,.108+.27*abs(offset));
      const a=cos(angle),b=sin(angle),tmp=nx;
      nx=nx*a+nz*b;nz=nz*a-tmp*b;
    }
    hit(nx,nz,dx,dz,dog?.47:.58,(dx*nx+dz*nz)>.25);
  }
  function carContact(b){
    const x=p.x-b.x,z=p.z-b.z,w=b.w*.5,d=b.d*.5;
    if(abs(x)>w+R||abs(z)>d+R)return;
    const dx=x-clamp(x,-w,w),dz=z-clamp(z,-d,d);
    const l=hypot(dx,dz);
    if(l>R)return;
    if(l>.00001)push(dx/l,dz/l,R-l+.001,b,false);
    else if(w-abs(x)<d-abs(z))push(x<0?-1:1,0,R+w-abs(x)+.001,b,false);
    else push(0,z<0?-1:1,R+d-abs(z)+.001,b,false);
  }
  function dogContact(a){
    const x=p.x-a.x,z=p.z-a.z,h=p.y-a.y;
    if(x*x+z*z>1||h< -R||h>.85)return;
    const fx=-sin(a.yaw||0),fz=-cos(a.yaw||0);
    const along=clamp(x*fx+z*fz,-.24,h>.32?.5:.294);
    const dx=x-fx*along,dz=z-fz*along;
    const r=R+(h>.32?.191:.148),l=hypot(dx,dz);
    if(l<r)push(l>.0001?dx/l:fx,l>.0001?dz/l:fz,r-l+.001,a,true);
  }
  function step(dt,dogs,cars){
    for(const a of dogs)dogContact(a);
    for(const b of cars)carContact(b);
    const air=1/(1+.012*hypot(vx,vz,vy)*dt);
    vx*=air;vz*=air;vy=vy*air-G*dt;
    // At 90 Hz even a full-speed punt can cross thin geometry.
    let left=dt;
    for(let k=0;k<3&&left>0&&(vx||vz);k++){
      const {t,nx,nz}=space.cast(p.x,p.z,vx*left,vz*left,R,cars);
      const f=t<1?max(0,t-.0005):1;
      p.x+=vx*left*f;p.z+=vz*left*f;
      if(t>=1)break;
      left*=1-t;
      hit(nx,nz,0,0,.68,false);
    }
    p.y+=vy*dt;
    const floor=terrain(p.x,p.z)+R;
    if(p.y<=floor){
      p.y=floor;
      // Surface normal over a contact patch, including the bevel of a curb.
      const ax=(terrain(p.x-R,p.z)-terrain(p.x+R,p.z))/(2*R);
      const az=(terrain(p.x,p.z-R)-terrain(p.x,p.z+R))/(2*R);
      const ny=1/sqrt(1+ax*ax+az*az);
      const approach=max(0,-(vy+vx*ax+vz*az)*ny);
      const normalJ=approach*(approach>.55?1.66:1);
      vy+=normalJ*ny;vx+=normalJ*ax*ny;vz+=normalJ*az*ny;
      // Contact slip v + omega x (-r y). Friction transfers momentum
      // between translation and spin until a no-slip roll is reached.
      const sx=vx+R*wz,sz=vz-R*wx;
      const k=min(SHELL/(1+SHELL),normalJ*.62/max(1e-8,hypot(sx,sz)));
      vx-=sx*k;vz-=sz*k;
      wz-=sx*k/(SHELL*R);wx+=sz*k/(SHELL*R);
      const friction=(floor>R+.09?1.03:.78)*dt;
      const loss=max(0,1-friction/max(.000001,hypot(vx,vz)));
      vx*=loss;vz*=loss;wx*=loss;wz*=loss;
      wy*=max(0,1-dt*3.75);
    }
    const speed=hypot(wx,wy,wz);
    if(speed>.005){
      axis.set(wx,wy,wz).multiplyScalar(1/speed);
      ball.quaternion.premultiply(dq.setFromAxisAngle(axis,speed*dt)).normalize();
    }
  }
  return {reset,step,update};
}

// Folded leaves share one dynamic vertex buffer, including the fallback.
// Recycle only outside the camera's immediate area and never in a solid.
function litter(scene,space,terrain,software){
  const count=software?48:114,leaves=[];
  const xyz=new T.BufferAttribute(new Float32Array(count*6*3),3).setUsage(T.DynamicDrawUsage);
  const geo=new T.BufferGeometry(),colours=[],indices=[];
  const hues=['#a36b34','#cb853d','#bd9c54','#8f5b2b','#875031','#91824b'];
  let seed=1,cycle=0;
  const next=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let i=0;i<count;i++){
    const k=i*6;
    const base=new T.Color(hues[i%hues.length]);
    for(const l of [.74,.92,1.18,.71,.83,1.27])colours.push(base.r*l,base.g*l,base.b*l);
    indices.push(k,k+1,k+3,k+3,k+1,k+2,k,k+4,k+1,k+1,k+4,k+2,k+2,k+4,k+5);
    leaves.push({});
  }
  geo.setAttribute('position',xyz);
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));geo.setIndex(indices);
  const leavesMesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  leavesMesh.name='Dry leaves';leavesMesh.userData.dynamic=true;
  geo.boundingSphere=new T.Sphere(new T.Vector3(),120);
  scene.add(leavesMesh);
  function seedLeaf(q,x,z,initial){
    for(let tries=0;tries<8;tries++){
      const a=next()*tau,r=initial?2+next()*17:15+next()*5;
      q.x=x+sin(a)*r;q.z=z+cos(a)*r;
      if(space.clear(q.x,q.z,.042))break;
      if(tries===7){q.x=x;q.z=z;}
    }
    q.y=terrain(q.x,q.z)+.027;q.vx=q.vz=q.vy=q.spin=0;
    q.angle=next()*tau;q.size=.044+next()*.051;q.roll=0;q.dry=.64+next()*.56;
  }
  function reset(){
    seed=468137;cycle=0;
    for(const leaf of leaves)seedLeaf(leaf,0,40,true);
    update();
  }
  function step(dt,t,dogs,cars,wind){
    if(++cycle%3)return;
    dt*=3;
    const hero=dogs[0];
    for(const q of leaves){
      if(hero&&(abs(q.x-hero.x)>21||abs(q.z-hero.z)>21)){
        seedLeaf(q,hero.x,hero.z,false);continue;
      }
      const y=terrain(q.x,q.z)+.027,up=q.y>y+.004;
      const wave=t*1.5-q.x*.17-q.z*.09;
      const gust=q.dry*(.77+.26*sin(wave));
      const drift=up?.93:.55;
      const tx=wind.x*gust*drift,tz=wind.y*gust*drift;
      const ux=tx-q.vx,uz=tz-q.vz;
      const force=min(1,(1.8+abs(ux)+abs(uz))*dt);
      q.vx+=ux*force;q.vz+=uz*force;
      let blast=0;
      for(const d of dogs){
        const x=q.x-d.x,z=q.z-d.z,l2=x*x+z*z;
        if(l2>4||l2<1e-6)continue;
        const r=sqrt(l2);
        const j=(hypot(d.vx,d.vz)*max(0,.94-r)+max(0,d.bark-.62)*2.1*(2-r))*dt*5;
        q.vx+=j*x/r;q.vz+=j*z/r;
        blast+=j;
      }
      for(const b of cars){
        const x=q.x-b.x,z=q.z-b.z;
        if(abs(x)>4.5||abs(z)>4.5)continue;
        const dx=x-clamp(x,-b.w/2,b.w/2),dz=z-clamp(z,-b.d/2,b.d/2);
        const strength=max(0,1-.59*hypot(dx,dz));
        if(strength<=0)continue;
        const j=strength*dt;
        q.vx+=j*(b.vx+(x<0?-1:1)*abs(b.vz));q.vz+=j*(b.vz+(z<0?-1:1)*abs(b.vx));
        blast+=j*hypot(b.vx,b.vz);
      }
      if(!up){
        const drag=max(0,1-3.1*dt/max(.00001,hypot(q.vx,q.vz)));
        q.vx*=drag;q.vz*=drag;
        if(blast>.17||abs(tx)>1.43)q.vy=min(2.4,.51+blast*1.65+abs(tx)*.37);
      }
      if(q.vx||q.vz){
        const {t:part,nx,nz}=space.cast(q.x,q.z,q.vx*dt,q.vz*dt,.035);
        q.x+=q.vx*dt*part;q.z+=q.vz*dt*part;
        if(part<1){
          const j=1.28*(q.vx*nx+q.vz*nz);
          q.vx-=nx*j;q.vz-=nz*j;
        }
      }
      q.vy=max(-1.61,q.vy-dt*(G-1.6*sin(3*q.angle)));
      const floor=terrain(q.x,q.z)+.027;
      q.y+=q.vy*dt;
      if(q.y<=floor){q.y=floor;q.vy=0;}
      q.spin+=(q.vx-q.vz)*dt*6;q.spin*=up?.94:.81;
      q.angle+=clamp(q.spin,-11,11)*dt;
      q.roll=up?q.roll+(q.vx+q.vz)*dt*4:q.roll*.5;
    }
  }
  function update(){
    let i=0;
    for(const q of leaves){
      const x=cos(q.angle)*q.size,z=sin(q.angle)*q.size;
      const w=.41*cos(q.roll),h=.41*sin(q.roll)*q.size;
      xyz.setXYZ(i++,q.x-x,q.y+.12*q.size,q.z-z);
      xyz.setXYZ(i++,q.x,q.y,q.z);
      xyz.setXYZ(i++,q.x+.55*x,q.y+.023*q.size,q.z+z*.55);
      xyz.setXYZ(i++,q.x-z*w,q.y+h+.23*q.size,q.z+x*w);
      xyz.setXYZ(i++,q.x+z*w*.86,q.y-h+.15*q.size,q.z-x*w*.86);
      xyz.setXYZ(i++,q.x+1.12*x,q.y+.27*q.size,q.z+z*1.12);
    }
    xyz.needsUpdate=true;
    const gain=[.88,.59,.19][scene.userData.timeOfDay??0];
    leavesMesh.material.color.setScalar(gain);
  }
  return {reset,step,update};
}

export function createDynamics(scene,world,software,space){
  const ball=toy(scene,space,world.groundHeight,software);
  const leaves=litter(scene,space,world.groundHeight,software);
  const wind=scene.userData.streetWind?.value||new T.Vector3();
  function breeze(t){
    const strength=1.14+.64*sin(.73*t)+.48*sin(1.87*t)+.86*max(0,sin(.41*t))**4;
    wind.set(strength,.45*strength+.62*sin(t*.6),t*1.5);
  }
  return {
    reset(){breeze(0);ball.reset();leaves.reset();},
    step(dt,time,dogs,cars){
      breeze(time);
      ball.step(dt,dogs,cars);
      leaves.step(dt,time,dogs,cars,wind);
    },
    update(){ball.update();leaves.update();}
  };
}
