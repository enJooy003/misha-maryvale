import * as T from './vendor/three.js';

// Fine foliage is cut from locally drawn masks, then draped over curved,
// two-sided leaves. Each distinct canopy, trunk or shrub is batched once.
function generator(seed) {
  return () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
}
const circle = Math.PI * 2;
const tint = (hex, light = 1) => new T.Color(hex).multiplyScalar(light);
function texture(width, height, paint) {
  const page = document.createElement('canvas');
  page.width = width; page.height = height;
  const g = page.getContext('2d');
  paint(g, generator(939477));
  const map = new T.CanvasTexture(page);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = 8;
  return map;
}
function stroke(g, color, width, ...pts) {
  g.strokeStyle = color; g.lineWidth = width;
  g.beginPath(); g.moveTo(...pts[0]);
  for (let i=1; i<pts.length; i++) g.lineTo(...pts[i]);
  g.stroke();
}
function poly(g, color, ...pts) {
  g.fillStyle = color; g.beginPath(); g.moveTo(...pts[0]);
  for (let i=1; i<pts.length; i++) g.lineTo(...pts[i]);
  g.closePath(); g.fill();
}

function barkPattern(palm=true) {
  const map = texture(384,768,(g,rand)=>{
    g.fillStyle='#95826f';g.fillRect(0,0,384,768);
    // Old petiole scars are interlocked, with a bright sliver of torn husk
    // above their recess. Carry the offset pattern across the UV seam.
    if(palm)for(let i=0;i<24;i++) {
      const row=i*32;
      const loops=Array.from({length:25}, (_,j)=>[j*16,row+Math.sin(j*.52+i)*3+(rand()-.5)*8]);
      poly(g,'rgba(49,31,16,'+(.03+rand()*.41)+')',...loops,[384,row+36],[0,row+36]);
      stroke(g,'#32251b9c',.75+rand()*2.2,...loops);
      stroke(g,'#efd3b2a1',1.8,...loops.map(([x,y])=>[x,y+3]));
      for(let j=0;j<90;j++){
        const x=rand()*384,y=row+rand()*32;
        stroke(g,rand()<.5?'#33281b5a':'#d6b89760',rand()*2+.35,[x,y],[x+rand()*14,y+rand()*3-1.5]);
      }
    }
    if(palm)for(let i=0;i<25;i++){
      const row=i*32;
      for(let j=0;j<8;j++){
        const x=j*48+24*(i%2),y=row+(rand()-.5)*7, w=19+rand()*8;
        const alpha=rand()**1.44;
        for(let k=0;k<(x===0?2:1);k++){
          g.save();g.translate(x+k*384,y);g.globalAlpha=.16+alpha*.63;
          poly(g,'#493522',[-w,-9],[-w+2,1],[-6,18],[5,18],[w,0],[w-1,-9],[2,-17]);
          poly(g,'#725442',[-w,-9],[-w+3,-2],[-7,12],[5,14],[w-1,-4],[w-4,-10],[2,-17]);
          poly(g,'#c7ab8e',[-w,-9],[-w*.55,-1],[6,9],[w-1,-4],[w-5,-10],[6,-8]);
          stroke(g,'#f3d9b8',1.6,[-w,-9],[-6,1],[4,2],[w-5,-10]);
          g.restore();
        }
      }
    }
    for(let i=0;i<7800;i++) {
      const x=rand()*384,y=rand()*768;
      stroke(g,rand()<.6?'#352a1d47':'#edd5af62',.3+rand()*1.25,[x,y],[x+rand()*3-1.5,y+rand()*(palm?14:68)]);
    }
    for(let i=0;i<43;i++){
      const x=rand()*384,y=rand()*768;
      stroke(g,'#35262385',.5+rand()*1.3,[x-9,y-5],[x,y+3],[x+8,y-7]);
    }
  });
  map.wrapT = T.RepeatWrapping;
  return map;
}
function fanMask() {
  return texture(512,512,(g,rand)=>{
    const start=[256,502];
    for(let i=-26;i<=26;i++) {
      const theta=i/26*1.41, reach=.76+rand()*.23;
      const fall=rand()*.12;
      function ray(t,off=0) {
        const angle=theta+off+.018*Math.sin(theta*4)*t+fall*t*t;
        return [256+251*Math.sin(angle)*t,475-401*Math.cos(angle)*t-66*t];
      }
      const edge=ray(reach), split=.24+rand()*.31, root=ray(.055);
      const width=.016+rand()*.019;
      const v=131+Math.floor(rand()*104),paint=n=>'rgb('+n+','+Math.min(255,n+9)+','+(n-10)+')';
      const [x,y]=edge;
      poly(g,paint(v),start,root,ray(split,-width*1.23),ray(reach*.86,-width*.41),edge,
        ray(reach*.77,width*.68),ray(split,width),ray(.25,width*1.6));
      poly(g,paint(Math.min(255,v+35)),root,ray(split,-width),edge,ray(split));
      stroke(g,paint(Math.max(55,v-60)),.85,root,ray(split),edge);
      if(rand()<.46)stroke(g,'#eee8c7c0',1.4,edge,[x+rand()*12-6,y+rand()*22-5]);
    }
    poly(g,'#f3dfb9',[253,512],[256,432],[260,512]);
  });
}

function featherMask() {
  return texture(384,768,(g,rand)=>{
    for(let j=0;j<73;j++)for(const side of [-1,1]){
      const t=(j+.75*rand())/73,y=768-t*703;
      const span=(.14+.84*Math.pow(Math.sin(Math.PI*(.09+.91*t)),.62))*(.67+rand()*.37);
      const dx=side*178*span,dy=-42-rand()*54-t*40;
      const v=Math.floor(132+rand()*124),bow=dy*(.29+rand()*.22);
      poly(g,'rgb('+v+','+v+','+(v-18)+')',[192,y+5],[192+dx*.38,y+bow+6],[192+dx*.83,y+bow*1.43+3],
        [192+dx,y+dy*.68],[192+dx*.69,y+bow*1.28-3],[192+dx*.28,y+bow*.9-6],[192,y-6]);
      stroke(g,'#fffada77',1.5,[192,y],[192+dx*.38,y+bow],[192+dx,y+dy*.68]);
    }
    poly(g,'#f8e6ab',[186,768],[192,0],[198,768]);
  });
}
// Compact, indexed geometry builder for swept fronds and tapered stems.
class Batch {
  constructor(){this.p=[];this.c=[];this.uv=[];this.i=[]}
  grid(n,m,position) {
    const base=this.p.length/3;
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const [x,y,z,c,u=i/n,v=j/m]=position(i/n,j/m);
      this.p.push(x,y,z);this.c.push(c.r,c.g,c.b);this.uv.push(u,v);
      if(j&&i){
        const d=base+j*(n+1)+i,a=d-n-2,b=a+1,e=d-1;
        this.i.push(a,b,e,b,d,e);
      }
    }
  }
  finish(){
    const geo=new T.BufferGeometry();
    for(const [name,data,size] of [['position',this.p,3],['color',this.c,3],['uv',this.uv,2]])
      geo.setAttribute(name,new T.Float32BufferAttribute(data,size));
    geo.setIndex(this.i);geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
  }
}
function trunk(lean, date) {
  const b=new Batch(), rand=generator(422);
  const heightSamples=[0,.03,.095,.23,.44,.67,.81,.9,.96,1];
  b.grid(11,heightSamples.length-1,(u,v)=>{
    const t=heightSamples[Math.round(v*(heightSamples.length-1))],theta=u*circle;
    const r=(.17+.11*Math.pow(1-t,10)+.085*Math.pow(t,13)+.01*rand())*(date?1.33:1);
    // The base stays vertical within the dog's reach. Upper trunks lean
    // gently toward the street and curl back up to face the light.
    const a=Math.max(0,(t-.2)/.8),bend=lean*a*a*(3-2*a);
    return [bend+r*Math.sin(theta),t*10,r*Math.cos(theta),tint('#ffffff',.59+.69*Math.sin(t*2.9)),u,t*(date?2.16:2.9)];
  });
  return b.finish();
}
function palmTop(date) {
  const blade=new Batch(), heart=new Batch(), rand=generator(date?8503:129);
  const n=date?34:38, skirt=date?9:13;
  for(let i=0;i<n+skirt;i++) {
    const dry=i>=n, fraction=dry?1:i/n;
    const angle=i*2.39996+rand()*.34,s=Math.sin(angle),c=Math.cos(angle);
    const startAngle=dry?-.57-rand()*.72:1.56-fraction*1.78+rand()*.29;
    const turn=dry?.59:date?1.02+rand()*.83:.63+rand()*.77;
    const length=dry?.93+rand()*1.58:(date?3.48:2.65)*(.76+rand()*.42)*(.75+.25*Math.sin(Math.PI*fraction));
    const stem=date?.08:.27;
    const spread=(date?.55:.73)*(.85+rand()*.31)*(dry?.66:1);
    const roll=rand()*1.1-.55, lean=rand()*.33-.165;
    const color=dry?tint('#a5784b',.4+rand()*.49):
      tint(['#69753c','#8f8e4a','#465e33','#515c2f','#999156'][i%5],(.62+rand()*.71)*(1.36-fraction*.63));
    const baseHeight=dry?-.26-rand()*.28:.22-fraction*.4;
    function axis(t) {
      const theta=startAngle-turn*t;
      return [.075+length*(Math.sin(startAngle)-Math.sin(theta))/turn,baseHeight+length*(Math.cos(theta)-Math.cos(startAngle))/turn];
    }
    heart.grid(3,1,(u,v)=>{
      const [r,h]=axis(v*(stem+.08)),theta=circle*u;
      const w=(.052-.023*v),dx=w*Math.cos(theta);
      return [s*r+c*dx,h+Math.sin(theta)*w,c*r-s*dx,tint(dry?'#7b5838':'#827945',.75+v*.45)];
    });
    blade.grid(2,date?6:4,(u,v)=>{
      const t=stem+v*(1-stem),[r,h]=axis(t),side=u*2-1;
      const offset=side*spread;
      const twist=roll*(.81+.84*v);
      const dx=offset*Math.cos(twist)+lean*v*v;
      const y=h+offset*Math.sin(twist)-Math.abs(side)*(.15+.31*v);
      const tip=r+side*lean*v*.7;
      const light=.39+v*.85+.19*(1-Math.abs(side));
      return [s*tip+c*dx,y,c*tip-s*dx,color.clone().multiplyScalar(light)];
    });
  }
  heart.grid(10,4,(u,t)=>{
    const r=.235+.18*Math.sin(t*Math.PI);
    return [Math.sin(u*circle)*r,t*1.34-.82,Math.cos(u*circle)*r,tint('#513921',1+t*.66)];
  });
  return [heart.finish(),blade.finish()];
}

// Close views in the planting beds. Painted lengthwise veins and folded
// serrations follow each blade's UVs, without adding geometry to the tips.
function agaveSkin(){
  return texture(128,256,(g,rand)=>{
    g.fillStyle='#dedfd8';g.fillRect(0,0,128,256);
    for(let i=0;i<95;i++){
      const x=rand()*128,y=rand()*240;
      stroke(g,i%2?'#ffffff5c':'#5654463f',rand()+.32,[x,y],[x+rand()*4-2,y+rand()*134-67]);
    }
    for(const edge of [0,128]){
      const side=edge?-1:1;
      stroke(g,'#fff2c2',6,[edge,0],[edge,256]);
      for(let y=38;y<256;y+=14+rand()*17){
        poly(g,'#7c5629',[edge,y],[edge+side*(4+rand()*4),y-6],[edge,y+3]);
      }
    }
    const tip=g.createLinearGradient(0,0,0,24);
    tip.addColorStop(0,'#7b5428');tip.addColorStop(1,'#d7c37400');
    g.fillStyle=tip;g.fillRect(0,0,128,24);
  });
}
function cactusSkin(){
  return texture(192,128,(g,rand)=>{
    g.fillStyle='#e2e4de';g.fillRect(0,0,192,128);
    for(let i=0;i<650;i++){
      const x=rand()*192,y=rand()*128;
      g.fillStyle=rand()<.52?'#fffbd9b3':'#77756661';
      g.fillRect(x,y,rand()*2,rand()*3);
    }
    for(let row=1;row<8;row++)for(let j=0;j<14;j++){
      const x=14*j+(row%2)*7+rand()*3,y=14*row+rand()*4+5;
      g.fillStyle='#63462f';
      g.beginPath();g.ellipse(x,y,2,1.5,0,0,circle);g.fill();
      stroke(g,'#fff9c6',1.25,[x-2,y-2],[x,y],[x+4,y-3]);
    }
  });
}

function agave() {
  const b=new Batch(),rand=generator(75476);
  for(let i=0;i<28;i++) {
    const a=2.39996*i,c=Math.cos(a),s=Math.sin(a);
    const t=i/28,len=.86+rand()*.24;
    const ar=.09+t*1.3, col=['#80a18f','#6b9681','#9aaf97','#7fa38b'][i%4];
    b.grid(2,4,(u,v)=>{
      const off=(u*2-1),side=off*(1-v*v)*.112;
      const r=.018+v*len*Math.sin(ar)*.79+v*v*.13;
      const y=.035+v*len*Math.cos(ar)+.07*Math.sin(v*Math.PI)+.042*Math.abs(off)*(1-v);
      return [s*r+c*side,y,c*r-s*side,tint(col,(.39+.65*v+Math.abs(off)*.35)*(1-t*.26))];
    });
  }
  return b.finish();
}

function pricklyPear() {
  const b=new Batch(), rand=generator(71237);
  function pad(x,y,z,r,h,rot,color) {
    b.grid(7,5,(u,v)=>{
      const a=u*circle,p=(v-.5)*Math.PI;
      const dx=Math.cos(p)*Math.sin(a)*r,dy=Math.sin(p)*h;
      return [x+dx*Math.cos(rot)-dy*Math.sin(rot),y+dy*Math.cos(rot)+dx*Math.sin(rot),z+Math.cos(p)*Math.cos(a)*r*.45,tint(color,.66+.46*v)];
    });
  }
  for(let i=0;i<5;i++){
    const x=(i-2)*.18, h=.12+rand()*.17;
    const z=rand()*.3-.15;
    pad(x*.54,.15,z,.14,.245,-x,'#597347');
    pad(x,.31+h*.42,z,.145,.22,-x*1.68,'#71925c');
    pad(x*1.26,.57+h*.65,z-.02,.13,.19,-x*1.93,'#91a163');
    if(i%2===0)pad(x*1.33,.74+h*.65,z-.018,.04,.055,-x,'#c74652');
  }
  return b.finish();
}

function shrubMask(flowers) {
  return texture(384,384,(g,rand)=>{
    function branch(x,y,theta,len,w,depth) {
      const tx=x+Math.sin(theta)*len, ty=y-Math.cos(theta)*len;
      stroke(g,'#6e5633',w,[x,y],[tx,ty]);
      if(depth<3){
        for(let i=0;i<13;i++){
          const px=tx+(rand()-.5)*46,py=ty+(rand()-.5)*36;
          const radius=rand()*6.5+2.7;
          g.fillStyle=['#2e492a','#44552b','#888c44','#989a5a','#5a6939','#313e24'][Math.floor(rand()*6)];
          g.beginPath();g.ellipse(px,py,radius,radius*.5,theta+(rand()-.5)*2.5,0,circle);g.fill();
          if(rand()<.45)stroke(g,'#ffecada3',1.25,[px-radius*.52,py],[px+radius*.47,py-1]);
        }
        if(flowers&&rand()<.26&&depth===0){
          for(let i=0;i<12;i++){
            g.fillStyle=['#9c2442','#d93669','#ed6484','#be2f60'][i%4];
            g.beginPath();g.ellipse(tx+(rand()-.5)*28,ty+(rand()-.5)*22,rand()*4+3,rand()*4+2,rand()*circle,0,circle);g.fill();
          }
        }
      }
      if(depth<1)return;
      for(let i=0;i<2;i++) branch(tx,ty,theta+(i-.5)*(.5+rand()*.65),len*(.6+rand()*.15),w*.65,depth-1);
    }
    for(let i=0;i<8;i++) branch(192+(rand()-.5)*40,385,(i-3.5)*.255,78+rand()*40,4,5);
  });
}
function shrub() {
  const b=new Batch();
  for(let i=0;i<4;i++){
    const a=i*Math.PI/4;
    b.grid(2,2,(u,v)=>{
      const dx=(u-.5)*1.29;
      const rise=v*(1.16+Math.sin(a*7)*.19)-.11*Math.abs(dx)*v;
      const lean=(.27-.13*dx*dx)*v*v;
      return [Math.cos(a)*dx+Math.sin(a)*lean,rise,-Math.sin(a)*dx+Math.cos(a)*lean,tint('#ffffff',.19+1.29*v*v)];
    });
  }
  return b.finish();
}
// A second, lower canopy along the boulevard. Each bent limb ends in a
// cluster of leaves, with the same instanced foliage used in the planting beds.
function mesquite(){
  const b=new Batch(),ends=[],rand=generator(7419);
  function branch(x,y,z,dx,dy,dz,r){
    b.grid(6,3,(u,v)=>{
      const a=u*circle,w=r*(1-.63*v);
      return [x+dx*v*v+Math.cos(a)*w,y+dy*v,z+dz*v+Math.sin(a)*w,tint('#ad8972',.83+.28*v),u,v];
    });
  }
  branch(0,0,0,.24,2.38,.13,.21);
  for(let i=0;i<8;i++){
    const a=2.4*i,r=i===7?.49:1+rand()*.77;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    const h=(i===7?4.04:2.37)+rand()*1.34;
    branch(.13,1.58,.075,x-.13,h-1.58,z-.075,.095);
    ends.push([x,h-.55,z,1.41+rand()*.92]);
  }
  return [b.finish(),ends];
}
function shadowMap(){
  return texture(96,96,g=>{
    const f=g.createRadialGradient(48,48,1,48,48,47);
    f.addColorStop(0,'rgba(41,25,15,.68)');f.addColorStop(.4,'rgba(41,25,15,.37)');f.addColorStop(1,'rgba(41,25,15,0)');
    g.fillStyle=f;g.fillRect(0,0,96,96);
  });
}

function fallback(scene,palms,plants,trees,solid) {
  const wood=new T.MeshLambertMaterial({map:barkPattern()});wood.map.repeat.y=2.5;
  const green=new T.MeshLambertMaterial({map:featherMask(),vertexColors:true,side:T.DoubleSide,alphaTest:.32});
  const pole=new T.CylinderGeometry(.17,.28,1,6);
  const curved=new T.CylinderGeometry(.17,.28,1,6,3);
  const p=curved.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=Math.max(0,(p.getY(i)+.5-1/3)*1.5);
    p.setX(i,p.getX(i)+.74*t*t*(3-2*t));
  }
  curved.computeBoundingSphere();
  // A single mesh for each canopy. The same feather silhouette and bark are
  // shared with WebGL, but each bent leaf only needs four triangles.
  const leaves=new Batch();
  for(let i=0;i<23;i++){
    const a=i*2.4,s=Math.sin(a),c=Math.cos(a),h=2.36-i*.145;
    const shade=i<17?['#647d47','#8d833f','#70804b','#426238','#898f47'][i%5]:'#875533';
    leaves.grid(1,2,(u,v)=>{
      const dx=(u-.5)*(.35+Math.sqrt(v)),r=v*(1.47+i%4*.31)*(i<17?1:.48);
      return [r*s+c*dx,h*v-v*v*.87+dx*Math.sin(i)*.56,r*c-s*dx,tint(shade,.68+v*.91)];
    });
  }
  const geo=leaves.finish();
  for(const [x,z,h,base=0,species] of palms){
    solid?.('palm',x,z,.28,base,h);
    const angle=x*1.29+z*.39,stalk=new T.Mesh(curved,wood);
    stalk.rotation.y=angle;stalk.position.set(x,base+h/2,z);stalk.scale.y=h;scene.add(stalk);
    const crown=new T.Mesh(geo,green);crown.position.set(x+.74*Math.cos(angle),base+h,z-.74*Math.sin(angle));crown.rotation.y=x+z;
    const w=species===1?1.24:1+Math.sin(z)*.13;
    crown.scale.set(w,.93+Math.sin(x)*.21,w);scene.add(crown);
  }
  const foliage=new T.MeshLambertMaterial({map:shrubMask(false),side:T.DoubleSide,alphaTest:.32,vertexColors:true});
  const crownGeo=shrub();
  for(const [x,z,h,base] of trees){
    solid?.('tree',x,z,.205,base,h);
    const stalk=new T.Mesh(pole,wood);stalk.position.set(x,base+h*.275,z);stalk.scale.set(.73,h*.55,.73);scene.add(stalk);
    const crown=new T.Mesh(crownGeo,foliage);crown.position.set(x,base+h*.28,z);
    crown.scale.set(h*.85,h*.66,h*.85);crown.rotation.y=z;scene.add(crown);
  }
  const cross=new Batch();
  for(let i=0;i<3;i++){
    const a=i*Math.PI/3;
    cross.grid(1,1,(u,v)=>[Math.cos(a)*(u-.5)*1.44,v,-Math.sin(a)*(u-.5)*1.44,tint('#ffffff',.24+v*.85)]);
  }
  const bushGeometry=cross.finish(),leaf=foliage.clone(),bloom=foliage.clone();
  leaf.vertexColors=bloom.vertexColors=true;bloom.map=shrubMask(true);
  for(const [x,z,h,base=0] of plants){
    solid?.('shrub',x,z,.62*h,base,h);
    const shrub=new T.Mesh(bushGeometry,Math.sin(x+z)>.78?bloom:leaf);
    shrub.scale.set(h,h*.93,h);shrub.position.set(x,base,z);shrub.rotation.y=x*3+z;scene.add(shrub);
  }
}

// A single travelling gust drives both the visible leaves and their depth
// pass. Keep the base of each blade pinned to its stem. Only tips flutter.
function flexible(mesh,wind,boughs){
  const {geometry,material}=mesh;
  const {position,uv}=geometry.attributes;
  const flex=new Float32Array(position.count);
  for(let i=0;i<flex.length;i++){
    const t=boughs?Math.max(0,position.getY(i)-1.5)*.24:uv.getY(i);
    flex[i]=t*t*(boughs?.36:1);
  }
  geometry.setAttribute('flex',new T.BufferAttribute(flex,1));
  const shade=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,
    map:material.map,alphaTest:material.alphaTest,side:T.DoubleSide});
  mesh.customDepthMaterial=shade;
  for(const mat of [material,shade]){
    mat.customProgramCacheKey=()=> boughs?'bough-gust-v2':'branch-gust-v2';
    mat.onBeforeCompile=shader=>{
      shader.uniforms.streetWind=wind;
      if(mat===material&&!boughs){
        // A little light passes through thin leaves when viewed into the
        // sun. Use the existing shadowed Lambert irradiance for both sides.
        const leafLight=T.ShaderChunk.lights_lambert_pars_fragment.replace(
          'vec3 irradiance = dotNL * directLight.color;',
          `float through = max(0.,-dot(geometryNormal,directLight.direction));
           float forward = max(0.,-dot(geometryViewDir,directLight.direction));
           vec3 transmitted = vec3(.39,.36,.19)*through*(.45+forward*forward*1.13);
           vec3 irradiance = (vec3(dotNL)+transmitted) * directLight.color;`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>',leafLight);
      }
      shader.vertexShader='uniform vec3 streetWind;\nattribute float flex;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 tree = instanceMatrix[3].xyz;
            mat3 axes = mat3(instanceMatrix);
            vec3 tip = axes * position;
            float phase = streetWind.z - dot(tree.xz,vec2(.17,.09));
            float sway = .77 + .26*sin(phase + dot(tip.xz,vec2(.61,.43)));
            float flutter = sin(phase*3.91 + dot(tip,vec3(3.2,1.8,2.4)));
            vec3 gust = vec3(streetWind.x,0.,streetWind.y);
            vec3 motion = gust * (sway+.11*flutter);
            motion.y = (.29*flutter-.14)*abs(gust.x);
            vec3 scale2 = vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
            transformed += (motion * axes) * (.051 * flex) / scale2;
          #endif`);
    };
  }
}

export function addLandscape(scene,{palms=[],plants=[],trees=[],software=false,solid=null}={}) {
  if(software){fallback(scene,palms,plants,trees,solid);return}
  const rand=generator(7732413), placed=new T.Object3D();
  const wind=scene.userData.streetWind={value:new T.Vector3()};
  const mat=(map,alpha=false)=>new T.MeshLambertMaterial({
    side:T.DoubleSide, vertexColors:true, map:map||null,
    alphaTest:alpha?.33:0, alphaToCoverage:alpha, emissive:alpha?'#1a1b0e':'#070605'
  });
  const volume=mat(null), bark=mat(barkPattern());
  bark.bumpMap=bark.map;bark.bumpScale=.009;
  function batch(name,geometry,material,transforms,shadows=true){
    if(!transforms.length)return;
    const mesh=new T.InstancedMesh(geometry,material,transforms.length);mesh.name=name;
    for(let i=0;i<transforms.length;i++){
      const [x,y,z,angle,w,h=w,d=w,tilt=0,tone]=transforms[i];
      placed.position.set(x,y,z);placed.rotation.set(0,angle,tilt);placed.scale.set(w,h,d);placed.updateMatrix();
      mesh.setMatrixAt(i,placed.matrix);
      if(tone)mesh.setColorAt(i,tone);
    }
    mesh.castShadow=shadows;mesh.receiveShadow=shadows;mesh.userData.webglOnly=true;
    if(material.alphaTest||name==='Mesquite')flexible(mesh,wind,name==='Mesquite');
    mesh.computeBoundingSphere();scene.add(mesh);
  }
  const shade=[], trunks=[[],[]],tops=[[],[]],beds=[[],[],[],[]];
  const shape=generator(4089);
  for(const [x,z,height,base=0,species] of palms){
    const type=species??(rand()<.3?1:0),angle=rand()*circle;
    const girth=.74+rand()*.51;
    solid?.('palm',x,z,.29*girth*(type?1.33:1),base,height);
    trunks[type].push([x,base,z,angle,girth,height/10]);
    const lean=(type?.86:1.15)*girth;
    const crownScale=(.81+rand()*.36)*(.92+height*.008);
    const tone=new T.Color().setRGB(.83+.55*shape(),.83+.34*shape(),.74+.39*shape());
    tops[type].push([x+lean*Math.cos(angle),base+height,z-lean*Math.sin(angle),rand()*circle,
      crownScale,crownScale*(.82+shape()*.41),crownScale*(.86+shape()*.27),shape()*.31-.155,tone]);
    shade.push([x,base+.028,z,angle,girth*2.6]);
  }
  for(let t=0;t<2;t++){
    if(!trunks[t].length)continue;
    const [heart,blade]=palmTop(t);
    batch('Ringed bark',trunk(t?.86:1.15,t),bark,trunks[t]);
    batch('Frond stems',heart,volume,tops[t]);
    batch(t?'Date palms':'Fan palms',blade,mat(t?featherMask():fanMask(),true),tops[t]);
  }
  for(const [x,z,h,base=0] of plants) {
    const pick=rand(),type=pick<.34?0:pick<.44?1:pick<.84?2:3;
    const span=h*(.84+rand()*.38);
    solid?.('shrub',x,z,span*(type===0?.81:type===1?.49:.56),base,h);
    beds[type].push([x,base,z,rand()*circle,span,h]);
    shade.push([x,base+.027,z,0,span*1.88]);
  }
  if(trees.length){
    const [branch,ends]=mesquite(),treeBases=[];
    for(const [x,z,h,base] of trees){
      const angle=rand()*circle,c=Math.cos(angle),s=Math.sin(angle),size=h/5.6;
      solid?.('tree',x,z,.21*size,base,h);
      treeBases.push([x,base,z,angle,size]);shade.push([x,base+.014,z,angle,size*4.4]);
      const tintShift=shape();
      for(const [u,y,v,w] of ends){
        const width=w*size*(.83+.28*shape());
        const tone=new T.Color().setRGB(.83+.31*tintShift,.9+.2*shape(),.68+.46*shape());
        beds[2].push([x+(u*c+v*s)*size,base+y*size,z+(-u*s+v*c)*size,rand()*circle,width*1.58,width,width*1.44,shape()*.46-.23,tone]);
      }
    }
    batch('Mesquite',branch,mat(barkPattern(false)),treeBases);
  }
  batch('Agaves',agave(),mat(agaveSkin()),beds[0]);
  batch('Prickly pear',pricklyPear(),mat(cactusSkin()),beds[1]);
  const foliage=shrub();
  if(beds[2].length)batch('Creosote',foliage,mat(shrubMask(false),true),beds[2]);
  if(beds[3].length)batch('Bougainvillea',foliage,mat(shrubMask(true),true),beds[3]);
  const groundShade=new T.MeshBasicMaterial({map:shadowMap(),transparent:true,opacity:.92,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  batch('Ground contact',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),groundShade,shade,false);
}
