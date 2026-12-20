// The street grid and planting stay fixed. Only traffic, route and actor
// markers are redrawn as Misha moves, even when the map turns with the camera.
const streets = new WeakMap();
function streetPlan(world){
  let plan=streets.get(world);
  if(plan)return plan;
  plan=document.createElement('canvas');
  plan.width=plan.height=1008;
  const c=plan.getContext('2d');
  c.setTransform(6,0,0,6,504,504);
  function rect(x,z,w,d,color){
    c.fillStyle=color;c.fillRect(x-w*.5,z-d*.5,w,d);
  }
  rect(0,0,168,168,'#34343d');
  for(const a of [-1,1])rect(16*a,0,18,47,'#36513a');

  // Trace the edges of the walkable courtyards, blocks and cross streets.
  for(const [x0,x1] of [[-84,-38],[-26,-5.5],[5.5,26],[38,84]]){
    for(const [z0,z1] of [[-84,-38],[-26,26],[38,84]]){
      const x=(x0+x1)/2,z=(z0+z1)/2,w=x1-x0,d=z1-z0;
      c.strokeStyle='#747278';c.lineWidth=.4;
      c.strokeRect(x0+.7,z0+.7,w-1.4,d-1.4);
      c.strokeStyle='#4b4d54';c.lineWidth=.68;
      c.strokeRect(x0+3,z0+3,w-6,d-6);
      if(w>30)rect(x,z,1.3,d,'#595960');
      if(d>34)rect(x,z,w,1.4,'#565960');
    }
  }
  for(const [inset,col] of [[0,'#11131e'],[.47,'#b4b4b9'],[.75,'#787984']]){
    for(const a of [-32,32,0])rect(a,0,(a===0?11:12)-inset*2,168,col);
    for(const a of [-32,32])rect(0,a,168,12-inset*2,col);
  }
  c.lineWidth=.28;c.strokeStyle='#f9ecc299';c.setLineDash([1.5,1.2]);c.beginPath();
  for(const a of [-32,32,0]){c.moveTo(a,-84);c.lineTo(a,84)}
  for(const a of [-32,32]){c.moveTo(-84,a);c.lineTo(84,a)}
  c.stroke();c.setLineDash([]);
  for(const a of [-32,32,0])for(const b of [-32,32]){
    for(const side of [-1,1]){
      rect(a+side*6.65,b,1.1,10,'#c7c7c863');
      rect(a,b+side*6.65,10,1.1,'#c7c7c863');
    }
  }
  for(const b of world.boxes){
    const {x,z,w,d,kind}=b;
    if(kind==='building'||kind==='shelter'){
      rect(x,z,w+.75,d+.75,'#090d18');
      rect(x,z,w,d,'#73747c');
      rect(x,z,w-.65,d-.65,'#1c1e26');
      rect(x,z,w-2.85,d-2.85,'#25272e');
      if(Math.min(w,d)>8)rect(x-w*.25,z+d*.19,w*.26,d*.28,'#30313a');
    }else if(kind==='parked'){
      rect(x,z,w,d,'#393b41');rect(x,z,w-.55,d-.55,'#94929a');
    }else if(kind==='tree'||kind==='palm'||kind==='shrub'||kind==='planter'){
      const r=kind==='tree'?1.5:kind==='palm'?.88:Math.max(.44,b.r||.65);
      c.fillStyle=kind==='palm'?'#59885b':'#47744d';
      c.beginPath();c.arc(x,z,r,0,2*Math.PI);c.fill();
    }
  }
  streets.set(world,plan);
  return plan;
}

// North is -Z. Rotate the small map with the camera; keep the larger street plan north-up.
export function drawRadar(canvas,big,world,state,hero,target,route,bones,yaw){
  const c=canvas.getContext('2d'),w=big?600:360,h=big?510:360,s=big?h/172:w/91;
  const x=big?0:hero.position.x,z=big?0:hero.position.z;
  c.save();c.scale(canvas.width/w,canvas.height/h);c.fillStyle='#141623';c.fillRect(0,0,w,h);
  c.translate(w/2,h/2);if(!big)c.rotate(yaw);
  c.scale(s,s);c.translate(-x,-z);
  c.drawImage(streetPlan(world),-84,-84,168,168);
  function line(a,b,color,thickness,dots=[]){
    c.beginPath();c.lineWidth=thickness/s;c.strokeStyle=color;c.setLineDash(dots);
    c.moveTo(a.x,a.z);c.lineTo(b.x,b.z);c.stroke();c.setLineDash([]);
  }
  if(state.race){
    let prev=hero.position;
    for(let i=state.race.next;i<route.length;i++){
      line(prev,route[i],'#70f3d9',big?3:5,[1.6,1.1]);prev=route[i]
    }
  }
  const dot=(x,z,r,fill,square=false)=>{
    c.save();c.translate(x,z);c.scale(1/s,1/s);c.beginPath();
    if(square){c.rotate(Math.PI/4);c.rect(-r,-r,r*2,r*2)}
    else c.arc(0,0,r,0,2*Math.PI);
    c.fillStyle=fill;c.strokeStyle='#0c101c';c.lineWidth=3.5;c.stroke();c.fill();c.restore();
  };
  if(big){
    c.font='bold '+(12/s)+'px Arial';c.fillStyle='#e3decc';c.textAlign='center';
    c.fillText('ПАРК',15,-5);c.fillText('MARYVALE',-18,77);
    for(const b of bones)if(!state.collected.includes(b.id))dot(b.x,b.z,3,'#ebd79f')
  }
  for(const body of world.carBodies||[]){
    if(Math.abs(body.x)>80||Math.abs(body.z)>80)continue;
    const ax=body.x-body.w/2,az=body.z-body.d/2;
    if(body.braking){
      c.fillStyle='#ff533f66';c.beginPath();c.arc(body.x,body.z,3.2,0,2*Math.PI);c.fill();
    }
    c.fillStyle='#242631';c.fillRect(ax,az,body.w,body.d);
    c.fillStyle=body.braking?'#ff6748':'#e2e8ef';
    c.fillRect(ax+.29,az+.29,body.w-.58,body.d-.58);
  }
  dot(-39,43,6,'#fb9774',true);
  dot(world.buddy.position.x,world.buddy.position.z,7,'#59e4dc');
  if(target){
    const dx=target.x-x,dz=target.z-z,k=big?1:Math.min(1,40/Math.hypot(dx,dz));
    const a=x+dx*k,b=z+dz*k;
    dot(a,b,9,'#ffb300',true);dot(a,b,3,'#fffada',true)
  }
  c.translate(hero.position.x,hero.position.z);c.rotate(-hero.rotation.y);c.scale(1/s,1/s);
  c.beginPath();c.moveTo(0,-16);c.lineTo(10,11);c.lineTo(0,6);c.lineTo(-10,11);c.closePath();
  c.fillStyle='#fffee4';c.lineWidth=5;c.strokeStyle='#11131d';c.lineJoin='round';c.stroke();c.fill();
  c.restore();
  c.save();c.scale(canvas.width/w,canvas.height/h);c.font='bold '+(big?15:23)+'px Arial';c.textAlign='center';c.textBaseline='middle';
  const nx=big?22:w/2+Math.sin(yaw)*(w/2-22),ny=big?22:h/2-Math.cos(yaw)*(h/2-22);
  c.fillStyle='#13131b';c.beginPath();c.arc(nx,ny,big?15:18,0,2*Math.PI);c.fill();
  c.fillStyle='#fff5dc';c.fillText('N',nx,ny);c.restore();
}
