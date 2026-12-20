import * as T from './vendor/three.js';
import {printMaterial,signArt,welcomeArt} from './materials.js?v=0.3.1';

// Each surface family is issued in one draw. UVs are dimensioned in metres so
// adjacent buildings, sidewalks and strips of asphalt keep the same texel scale.
export class Streets {
  constructor(scene,mats,software){this.scene=scene;this.mats=mats;this.software=software;this.batches=new Map();this.set(0,0);this.seed=64751;}
  random(){return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296}
  set(x,z,angle=0){this.x=x;this.z=z;this.a=angle;this.c=Math.cos(angle);this.s=Math.sin(angle);}
  point(x,y,z){return [this.x+this.c*x+this.s*z,y,this.z+this.c*z-this.s*x]}
  material(key){
    if(!this.batches.has(key))this.batches.set(key,{p:[],uv:[],color:[],index:[]});
    return this.batches.get(key);
  }
  quad(key,a,b,c,d,col,tw=1,th=1,u=0,v=0,gradient=1){
    const batch=this.material(key),k=batch.p.length/3,clr=col?.isColor?col:new T.Color(col);
    for(const pos of [a,b,c,d])batch.p.push(...this.point(...pos));
    batch.index.push(k,k+1,k+2,k,k+2,k+3);
    batch.uv.push(u,v,u+tw,v,u+tw,v+th,u,v+th);
    for(let i=0;i<4;i++){const f=i<2?gradient:1;batch.color.push(clr.r*f,clr.g*f,clr.b*f);}
  }
  face(x,y,z,w,h,col,key='solid',tw=1,th=1,u=0,v=0,gradient=1){
    this.quad(key,[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z],col,tw,th,u,v,gradient);
  }
  flat(x,y,z,w,d,col,key='solid',scale=0){
    const q=scale||1;
    this.quad(key,[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],col,scale?w/q:1,scale?d/q:1,scale?(x-w/2)/q:0,scale?-(z+d/2)/q:0);
  }
  box(x,y,z,w,h,d,col,key='solid',scale=0,gradient=1){
    const l=x-w/2,r=x+w/2,a=y-h/2,b=y+h/2,f=z+d/2,t=z-d/2;
    const tw=scale?w/scale:1,td=scale?d/scale:1,th=scale?h/scale:1;
    this.quad(key,[l,a,f],[r,a,f],[r,b,f],[l,b,f],col,tw,th,0,0,gradient);
    this.quad(key,[r,a,t],[l,a,t],[l,b,t],[r,b,t],col,tw,th,0,0,gradient);
    this.quad(key,[r,a,f],[r,a,t],[r,b,t],[r,b,f],col,td,th,0,0,gradient);
    this.quad(key,[l,a,t],[l,a,f],[l,b,f],[l,b,t],col,td,th,0,0,gradient);
    this.quad(key,[l,b,f],[r,b,f],[r,b,t],[l,b,t],col,tw,td);
    if(a>.16)this.quad(key,[l,a,t],[r,a,t],[r,a,f],[l,a,f],col,tw,td);
  }
  pole(x,y,z,r,h,col,top=r,sides=8){
    for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2;
      this.quad('metal',[x+r*Math.sin(a),y,z+r*Math.cos(a)],[x+r*Math.sin(b),y,z+r*Math.cos(b)],[x+top*Math.sin(b),y+h,z+top*Math.cos(b)],[x+top*Math.sin(a),y+h,z+top*Math.cos(a)],col,1,1,0,0,.68);
    }
    this.flat(x,y+h,z,top*1.6,top*1.6,col,'metal');
  }
  sign(x,y,z,w,h,art,angle=0){
    const m=new T.Mesh(new T.PlaneGeometry(w,h),printMaterial(art));m.position.set(...this.point(x,y,z));m.rotation.y=this.a+angle;m.userData.sign=true;m.receiveShadow=false;this.scene.add(m);
    return m;
  }
  finish(){
    for(const [key,batch] of this.batches){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(batch.uv,2));
      geo.setAttribute('color',new T.Float32BufferAttribute(batch.color,3));geo.setIndex(batch.index);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,this.mats[key]);mesh.name='Maryvale • '+key;
      mesh.castShadow=['wall','brick','solid','metal'].includes(key);mesh.receiveShadow=key!=='shade'&&key!=='lit';
      if(key==='wear')mesh.renderOrder=-2;
      if(key==='paint')mesh.renderOrder=-1;
      if(key==='shade')mesh.renderOrder=1;if(['road','sidewalk','earth'].includes(key))mesh.userData.floor=true;
      this.scene.add(mesh);
    }
    this.batches.clear();
  }
}
const plotsX=[[-85,-38],[-26,-5.5],[5.5,26],[38,85]],plotsZ=[[-85,-38],[-26,26],[38,85]];
export function groundHeight(x,z) {
  // Fast curb approximation shared by the player, chase camera and NPCs.
  const clearance=Math.min(Math.abs(x)-5.5,Math.abs(Math.abs(x)-32)-6,Math.abs(Math.abs(z)-32)-6);
  return Math.max(0,Math.min(.12,clearance*.85));
}
export function avenues(s) {
  s.set(0,0);
  s.flat(0,0,0,180,180,'#f3f1ef','road',2.45);
  for(const [x0,x1] of plotsX)for(const [z0,z1] of plotsZ) {
    const w=x1-x0,d=z1-z0,x=(x0+x1)/2,z=(z0+z1)/2;
    s.box(x,.056,z,w,.112,d,'#d7cdb5','sidewalk',4.8,.48);
    s.flat(x,.12,z,w,d,'#f2ede5','sidewalk',4.8);
    s.flat(x,.122,z,w-6.2,d-6.2,'#ede3d2','earth',5.8);
    for(const side of [-1,1]){
      s.flat(x+side*(w/2-.13),.125,z,.26,d,'#f9efdf','sidewalk',2.4);
      s.flat(x,.125,z+side*(d/2-.13),w,.26,'#f9efdf','sidewalk',2.4);
      s.flat(x+side*(w/2-.26),.127,z,.018,d,'#776657');
      s.flat(x,.127,z+side*(d/2-.26),w,.018,'#776657');
      for(const row of [-1,1]){
        s.flat(x+side*(w/2-.13),.13,z+row*(d/2-2.2),.24,4.1,'#ae4939','paint',2.25);
        s.flat(x+side*(w/2-2.2),.13,z+row*(d/2-.13),4.1,.24,'#ae4939','paint',2.25);
      }
    }
  }
  // Longitudinal lanes, gutters, reflectors and turning stripes. Crosswalks
  // are set back from the kerb so walkers can see the parallel street.
  const paint='#cec7b6',amber='#e0b046',edge='#a9a197';
  for(let mode=0;mode<2;mode++)for(const road of (mode?[-32,32]:[-32,0,32])){
    const half=road===0?5.5:6;
    s.set(mode?0:road,mode?road:0,mode?Math.PI/2:0);
    for(const [a,b] of (mode?plotsX:plotsZ)){
      const range=b-a,mid=(b+a)/2;
      for(const side of [-1,1]){
        s.flat(side*(half-.19),.004,mid,.36,range,edge,'sidewalk',3.2);
        s.flat(side*(half-.4),.007,mid,.048,range,'#2d2928');
        for(const lane of [.91,2.52]){
          const dx=side*lane,depth=range+.3;
          s.quad('wear',[dx-.33,.003,mid+depth/2],[dx+.33,.003,mid+depth/2],
            [dx+.33,.003,mid-depth/2],[dx-.33,.003,mid-depth/2],'#ffffff',1,range/4);
        }
        s.flat(side*.105,.007,mid,.073,range-2.9,amber,'paint',3.3);
        for(let v=a+3;v<b-2;v+=5){
          s.flat(side*3.13,.007,v,.077,1.9,paint,'paint',3.3);
          if(!s.software)s.flat(side*.11,.015,v,.13,.087,'#dbaf50','lit');
        }
        for(const z of [a+4.4,b-4.4]){
          s.flat(side*(half-.175),.011,z,.305,.93,'#242528');
          if(!s.software)for(let f=-4;f<=4;f++)s.flat(side*(half-.175),.013,z+f*.092,.31,.043,'#514f4d');
        }
      }
      for(const v of [a,b]){
        if(Math.abs(v)>80)continue;const dir=v===a?1:-1;
        s.flat(0,.01,v+dir*1.25,half*2-.82,.13,paint,'paint',3.3);
        for(let j=-5;j<=5;j++)s.flat(j*(half-.78)/5,.006,v-dir*.13,.47,1.7,'#aaa796','paint',3.3);
      }
    }
  }
  s.set(0,0);
}
export function welcome(s,boxes) {
  s.set(8.3,22.7,-.23);
  const wood='#4d4136',steel='#3e4547',rw=8.5,rh=3.82,base=5.1;
  for(const x of [-2.58,2.58]) {
    const z=-.265;
    s.box(x,base/2,z,.23,base,.26,wood);s.box(x,.25,z,.58,.35,.58,'#aa9782');
    s.box(x,1.24,z,.26,1.74,.32,'#393c3d');s.flat(x,.139,z,1.7,1.2,'#ffffff','shade');
    const [wx,,wz]=s.point(x,0,z);boxes.push({x:wx,z:wz,w:.58,d:.58});
  }
  s.box(0,base,0,rw+.12,rh+.12,.21,steel);
  s.sign(0,base,.115,rw,rh,welcomeArt());
  for(const y of [base-rh*.5,base+rh*.5])s.box(0,y,-.17,rw+.4,.12,.19,'#393638');
  for(const x of [-3.4,-1.7,0,1.7,3.4])s.box(x,base,-.19,.08,rh+.21,.13,steel);
  for(const x of [-2.51,0,2.51]){s.box(x,base+rh*.5+.15,.25,.055,.064,.7,steel);s.box(x,base+rh*.5+.12,.52,.49,.11,.31,steel);s.box(x,base+rh*.5+.065,.52,.43,.01,.22,'#f2cd9b','lit')}
  s.set(0,0);
}
const themes=[
  ['#e7d2b7','#6c4033','#25403d','#ffc38e'],['#f5d6b1','#b86646','#8e3126','#ffdeb1'],
  ['#b2cdca','#2d504f','#163e40','#ead29e'],['#dfb599','#533b3a','#9d3727','#ffe6c0'],
  ['#d3bf9e','#70493b','#243340','#e5b55d'],['#ded0c2','#943e2a','#293c4b','#eeeecc']
];
export function storefront(s,entry,id,boxes){
  const [x,z,w,d,h,angle,name]=entry;
  const [wall,trim,bg,fg]=themes[id%themes.length];
  const sideways=Math.abs(Math.sin(angle))>.5,W=sideways?d:w,D=sideways?w:d;
  boxes.push({x,z,w,d});
  s.set(x,z,angle);
  const isBrick=id%5===3||id===12,wallKey=isBrick?'brick':'wall',facade=isBrick?'#fcdfce':wall;
  s.box(0,h/2+.1,0,W,h,D,facade,wallKey,isBrick?3.7:4.7,.56);
  s.box(0,h+.25,0,W+.4,.28,D+.35,trim);
  s.box(0,h+.47,0,W+.22,.17,D+.21,wall);
  const skyBox=1.1+s.random()*1.8;
  s.box(W*.2,h+.85,1.1,skyBox*1.7,.93,skyBox,'#8a847a');
  s.box(W*.2,h+1.35,1.1,skyBox*1.7+.26,.12,skyBox+.08,'#524e4b');
  if(id%2===1){s.pole(-W*.31,h+.54,D*.15,.12,1.85,'#504c43');s.pole(-W*.31,h+2.35,D*.15,.23,.22,'#635750');}
  const front=D/2;
  for(const side of [-1,1])s.box(side*(W/2-.17),h/2,front+.075,.43,h,.23,'#b59b86');
  s.box(0,.43,front+.055,W,.67,.24,'#766351');
  s.box(0,3.59,front+.15,W+.18,.22,.46,trim);
  const count=Math.max(2,Math.floor(W/3.5)),bay=(W-.86)/count,gate=Math.floor(count*.45);
  for(let j=0;j<count;j++){
    const cx=(j+.5-count/2)*bay;
    const door=j===gate,gW=bay-.34,gH=door?2.77:2.33,cy=door?1.535:1.75;
    s.face(cx,cy,front+.11,gW+.16,gH+.16,'#292321');
    s.face(cx,cy,front+.126,gW,gH,'#f4e3db',id%3===0||j===gate?'shop':'glass',.33,1,j*.33,.01,.57);
    if(j===gate)s.flat(cx,.148,front+1.24,5.4,2.4,'#ffb968','glow');
    s.box(cx,cy,front+.164,.07,gH,.055,'#3b3a35','metal');
    s.box(cx,2.55,front+.16,gW,.083,.05,'#383532','metal');
    if(door){
      s.box(cx,1.28,front+.19,gW,.09,.06,'#998567','metal');
      s.box(cx,1.24,front+.228,.085,.57,.11,'#b99b63','metal');
      s.box(cx,.21,front+.34,gW+.18,.18,.61,'#c4b6a2');
    }else s.box(cx,.55,front+.17,gW+.16,.12,.32,'#c1aa8a');
    if(!s.software&&id%2===0&&j!==gate){s.face(cx+.3,1.78,front+.179,.42,.7,'#dec29b');s.face(cx+.3,1.84,front+.182,.29,.41,'#ad5340');}
  }
  const stories=Math.max(0,Math.floor((h-4.25)/3.08));
  for(let f=0;f<stories;f++){
    const cy=5.91+f*3.08;
    s.box(0,cy+1.17,front+.065,W+.21,.14,.29,trim);
    for(let j=0;j<count;j++){
      const cx=(j+.5-count/2)*bay;
      const ww=Math.min(bay-.67,2.61),wh=1.83;
      s.face(cx,cy,front+.06,ww+.35,wh+.23,'#6f594a');
      s.face(cx,cy,front+.07,ww+.12,wh+.12,'#302f30');
      const lit=(id*17+2*j+9*f)%7<3;
      s.face(cx,cy,front+.08,ww,wh,lit?'#f7eddd':'#c3c4cf',lit?'room':'glass',.26,.93,j*.22,.05,.79);
      s.box(cx,cy-1.02,front+.14,ww+.44,.15,.37,trim);
      s.face(cx,cy,front+.135,.074,wh,'#463c36');
      if(!s.software){
        s.face(cx,cy+.52,front+.144,ww,.064,'#5e5346');
        if(id%3===0){s.box(cx,cy-.84,front+.33,ww+.17,.11,.74,'#b99a78');s.box(cx,cy-.02,front+.68,ww+.19,.058,.075,'#383637');for(let k=-3;k<=3;k++)s.box(cx+ww*k/6,cy-.44,front+.68,.044,.79,.055,'#333339')}
      }
    }
  }
  // Windows along side streets and sun-faded masonry courses.
  for(const side of [-1,1]){
    s.set(x,z,angle+side*Math.PI/2);
    const count=Math.max(2,Math.floor(D/3.43)),unit=(D-.65)/count;
    for(let f=0;f<=stories;f++){
      const cy=f===0?1.82:5.91+(f-1)*3.08;
      for(let j=0;j<count;j++){
        const cx=(j+.5-count/2)*unit;
        if(j===0&&f===0&&id%3===0)continue;
        s.face(cx,cy,W/2+.04,unit-.7,1.94,'#42362e');
        const key=(id*13+3*j+5*f)%7<3?f?'room':'shop':'glass';
        s.face(cx,cy,W/2+.051,unit-.89,1.75,key==='glass'?'#bdc1bb':'#fff4e7',key,.25,1,j*.2,0,.79);
        s.face(cx,cy,W/2+.06,.075,1.8,'#39312a');
        if(!s.software)s.box(cx,cy-1.04,W/2+.1,unit-.43,.12,.28,'#b5a38c');
      }
      s.box(0,cy+1.31,W/2+.055,D,.14,.24,trim);
    }
  }
  s.set(x,z,angle);
  const canopyWidth=W*.88;
  if(id%3!==1){
    const n=s.software?8:Math.floor(canopyWidth/.62);
    for(let i=0;i<n;i++){
      const a=-canopyWidth/2+canopyWidth*i/n,b=a+canopyWidth/n;
      const color=id%2===0&&i%2===1?'#dacaac':bg;
      s.quad('solid',[a,2.91,front+1.64],[b,2.91,front+1.64],[b,3.45,front+.19],[a,3.45,front+.19],color);
      s.face((a+b)/2,2.81,front+1.64,b-a,.21,color);
    }
  }else{
    s.box(0,3.1,front+.8,canopyWidth,.26,1.7,bg);
    s.box(0,3.16,front+1.68,canopyWidth,.059,.05,fg,'lit');
    for(let j=-1;j<=1;j++)s.box(W*j*.32,1.52,front+1.41,.109,3,.109,'#48403a');
  }
  const sw=Math.min(W*.82,7.1),sh=sw/5;
  s.box(0,3.97,front+.26,sw+.19,sh+.13,.34,'#473f39');
  s.sign(0,3.97,front+.444,sw,sh,signArt(name,bg,fg,id%3));
  if(!s.software)for(const x of [-1,1]){
    s.box(x*W*.39,3.5,front+.18,.24,.46,.24,'#343334');
    s.box(x*W*.39,3.38,front+.34,.16,.28,.13,'#ffcc7c','lit');
    s.face(x*W*.39,3.38,front+.42,1.45,1.46,'#ffb765','glow');
    s.box(x*W*.39,3.58,front+.34,.31,.08,.33,'#483f39');
  }
  s.flat(0,.141,front+.52,W*1.2,2.14,'#eeeeee','shade');
  s.set(0,0);
}
