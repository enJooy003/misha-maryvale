// North is -Z. Rotate the small map with the camera; keep the larger street plan north-up.
export function drawRadar(canvas,big,world,state,hero,target,route,bones,yaw){
  const c=canvas.getContext('2d'),w=big?600:360,h=big?510:360,s=big?h/172:w/81;
  const x=big?0:hero.position.x,z=big?0:hero.position.z;
  c.save();c.scale(canvas.width/w,canvas.height/h);c.fillStyle='#191b28';c.fillRect(0,0,w,h);
  c.translate(w/2,h/2);if(!big)c.rotate(yaw);
  c.scale(s,s);c.translate(-x,-z);
  const rect=(x,z,a,b,color)=>{c.fillStyle=color;c.fillRect(x-a/2,z-b/2,a,b)};
  rect(0,0,168,168,'#363844');
  for(const a of [-1,1])rect(16*a,0,18,47,'#415442');
  c.strokeStyle='#535460';c.lineWidth=.43;
  for(let i=-75;i<=75;i+=9.5){
    c.beginPath();c.moveTo(i,-82);c.lineTo(i,82);c.moveTo(-82,i);c.lineTo(82,i);c.stroke();
  }
  for(const [size,col] of [[12,'#131622'],[10.9,'#929099'],[9.6,'#565461']]){
    for(const a of [-32,32,0])rect(a,0,size,168,col);
    for(const a of [-32,32])rect(0,a,168,size,col);
  }
  for(const b of world.boxes){
    if(b.w<2.5||b.d<1.6)continue;
    rect(b.x,b.z,b.w,b.d,'#6e6970');
    rect(b.x,b.z,b.w-.61,b.d-.61,'#23242e');
  }
  function line(a,b,color,thickness,dots=[]){
    c.beginPath();c.lineWidth=thickness/s;c.strokeStyle=color;c.setLineDash(dots);
    c.moveTo(a.x,a.z);c.lineTo(b.x,b.z);c.stroke();c.setLineDash([]);
  }
  for(const a of [-32,32,0])line({x:a,z:-83},{x:a,z:83},'#aca39699',1.4,[1.8,1.3]);
  for(const a of [-32,32])line({x:-83,z:a},{x:83,z:a},'#aca39699',1.4,[1.8,1.3]);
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
    c.fillText('ПАРК',15,-15);c.fillText('MARYVALE',-18,74);
    for(const b of bones)if(!state.collected.includes(b.id))dot(b.x,b.z,3,'#ebd79f')
  }
  for(const body of world.carBodies||[]){
    if(Math.abs(body.x)>80||Math.abs(body.z)>80)continue;
    rect(body.x,body.z,body.w,body.d,'#333844');
    rect(body.x,body.z,body.w-.45,body.d-.45,body.braking?'#ed8069':'#bdc9cb');
  }
  dot(-39,43,6,'#fb9774',true);
  dot(world.buddy.position.x,world.buddy.position.z,7,'#59e4dc');
  if(target){
    const dx=target.x-x,dz=target.z-z,k=big?1:Math.min(1,36/Math.hypot(dx,dz));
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
