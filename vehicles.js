import * as T from './vendor/three.js';

// A longitudinal coachwork loft. Every colour of a body style shares the same
// indexed buffers; stationary and moving cars both cost four opaque draws.
const garage = new Map(), paints = new Map();
const dark = '#111720', chrome = '#bbcad0', rubber = '#18191d';
const materials = {
  trim: new T.MeshStandardMaterial({vertexColors:true, roughness:.49, metalness:.18}),
  glass: new T.MeshStandardMaterial({vertexColors:true, roughness:.12, metalness:.36, envMapIntensity:1.28}),
  lights: new T.MeshBasicMaterial({vertexColors:true, toneMapped:false}),
  shade: new T.MeshBasicMaterial({vertexColors:true, transparent:true, depthWrite:false})
};
function build(kind, low) {
  const suv=kind===1, sport=kind===2;
  const H=suv?1.77:sport?1.32:1.47, belt=suv?1.08:sport?.87:.96;
  const rise=suv?.08:sport?-.035:0, tire=suv?.385:.348;
  const nose=suv?-2.28:-2.32, rear=sport?2.23:2.33;
  const frontAxle=-1.42, rearAxle=sport?1.31:1.4;
  const buff={}, coord=new T.Vector3(), col=new T.Color(), palette=new Map();
  function bucket(k){return buff[k]??={p:[], c:[], i:[]}}
  function add(k, p, color='#ffffff', brightness=1, opacity=1) {
    const b=bucket(k), id=b.p.length/3;
    if(!palette.has(color))palette.set(color,new T.Color(color));
    col.copy(palette.get(color)).multiplyScalar(brightness);
    b.p.push(...p);b.c.push(col.r,col.g,col.b);if(k==='shade')b.c.push(opacity);
    return id;
  }
  function sheet(k, rows, color, reverse=false) {
    const start=bucket(k).p.length/3, w=rows[0].length, ix=buff[k].i;
    rows.forEach((row,i)=>row.forEach((p,j)=>{
      const val=typeof color==='function'?color(i,j):color;
      add(k,p,...(Array.isArray(val)?val:[val]));
      if(!i||!j)return;
      const a=start+(i-1)*w+j-1,b=a+w,c=b+1,d=a+1;
      if(reverse)ix.push(a,c,b,a,d,c);else ix.push(a,b,c,a,c,d);
    }));
  }
  function part(k,geo,at,color,rotation=[0,0,0]) {
    const b=bucket(k), id=b.p.length/3, pos=geo.attributes.position;
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation));
    m.setPosition(...at);
    for(let i=0;i<pos.count;i++)add(k,coord.fromBufferAttribute(pos,i).applyMatrix4(m).toArray(),color);
    if(geo.index)for(const vi of geo.index.array)b.i.push(id+vi);
    else for(let j=0;j<pos.count;j++)b.i.push(id+j);
    geo.dispose();
  }
  function block(k,x,y,z,w,h,d,color,angle){part(k,new T.BoxGeometry(w,h,d),[x,y,z],color,angle)}
  function beam(k,a,b,r,color){
    const v=new T.Vector3(...b).sub(new T.Vector3(...a));
    const axis=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());
    const e=new T.Euler().setFromQuaternion(axis);
    part(k,new T.CylinderGeometry(r,r,v.length(),low?3:6,1,true),a.map((x,i)=>(x+b[i])/2),color,[e.x,e.y,e.z]);
  }
  function width(z){
    const f=Math.max(0,1-(z-nose)/.7),r=Math.max(0,1-(rear-z)/.51);
    return (suv?1.005:.966)-.185*f*f-.14*r*r+.025*Math.cos(z*2.35+Math.PI);
  }
  function top(z){
    const f=Math.max(0,(-1-z)/(-1-nose));
    return belt+.045-.145*f*f-.037*Math.max(0,z-1.6);
  }
  function arch(z){
    const distance=Math.min(Math.abs(z-frontAxle),Math.abs(z-rearAxle));
    const R=tire+.045;
    return distance<R?tire+Math.sqrt(R*R-distance*distance):.206+rise;
  }
  const lengths=[nose,nose+.065,nose+.19,-1.92,-.9,0,.92,1.9,rear-.16,rear-.04,rear];
  for(const z of [frontAxle,rearAxle]){
    const R=tire+.045;
    lengths.push(z-R-.018,z+R+.018);
    for(let j=0;j<=(low?5:12);j++)lengths.push(z-R*.9995*Math.cos(Math.PI*j/(low?5:12)));
  }
  lengths.sort((a,b)=>a-b);
  function cross(z){
    const w=width(z),h=top(z),y=arch(z), below=Math.max(0,h-y);
    const half=[[w-.06,y],[w-.022,y+.032],[w-.008,y+.41*below],[w-.003,y+.68*below],[w,h-.078],[w-.034,h-.035],[w-.11,h-.012],[w*.64,h+.008]];
    const pts=low?[half[0],half[4],half[6]]:half;
    return [...pts.map(([x,v])=>[-x,v,z]),[0,h+.016,z],...pts.slice().reverse().map(([x,v])=>[x,v,z])];
  }
  sheet('paint',lengths.map(cross),(i,j)=>['#ffffff',low?1:[.48,.63,.79,.93,.91,1,.97,.99,1][Math.min(j,16-j)]]);
  for(const s of [-1,1]){
    const z=s===1?rear:nose, cap=cross(z), b=bucket('paint');
    const c=add('paint',[0,.21+rise,z]);
    const ring=cap.map(p=>add('paint',p));
    for(let j=1;j<ring.length;j++){if(s<0)b.i.push(c,ring[j-1],ring[j]);else b.i.push(c,ring[j],ring[j-1]);}
  }
  block('trim',0,.23+rise,0,1.66,.102,4.24,dark);
  const start=sport?-.9:-1.12, end=suv?2.075:sport?1.78:1.69;
  const apex=sport?-.235:-.39, aft=suv?1.48:sport?.69:.91;
  const frontY=top(start)+.009,backY=top(end)+.006,Roof=H-.045;
  const roofW=suv?.787:.739;
  const path=[[start,frontY,.85],[start+.063,frontY+.025,.85],[apex-.089,Roof-.04,roofW+.022],[apex,Roof,roofW],[(apex+aft)*.5,Roof+.018,roofW-.013],[aft,Roof-.012,roofW],[aft+.086,Roof-.043,roofW+.014],[end-.045,backY+.025,suv?.86:.824],[end,backY,.833]];
  const lat=low?[-1,0,1]:[-1,-.95,-.63,0,.63,.95,1];
  function row([z,y,w],mul=1){return lat.map(t=>[w*t*mul,y+(1-t*t)*.038,z]);}
  sheet('paint',path.slice(2,7).map(p=>row(p)),'#ffffff');
  for(const [a,b] of [[0,1],[6,7]]){
    const A=path[a],B=path[a+1],C=path[b+1];
    if(!a){sheet('paint',[row(A),row(B)],'#ffffff');sheet('glass',[row(B),row(C)],i=>i?'#7692ad':'#1c2a3a');}
    else {sheet('glass',[row(A),row(B)],i=>i?'#1f2c3b':'#668099');sheet('paint',[row(B),row(C)],'#ffffff');}
  }
  for(const s of [-1,1]){
    const edge=path.map(([z,y,w])=>[s*w,y,z]);
    const base=path.map(([z])=>[s*(width(z)-.072),top(z)-.029,z]);
    sheet('glass',edge.map((p,i)=>[base[i],p]),(i,j)=>j?'#617c95':'#141b25',s>0);
    if(!low){
      for(const [i,j] of [[0,2],[6,8]])beam('paint',edge[i],edge[j],i===0?.04:.066,'#ffffff');
      beam('paint',edge[2],edge[3],.038,'#ffffff');beam('paint',edge[5],edge[6],.036,'#ffffff');
      for(let j=3;j<=4;j++)beam('paint',edge[j],edge[j+1],.035,'#ffffff');
      for(let j=1;j<base.length;j++)beam('trim',base[j-1],base[j],.013,chrome);
      const pillar=sport?.524:.211;beam('trim',[s*(width(pillar)-.064),top(pillar)-.022,pillar],[s*roofW,Roof,pillar+.025],.045,dark);
      if(suv)beam('trim',[s*.91,top(1.23),1.23],[s*roofW,Roof,1.23],.042,dark);
      if(suv)beam('trim',[s*.69,H+.011,apex+.1],[s*.69,H+.011,aft-.06],.025,chrome);
      for(const dz of [pillar-.11,...(sport?[]:[1.065])])block('trim',s*(width(dz)+.002),top(dz)-.132,dz,.026,.032,.168,chrome);
      for(const z of [pillar,-.857])beam('trim',[s*(width(z)-.009),.3+rise,z-.02],[s*width(z),top(z)-.065,z],.005,'#41494f');
      beam('trim',[s*.928,.272+rise,-.95],[s*.935,.272+rise,.85],.025,dark);
      beam('trim',[s*.89,belt+.054,-.777],[s*1.03,belt+.126,-.788],.035,dark);
      const mirror=new T.SphereGeometry(1,8,5);mirror.scale(.13,.067,.089);part('paint',mirror,[s*1.065,belt+.151,-.76]);
      block('trim',s*1.064,belt+.144,-.698,.167,.077,.014,'#98a9af');
    }
  }
  // Recessed grille, two-tone rear apron, inset reflector strips.
  const yGrille=.5+rise;
  block('trim',0,yGrille,nose-.006,1.19,.281,.036,dark);
  block('trim',0,.29+rise,nose,.995,.071,.043,dark);
  block('trim',0,.276+rise,rear-.025,1.57,.14,.12,dark);
  block('trim',0,.607+rise,rear+.004,.48,.18,.022,'#ece8d9');
  if(!low){
    for(let i=0;i<4;i++)block('trim',0,yGrille-.098+i*.054,nose-.03,1.14-i*.029,.012,.013,i===3?chrome:'#4a545d');
    block('trim',0,.633+rise,nose-.035,.94,.017,.024,chrome);
    block('trim',0,.675+rise,rear+.013,.46,.023,.009,'#377b8d');
    for(let j=0;j<6;j++)block('trim',-.136+j*.054,.604+rise,rear+.019,.028,.065,.004,'#283343');
    for(const s of [-1,1]){
      block('trim',s*.717,.421+rise,nose,.147,.117,.034,dark);
      block('lights',s*.718,.418+rise,nose-.02,.088,.034,.014,'#f8eaca');
      block('trim',s*.609,.253+rise,rear+.045,.166,.064,.043,chrome);
      block('trim',s*.609,.25+rise,rear+.069,.136,.04,.016,dark);
    }
  }
  for(const s of [-1,1]){
    block('trim',s*.582,.684+rise,nose-.004,.444,.128,.034,'#2d3747');
    block('lights',s*.588,.693+rise,nose-.025,.373,.052,.017,'#fff2cd');
    block('lights',s*.767,.69+rise,nose-.024,.042,.076,.02,'#ffa33b');
    block('trim',s*.629,.778+rise,rear,.444,.14,.038,'#4e1318');
    block('lights',s*.63,.788+rise,rear+.019,.403,.061,.019,'#f73a21');
    if(!low){
      beam('lights',[s*.793,.695+rise,nose-.01],[s*(width(nose+.25)+.004),.742+rise,nose+.253],.028,'#ffc460');
      beam('lights',[s*.82,.785+rise,rear],[s*(width(rear-.32)+.002),.818+rise,rear-.32],.037,'#b8221f');
    }
  }
  for(const z of [frontAxle,rearAxle])for(const s of [-1,1]){
    const x=s*(width(z)-.086), face=x+s*.109;
    function disk(r,h,x0,color,res=low?8:16){part('trim',new T.CylinderGeometry(r,r,h,res),[x0,tire,z],color,[0,0,Math.PI/2])}
    disk(tire,.209,x,rubber);disk(tire*.671,.018,face,low?chrome:'#616970');
    if(!low){
      part('trim',new T.TorusGeometry(tire*.738,.013,4,20),[face,tire,z],'#303033',[0,Math.PI/2,0]);
      part('trim',new T.TorusGeometry(tire*.61,.015,4,20),[face+s*.014,tire,z],chrome,[0,Math.PI/2,0]);
      for(let i=0;i<5;i++){
        const a=i/5*Math.PI*2+.145;
        block('trim',face+s*.019,tire+Math.cos(a)*tire*.325,z+Math.sin(a)*tire*.325,.022,tire*.578,.045,'#c7cace',[a,0,0]);
      }
      disk(.057,.039,face+s*.018,'#747f89',8);
      const R=tire+.052, rim=[];
      for(let i=0;i<=12;i++){
        const a=i*Math.PI/12,tz=z+R*Math.cos(a), yy=tire+R*Math.sin(a);
        rim.push([[s*(width(tz)-.052),yy-.031,tz],[s*(width(tz)+.004),yy+.012,tz]]);
      }
      sheet('trim',rim,suv?'#282930':'#36363b',s<0);
    }
  }
  // The soft penumbra also anchors parked cars when dynamic shadows are off.
  const shade=[];for(const scale of [.01,.56,.83,1]){
    const row=[];for(let i=0;i<=28;i++){
      const a=i*Math.PI/14,c=Math.cos(a),d=Math.sin(a),round=t=>Math.sign(t)*Math.pow(Math.abs(t),.51);
      row.push([1.37*scale*round(c),.012,2.69*scale*round(d)]);
    }shade.push(row)}sheet('shade',shade,i=>['#140f19',1,[.73,.62,.27,0][i]],true);
  if(!low) for(const side of [-1,1]) {
    // Thin lens halos and a diffuse reflection on the asphalt. These use
    // the same alpha batch as the contact shadow, without any light objects.
    for (const front of [true,false]){
      const z=front?nose-.056:rear+.052, x=side*(front?.588:.63), y=(front?.693:.788)+rise;
      const glow=[],bounce=[];
      for (const r of [.003,.22,.52,1]){
        const lamp=[],road=[];
        for(let i=0;i<=12;i++){
          const a=i*Math.PI/6,dx=r*Math.cos(a),dy=r*Math.sin(a);
          lamp.push([x+.415*dx,y+.282*dy,z]);
          road.push([x+.605*dx,.017,z+(front?-.52:.16)+dy*(front?1.44:.96)]);
        }
        glow.push(lamp);bounce.push(road);
      }
      const hue=front?'#ffcd81':'#fa351e';
      sheet('shade',glow,i=>[hue,1,[.48,.29,.12,0][i]],front);
      sheet('shade',bounce,i=>[hue,1,[front?.24:.15,.14,.05,0][i]],true);
    }
  }
  const meshes=[];
  for(const [type,b] of Object.entries(buff)){
    const geo=new T.BufferGeometry();geo.setIndex(b.i);
    geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(b.c,type==='shade'?4:3));
    geo.computeVertexNormals();geo.computeBoundingSphere();meshes.push({type,geo});
  }
  return meshes;
}
// The light housings, soft halos and reflected light on the asphalt move as a unit.
// Shared geometry and one additive draw per visible car, only after sunset.
const lightGeometry=new Map();
export const headlightFill=new T.MeshBasicMaterial({
  transparent:true,blending:T.AdditiveBlending,vertexColors:true,
  depthWrite:false,toneMapped:false,visible:false,side:T.DoubleSide
});
function addHeadlights(parent,kind){
  if(!headlightFill.map){
    const c=document.createElement('canvas');c.width=c.height=128;
    const g=c.getContext('2d'),glow=g.createRadialGradient(64,64,0,64,64,64);
    for(const [p,a] of [[0,1],[.08,.97],[.17,.54],[.32,.19],[.62,.043],[1,0]])
      glow.addColorStop(p,'rgba(255,255,255,'+a+')');
    g.fillStyle=glow;g.fillRect(0,0,128,128);
    headlightFill.map=new T.CanvasTexture(c);
  }
  if(!lightGeometry.has(kind)){
    const pos=[],uv=[],colors=[],indices=[];
    function quad(x,y,z,halfWidth,radius,floor,color,intensity){
      const offset=pos.length/3,ink=new T.Color(color).multiplyScalar(intensity);
      for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        pos.push(x+halfWidth*i,y+(floor?0:j*radius),z+(floor?j*radius:0));
        uv.push((i+1)/2,(j+1)/2);colors.push(ink.r,ink.g,ink.b);
      }
      indices.push(offset,offset+1,offset+2,offset+2,offset+3,offset);
    }
    const lift=kind===1?.08:kind===2?-.035:0,back=kind===2?2.23:2.33;
    for(const side of [-1,1]){
      quad(.588*side,.694+lift,-2.36,.98,.62,false,'#fff2d6',.91);
      quad(.63*side,.788+lift,back+.08,.82,.43,false,'#ff4328',.8);
      quad(.66*side,.026,-4.76,1.31,5.25,true,'#ffe8b7',.23);
      quad(.64*side,.026,back+.8,.89,2.1,true,'#ff3725',.19);
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    lightGeometry.set(kind,geo);
  }
  const lamp=new T.Mesh(lightGeometry.get(kind),headlightFill);
  lamp.name='vehicle-lamps';lamp.renderOrder=2;
  parent.add(lamp);
}
export function car(color='#adbac4',variant=0,software=false,moving=false){
  const key=(variant%3)+(software?3:0), g=new T.Group();
  if(!garage.has(key))garage.set(key,build(variant%3,software));
  if(!paints.has(color))paints.set(color,new T.MeshStandardMaterial({color,vertexColors:true,roughness:.23,metalness:.33,envMapIntensity:1.16}));
  for(const {type,geo} of garage.get(key)){
    let mat=type==='paint'?paints.get(color):materials[type];
    if(software&&type!=='paint'){
      mat=mat.clone();mat.userData.softwareColor={trim:'#26272b',glass:'#354e63',lights:'#ffe2ae'}[type];
    }
    const mesh=new T.Mesh(geo,mat);mesh.name='vehicle-'+type;
    mesh.castShadow=type==='paint'||type==='glass';mesh.receiveShadow=type!=='shade';g.add(mesh);
  }
  if(moving)addHeadlights(g,variant%3);
  return g;
}
