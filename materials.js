import * as T from './vendor/three.js';

// Texture sources are local. The procedural base also works before the art atlas loads.
export function canvasOf(w, h=w) {
  const c=document.createElement('canvas'); c.width=w;c.height=h;return c;
}
export function textureOf(c,repeat=false) {
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  if(repeat) map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.anisotropy=8;return map;
}
const seeded=s=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
function grain(ctx,amplitude,seed=12) {
  const {width:w,height:h}=ctx.canvas,data=ctx.getImageData(0,0,w,h),a=data.data,rand=seeded(seed);
  for(let i=0;i<a.length;i+=4){const n=(rand()+rand()-1)*amplitude;a[i]+=n;a[i+1]+=n;a[i+2]+=n;}
  ctx.putImageData(data,0,0);
}
function dirt(c,count,seed=33) {
  const g=c.getContext('2d'),rand=seeded(seed),w=c.width;
  for(let i=0;i<count;i++){
    const x=rand()*w,y=rand()*c.height,r=3+rand()**3*w*.21,br=rand()>.45?'32,18,8':'238,214,178';
    const fade=g.createRadialGradient(x,y,0,x,y,r);fade.addColorStop(0,'rgba('+br+',.065)');fade.addColorStop(1,'rgba('+br+',0)');
    g.fillStyle=fade;g.fillRect(x-r,y-r,r*2,r*2);
  }
}
function tile(kind,atlas,software=false) {
  // Retain the native resolution of each quadrant on the ground, which can
  // fill most of the viewport when the camera drops to the dog's eye level.
  const size=atlas&&!software?kind==='road'||kind==='sidewalk'?1152:896:512;
  const c=canvasOf(size),g=c.getContext('2d'),rnd=seeded(109);
  if(atlas) {
    const [u,v]=({road:[0,0],sidewalk:[1,0],wall:[0,1],brick:[1,1]})[kind];
    const w=atlas.width/2,h=atlas.height/2;
    g.imageSmoothingQuality='high';
    // Mirror each quadrant directly, without downsampling it twice.
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      g.setTransform(i?-1:1,0,0,j?-1:1,i?size:0,j?size:0);
      g.drawImage(atlas,u*w+3,v*h+3,w-6,h-6,0,0,size/2,size/2);
    }
    g.setTransform(1,0,0,1,0,0);
  } else {
    g.fillStyle={road:'#424249',sidewalk:'#bfb2a3',wall:'#dfcbb5',brick:'#aa725c',earth:'#a2876b'}[kind]||'#b7a795';
    g.fillRect(0,0,size,size);
    if(kind==='brick')for(let j=0;j<32;j++)for(let i=-1;i<13;i++){
      const x=i*43+(j%2)*21.5;g.fillStyle='rgba(65,24,10,'+rnd()*.45+')';g.fillRect(x,16*j,42,15);
      g.fillStyle='#cec0a494';g.fillRect(x,16*j,43,1);g.fillRect(x,16*j,1,16);
    }
    dirt(c,kind==='road'?260:84);grain(g,kind==='road'?41:26);
  }
  g.scale(size/512,size/512);
  if(kind==='road'){
    // Asphalt aggregate is fine, irregular and low-contrast. Keep the larger
    // value changes for repairs and worn wheel tracks, not individual stones.
    g.fillStyle='#373a454d';g.fillRect(0,0,512,512);
    g.lineJoin='round';g.lineCap='round';
    for(let i=0;i<4;i++) {
      let x=rnd()*512,y=rnd()*512;
      const direction=rnd()*6.28,dist=2+rnd()*3;g.beginPath();g.moveTo(x,y);
      const n=8+rnd()*34;
      for(let j=0;j<n;j++){x+=Math.cos(direction)*dist+(rnd()-.5)*8;y+=Math.sin(direction)*dist+(rnd()-.5)*8;g.lineTo(x,y)}
      g.lineWidth=1.2;g.strokeStyle='rgba(227,220,198,.095)';g.stroke();g.translate(-.25,-.25);
      g.lineWidth=.68;g.strokeStyle='rgba(18,16,19,.49)';g.stroke();g.translate(.25,.25);
    }
  } else if(kind==='sidewalk'){
    for(let i=0;i<512;i+=128){
      g.fillStyle='#58473266';g.fillRect(i,0,1.35,512);g.fillRect(0,i,512,1.35);
      g.fillStyle='#ffeed899';g.fillRect(i+1.4,0,.7,512);g.fillRect(0,i+1.4,512,.7);
    }
  }
  return c;
}
// Paint is a continuous worn film. Fractional coverage avoids square holes
// around small cracks in close-ups and hard cutoffs at distant mip levels.
function roadPaint(software){
  const res=software?384:896;
  const c=canvasOf(res),g=c.getContext('2d'),rnd=seeded(245);
  g.fillStyle='#f8f6ea';g.fillRect(0,0,res,res);
  dirt(c,115,701);grain(g,41);
  g.scale(res/384,res/384);
  g.globalCompositeOperation='destination-out';
  g.fillStyle='rgba(0,0,0,.49)';
  for(let i=0;i<2400;i++){
    const r=.26+rnd()**5*1.36;
    g.beginPath();g.ellipse(rnd()*384,rnd()*384,r,r*(rnd()*1.8+.28),rnd()*6.28,0,6.29);g.fill();
  }
  g.strokeStyle='rgba(0,0,0,.84)';g.lineJoin='round';g.lineCap='round';
  for(let i=0;i<14;i++){
    let x=rnd()*384,y=rnd()*384;
    g.beginPath();g.moveTo(x,y);const a=rnd()*6.28;
    for(let j=0;j<17;j++){
      x+=Math.cos(a)*2+rnd()*6-3;y+=Math.sin(a)*2+rnd()*6-3;g.lineTo(x,y);
    }
    g.lineWidth=rnd()*.8+.28;g.stroke();
  }
  // The software path prefilters opaque textures. Bake a neutral patch of
  // asphalt under paint chips so its mip chain stays available on long roads.
  if(software){
    g.globalCompositeOperation='destination-over';
    g.fillStyle='#605c5d';g.fillRect(0,0,384,384);
  }
  return textureOf(c,true);
}
function wheelTrack(){
  const c=canvasOf(128,256),g=c.getContext('2d'),rnd=seeded(63);
  const grad=g.createLinearGradient(0,0,128,0);
  for(const [x,a] of [[0,0],[.22,.21],[.41,.4],[.57,.37],[.83,.23],[1,0]])grad.addColorStop(x,'rgba(24,22,32,'+a+')');
  g.fillStyle=grad;g.fillRect(0,0,128,256);
  g.globalCompositeOperation='destination-out';
  for(let i=0;i<620;i++){
    g.fillStyle='rgba(0,0,0,'+rnd()*.21+')';g.fillRect(rnd()*128,rnd()*256,1+rnd()*4,7+rnd()*184);
  }
  return textureOf(c,true);
}
export function cityMaterials(software=false) {
  const surfaces={},result={},colors={road:'#424248',sidewalk:'#bfb2a3',wall:'#e0d1bc',brick:'#a5654f',earth:'#a48764'};
  for(const kind of Object.keys(colors)){
    const tex=textureOf(tile(kind),true);
    const m=new T.MeshStandardMaterial({map:tex,vertexColors:true,roughness:kind==='road'?.87:.96});
    if(!software&&(kind==='road'||kind==='brick'||kind==='sidewalk')){m.bumpMap=tex;m.bumpScale=kind==='road'?.008:.012}
    m.userData.softwareColor=colors[kind];result[kind]=m;surfaces[kind]=tex;
  }
  // The atlas is optional. Leave the local procedural texture on a load failure.
  new T.TextureLoader().load(new URL('./art/surfaces.webp',import.meta.url).href,atlas=>{
    for(const kind of ['road','sidewalk','wall','brick']){const c=tile(kind,atlas.image,software);surfaces[kind].image=c;surfaces[kind].needsUpdate=true;}
    atlas.dispose();
  },undefined,()=>{});
  result.solid=new T.MeshStandardMaterial({roughness:.83,vertexColors:true});
  result.paint=new T.MeshStandardMaterial({roughness:.94,map:roadPaint(software),vertexColors:true,
    transparent:!software,depthWrite:software,opacity:software?1:.91});
  result.wear=new T.MeshBasicMaterial({map:wheelTrack(),transparent:true,opacity:.47,depthWrite:false,vertexColors:true});
  result.metal=new T.MeshStandardMaterial({roughness:.42,metalness:.18,vertexColors:true});
  result.lit=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  result.glass=new T.MeshBasicMaterial({map:windowMap(),vertexColors:true,toneMapped:false});
  result.glass.userData.softwareColor='#3c4851';
  result.shop=result.glass.clone();
  result.room=result.glass.clone();
  const shadow=canvasOf(128),ctx=shadow.getContext('2d'),fill=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [offset,alpha] of [[0,.82],[.52,.62],[.74,.34],[1,0]])fill.addColorStop(offset,'rgba(22,12,17,'+alpha+')');
  ctx.fillStyle=fill;ctx.fillRect(0,0,128,128);
  result.shade=new T.MeshBasicMaterial({map:textureOf(shadow),transparent:true,opacity:.83,depthWrite:false,vertexColors:true,toneMapped:false});
  const c=canvasOf(96),g=c.getContext('2d'),h=g.createRadialGradient(48,48,0,48,48,48);
  for(const [t,a] of [[0,1],[.12,.8],[.31,.43],[.55,.18],[1,0]])h.addColorStop(t,'rgba(255,255,255,'+a+')');
  g.fillStyle=h;g.fillRect(0,0,96,96);
  result.glow=new T.MeshBasicMaterial({map:textureOf(c),vertexColors:true,transparent:true,opacity:.19,
    toneMapped:false,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  const shopfront=windowMap(true),residence=windowMap(true,true);
  result.setTime=(index=1)=>{
    const night=index===2,day=index===0;
    result.glass.color.set(day?'#ffffff':night?'#7279bb':'#ffffff');
    result.shop.map=night?shopfront:result.glass.map;
    result.room.map=night?residence:result.glass.map;
    result.glow.opacity=day?0:night?.92:.17;
    result.lit.color.set(day?'#ddd7cd':night?'#fff5de':'#ffffff');
  };
  return result;
}
function windowMap(light=false,room=false){
  const c=canvasOf(1024,512),g=c.getContext('2d'),rnd=seeded(11);
  const grad=g.createLinearGradient(0,0,0,512);
  for(const [offset,shade] of [[0,'#1c2633'],[.12,'#364354'],[.42,'#59718a'],[.68,'#b99176'],[.71,'#634337'],[1,'#202632']])grad.addColorStop(offset,shade);
  g.fillStyle=grad;g.fillRect(0,0,1024,512);
  for(let i=0;i<38;i++){
    const x=rnd()*1024,y=260+rnd()*108,w=20+rnd()*60;
    g.fillStyle=['#162131','#30343c','#383039','#2f343b'][i%4];g.fillRect(x,y,w,512-y);
    g.fillStyle='#ffaa6859';for(let j=0;j<5;j++)if(rnd()>.5)g.fillRect(x+5+j*8,y+12,4,8);
  }
  for(let i=0;i<8;i++){
    const x=rnd()*1024,y=64+200*rnd();g.lineWidth=4+rnd()*4;g.strokeStyle='#121822c2';g.beginPath();g.moveTo(x,390);g.quadraticCurveTo(x-15,200,x+10,y);g.stroke();
    for(let j=0;j<25;j++){const a=rnd()*Math.PI*2,r=25+rnd()*60;g.lineWidth=2+rnd()*5;g.beginPath();g.moveTo(x+10,y);g.quadraticCurveTo(x+10+Math.cos(a)*r*.6,y+Math.sin(a)*r*.5-25,x+10+Math.cos(a)*r,y+Math.sin(a)*r*.72+10);g.stroke()}
  }
  g.fillStyle='#0f121744';g.fillRect(0,0,1024,512);
  if(light){
    const glow=g.createLinearGradient(0,0,0,512);
    for(const [p,color] of [[0,'#593633'],[.25,'#ffc386'],[.52,room?'#ffe9b7':'#ffc775'],[1,'#563335']])glow.addColorStop(p,color);
    g.globalAlpha=.91;g.fillStyle=glow;g.fillRect(0,0,1024,512);g.globalAlpha=1;
    if(room){
      for(let x=0;x<1024;x+=18){g.fillStyle='rgba(92,45,36,'+rnd()*.28+')';g.fillRect(x,0,15,512);}
    }else{
      for(let i=0;i<5;i++){
        const x=i*212+87;
        g.fillStyle='#47222b';g.fillRect(x,0,5,85);g.fillRect(x-36,76,77,32);
        g.fillStyle='#fff3cf';g.fillRect(x-39,108,83,9);
      }
      for(let y=330;y<=512;y+=80){
        g.fillStyle='#4b2d26bc';g.fillRect(0,y,1024,9);
        for(let x=0;x<1024;x+=28){
          const h=21+rnd()*40;g.fillStyle=['#a4494b','#5b4438','#424545','#905d33','#896242'][Math.floor(rnd()*5)];
          g.fillRect(x,y-h,20,h);
        }
      }
    }
  }
  for(let i=0;i<512;i+=13){g.fillStyle='#d9dbdc10';g.fillRect(0,i,1024,2)}
  g.fillStyle='#0a0a13a2';g.fillRect(0,0,1024,13);g.fillRect(0,0,7,512);
  grain(g,8);return textureOf(c,true);
}
export function printMaterial(c) {
  const mat=new T.MeshBasicMaterial({map:textureOf(c),toneMapped:false});
  mat.userData.softwareColor='#d6c5a5';return mat;
}
export function welcomeArt(){
  const c=canvasOf(1536,693),g=c.getContext('2d'),rnd=seeded(521);g.save();g.scale(1.5,1.5);
  const grad=g.createLinearGradient(0,0,24,462);
  grad.addColorStop(0,'#7c9fae');grad.addColorStop(.4,'#e1cdc3');grad.addColorStop(.78,'#dfba9a');grad.addColorStop(1,'#b9a589');
  g.fillStyle=grad;g.fillRect(0,0,1024,462);
  g.fillStyle='#bb6054';g.beginPath();g.arc(508,215,119,0,Math.PI*2);g.fill();
  g.fillStyle='#f0bd85';for(let i=0;i<7;i++)g.fillRect(392,144+i*22,232,4+i);
  for(let j=0;j<2;j++){
    g.fillStyle=j?'#394452':'#8c6e6c';g.beginPath();g.moveTo(0,462);
    for(let i=0;i<=32;i++)g.lineTo(i*32,324+j*33+Math.sin(.6*i)*19+rnd()*34);
    g.lineTo(1024,462);g.fill();
  }
  g.lineWidth=8;g.strokeStyle='#343943';g.strokeRect(16,16,992,430);g.strokeStyle='#e3dbc6';g.lineWidth=3;g.strokeRect(23,23,978,416);
  for(const [x,y,dir,sc] of [[65,97,1,.9],[928,83,1,1.27],[981,160,-1,.88],[133,133,-1,.86]]){
    g.save();g.translate(x,y);g.scale(dir*sc,sc);g.strokeStyle='#2e3440';g.fillStyle='#2e3440';
    g.lineWidth=9;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-14,120,23,264);g.stroke();
    for(let i=0;i<22;i++){
      const a=i/22*Math.PI*2,dx=80*Math.cos(a)*(.55+.55*rnd()),dy=55*Math.sin(a)*(.65+.4*rnd());
      g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(dx*.65,dy*.5-35,dx,dy+19);g.quadraticCurveTo(dx*.55,dy*.48-15,0,0);g.fill();
    }g.restore();
  }
  g.textAlign='center';g.textBaseline='middle';g.font='bold italic 78px Georgia, serif';g.fillStyle='#322e36';g.fillText('Welcome to',510,94);
  g.save();g.translate(512,244);g.scale(.86,1.21);g.font='900 178px Arial, sans-serif';g.lineJoin='round';
  g.lineWidth=13;g.strokeStyle='#e8ccaa';g.strokeText('MARYVALE',0,0,1030);
  g.fillStyle='#a4513e';g.fillText('MARYVALE',4,5,1030);g.fillStyle='#202c3d';g.fillText('MARYVALE',0,0,1030);g.restore();
  g.font='900 47px Arial, sans-serif';g.fillStyle='#efe1c3';g.fillText('P H O E N I X   •   A R I Z O N A',512,397);
  g.fillStyle='#563a2899';for(const x of [36,512,988])for(const y of [36,427]){g.beginPath();g.arc(x,y,6,0,7);g.fill();}
  g.restore();dirt(c,165);grain(g,20);g.scale(1.5,1.5);
  for(let i=0;i<1400;i++){const x=rnd()*1024,y=rnd()*462;g.fillStyle=rnd()>.5?'#512f1b3d':'#fff1c65c';g.fillRect(x,y,1+rnd()*3,1+rnd()*2);}
  return c;
}
export function signArt(text,bg,fg,style=0){
  const c=canvasOf(800,160),g=c.getContext('2d');g.save();g.scale(1.25,1.25);g.fillStyle=bg;g.fillRect(0,0,640,128);
  if(style===1){g.strokeStyle=fg;g.lineWidth=3;g.strokeRect(5,5,630,118);}
  if(style===2){g.fillStyle='#fff1cd';g.fillRect(0,7,640,3);g.fillRect(0,118,640,3);}
  g.font=style===2?'bold italic 85px Georgia, serif':'900 76px Arial, sans-serif';g.textBaseline='middle';g.textAlign='center';
  g.fillStyle='#10121b9a';g.fillText(text,323,70,586);g.fillStyle=fg;g.fillText(text,320,66,586);
  g.restore();dirt(c,24);grain(g,12);return c;
}
