import * as T from './vendor/three.js';

// Local axes: up +Y, muzzle -Z. All geometry is made once, then posed about
// the neck, shoulders, hips, elbows, hocks, paws, ear roots and tail base.
const {abs, sin, cos, sqrt, PI, max, min, atan2} = Math;
const V = (x=0, y=0, z=0) => new T.Vector3(x,y,z);
const lerp = (a,b,t) => a+(b-a)*t;
const clamp = x => max(0,min(1,x));
// Interleave profile stations with cubic midpoints. Reuse the same profiles
// when growing fur to keep roots just under the smoothed skin.
function smooth(points){
  const sections=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[max(0,i-1)],b=points[i],c=points[i+1],d=points[min(points.length-1,i+2)];
    sections.push(b,b.map((v,j)=>j===0?(b[j]+c[j])*.5:(9*(v+c[j])-a[j]-d[j])*.0625));
  }
  sections.push(points[points.length-1]);
  return sections;
}
const swatches = new Map();
function shade(rgb) {
  if (rgb.isColor) return rgb;
  if (!swatches.has(rgb)) swatches.set(rgb,new T.Color(rgb));
  return swatches.get(rgb);
}
const tint = (a,b,w) => shade(a).clone().lerp(shade(b),clamp(w));
const gain = (c,s) => shade(c).clone().multiplyScalar(s);
function joint(parent,name,x=0,y=0,z=0) {
  const g = new T.Group();
  g.position.set(x,y,z);
  g.name=name;
  if(parent) parent.add(g);
  return g;
}

// Batch parts that move together. This keeps the number of GPU draw calls
// independent of the number of locks of hair, stitches and facial markings.
class Surface {
  constructor() {this.p=[];this.c=[];this.i=[];}
  point(p,c) {
    const k=this.p.length/3, a=shade(c);
    this.p.push(p.x,p.y,p.z); this.c.push(a.r,a.g,a.b);
    return k;
  }
  grid(n,m,fn,reverse=false,wrap=false) {
    const off=this.p.length/3, stride=n+(wrap?0:1);
    for(let i=0;i<=m;i++) for(let j=0;j<stride;j++) {
      const [p,c]=fn(j/n,i/m,i,j);
      this.point(p,c);
      if(i===m||j===n) continue;
      const a=off+stride*i+j,b=off+stride*i+(j+1)%stride,d=a+stride,e=b+stride;
      if(reverse) this.i.push(a,d,b,d,e,b); else this.i.push(a,b,d,d,b,e);
    }
  }
  oval(cx,cy,cz,rx,ry,rz,c,n=10,m=7,roll=0) {
    this.grid(n,m,(u,v)=>{
      const h=PI*(v-.5), a=u*2*PI;
      const x=sin(a)*cos(h)*rx,y=sin(h)*ry,z=cos(a)*cos(h)*rz;
      return [V(cx+x*cos(roll)-y*sin(roll),cy+y*cos(roll)+x*sin(roll),cz+z),typeof c==='function'?c(x,y,z):c];
    },false,true);
  }
  // An anatomical profile consists of [axis, centre, horizontal radius,
  // depth radius]. Adjacent sections share normals. No coincident spheres.
  loft(rings,c,alongZ=false,n=16) {
    this.grid(n,rings.length-1,(u,v,k)=>{
      const [l,h,a,b]=rings[k],x=sin(2*PI*u)*a,q=cos(2*PI*u);
      const p=alongZ?V(x,h+b*q,l):V(x,l,h+b*q);
      return [p,typeof c==='function'?c(p,q):c];
    },alongZ,true);
  }
  pipe(points,r,c,n=6) {
    const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)));
    const count=max(1,points.length-1)*2;
    const frame=curve.computeFrenetFrames(count,false);
    this.grid(n,count,(u,v,k)=>{
      const p=curve.getPointAt(v),a=u*2*PI,R=typeof r==='function'?r(v):r;
      p.addScaledVector(frame.normals[k],R*cos(a)).addScaledVector(frame.binormals[k],R*sin(a));
      return [p,typeof c==='function'?c(v):c];
    },false,true);
  }
  attach(parent,mat,name,shadow=true) {
    if(!this.p.length) return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,this.n?4:3));
    g.setIndex(this.i);
    if(this.n)g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
    else g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,mat);mesh.name=name;mesh.castShadow=shadow;
    mesh.receiveShadow=false; parent.add(mesh);return mesh;
  }
}

// A lock has a bent spine, varying width and a continuous normal field.
// Roots are darker; the golden guard hairs catch light along the outline.
class Locks extends Surface {
  constructor(){super();this.n=[];}
  add(start,dir,normal,width,colour,rng,fine) {
    const axis=dir.clone().normalize(),side=V().crossVectors(normal,axis);
    if(side.lengthSq()<.00001)side.set(1,0,0);
    side.normalize();
    const stroke=width*(.84+rng()*.36);
    const mid=start.clone().addScaledVector(dir,.49).addScaledVector(normal,dir.length()*.109);
    const end=start.clone().add(dir).addScaledVector(side,(rng()-.5)*width*2.7);
    const k=this.p.length/3;
    const shade0=gain(colour,.82),shade1=gain(colour,.98),shade2=gain(colour,1.16);
    const baseNormal=normal.clone().addScaledVector(axis,-.073).normalize();
    const rimNormal=normal.clone().addScaledVector(axis,.16).normalize();
    const put=(p,dx,c,n)=>{
      this.point(p.clone().addScaledVector(side,dx),c);
      this.c.push(c===shade2 ? .105 : c===shade1 ? .55 : fine ? .515 : .65);
      this.n.push(n.x,n.y,n.z);
    };
    put(start,stroke,shade0,baseNormal);put(start,-stroke,shade0,baseNormal);
    if(fine){
      put(end,0,shade2,rimNormal);this.i.push(k,k+1,k+2);
    }else{
      put(mid,stroke*.63,shade1,normal);put(mid,-stroke*.63,shade1,normal);put(end,0,shade2,rimNormal);
      this.i.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
    }
  }
  attach(parent,material,name,coarse){
    const mesh=super.attach(parent,material,name,false);
    if(mesh) {
      mesh.renderOrder=3;
      mesh.userData.webglOnly=true;mesh.userData.softwareFur=coarse;
    }
  }
}

export function dog(color='#543020', accessory=true) {
  let seed=accessory?1703:6969;
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const brown=accessory?tint(color,'#301d18',.24):shade(color), dark=tint(color,'#150c0b',accessory ? .85:.56);
  const sable=tint(color,'#c17142',accessory ? .31:.16), honey=tint(color,'#e6a970',.64);
  const ivory=accessory?'#f2dcbc':'#fff0ce', caramel=accessory?'#ad7045':'#e0c290';
  const baseMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  // Blend tapered tips over the opaque coat. Both sides of a ribbon share
  // the skin normal, so small changes of view cannot flip a hair to black.
  const furMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide,
    transparent:true,depthWrite:false,forceSinglePass:true});
  furMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(vNormal);
      `)
      .replace('#include <opaque_fragment>', `
        float edge = 1.0 - abs(dot(normal,normalize(vViewPosition)));
        outgoingLight += vec3(.067,.029,.012) * edge*edge*edge;
        #include <opaque_fragment>
      `);
  };
  const wetMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.22,side:T.DoubleSide});
  const brightMat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.33,metalness:.27,side:T.DoubleSide,emissive:'#5c340b',emissiveIntensity:.42});
  const leather=new T.MeshStandardMaterial({vertexColors:true,roughness:.74,metalness:.18,side:T.DoubleSide});
  const group=joint(null,accessory?'Misha':'Luna'), trunk=joint(group,'Spine');
  const skull=joint(trunk,'Head',0,1.718,-.874), earJoints=[],eyeJoints=[],legs=[];
  const plume=joint(trunk,'Tail',0,1.111,.784);
  const batches=new Map();
  const coat=(parent,amount,config) => {
    if(!batches.has(parent))batches.set(parent,[new Locks(),new Locks()]);
    const [tufts,hairs]=batches.get(parent);
    const count=Math.floor(amount*(accessory?1:.33));
    for(let i=0;i<count;i++){
      const coarse=i%9===0;
      const sample=config(rng(),rng(),coarse);if(!sample) continue;
      const [point,normal,dir,length,mix]=sample;
      normal.normalize();
      const broad=coarse ? .018:.0081;
      const brightness=.785+rng()*.34+(rng()<.06 ? .155:0);
      const c=gain(mix,brightness);
      const len=length*(.52+.68*rng())*(coarse ? .9:1.05);
      const ripple=sin(point.y*15+point.x*19+point.z*9);
      dir.x+=(rng()-.5)*.15+.079*ripple;
      dir.z+=(rng()-.5)*.12-.065*ripple;
      dir.y+=(rng()-.5)*.08;
      dir.normalize().multiplyScalar(len);
      (coarse?tufts:hairs).add(point,dir,normal,broad*min(1.15,.42+length*2),c,rng,!coarse);
    }
  };
  function sampleRing(rings,u,v,alongZ=false) {
    const k=min(rings.length-2,Math.floor(v*(rings.length-1))),f=v*(rings.length-1)-k;
    const l=lerp(rings[k][0],rings[k+1][0],f),h=lerp(rings[k][1],rings[k+1][1],f),
          rx=lerp(rings[k][2],rings[k+1][2],f),rz=lerp(rings[k][3],rings[k+1][3],f);
    const a=2*PI*u,dx=sin(a),dz=cos(a);
    const slope=(rings[k+1][1]-rings[k][1])*dz+(rings[k+1][2]-rings[k][2])*dx*dx+(rings[k+1][3]-rings[k][3])*dz*dz;
    const axial=-slope/(rings[k+1][0]-rings[k][0]);
    const n=alongZ?V(dx,dz,axial):V(dx,axial,dz);
    const p=alongZ?V(rx*dx,h+rz*dz,l):V(rx*dx,l,h+rz*dz);
    return [p,n.normalize(),dz];
  }
  const body=new Surface(), face=new Surface(),nose=new Surface(),spots=new Surface();
  const ribs=smooth([[-.99,1.17,.01,.015],[-.91,1.145,.24,.315],[-.73,1.085,.367,.454],[-.5,1.048,.425,.506],[-.21,1.029,.405,.465],[.133,1.045,.35,.393],[.398,1.051,.36,.368],[.633,1.036,.404,.389],[.803,1.042,.335,.325],[.903,1.072,.19,.207],[.958,1.1,.01,.01]]);
  const neck=smooth([[.668,-.585,.113,.137],[.884,-.619,.34,.324],[1.135,-.665,.39,.395],[1.358,-.675,.363,.407],[1.55,-.734,.326,.35],[1.735,-.79,.325,.328],[1.891,-.862,.388,.292],[2.033,-.889,.09,.13]]);
  const ribColor=(p,q)=>tint(tint(brown,dark,.31+q*.5),honey,(-q-.69)*.73);
  const neckColor=(p,q)=>{
    const bib=clamp((-q-.725)*2.27)*clamp((p.y-.738)*2.42);
    return tint(tint(brown,dark,.4+.5*q),ivory,bib);
  };
  body.loft(ribs,ribColor,true,22);body.loft(neck,neckColor,false,22);
  coat(trunk,4150,(u,v)=>{
    const [p,n,q]=sampleRing(ribs,u,v,true);
    if(accessory&&q>-.35&&p.z>-.78&&p.z<.484)return;
    const c=tint(ribColor(p,q),sable,.12+rng()*.2);
    return [p,n,V(n.x*.43,n.y*.43-.84,.73+n.z*.38),.149+.126*abs(n.x)+.038*max(0,p.z),c];
  });
  coat(trunk,2850,(u,v)=>{
    const [p,n,q]=sampleRing(neck,u,v);
    if(accessory&&q>.035&&p.y<1.78)return;
    const c=tint(neckColor(p,q),q<-.78?'#b38758':sable,.16);
    return [p,n,V(n.x*.47+.09*sin(p.y*16+n.x*6),-.93,n.z*.41+.119),.095+.131*abs(q)+rng()*.038,c];
  });
  body.attach(trunk,baseMat,'Chest & haunches');
  const dome=smooth([[-.156,-.174,.09,.092],[-.113,-.195,.272,.256],[-.042,-.154,.424,.352],[.107,-.124,.495,.414],[.26,-.084,.517,.433],[.41,-.066,.511,.433],[.54,-.044,.467,.374],[.64,-.052,.357,.313],[.704,-.051,.193,.173],[.731,-.043,.005,.006]]);
  function faceColor(p,q) {
    const lateral=abs(p.x),lower=clamp((.14-p.y)*5);
    const cheek=lower*clamp((-q+.14)*1.65);
    const blaze=clamp(1.05-lateral*15)*clamp((.58-p.y)*3)*clamp((-q-.68)*4);
    const shade0=tint(brown,dark,.28+max(0,q)*.36);
    const brow=clamp(1.07-Math.hypot((lateral-.271)*7,(p.y-.421)*12))*clamp(-q);
    return tint(tint(tint(shade0,honey,cheek*.43),ivory,blaze*.29),honey,brow);
  }
  face.loft(dome,faceColor,false,36);
  coat(skull,6800,(u,v)=>{
    const [p,n,q]=sampleRing(dome,u,v);
    if(q<-.61&&p.y<.391&&p.y>.14) return;
    const fringe=abs(n.x)*clamp((.54-p.y)*3.2);
    const h=(.115+.153*fringe+.142*max(0,q))*(.88+.12*clamp((p.y+.04)*5))*(1-.41*clamp((-q-.35)*3));
    const c=tint(faceColor(p,q),sable,.021+rng()*.144);
    return [p,n,V(n.x*(.61+.106*sin(p.y*12)),-.92+1.16*clamp((p.y-.48)*6),.25+.7*n.z),h,c];
  });
  // Rounded jaw and short tapered muzzle, each with a soft cream mask.
  face.oval(0,-.032,-.423,.216,.082,.211,'#a0704c',22,12);
  face.oval(0,.004,-.522,.17,.028,.142,'#291810',22,12);
  face.oval(0,-.029,-.51,.173,.055,.152,(x,y,z)=>tint('#b98558',ivory,clamp(.24+z*2)),22,12);
  coat(skull,370,(u,v)=>{
    const a=PI*(u-.5),b=PI*(v*.57-.52);
    const n=V(sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.172*n.x,-.029+.052*n.y,-.51+.151*n.z);
    return [p,n,V(n.x*.45,-.66,n.z*.29),.048,tint('#ac8058',ivory,.54)];
  });
  for(const s of [-1,1]) {
    face.oval(.086*s,.08,-.499,.143,.098,.194,(x,y,z)=>tint(ivory,caramel,clamp(.24+y*2+abs(x)*2.8)),22,12,-.12*s);

    face.oval(.269*s,.415,-.398,.086,.034,.046,(x,y,z)=>tint(brown,sable,.74),11,6,-.21*s);
    coat(skull,225,(u,v)=>{
      const x=u*.18-.09,y=.412+.021*sin(u*PI)+.033*(v-.5)-.28*x;
      const p=V(s*(.262+x),y,-.449+.47*x+.017*v);
      return [p,V(s*.38,.24,-.87),V(s*.58,.07,-.24),.036+.014*v,tint(sable,honey,v*.44)];
    });
    face.oval(.243*s,.287,-.398,.128,.116,.085,(x,y,z)=>{
      const ring=clamp(1.05-Math.hypot(x*7.7,y*8.6));
      const surrounding=tint(brown,sable,.14+max(0,y)*2.3);
      return tint(surrounding,'#1c100f',clamp(ring*2.7));
    },26,14,-.15*s);
    const eye=joint(skull,'Eyelids',s*.245,.284,-.439);
    eye.rotation.y=-s*.39; eye.scale.setScalar(.774); eyeJoints.push(eye);
    const iris=new Surface(),glints=new Surface();
    // A continuous cornea over a dark pupil, amber iris and limbal ring.
    iris.grid(32,13,(u,v)=>{
      const a=2*PI*u,r=sin(v*PI*.52);
      const x=.136*r*sin(a),y=.132*r*cos(a);
      const edge=clamp((r-.58)*10)*clamp((.925-r)*10);
      const amber=tint('#392317','#985b2e',clamp(.31-y*5+.08*sin(a*19)));
      const c=tint(tint('#090809','#211615',clamp((r-.59)*6)),amber,edge);
      return [V(x,y,-.113*cos(v*PI*.52)),c];
    },true,true);
    iris.attach(eye,wetMat,'Dark amber eyes',false);
    glints.oval(.03,.055,-.102,.021,.017,.007,'#fff5dd',12,7);
    glints.oval(.055,.032,-.103,.008,.008,.004,'#d7eaff',8,5);
    glints.attach(eye,brightMat,'Catchlights',false);
    for(let j=0;j<3;j++){
      const x=s*(.118+.02*j),y=.09-.019*j,z=-.693+.014*j;
      spots.oval(x,y,z,.009,.008,.006,'#694633',6,4);
      spots.pipe([[x,y,z],[s*.288,y-.002,z-.016],[s*(.405+.04*j),y-.033-j*.026,z+.012]],v=>.0025*(1-v),'#c89e73',3);
    }
  }
  face.oval(0,.137,-.438,.145,.117,.19,(x,y,z)=>tint(tint(caramel,ivory,.44-abs(x)*4),brown,clamp(.22+y*6-z*2.7)),26,14);
  coat(skull,920,(u,v)=>{
    const a=PI*u,b=PI*(v-.5),s=rng()<.5?-1:1;
    const n=V(s*sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.086*s+.143*n.x,.08+.098*n.y,-.499+.194*n.z);
    if(p.z<-.6&&p.y>.128)return;
    const c=tint(ivory,caramel,.19+abs(p.x)*1.59);
    return [p,n,V(n.x*.72,-.44,n.z*.25),.042+.067*abs(n.x),c];
  });
  nose.loft(smooth([[.078,-.686,.009,.009],[.117,-.677,.09,.049],[.162,-.673,.129,.072],[.198,-.666,.126,.055],[.218,-.661,.085,.027],[.226,-.657,.009,.009]]),'#1b1010',false,26);
  for(const s of [-1,1])nose.oval(.064*s,.158,-.734,.027,.014,.013,'#080606',12,8,-s*.4);
  nose.attach(skull,wetMat,'Nose',false);spots.attach(skull,baseMat,'Whiskers',false);
  face.attach(skull,baseMat,'Apple dome & muzzle');
  // Cupped triangular pinnae, with a folded helix and fine hanging ear fringes.
  for(const s of [-1,1]){
    const ear=joint(skull,'Ear',.341*s,.417,-.043);
    earJoints.push(ear);
    const shell=new Surface();
    function earPoint(a,v,front){
      const w=(.216+.12*sin(PI*(v+.057)))*((1-v**1.45)**.85)+.004;
      const x=s*(.373*v+.026*sin(PI*v)+w*a),y=.759*v+.019*a*(1-v)-.131*(1-v);
      const z=lerp(.073,-.021,v)+.089*sin(PI*v)-.151*a*a*(1-v*.96)+.064*a*(1-v);
      const thickness=.011+.046*(1-v);
      return V(x,y,z+(front?-1:1)*thickness);
    }
    for(const front of [true,false]){
      shell.grid(16,16,(u,v)=>{
        const a=u*2-1;
        const c=front?tint(tint('#281510','#904c44',(1-abs(a))*(1-v*.68)),dark,clamp((abs(a)-.65)*3.8+max(0,v-.79)*3.9))
          :tint(tint(dark,brown,.49),sable,.22*abs(a)+v*.10);
        return [earPoint(a,v,front),c];
      },s===1?front:!front);
    }
    for(const a of [-1,1]){
      shell.grid(1,16,(u,v)=>[earPoint(a,v,u>.5),tint(sable,honey,.27)],a*s>0);
    }
    shell.grid(1,8,(u,v)=>[earPoint(v*2-1,1,u>.5),sable],s<0);
    shell.attach(ear,baseMat,'Ear leather');
    coat(ear,380,(u,v)=>{
      const a=u*.21+.79, t=v*.59;
      const p=earPoint(a,t,true);
      return [p,V(s*.83,.18,-.21),V(s*(.29+v*.45),-.83,-.06),.157+.098*(1-v),
        tint(tint(brown,dark,.42),sable,.23+rng()*.31)];
    });
    coat(ear,2010,(u,v)=>{
      const a=u*2-1,front=rng()<.32, b=abs(a);
      const p=earPoint(a,v,front);
      const n=V(s*(.35*a-.22),.15,front?-1:1);
      const fringe=clamp((b-.46)*2)*clamp(1-v*.94);
      const c=tint(tint(brown,dark,.58),honey,.24*fringe+.104*rng());
      return [p,n,V(s*(a*.54+.15),v<.47?-.83:.52+v*.49,front?-.46:.28),.047+.152*fringe+max(0,.37-v)*.16,c];
    });
  }
  // Distinct front elbows and rear hocks. Paws rotate independently to
  // stay flat on the ground through the support part of the stride.
  for(const s of [-1,1]) for(const hind of [false,true]){
    const hip=joint(trunk,hind?'Hip':'Shoulder',s*(hind ? .258:.248),.931,(hind ? .614:-.584)+s*(hind ? .069:.035));
    const bend=hind?-.136:.083;
    const knee=joint(hip,hind?'Stifle':'Elbow',0,-.418,bend);
    const foot=joint(knee,'Foot',0,-.408,-bend);
    const top=new Surface(),shank=new Surface(),paw=new Surface();
    const d=hind ? .216:.164;
    const upper=[[-.54,bend,.023,.023],[-.475,bend,.107,.116],[-.369,bend*.9,d*.75,d*.91],[-.214,bend*.39,d,d*1.15],[-.022,0,d,d*1.27],[.142,.018,d*.82,d*.92],[.221,.009,.071,.071],[.251,.009,.012,.012]];
    const lower=[[-.457,-bend-.018,.073,.085],[-.363,-bend,.093,.099],[-.263,hind ? .189:-.06,.08,.092],[-.201,hind ? .184:-.042,.094,.1],[-.07,hind ? .093:-.013,.103,.119],[.012,0,.106,.106],[.081,0,.027,.027]];
    const cinnamon=accessory?'#90542f':caramel;
    const toe=accessory?'#c59b67':ivory;
    const ankleColor=(p,q)=>tint(tint(brown,dark,.13+.22*q),cinnamon,clamp(-p.y*2.7-.04)*(.74-.21*q));
    top.loft(upper,(p,q)=>tint(tint(brown,dark,.31*q+.12),cinnamon,clamp(-p.y*3.1-1.07)*.42),false,13);
    shank.loft(lower,ankleColor,false,10);
    paw.oval(0,.001,-.07,.133,.103,.176,(x,y,z)=>tint(cinnamon,toe,clamp(-z*2.8+.16-y*2.64)),14,8);
    for(const t of [-1,0,1]){
      const z=abs(t)*.021-.188;
      paw.oval(t*.067,-.03,z,.053,.066,.081,tint(toe,cinnamon,.09+abs(t)*.18),10,6);
      paw.oval(t*.067,-.059,z-.064,.014,.017,.031,'#655244',6,4);
    }
    top.attach(hip,baseMat,'Upper leg');shank.attach(knee,baseMat,'Lower leg');paw.attach(foot,baseMat,'Tan toes');
    coat(knee,hind?420:325,(u,v)=>{
      const [p,n,q]=sampleRing(lower,u,v);
      const h=clamp((p.y+.46)*2.8);
      return [p,n,V(n.x*.31,-.92,.17+n.z*.45),.035+.034*h+.065*max(0,q)*h,tint(ankleColor(p,q),sable,.11)];
    });
    coat(hip,hind?870:454,(u,v)=>{
      const [p,n,q]=sampleRing(upper,u,v);
      return [p,n,V(n.x*.36,-.87,.22+n.z*.48),.109+max(0,q)*.102,tint(tint(brown,sable,.21),cinnamon,clamp(-p.y*2.2-.75))];
    });
    hip.userData={knee,foot,hind,bend,s};legs.push(hip);
  }
  // An off-centre curled plume. It waves to one side so the emblem remains
  // legible from the chase camera and the tip never intersects the jacket.
  const path=new T.CatmullRomCurve3([[0,0,0],[.142,.045,.182],[.332,.138,.268],[.513,.263,.236],[.6,.403,.128],[.609,.462,.024],[.578,.463,-.072],[.515,.418,-.171]].map(p=>V(...p)));
  const tail=new Surface();
  tail.pipe(path.points.map(p=>p.toArray()),v=>.129*(1-.89*v*v),v=>tint(brown,sable,v*.42),14);
  tail.attach(plume,baseMat,'Tail curl');
  const axes=path.computeFrenetFrames(36,false);
  coat(plume,3550,(u,v)=>{
    const a=2*PI*u,k=Math.floor(v*36),dir=path.getTangent(v);
    const n=axes.normals[k].clone().multiplyScalar(cos(a)).addScaledVector(axes.binormals[k],sin(a));
    const p=path.getPoint(v).addScaledVector(n,.127*(1-.81*v*v));
    dir.multiplyScalar(.816).addScaledVector(n,.71);
    dir.y-=.56+.64*v;
    dir.x+=.12*v;
    const t=.043+.115*rng()+.122*v;
    const feather=.186+.135*sin(PI*v)+.044*v;
    return [p,n,dir,feather,tint(tint(brown,dark,.36),honey,t)];
  });
  for(const [parent,[tufts,hairs]] of batches){
    tufts.attach(parent,furMat,'Fringe',true);
    hairs.attach(parent,furMat,'Guard hairs',false);
  }
  batches.clear();
  let glasses,aviators;
  const sleeves=[];
  if(accessory) {
    const jacket=new Surface(),trim=new Surface();
    const coatProfile=[[-.697,1.185,.385,.48],[-.564,1.154,.449,.557],[-.385,1.087,.474,.583],[-.181,1.049,.47,.544],[.077,1.059,.451,.452],[.292,1.048,.443,.406],[.438,1.023,.438,.399]];
    const cloth=(u,v)=>{
      const a=2.03*u;
      const t=clamp(v)*(coatProfile.length-1),k=min(5,Math.floor(t));
      const [z,h,x,y]=coatProfile[k].map((p,i)=>lerp(p,coatProfile[k+1][i],t-k));
      const ripple=.007*sin(a*7+v*8)*abs(u)+.004*sin(a*18+v*7)*abs(u);
      return V((x+ripple)*sin(a),h+(y+ripple)*cos(a)+.082*(1-v)*(1-v),z);
    };
    jacket.grid(28,16,(u,v)=>{
      const x=u*2-1;
      const c=tint('#10121b','#333441',.14+.27*abs(sin(x*5.7+v*2))+.23*abs(x));
      return [cloth(x,v),c];
    },true);
    // Fitted collar and brass tag on the front.
    const collar=new Surface();
    collar.loft([[1.532,-.698,.386,.402],[1.545,-.731,.413,.429],[1.612,-.743,.413,.431],[1.631,-.717,.383,.438]],'#171620',false,24);
    collar.attach(trunk,leather,'Collar');
    trim.oval(0,1.498,-1.167,.082,.096,.018,'#d7a348',11,6);
    trim.oval(0,1.59,-1.16,.037,.042,.016,'#f2cd84',8,5);
    jacket.attach(trunk,leather,'Black leather vest');
    // Brass piping and canvas-bound seam along the hem.
    for(const v of [.02,.984]) {
      const row=Array.from({length:15},(_,j)=>cloth(j/7-1,v).toArray());
      trim.pipe(row,.011,'#ab7945',4);
    }
    for(const s of [-1,1]){
      const row=Array.from({length:6},(_,j)=>cloth(s*.707,j/5).toArray());
      trim.pipe(row,.013,'#d4a967',4);
      for(const v of [.15,.83]) {
        const p=cloth(s*.58,v);
        trim.oval(p.x*1.022,p.y+.006,p.z,.029,.03,.03,'#e2af4d',6,4);
      }
    }
    trim.attach(trunk,metal,'Antique brass');
    // Raised, gold-stitched crown and custom letterforms follow the surface
    // of the sloping back, including in the low-resolution fallback renderer.
    const thread=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
    function embroider(parent,badge) {
      const emblem=new Surface();
      function ink(points,width,c='#ffcc65') {
        for(let i=1;i<points.length;i++){
          const [x0,y0]=points[i-1],[x1,y1]=points[i];
          const dx=x1-x0,dy=y1-y0,len=Math.hypot(dx,dy)||1;
          const ax=dy*width/len,ay=-dx*width/len;
          const divs=Math.max(1,Math.ceil(len*9));
          emblem.grid(1,divs,(u,v)=>[badge(lerp(x0,x1,v)+ax*(2*u-1),lerp(y0,y1,v)+ay*(2*u-1)),c]);
        }
      }
      ink([[-.277,.353],[-.22,.548],[.22,.548],[.277,.353],[.126,.429],[0,.275],[-.126,.429],[-.277,.353]],.017);
      ink([[-.211,.587],[.211,.587]],.011);
      for(const [x,v] of [[-.276,.338],[0,.268],[.276,.338]]){
        const p=badge(x,v);emblem.oval(p.x,p.y,p.z,.023,.015,.023,'#ffdc87',6,4);
      }
      const letters=[
        [[0,1],[0,0],[.5,.57],[1,0],[1,1]],
        [[.5,0],[.5,1]],
        [[1,.11],[.73,0],[.26,0],[0,.16],[0,.35],[.27,.47],[.76,.53],[1,.65],[1,.84],[.74,1],[.22,1],[0,.87]],
        [[0,0],[0,1],[0,.5],[1,.5],[1,0],[1,1]],
        [[0,1],[.45,0],[.55,0],[1,1],[.86,.68],[.14,.68]]
      ];
      letters.forEach((letter,i)=>ink(letter.map(([x,v])=>[(i-2)*.144+(x-.5)*.105+(i===1 ? .018:0),.65+v*.202]),.015));
      emblem.attach(parent,thread,'MISHA crown',false);
    }
    embroider(trunk,(x,v)=>{const p=cloth(x,.068+v*.913);p.y+=.018;p.z+=.004;return p;});
    glasses=joint(trunk,'Gold edition');glasses.visible=false;
    aviators=joint(glasses,'Aviators',...skull.position.toArray());
    const gold=new T.MeshStandardMaterial({vertexColors:true,roughness:.22,metalness:.48,
      emissive:'#996228',emissiveIntensity:.31,side:T.DoubleSide});
    // Convex teardrop lenses, double bridge and curved arms sit just clear
    // of the eyes. A blue-to-amber sky gradient also works without WebGL.
    const wire=new Surface(),glass=new Surface(),shine=new Surface();
    for(const s of [-1,1]){
      const lens=(a,r)=>{
        const u=r*sin(a),v=r*cos(a);
        const x=.284+.224*u+.018*v*u;
        const y=.325+.183*v-.031*v*v+.027*u;
        const z=-.638+.37*(x-.255)+.027*r*r+.004*v;
        return V(s*x,y,z);
      };
      glass.grid(32,8,(u,r)=>{
        const p=lens(2*PI*u,r);
        const sky=clamp((p.y-.27)*5.2);
        const c=tint(tint('#090a11','#492825',clamp((.261-p.y)*5)), '#35445d',sky**2);
        const glow=clamp(1-abs(p.y-.303)*24);
        return [p,tint(c,'#986253',glow*.082)];
      },s===1,true);
      const rim=Array.from({length:25},(_,k)=>lens(k*PI/12,1).toArray());
      wire.pipe(rim,.012,v=>tint('#d8964a','#fff2c1',.38+.36*cos(PI*2*v)),6);
      wire.pipe([[s*.495,.385,-.524],[s*.541,.392,-.443],[s*.56,.377,-.246],
        [s*.545,.347,-.116],[s*.491,.27,.005]],.014,'#e1ac55',6);
      wire.oval(s*.501,.385,-.524,.026,.023,.024,'#ffecb3',8,5);
      // Slender, discontinuous reflected highlights along the upper edge.
      for(const [a0,a1,w,col] of [[-.48,.41,.031,'#adbbce'],[.47,.66,.017,'#f9d1a2']]){
        shine.grid(8,1,(u,v)=>{
          const p=lens(lerp(a0,a1,u),.844+sin(u*PI)*w*(v*2-1));
          p.z-=.006;return [p,col];
        });
      }
    }
    wire.pipe([[-.109,.439,-.657],[0,.454,-.677],[.109,.439,-.657]],.012,'#ffdf84',6);
    wire.pipe([[-.071,.316,-.681],[0,.362,-.698],[.071,.316,-.681]],.014,'#ffdb85',6);
    glass.attach(aviators,wetMat,'Smoked lenses',false);
    shine.attach(aviators,brightMat,'Reflections',false);
    wire.attach(aviators,gold,'Gold frames',false);

    // Drape a creased black chest panel under a chain of individually
    // oriented links. Both follow the rib cage while the glasses turn.
    const bib=new Surface(),chain=new Surface(),edging=new Surface();
    const jersey=(a,v)=>{
      const fold=sin(a*14+v*5)*.014*min(1,abs(a))+.004*sin(a*22-v*7);
      const w=.433+.071*sin(v*PI)-.095*v**3+fold;
      const h=1.576-.922*v+.136*(1-cos(a))*v-.165*max(0,cos(a))*(1-v)**3;
      const depth=.568-.023*v-.14*v**7+fold;
      return V(w*sin(a),h,-.686-depth*cos(a));
    };
    bib.grid(32,18,(u,v)=>{
      const a=(u-.5)*3.95;
      return [jersey(a,v),tint('#0e1018','#32323a',.19+.23*abs(sin(v*2-a*9))+.16*abs(a))];
    });
    for(const v of [.024,.947,1]){
      const edge=Array.from({length:20},(_,i)=>jersey(3.95*(i/19-.5),v).toArray());
      edging.pipe(edge,v===.947 ? .008:.018,v===.947?'#655747':'#1c1e28',5);
    }
    // Continue the bronze side seam from the vest onto the shoulder.
    for(const s of [-1,1]){
      const row=[cloth(s*.707,.113).toArray()];
      for(let j=0;j<=8;j++) {
        const a=s*(1.71-j*.122),p=jersey(a,.339+j*.027);
        p.addScaledVector(V(sin(a),0,-cos(a)),.008);
        row.push(p.toArray());
      }
      edging.pipe(row,.009,'#a68157',4);
    }
    bib.attach(glasses,leather,'Black chest panel');
    edging.attach(glasses,leather,'Binding',false);
    embroider(glasses,(x,v)=>{const p=jersey(-1.27*x,.234+.756*v);p.z-=.017;return p;});

    const chainAt=a=>{
      const v=.119+.199*Math.exp(-1.6*a*a);
      const p=jersey(a,v);
      return p.addScaledVector(V(sin(a),0,-cos(a)),.038-.138*clamp((abs(a)-1.51)*2.87));
    };
    for(let i=-12;i<=12;i++){
      const a=i*.154,centre=chainAt(a);
      const dx=chainAt(a+.014).sub(chainAt(a-.014)).normalize();
      const dy=V().crossVectors(dx,V(sin(a),0,-cos(a))).normalize();
      dy.applyAxisAngle(dx,i%2 ? .64:-.64);
      const dz=V().crossVectors(dx,dy);
      chain.grid(6,14,(u,v)=>{
        const r=2*PI*u,t=2*PI*v;
        const p=centre.clone().addScaledVector(dx,(.063+.014*cos(r))*cos(t))
          .addScaledVector(dy,(.038+.014*cos(r))*sin(t)).addScaledVector(dz,.014*sin(r));
        return [p,tint('#bd7932','#ffe395',clamp(.52+.28*sin(t)+.23*cos(r)))];
      },true,true);
    }
    chain.attach(glasses,gold,'Interlocking gold chain',false);
    for(const leg of legs){
      if(leg.userData.hind)continue;
      const sleeve=joint(glasses,'Sleeve',...leg.position.toArray());
      sleeves.push({leg,sleeve});
      const drape=new Surface();
      drape.loft([[-.361,.07,.131,.15],[-.33,.066,.171,.189],[-.278,.062,.174,.196],
        [-.248,.053,.166,.193],[-.197,.043,.194,.211],[-.104,.017,.217,.254],
        [.018,-.015,.232,.264],[.128,.01,.198,.238],[.2,.03,.115,.162]],
        (p,q)=>tint('#0e1018','#38363d',.25*abs(q)+.15*sin(p.y*29+p.x*11)+(p.y<-.25 ? .23:0)));
      drape.attach(sleeve,leather,'Ribbed cuff');
    }
  }
  // Scale is fixed so chase camera, collision and mission reach stay stable.
  group.scale.setScalar(.34);
  let progress=0,last=null,weight=0;
  function animate(moving,t,speed=1) {
    const dt=last===null?0:min(.085,max(0,t-last));last=t;
    progress=(progress+dt*12.6*speed)%(2*PI);
    weight+=(Number(moving)-weight)*(1-Math.exp(-dt*17));
    const trot=sin(progress),quiet=sin(t*2.7),gallop=clamp((speed-1)*2.5);
    trunk.position.y=weight*.026*(1-cos(progress*2))*.5;
    trunk.rotation.z=.028*trot*weight+.007*quiet*(1-weight);
    skull.rotation.x=.021*quiet+.046*weight*sin(progress*2+.45);
    skull.rotation.y=(.105*sin(t*.93)+.048*sin(t*2.25))*(1-weight)+.044*trot*weight;
    skull.rotation.z=.043*sin(t*1.46)*(1-weight);
    if(aviators) aviators.quaternion.copy(skull.quaternion);
    const cycle=t%5.8, blink=max(0,1-abs(cycle-4.2)/.083);
    for(let i=0;i<2;i++){
      const s=i*2-1,ear=earJoints[i];
      ear.rotation.z=-s*(.035+.034*sin(t*2+i)+weight*.063*sin(progress*2+i*.33));
      ear.rotation.x=.02*sin(t*3+i*1.8)+weight*(.145+.152*gallop+.061*trot);
      ear.rotation.y=s*(.098+.065*sin(t*1.7+i*.6));
      // The globe recedes behind the lids when blinking.
      eyeJoints[i].scale.y=.774*max(.077,1-.945*blink);
      eyeJoints[i].scale.z=.774*(1-.82*blink);
      eyeJoints[i].position.z=-.439+.046*blink;
    }
    for(let i=0;i<4;i++){
      const hip=legs[i],{knee,foot,hind,bend,s}=hip.userData;
      const phase=progress+(i===0||i===3?0:PI)+gallop*s*(hind?-.52:.54);
      const left=sin(phase),lift=max(0,cos(phase));
      const stride=(.315+.122*gallop)*weight;
      const tz=-left*stride,ty=-.826-trunk.position.y+weight*(lift*(.126+.073*gallop)+.018*left*left)+.007*s*quiet*(1-weight);
      const l1=Math.hypot(.418,bend),l2=Math.hypot(.408,bend);
      const reach=min(l1+l2-.001,Math.hypot(ty,tz));
      const a=atan2(tz,-ty), b=Math.acos(max(-1,min(1,(reach*reach+l1*l1-l2*l2)/(2*reach*l1))));
      const jointAngle=a+(hind?-b:b),shankAngle=atan2(tz-sin(jointAngle)*l1,-ty-cos(jointAngle)*l1);
      const u=atan2(bend,.418)-jointAngle, v=atan2(-bend,.408)-shankAngle;
      hip.rotation.x=u;knee.rotation.x=v-u;foot.rotation.x=-v+weight*lift*.21;
    }
    for(const {leg,sleeve} of sleeves) sleeve.quaternion.copy(leg.quaternion);
    plume.rotation.z=.174*sin(t*4.3)+.046*sin(t*7.27)+weight*trot*.156;
    plume.rotation.y=.294*sin(t*3.43+.51)+weight*.143*trot;
    plume.rotation.x=.083*quiet+weight*.096*sin(progress*2);
  }
  group.userData={legs,tail:plume,glasses,animate,originalCharacter:true};
  animate(false,0);
  return group;
}
