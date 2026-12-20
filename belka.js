import * as T from './vendor/three.js';
import {Surface,Locks,joint,V,tint,gain,smooth} from './character.js?v=0.7.0';
import {catHead} from './feline-head.js?v=0.7.0';

const {abs,sin,cos,sqrt,PI,max,min,atan2}=Math, tau=2*PI;
const clamp=x=>max(0,min(1,x)),lerp=(a,b,t)=>a+(b-a)*t;
const limit=(v,d)=>max(-d,min(d,v));
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const wrap=x=>x-Math.floor(x);

// The lower bib uses the actual ruff pattern. A second swatch carries
// the same short fibres, with the original indoor lighting removed.
let tabby;
function tabbyCoat(materials){
  if(typeof Image==='undefined'||typeof document==='undefined')return;
  if(!tabby)tabby=new Promise(resolve=>{
    const source=new Image();
    source.onerror=()=>resolve(null);
    source.onload=()=>{
      const sheet=document.createElement('canvas'),n=512;
      sheet.width=sheet.height=n*2;
      const g=sheet.getContext('2d',{willReadFrequently:true});
      if(!g){resolve(null);return}
      g.drawImage(source,0,0,n,n);
      const sample=g.getImageData(0,0,n,n),pixels=sample.data;
      const mean=new Float32Array((n+1)*(n+1)),stride=n+1;
      for(let y=0;y<n;y++){
        let row=0;
        for(let x=0;x<n;x++){
          const i=4*(n*y+x);
          row+=.29*pixels[i]+.59*pixels[i+1]+.12*pixels[i+2];
          mean[(y+1)*stride+x+1]=mean[y*stride+x+1]+row;
        }
      }
      for(const tile of [0,3]){
        const out=g.createImageData(n,n);
        for(let y=0;y<n;y++)for(let x=0;x<n;x++){
          const l=max(0,x-17),r=min(n,x+18),a=max(0,y-17),b=min(n,y+18);
          const local=(mean[b*stride+r]-mean[b*stride+l]-mean[a*stride+r]+mean[a*stride+l])/((r-l)*(b-a));
          const i=(y*n+x)*4;
          const raw=.29*pixels[i]+.59*pixels[i+1]+.12*pixels[i+2];
          const gray=149+(raw-local)*.92+(local-107)*(tile===3?.65:.10);
          out.data[i]=gray+.34*(pixels[i]-raw-9);
          out.data[i+1]=gray;
          out.data[i+2]=gray+.34*(pixels[i+2]-raw+13);
          out.data[i+3]=255;
        }
        g.putImageData(out,tile%2*n,(tile>>1)*n);
      }
      g.save();g.translate(n,0);g.scale(-1,1);g.drawImage(sheet,0,0,n,n,0,n,n,n);g.restore();
      g.save();g.translate(n,n);g.rotate(-PI*.5);g.drawImage(sheet,0,0,n,n,0,0,n,n);g.restore();
      const map=new T.CanvasTexture(sheet);
      map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      resolve(map);
    };
    source.src=new URL('./art/tabby.webp',import.meta.url).href;
  });
  tabby.then(map=>{
    if(!map)return;
    for(const material of materials){
      material.map=map;material.color.setRGB(2.94,2.94,2.94);material.needsUpdate=true;
    }
  });
}

// Profile stations are shared by the undercoat and the roots of the guard
// hairs, so the colour bands continue across the silhouette.
function sample(rings,u,v,axial=false){
  const k=min(rings.length-2,Math.floor(v*(rings.length-1)));
  const a=rings[k],b=rings[k+1],f=v*(rings.length-1)-k;
  const x=sin(u*tau),q=cos(u*tau),z=lerp(a[0],b[0],f);
  const height=lerp(a[1],b[1],f)+lerp(a[3],b[3],f)*q,w=lerp(a[2],b[2],f)*x;
  const slope=-((b[1]-a[1])*q+(b[2]-a[2])*x*x+(b[3]-a[3])*q*q)/(b[0]-a[0]);
  return [axial?V(w,height,z):V(w,z,height),axial?V(x,q,slope):V(x,slope,q),q];
}

function coatMaterial(){
  const fur=new T.MeshStandardMaterial({roughness:.93,vertexColors:true,
    transparent:true,depthWrite:false,forceSinglePass:true,side:T.DoubleSide});
  fur.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 comb; varying vec3 vTuft;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvTuft=comb;');
    shader.fragmentShader='varying vec3 vTuft;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace('#include <opaque_fragment>',`
        float edge=1.-abs(dot(normal,normalize(vViewPosition)));
        float fiber=sin(vTuft.x*14.+vTuft.y*4.+vTuft.z);
        float broad=step(0.,vTuft.z);
        diffuseColor.a*=1.-broad*(.29-.14*fiber+.48*smoothstep(.43,1.,abs(vTuft.x)));
        outgoingLight+=vec3(.69,.505,.29)*edge*edge*edge*(.22+.5*vTuft.y);
        #include <opaque_fragment>
      `);
  };
  return fur;
}

export function cat(){
  const root=joint(null,'Belka'),trunk=joint(root,'Spine');
  const head=catHead();
  trunk.add(head);
  const scale=.35;
  root.scale.setScalar(scale);
  let seed=8142;
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const baseMat=new T.MeshStandardMaterial({roughness:.91,vertexColors:true,side:T.DoubleSide});
  const furMat=coatMaterial();
  tabbyCoat([baseMat,furMat]);
  const groups=new Map();
  function fur(parent,n,fn){
    if(!groups.has(parent))groups.set(parent,[new Locks(),new Locks()]);
    const [clumps,fibres]=groups.get(parent);
    for(let i=0;i<n;i++){
      const data=fn(rng(),rng());
      if(!data)continue;
      const [p,normal,dir,length,color]=data;
      const fine=i%8!==0;
      normal.normalize();
      dir.x+=.22*(rng()-.5);dir.y+=.15*(rng()-.5);dir.z+=.19*(rng()-.5);
      dir.normalize().multiplyScalar(length*(.61+.56*rng())*(fine?1.14:.88));
      const c=gain(color,.47+rng()*.91+(rng()<.10?.59:0));
      (fine?fibres:clumps).add(p,dir,normal,fine?.0024:.016,c,rng,fine);
    }
  }

  const ash='#948678',shell='#b18b67',slate='#4d4642',cream='#c1b19d';
  function tick(p){
    const {x,y,z}=p;
    const patch=sin(5*x+4*y-4*z)+.61*sin(8*z+9*y+1.3)+.27*sin(23*z-16*x+29*y);
    const marbling=.41+.28*sin(x*17+y*9-z*13)*cos(y*14+z*28)+.2*sin(28*x+y*24);
    return tint(tint(ash,slate,marbling*.63),shell,.83*ease(.24,1.66,patch));
  }
  // Continuous collar, chest and flanks. Moving the top of each ring
  // ahead of the bottom lets a single surface bend under the chin.
  const bodyRings=smooth([
    // Lower (y,z), width, upper (y,z)
    [1.874,-.872,.036,1.9,-.851],
    [1.755,-1.126,.33,1.875,-.575],
    [1.577,-1.207,.46,1.792,-.465],
    [1.348,-1.223,.508,1.695,-.328],
    [1.108,-1.194,.523,1.659,-.216],
    [.876,-1.086,.507,1.649,-.144],
    [.673,-.904,.476,1.643,-.073],
    [.558,-.652,.473,1.634,-.022],
    [.529,-.278,.455,1.624,.078],
    [.557,.12,.438,1.645,.193],
    [.621,.449,.431,1.643,.421],
    [.602,.737,.446,1.685,.668],
    [.68,.924,.409,1.621,.902],
    [.851,1.102,.227,1.456,1.107],
    [1.128,1.179,.012,1.161,1.179]
  ]);
  function pelt(u,v){
    const j=min(bodyRings.length-2,Math.floor(v*(bodyRings.length-1)));
    const a=bodyRings[j],b=bodyRings[j+1],f=v*(bodyRings.length-1)-j;
    const x=sin(u*tau),q=cos(u*tau),h=(1+q)*.5;
    const y0=lerp(a[0],a[3],h),y1=lerp(b[0],b[3],h);
    const z0=lerp(a[1],a[4],h),z1=lerp(b[1],b[4],h);
    const w=lerp(a[2],b[2],f),p=V(x*w,lerp(y0,y1,f),lerp(z0,z1,f));
    const tangent=V(x*(b[2]-a[2]),y1-y0,z1-z0).normalize();
    const ring=V(q*w,x*.5*lerp(a[0]-a[3],b[0]-b[3],f),x*.5*lerp(a[1]-a[4],b[1]-b[4],f));
    const normal=V().crossVectors(tangent,ring).normalize();
    const ripples=.5+.5*sin(p.y*34+p.x*5+.41*sin(p.x*16));
    const chest=ease(.66,.995,-q+.047*cos(p.x*41))*ease(.58,.27,v);
    const bright=chest*(.12+.28*ease(1.35,1.77,p.y)+.24*Math.exp(-((p.y-1.10)**2)/.008)*(.63+.45*ripples));
    const bars=ease(.36,.95,cos(p.z*18+p.x*1.41+4.7*q+.67*sin(p.z*8+p.y*4)));
    const main=tint(tick(p),slate,.37*bars*ease(.24,.54,v)+.46*ease(.5,1,q)+.24*ripples*chest);
    const color=tint(main,cream,bright+.54*ease(.48,1,-q)*ease(.31,.59,v));
    return [p,color,normal,tangent,chest];
  }
  const body=new Surface(3);
  body.mapping=(p,u,v)=>[abs(2*wrap(u+.25)-1),abs(2*v-1)];
  body.grid(40,bodyRings.length-1,pelt,true,true);
  body.attach(trunk,baseMat,'Silver and cinnamon saddle');
  fur(trunk,11900,(u,v)=>{
    const [p,color,n,dir,chest]=pelt(u,v);
    dir.addScaledVector(n,.37);
    dir.y-=.53;
    return [p,n,dir,.082+.061*abs(n.x)+.107*chest,color];
  });

  // Short, stocky limbs, a mobile shoulder girdle, high hocks and four
  // rounded digits with retracted claws on each velvet paw.
  const legs=[],sockets=[];
  for(const s of [-1,1])for(const hind of [false,true]){
    const bend=hind?-.159:.059;
    const rest=V(s*(hind?.274:.263),1.054,(hind?.747:-.694)+s*(hind?.05:.036));
    const socket=joint(trunk,hind?'Pelvis':'Scapula',...rest.toArray());
    const hip=joint(socket,hind?'Hip':'Shoulder'),knee=joint(hip,hind?'Stifle':'Elbow',0,-.483,bend);
    const foot=joint(knee,'Foot',0,-.477,-bend);
    const upper=smooth(hind?[
      [-.605,bend,.022,.021],[-.546,bend,.119,.133],[-.452,-.161,.173,.219],
      [-.28,-.091,.204,.272],[-.055,-.051,.222,.337],[.116,-.041,.225,.323],
      [.239,-.064,.19,.276],[.374,-.092,.106,.145],[.419,-.097,.018,.019]
    ]:[
      [-.607,bend,.017,.023],[-.561,bend,.107,.116],[-.423,.056,.152,.146],
      [-.204,.034,.174,.181],[-.02,.005,.192,.219],[.157,.018,.18,.214],
      [.297,.009,.118,.123],[.36,.009,.014,.017]
    ]);
    const lower=smooth([[-.511,-bend-.023,.056,.066],[-.457,-bend,.123,.126],
      [-.35,hind?.206:-.045,.121,.122],[-.247,hind?.207:-.034,.121,.122],
      [-.136,hind?.132:-.019,.123,.123],[-.04,hind?.046:-.007,.129,.132],
      [.046,0,.105,.113],[.127,0,.022,.022]]);
    const a=new Surface(0),b=new Surface(2),c=new Surface(0);
    const inset=p=>{p.x-=s*ease(-.02,.37,p.y)*(hind?.094:.061);return p};
    const thigh=(p,q)=>tint(tick(p),slate,.37*ease(.09,.91,cos(18*p.y+.7*q+.24*s)));
    const cuff=(p,q)=>{
      const sock=ease(.36,.49,-p.y+.028*sin(14*p.x+q));
      const bands=.56*ease(.29,.97,sin(33*p.y+q+(hind?.7:0)));
      return tint(tint(tick(p),slate,bands),cream,.37*sock);
    };
    a.mapping=p=>[.5+.96*p.z,.5+.953*p.y];
    b.mapping=p=>[.5+1.45*p.x+.32*p.z,.64+1.05*p.y];
    c.mapping=p=>[.5+1.7*p.x,.73+1.37*p.z-p.y];
    a.grid(20,upper.length-1,(u,v)=>{
      const [p,,q]=sample(upper,u,v);
      return [inset(p),thigh(p,q)];
    },false,true);
    b.loft(lower,cuff,false,16);
    c.loft([[-.085,-.061,.071,.089],[-.067,-.072,.125,.129],[-.025,-.064,.128,.144],
      [.038,-.045,.109,.12],[.1,-.011,.092,.082],[.146,-.004,.012,.013]],
      (p,q)=>tint(ash,cream,.15-.13*q),false,16);
    c.oval(0,-.075,-.036,.084,.019,.082,'#895956',10,5);
    for(const j of [-1.5,-.5,.5,1.5]){
      const outside=abs(j)-.5,x=j*.062,z=-.169+.036*outside;
      c.oval(x,-.027,z,.049,.066-.003*outside,.079,(a,b,c)=>
        tint('#b8a693','#847464',clamp(.27+.29*outside+.12*s+abs(a)*5+3*c)),10,7);
      c.oval(x,-.078,z-.005,.033,.016,.045,'#9b7069',8,5);
    }
    a.attach(hip,baseMat,'Haunch');b.attach(knee,baseMat,'Pastern');c.attach(foot,baseMat,'Paw');
    fur(hip,hind?1090:615,(u,v)=>{
      const [p,n,q]=sample(upper,u,v);
      return [inset(p),n,V(n.x*.34,-.88,n.z*.44+.23),.071+.098*max(0,q),thigh(p,q)];
    });
    fur(knee,710,(u,v)=>{
      const [p,n,q]=sample(lower,u,v);
      return [p,n,V(n.x*.32,-.94,n.z*.38+.058),.073,cuff(p,q)];
    });
    hip.userData={knee,foot,hind,bend,s};legs.push(hip);
    sockets.push({rest,socket,target:V(),contact:false,lockX:0,lockZ:0,
      thigh:Math.hypot(.483,bend),shin:Math.hypot(.477,bend)});
  }
  for(const [parent,[clumps,fibres]] of groups){
    clumps.attach(parent,furMat,'Fringe',true);
    fibres.attach(parent,furMat,'Guard hairs',false);
  }
  groups.clear();
  const {tail,pose}=buildTail(trunk,baseMat,furMat,rng);
  // Follow the distance travelled rather than a fixed clip. A lateral
  // sequence walk becomes a two-beat trot, then a flexing gallop.
  const prev=V(),tmp=V(),inv=new T.Quaternion(),toe=new T.Quaternion(),axis=V(1,0,0);
  let prevTime=null,prevYaw=0,prevDistance=0,phase=0,load=0,look=0;
  function animate(moving,t,speed=1,m=null){
    const p=root.position,yaw=root.rotation.y,c=cos(yaw),s=sin(yaw);
    const sit=clamp(m?.sit??0);
    const reset=prevTime===null||t===0||t<prevTime||m?.distance<prevDistance;
    if(!reset&&prevTime===t)return;
    if(reset){
      prevTime=t;prevYaw=yaw;prevDistance=m?.distance??0;prev.copy(p);
      phase=load=look=0;
      for(const l of sockets)l.contact=false;
    }
    const dt=min(.25,max(0,t-prevTime)),dx=p.x-prev.x,dz=p.z-prev.z;
    const dyaw=atan2(sin(yaw-prevYaw),cos(yaw-prevYaw));
    const pace=m?.speed??(moving?speed*3.18:0);
    const turn=m?.turn??limit(dyaw/max(.001,dt),10);
    const ds=m?.distance!==undefined?max(0,m.distance-prevDistance):pace*dt;
    prev.copy(p);prevTime=t;prevDistance=m?.distance??0;prevYaw=yaw;
    const path=max(ds,.238*abs(dyaw)),v=max(pace,.238*abs(turn));
    const trot=ease(.96,2.1,v),run=ease(3.43,5.75,v);
    load+=(ease(.04,.53,v)-load)*(1-Math.exp(-dt*20));
    look+=(limit(turn*.082,.42)-look)*(1-Math.exp(-dt*15));
    const stride=.235+.137*min(v,8)+.176*ease(.08,1.56,v)+.188*run;
    const support=min(.69,lerp(max(.52,.249/stride),(.254+.092*run)/stride,trot));
    phase=wrap(phase+path/stride);
    const beat=phase*tau;
    const flight=m?.grounded===false?ease(0,.15,m.jump):0;
    const land=m?.land??0,compression=m?.crouch??0,up=limit((m?.vy??0)/3.2,1);
    const push=(1-flight)*load,still=(1-flight)*(1-load);
    const breath=sin(t*2.83+.28*sin(2*t));
    const scan=ease(.46,.93,sin(.73*t+1.31))-.82*ease(.63,.98,sin(1.47*t-1.11));
    const sniff=(1-sit)*still*ease(.65,.97,sin(t*.85-1.33));
    const base=p.y-(m?.jump??0),ground=m?.groundHeight;
    const floor=(x,z)=>ground?ground(p.x+x*c+z*s,p.z-x*s+z*c):base;
    const a=floor(-.088,-.241),b=floor(.088,-.241),d=floor(-.1,.25),e=floor(.1,.25);
    const slope=limit((a+b-d-e)*.99,.29)*(1-flight);
    const bank=limit((b+e-a-d)*2.1,.27)*(1-flight);
    const surface=limit(((a+b+d+e)*.25-base)/scale,.215)*(1-flight);
    const pitch=.52*sit+slope+.23*up*flight-.111*run*push*sin(beat-.74)
      -.061*sniff-.126*land+.051*compression+limit((m?.accel??0)*.003,.064);
    const roll=bank+.042*push*sin(beat)+limit(turn*v*.018,.245);
    trunk.rotation.set(pitch,.069*push*sin(beat-.42)*(1-.65*run),roll);
    tmp.set(0,1.09,0).applyQuaternion(trunk.quaternion);
    const dip=push*(.075+.039*cos(beat*2-tau*support)+.046*run);
    trunk.position.set(.03*push*sin(beat)-tmp.x,
      1.09-.215*sit+surface-tmp.y-dip-.179*land-.202*compression+.007*still*(breath-1),-tmp.z);
    inv.copy(trunk.quaternion).invert();
    head.position.set(0,1.749-.088*push+.018*breath*still-.061*sniff,-1.052-.145*push-.035*sniff);
    head.rotation.set(.013-.92*pitch+.019*breath*still-.43*sniff-.099*push+.11*flight*up,
      look+(.192-.171*sit)*still*scan-.041*push*sin(beat),-.72*roll+(.056-.036*sit)*still*sin(1.7*t)+.20*sit);
    head.userData.update(t,m);

    // Inverse kinematics with a separate stance lock for each paw.
    // The metacarpal follows the ground even when the spine banks.
    const lateral=path>.00001?(c*dx-s*dz)/path:0;
    const along=m&&path>.00001?(s*dx+c*dz)/path:-1,spin=path>.00001?dyaw/path:0;
    for(let i=0;i<legs.length;i++){
      const hip=legs[i],{knee,foot,bend,hind,s:side}=hip.userData,leg=sockets[i];
      const {rest,socket,target}=leg;
      const offset=(i===1||i===2?.5:0)+(hind?.272*(1-trot):0)-run*side*.17;
      const f=wrap(phase-offset),swing=clamp((f-support)/(1-support));
      const lift=sin(PI*swing)**2;
      const travel=limit((f-.5*support-swing*swing*(3-2*swing))*stride,.165+.031*run)*push;
      const x0=scale*(rest.x+side*sit*(hind?.124:-.031)),z0=scale*(rest.z-sit*(hind?.564:.054));
      let x=x0-limit((lateral+spin*z0)*travel,.117),z=z0-limit((along-spin*x0)*travel,.192);
      let stance=f<support&&push>.24&&!flight;
      if(stance&&leg.contact&&path<stride*.43){
        const lx=leg.lockX-p.x,lz=leg.lockZ-p.z;
        x=c*lx-s*lz;z=s*lx+c*lz;
        if(abs(x-x0)>.128||abs(z-z0)>.2){
          stance=false;x=x0+limit(x-x0,.128);z=z0+limit(z-z0,.2);
        }
      }
      const takeoff=ease(-.48,.93,up);
      z=lerp(z,z0+(hind?.113*takeoff-.037:-.114+.144*takeoff),flight);
      const high=lift*push*(.055+.013*trot+.035*run);
      leg.contact=stance&&high<.001;
      if(leg.contact){
        leg.lockX=p.x+c*x+s*z;leg.lockZ=p.z-s*x+c*z;
      }
      hip.userData.planted=leg.contact||(!flight&&v<.015&&load<.02);
      const h=floor(x,z-.024);
      hip.userData.pawGround=h;
      const tuck=flight*(hind?.111-.063*takeoff:.032+.098*takeoff);
      const y=lerp(h-p.y,0,flight)+.033+high+tuck;
      target.set(x/scale,y/scale,z/scale).sub(trunk.position).applyQuaternion(inv);
      socket.position.copy(rest);
      socket.position.z+=limit((target.z-rest.z)*(hind?.17:.31),hind?.112:.175);
      socket.position.x+=limit((target.x-rest.x)*.23,.069);
      target.sub(socket.position);
      const reach=leg.thigh+leg.shin-.001;
      const low=-sqrt(max(.08,reach*reach-target.x*target.x-target.z*target.z));
      if(target.y<low){
        const bias=min(.267,low-target.y);
        socket.position.y-=bias;target.y+=bias;
      }
      const down=Math.hypot(target.x,target.y),length=min(reach,max(.079,Math.hypot(down,target.z)));
      const theta=atan2(target.z,down);
      const swingAngle=Math.acos(limit((length*length+leg.thigh**2-leg.shin**2)/(2*length*leg.thigh),1));
      const thigh=theta+(hind?-swingAngle:swingAngle);
      const shin=atan2(target.z-sin(thigh)*leg.thigh,down-cos(thigh)*leg.thigh);
      const upper=atan2(bend,.483)-thigh;
      hip.rotation.set(upper,0,atan2(target.x,-target.y),'ZXY');
      knee.rotation.x=atan2(-bend,.477)-shin-upper;
      foot.quaternion.copy(hip.quaternion).multiply(knee.quaternion).invert().multiply(inv);
      const flex=-.53*lift*push*(1-swing)-.51*flight*(hind?1-takeoff:takeoff);
      foot.quaternion.multiply(toe.setFromAxisAngle(axis,flex));
    }
    pose(t,sit,load,limit(turn*.12,1),flight);
  }
  root.userData={legs,head,tail,animate,originalCharacter:true};
  animate(false,0);
  return root;
}

// A flexible spine with evenly spaced vertebrae. The same moving frames
// carry the skin and the fine guard hairs, so the rings never slide.
function buildTail(trunk,baseMat,furMat,rng){
  const tail=joint(trunk,'Tail',0,1.15,1.03);
  const N=48,side=14;
  const path=keys=>new T.CatmullRomCurve3(keys.map(p=>V(...p))).getSpacedPoints(N);
  const perched=path([[0,0,0],[.13,-.11,.178],[.405,-.232,.177],
    [.635,-.259,-.012],[.734,-.268,-.445],[.722,-.28,-.888],[.81,-.288,-1.34],
    [.825,-.297,-1.66],[.755,-.273,-1.85]]);
  const high=path([[0,0,0],[.052,.07,.29],[.118,.274,.486],[.169,.67,.537],
    [.237,1.11,.48],[.407,1.359,.34],[.669,1.422,.213],[.862,1.291,.15],[.886,1.089,.15]]);
  const trailing=path([[0,0,0],[.035,.04,.325],[.082,.064,.651],[.088,.025,.933],
    [.083,-.005,1.286],[.05,.037,1.698],[.017,.125,1.966],[-.022,.298,2.185],[-.096,.5,2.31]]);
  const radius=u=>(.151-.034*u-.016*u*u)*sqrt(max(.001,1-clamp((u-.944)/.056)**2));
  function colorAt(u,a){
    // Broken, irregular bands with warm ticking on one flank.
    const phase=2*PI*(7.04*u+.057*sin(14*u+1.6)+.041*sin(2*a+18*u)+.022*cos(a*3));
    const charcoal=clamp(.17+.85*cos(phase))*(.46+.47*u);
    const taupe=tint('#7a7067','#b28f69',clamp(.29+.29*sin(3*a+9*u)+.15*cos(29*u+a)));
    return tint(tint(taupe,'#463e39',charcoal),'#342e2b',clamp((u-.894)*24));
  }
  const cover=new Surface(0),fuzz=new Locks(),rings=[];
  cover.mapping=(p,u,v)=>[.15+.69*abs(2*u-1),.946-.886*v];
  cover.grid(side,N,(u,v)=>{
    const a=2*PI*u,r=radius(v);
    return [V(r*cos(a),r*sin(a),0),gain(colorAt(v,a),.91+.18*rng())];
  },false,true);
  cover.attach(tail,baseMat,'Ringed tail');
  for(let k=0;k<=N;k++){
    const u=k/N,r=radius(u);
    rings.push(fuzz.p.length/3);
    for(let i=0;i<27;i++){
      const a=2*PI*rng(),x=cos(a),y=sin(a),z=k===N?0:(rng()-.5)*.043;
      const n=V(x,y,.069+clamp((u-.916)*11)).normalize();
      const p=V((r-.005)*x,(r-.005)*y,z);
      const dir=V(x*.4+.084*(rng()-.5),y*.4,.895).multiplyScalar((.54+.58*rng())*(.087-.028*u));
      const c=gain(colorAt(u,a),.69+.67*rng());
      fuzz.add(p,dir,n,i%8===0?.017:.0038,c,rng,i%8!==0);
    }
  }
  rings.push(fuzz.p.length/3);
  fuzz.attach(tail,furMat,'Tail guard hairs',true);
  const layers=tail.children.map(({geometry:g},furry)=>{
    const {position:p,normal:n}=g.attributes;
    p.setUsage(T.DynamicDrawUsage);n.setUsage(T.DynamicDrawUsage);
    // Include both the raised and the extended positions in one cull bound.
    g.boundingSphere=new T.Sphere(V(),2.73);
    const src=p.array.slice(),norm=n.array.slice();
    if(!furry){
      for(let j=0;j<p.count;j++){
        const a=2*PI*(j%side)/side,u=Math.floor(j/side)/N,z=clamp((u-.94)/.06);
        norm[j*3]=cos(a)*sqrt(1-z*z);
        norm[j*3+1]=sin(a)*sqrt(1-z*z);
        norm[j*3+2]=z;
      }
    }
    return {p,n,src,norm,range:furry?rings:Array.from({length:N+2},(_,i)=>i*side)};
  });
  const centers=high.map(()=>V()),tangent=V(),right=V(),up=V();
  function pose(t,sit=0,load=0,turn=0,leap=0){
    tail.rotation.x=-.52*sit;
    const run=clamp(.77*load+.28*leap);
    for(let k=0;k<=N;k++){
      const u=k/N,p=centers[k],a=high[k],b=trailing[k],c=perched[k];
      const flick=u*u*u*sin(3.42*t-4*u+.45*sin(t));
      const sway=u*(.197*sin(t*1.77-2.23*u)+.096*flick-.42*turn);
      p.x=lerp(lerp(a.x,b.x,run)+sway,c.x+.061*flick,sit);
      p.y=lerp(lerp(a.y,b.y,run)+u*.054*cos(2*t-3*u)+.046*flick,c.y+.029*clamp(4*u)+.022*flick,sit);
      p.z=lerp(lerp(a.z,b.z,run)+.070*u*sin(t*1.55-3*u),c.z+.038*flick,sit);
    }
    // Enforce vertebra length when the tail lowers into a running pose.
    if(!sit){
      for(let k=N;k>=1;k--)centers[k].sub(centers[k-1]).normalize();
      for(let k=1;k<=N;k++){
        if(k>1){
          right.copy(centers[k-1]).sub(centers[k-2]).normalize();
          const blend=centers[k].dot(right)<.876?.65:.47;
          centers[k].lerp(right,blend).normalize();
        }
        centers[k].multiplyScalar(2.42/N).add(centers[k-1]);
      }
    }
    right.set(1,0,0);
    for(let k=0;k<=N;k++){
      const p=centers[k];
      tangent.subVectors(centers[min(N,k+1)],centers[max(0,k-1)]).normalize();
      up.crossVectors(tangent,right).normalize();
      right.crossVectors(up,tangent);
      for(const layer of layers){
        const {src,norm,range}=layer;
        const dst=layer.p.array,dn=layer.n.array;
        for(let i=range[k]*3,end=range[k+1]*3;i<end;i+=3){
          const x=src[i],y=src[i+1],z=src[i+2];
          dst[i]=p.x+right.x*x+up.x*y+tangent.x*z;
          dst[i+1]=p.y+right.y*x+up.y*y+tangent.y*z;
          dst[i+2]=p.z+right.z*x+up.z*y+tangent.z*z;
          const nx=norm[i],ny=norm[i+1],nz=norm[i+2];
          dn[i]=right.x*nx+up.x*ny+tangent.x*nz;
          dn[i+1]=right.y*nx+up.y*ny+tangent.y*nz;
          dn[i+2]=right.z*nx+up.z*ny+tangent.z*nz;
        }
      }
    }
    for(const layer of layers)layer.p.needsUpdate=layer.n.needsUpdate=true;
  }
  pose(0);
  return {tail,pose};
}
