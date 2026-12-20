// Luna shares the player's acceleration, turning and contact solver. This
// controller only supplies a desired velocity. It never writes a position.
const {hypot,min,max,sin,cos,abs,sqrt}=Math;
const length=(a,b)=>hypot(a.x-b.x,a.z-b.z);
const offsets=[[1.47,.72],[1.51,-.26],[1.07,1.3],[.58,1.68],[0,1.82],[.8,-1.36]];

// A bounded eight-neighbour search for the occasional case in which neither
// Misha nor his recent footsteps can be seen (e.g. a van stopped between them).
// Each edge is swept at the dog's full radius, including diagonal edges.
function detour(space,start,goal,obstacles) {
  // Search backwards from the formation slot to find even narrow entrances.
  const size=length(start,goal)>18 ? .85 : .53, r=start.radius;
  const open=[],seen=new Map();
  function add(i,j,g,prev){
    const key=i+512*j,old=seen.get(key);
    if(old&&old.g<=g)return;
    const x=goal.x+i*size,z=goal.z+j*size;
    if(prev&&!space.line(prev.x,prev.z,x,z,r,obstacles))return;
    if(old)old.dead=true;
    const h=hypot(start.x-x,start.z-z);
    const node={x,z,i,j,g,h,prev,cost:g+h*1.14};
    seen.set(key,node);
    let at=open.length;
    while(at>0){
      const parent=(at-1)>>1;
      if(open[parent].cost<=node.cost)break;
      open[at]=open[parent];at=parent;
    }
    open[at]=node;
  }
  function pop(){
    const node=open[0],last=open.pop();
    if(open.length){
      let at=0;
      for(let child=1;child<open.length;child=2*at+1){
        if(child+1<open.length&&open[child+1].cost<open[child].cost)child++;
        if(open[child].cost>=last.cost)break;
        open[at]=open[child];at=child;
      }
      open[at]=last;
    }
    return node;
  }
  add(0,0,0,null);
  for(let budget=1500;open.length&&budget>0;){
    const p=pop();
    if(p.dead)continue;
    budget--;
    if(space.line(p.x,p.z,start.x,start.z,r,obstacles)){
      const path=[];
      for(let q=p;q;q=q.prev)path.push({x:q.x,z:q.z});
      return path.reverse();
    }
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      if(i||j)add(p.i+i,p.j+j,p.g+size*(i&&j?Math.SQRT2:1),p);
    }
  }
  return [];
}

export function createCompanion(space){
  const trail=[],near=[],result={x:0,z:0};
  let route,planIn,searchIn,side,waypoint,formation,idle;
  function reset(){
    route=[];trail.length=0;planIn=searchIn=0;
    side=-1;waypoint=null;formation=false;idle=false;
  }
  reset();

  function plan(hero,buddy,cars){
    const r=buddy.radius,dist=length(buddy,hero);
    const fx=-sin(hero.yaw),fz=-cos(hero.yaw);
    const cx=sin(hero.cameraYaw??hero.yaw),cz=cos(hero.cameraYaw??hero.yaw);
    near.length=0;
    for(const c of cars)if(length(c,buddy)<dist+6)near.push(c);
    // Misha also occupies space. Plan around him when changing flanks.
    near.push({x:hero.x,z:hero.z,r:hero.radius});
    const visible=p=>space.line(buddy.x,buddy.z,p.x,p.z,r,near);
    let slot=null,best=Infinity,chosen=side,direct=false;
    for(const flip of [1,-1]){
      const flank=side*flip;
      for(let j=0;j<offsets.length;j++){
        const [width,lag]=offsets[j];
        const lateral=width*flank,back=lag+min(1,hero.speed/6.9)*.26;
        const x=-fz*lateral-fx*back,z=fx*lateral-fz*back;
        const p={x:hero.x+x,z:hero.z+z};
        if(!space.clear(p.x,p.z,width?r+.065:r,near))continue;
        if(!space.line(hero.x,hero.z,p.x,p.z,r,cars))continue;
        const reachable=visible(p);
        // Look a stride ahead so Luna changes line before reaching a post.
        const blockedAhead=hero.speed>.8&&!space.line(p.x,p.z,
          p.x+hero.vx*.34,p.z+hero.vz*.34,r,cars);
        // Keep the dog just off the camera axis and avoid left-right jitter.
        const cameraPenalty=(x*cx+z*cz>.4&&abs(x*cz-z*cx)<.83)?2:0;
        const score=j*.48+(flip<0 ? .55 : 0)+cameraPenalty+length(p,buddy)*.53
          +(reachable?0:12)+(blockedAhead?4.7:0);
        if(score<best){best=score;slot=p;chosen=flank;direct=reachable;}
      }
    }
    // A bend can leave every predefined offset inside a wall. Stay in
    // single file along the open line instead of oscillating between sides.
    if(!direct&&dist>=1.63&&space.line(buddy.x,buddy.z,hero.x,hero.z,r,cars)){
      slot={x:hero.x+(buddy.x-hero.x)*1.61/dist,z:hero.z+(buddy.z-hero.z)*1.61/dist};
      direct=true;chosen=side;
    }
    formation=direct;
    if(direct){
      side=chosen;route.length=0;waypoint={x:slot.x-hero.x,z:slot.z-hero.z};return;
    }
    // A one-dog alley may have no legal flank. Stop short of the leader.
    if(dist<2.1&&space.line(buddy.x,buddy.z,hero.x,hero.z,r,cars)){
      waypoint=null;route=[];return;
    }
    // Keep a successful detour until the goal becomes directly reachable.
    function advanceRoute(){
      if(route.length===1&&length(buddy,route[0])<.12){route.length=0;return false;}
      const i=route.findIndex(visible);
      if(i<0){route=[];return false;}
      route.length=i+1;waypoint=route[i];return true;
    }
    if(route.length&&advanceRoute())return;
    // Follow the freshest reachable footprint around blind corners. The
    // recorded trail also preserves very narrow passages a grid might miss.
    for(let i=trail.length-1;i>=0;i--){
      const p=trail[i];
      if(length(buddy,p)<.36||length(hero,p)>dist+.6||!visible(p))continue;
      waypoint=p;trail.splice(0,i);return;
    }
    waypoint=null;
    if(slot&&searchIn<=0){
      route=detour(space,buddy,slot,near);
      searchIn=route.length ? .28 : .78;
      advanceRoute();
    }
  }

  function steer(dt,hero,buddy,cars){
    if(!trail.length||length(trail.at(-1),hero)>.46){
      trail.push({x:hero.x,z:hero.z});
      if(trail.length>140)trail.shift();
    }
    searchIn-=dt;planIn-=dt;
    if(planIn<=0){planIn=.083;plan(hero,buddy,cars);}
    result.x=result.z=0;
    if(!waypoint)return result;
    const x=waypoint.x+(formation?hero.x:0)-buddy.x;
    const z=waypoint.z+(formation?hero.z:0)-buddy.z;
    const d=hypot(x,z);
    idle=formation&&hero.speed<.16&&d<(idle ? .39 : .18);
    if(idle||d<.001&&!formation)return result;
    // Brake over a physically reachable distance and match the leader's
    // velocity instead of repeatedly overtaking and falling behind him.
    const gain=min(formation?3.7:7,sqrt(22/max(.001,d)));
    let vx=x*gain,vz=z*gain;
    if(formation){vx+=hero.vx;vz+=hero.vz;}
    const scale=min(1,7.6/max(.001,hypot(vx,vz)));
    result.x=vx*scale;result.z=vz*scale;
    return result;
  }
  return {reset,steer};
}
