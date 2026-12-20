import * as T from './vendor/three.js';
import {Surface,Locks,joint,V,tint,gain,smooth,dress} from './character.js?v=0.7.0';

const {sin,cos,abs,min,max,sqrt,pow,exp,PI,hypot}=Math,tau=2*PI;
const clamp=t=>max(0,min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const blend=(a,b,k)=>a+(b-a)*k;
let map;
function maskMap(){
  if(!map && typeof Image!=='undefined'){
    map=new T.TextureLoader().load(new URL('./art/belka.webp',import.meta.url).href);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
  }
  return map||null;
}

// A continuous volume from the poll to the chin. Forward is -Z.
// The coat atlas is sampled in a local projection around the two orbits.
// The nose, eye, ear and whisker geometry remain independent of it.
const rings=smooth([
  [-.462,-.193,.012,.02],[-.444,-.163,.198,.205],
  [-.384,-.116,.341,.351],[-.313,-.079,.423,.406],[-.22,-.027,.511,.444],
  [-.123,-.01,.553,.455],[-.036,-.006,.558,.462],[.093,-.002,.527,.461],
  [.198,.017,.49,.428],[.31,.051,.435,.371],[.405,.074,.33,.287],
  [.47,.081,.201,.154],[.494,.09,.009,.009]]);
function profile(h){
  h=max(rings[0][0],min(rings[rings.length-1][0],h));
  let i=1;
  while(i<rings.length-1&&rings[i][0]<h)i++;
  const a=rings[i-1],b=rings[i],k=(h-a[0])/(b[0]-a[0]);
  return [blend(a[1],b[1],k),blend(a[2],b[2],k),blend(a[3],b[3],k)];
}
function features(x,y){
  const k=abs(x),bump=(cx,cy,w,h)=>exp(-(((k-cx)/w)**2+((y-cy)/h)**2));
  return -.082*bump(.104,-.282,.144,.119)-.084*bump(0,-.196,.094,.216)
    -.036*bump(.265,.131,.205,.112)+.033*bump(.232,.02,.14,.098)
    -.041*bump(.37,-.128,.168,.141);
}
function facePoint(a,h){
  const [zc,rx,rz]=profile(h),x=sin(a)*rx,q=cos(a);
  return V(x,h,zc-q*rz+features(x,h)*max(0,q));
}
function surfaceZ(x,h){
  const [zc,rx,rz]=profile(h);
  return zc-sqrt(max(0,1-(x/rx)**2))*(rz-features(x,h));
}
function uv(x,y){
  return [clamp((280-427*x)/560),clamp((257+444*y)/496)];
}

export function catHead(){
  const root=joint(null,'Head'),ears=[],eyes=[];
  let seed=10543;
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const base=new T.MeshStandardMaterial({roughness:.89,side:T.DoubleSide,vertexColors:true});
  const thin=new T.MeshStandardMaterial({roughness:.91,vertexColors:true,transparent:true,
    forceSinglePass:true,depthWrite:false,side:T.DoubleSide});
  thin.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace('#include <opaque_fragment>',`
        float edge=1.-abs(dot(normal,normalize(vViewPosition)));
        outgoingLight+=vec3(.39,.25,.108)*pow(edge,3.)*.63;
        #include <opaque_fragment>
      `);
  };
  dress([base,thin]);
  function fur(parent,n,sample){
    const soft=new Locks(),tips=new Locks();
    for(let i=0;i<n;i++){
      const row=sample(rng(),rng());if(!row)continue;
      const [p,normal,dir,length,color]=row;
      dir.x+=.12*(rng()-.5);dir.y+=.21*(rng()-.5);dir.z+=.12*(rng()-.5);
      const fine=i%8!==0;
      (fine?tips:soft).add(p,dir.normalize().multiplyScalar(length*(.49+.72*rng())),normal.normalize(),
        fine?.00185:.0105,gain(color,.67+.53*rng()),rng,fine);
    }
    soft.attach(parent,thin,'Plush undercoat',true);
    tips.attach(parent,thin,'Silver tips',false);
  }
  const face=new Surface();
  face.grid(96,66,(u,v)=>{
    const a=PI-u*tau,h=blend(-.462,.494,v),p=facePoint(a,h);
    const c=tint('#fffcf6','#b9ac9c',.66*ease((-cos(a)+.21)/.9));
    return [p,c];
  },false,true);
  // One UV per actual surface vertex. Blend to the nape in the rear.
  face.uv=[];
  for(let i=0;i<face.p.length;i+=3){
    const [x,y,z]=face.p.slice(i,i+3),d=ease((z+.07)/.32);
    face.uv.push(...uv(x*(1-.37*d),blend(y,.38+.065*y,d)));
  }
  const skin=new T.MeshStandardMaterial({map:maskMap(),roughness:.93,vertexColors:true,side:T.DoubleSide});
  face.attach(root,skin,'Shaded tabby mask');
  fur(root,10450,(u,v)=>{
    const a=u*tau,h=.94*v-.45,q=cos(a),p=facePoint(a,h),k=abs(p.x);
    if(q>.37&&k<.42&&h<.27&&h>-.37)return;
    const edge=clamp((k-.35)*7),forward=ease((q-.11)/.66);
    const normal=V(sin(a),h*2.35,-q);
    const color=tint(tint('#85786b','#615649',rng()*.7+.29*v),'#dbbd8c',forward*(.23+.6*edge));
    return [p,normal,V(.62*sin(a),h>.18?.29:-.69,.55+.23*q),.037+.077*edge+.031*max(0,-q),color];
  });
  const nose=new Surface(),line=new Surface(),whiskers=new Surface();
  const wet=new T.MeshStandardMaterial({roughness:.44,vertexColors:true,side:T.DoubleSide});
  nose.loft(smooth([[-.288,-.568,.005,.009],[-.268,-.571,.029,.026],[-.249,-.571,.048,.03],
    [-.231,-.566,.074,.034],[-.214,-.558,.077,.032],[-.205,-.552,.043,.027],[-.20,-.541,.005,.008]]),
    (p,q)=>tint('#1f1011','#9d6652',clamp((-q-.062)*.85+1.6*(p.y+.237))),false,26);
  const trace=(path)=>path.map(([x,y])=>[x,y,surfaceZ(x,y)-.002]);
  line.pipe(trace([[0,-.269],[0,-.293],[0,-.311],[0,-.327]]),.004,'#291712',5);
  for(const s of [-1,1]){
    nose.oval(s*.041,-.242,-.595,.018,.009,.006,'#291413',12,7,.39*s);
    nose.pipe([[.064*s,-.233,-.589],[.044*s,-.249,-.595],[.022*s,-.255,-.599],[.016*s,-.274,-.59]],.0054,'#291713',5);
    line.pipe(trace([[0,-.325],[s*.036,-.339],[s*.121,-.351],[s*.19,-.345],[s*.216,-.329]]),
      t=>.0058*(1-.62*t),'#382623',5);
    for(let j=0;j<16;j++){
      const x=.097+rng()*.095,y=-.21-.115*rng(),z=surfaceZ(x,y);
      const len=.462+rng()*.318,lift=rng()*.39-.265;
      line.oval(x*s,y,z-.001,.0035,.0031,.004,'#7e6254',5,4);
      whiskers.pipe([[s*x,y,z-.003],[s*(x+.138),y+lift*.35+.013,z-.058],
        [s*(x+.52*len),y+.72*lift+.046,z-.074],[s*(x+len),y+lift,z-.043+rng()*.1]],
        v=>.00155*(1.-v*.94),j%6===0?'#5e4d3e':'#f8f2df',4);
    }
    for(let j=0;j<6;j++){
      const x=.189+.102*rng(),y=.153+.039*rng(),z=surfaceZ(x,y);
      whiskers.pipe([[s*x,y,z],[s*(x+.06),y+.14,z-.066],[s*(x+.123+rng()*.184),y+.254+rng()*.17,z-.048]],
        v=>.00106*(1-v*.93),'#f8ebd3',4);
    }
    const eye=joint(root,'Eye',s*.224,.018,-.396);
    eyes.push(eye);
    eye.rotation.set(-.036,-.425*s,.09*s,'YXZ');
    const glass=new Surface(),rims=new Surface(),lights=new Surface();
    const globe=(a,r)=>{
      const x=sin(a)*r,y=cos(a)*r;
      return V(.101*x,.084*y*(1-.124*x*x)*(y>0?1-.19*y:1)-.005*max(0,-s*x),-.014-.052*sqrt(max(0,1-r*r)));
    };
    glass.grid(64,20,(u,v)=>{
      const a=tau*u,r=sin(.5*PI*v),p=globe(a,r);
      const gleam=clamp(.65-5.67*p.y+.16*sin(41*a+5*r)+.12*cos(69*a-6*r));
      const pupil=hypot(p.x/.050,(p.y-.008)/.061);
      let c=tint('#493919','#c5b357',gleam);
      c=tint(c,'#a5ad47',.18+.14*sin(17*a+2*r));
      c=tint(tint('#080708','#373132',ease(p.y*19)*.86),c,ease((pupil-.92)*10.4)*ease((.974-r)*15));
      return [p,c];
    },true,true);
    glass.attach(eye,new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,roughness:.156,ior:1.35,
      clearcoat:.19,clearcoatRoughness:.14}),'Olive and gold cornea',false);
    rims.grid(48,6,(u,v)=>{
      const a=u*tau,p=globe(a,.92);
      p.x*=1+.38*v;p.y*=1+.43*v;p.z-=.001-.035*v*v;
      return [p,tint('#241813','#ae926a',ease(v)*.89)];
    },true,true);
    rims.attach(eye,new T.MeshStandardMaterial({roughness:.86,vertexColors:true,side:T.DoubleSide}),'Lid margin',false);
    lights.oval(.029,.037,-.061,.007,.004,.002,'#fff7ec',12,7);
    lights.oval(.014,.039,-.062,.0038,.003,.003,'#eff6ff',7,5);
    lights.attach(eye,new T.MeshBasicMaterial({vertexColors:true}),'Catchlights',false);
    const ear=joint(root,'Pinna',s*.316,.215,.015);
    ears.push(ear);
    function leaf(a,h,front=true){
      const w=(.222+.015*sin(PI*h))*(1-pow(h,1.18))**.45+.003;
      const x=s*(.204*h+w*a+.008*sin(h*PI)),y=h*.439-.078*(1-h)*(1-a);
      const z=-.011*h+.027*sin(PI*h)-.145*a*a*(1-h*.87)+.113*a*(1-h);
      return V(x,y,z+(front?-1:1)*(.012+.048*(1-h)));
    }
    const leather=new Surface(0);
    for(const front of [true,false]){
      leather.grid(21,19,(u,v)=>{
        const a=u*2-1;
        const outer=tint('#635444','#bd9667',.36+.32*v+.29*a);
        const inner=tint('#6c4638','#d1987a',.67*v+.19+abs(a)*.1);
        return [leaf(a,v,front),front?tint(inner,outer,ease((abs(a)-.74)*4.5)):outer];
      },s===1?front:!front);
    }
    for(const side of [-1,1]){
      leather.grid(1,19,(u,v)=>[leaf(side,v,u>.5),'#d0ac83'],s*side>0);
      leather.pipe(Array.from({length:14},(_,j)=>leaf(side*.963,j/13,true).toArray()),v=>.006+.008*(1-v),'#dab48e',7);
    }
    leather.attach(ear,base,'Ear folds');
    fur(ear,1776,(u,v)=>{
      const edge=u<.37,a=edge?((u>.17?1:-1)*(.87+.13*rng())):2*rng()-1;
      const back=!edge&&rng()<.66,p=leaf(a,v,!back);
      const color=back?tint('#6b6055','#b89573',v):tint('#a48065','#ffebc5',.41+.5*rng());
      return [p,V(.66*s*a,.42,back?1:-1),V(s*(back?.31:-a*.95),.54+.34*v,back?.4:-.32),
        (back||edge?.020:.072)+.053*(1-v),color];
    });
  }
  nose.attach(root,wet,'Rosewood nose',false).position.z=-.031;
  line.attach(root,new T.MeshLambertMaterial({vertexColors:true}),'Muzzle detail',false);
  whiskers.attach(root,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.66,depthWrite:false}),'Whiskers',false);
  root.userData.update=(t,m)=>{
    const blink=1-ease(abs(t%5.77-3.13)/.114);
    for(let i=0;i<2;i++){
      eyes[i].scale.y=1-.93*blink;
      eyes[i].scale.z=1-.44*blink;
      const s=i*2-1;
      ears[i].rotation.y=s*(-.06+.075*sin(t*.92+2*i)-.42*exp(-(((t%7-2.8-i)/.24)**2)));
      ears[i].rotation.z=-s*(.035+.037*sin(t*.88+i)+.048*clamp((m?.speed??0)*.33));
    }
  };
  return root;
}
