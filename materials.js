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
    // Break the reflected repeat with scattered inclusions of rose granite,
    // pale quartz and charcoal. The scale matches a 3.35 metre asphalt tile.
    g.fillStyle='#67494018';g.fillRect(0,0,512,512);
    for(let i=0;i<3200;i++){
      const x=rnd()*512,y=rnd()*512,r=.26+rnd()**3*1.17;
      g.fillStyle=['#251c227e','#ddbe9356','#7e5d4b68','#918a8a70','#231f2790'][i%5];
      g.beginPath();g.ellipse(x,y,r,r*(.42+.5*rnd()),rnd()*6.28,0,6.29);g.fill();
    }
    g.lineJoin='round';g.lineCap='round';
    for(let i=0;i<8;i++) {
      let x=rnd()*512,y=rnd()*512;
      const direction=rnd()*6.28,dist=2+rnd()*3;g.beginPath();g.moveTo(x,y);
      const n=8+rnd()*34;
      for(let j=0;j<n;j++){x+=Math.cos(direction)*dist+(rnd()-.5)*8;y+=Math.sin(direction)*dist+(rnd()-.5)*8;g.lineTo(x,y)}
      g.lineWidth=1.2;g.strokeStyle='rgba(227,220,198,.095)';g.stroke();g.translate(-.25,-.25);
      g.lineWidth=.79;g.strokeStyle='rgba(15,13,16,.68)';g.stroke();g.translate(.25,.25);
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
  g.fillStyle='rgba(0,0,0,.65)';
  for(let i=0;i<4200;i++){
    const r=.31+rnd()**5*1.76;
    g.beginPath();g.ellipse(rnd()*384,rnd()*384,r,r*(rnd()*1.8+.28),rnd()*6.28,0,6.29);g.fill();
  }
  g.strokeStyle='rgba(0,0,0,.84)';g.lineJoin='round';g.lineCap='round';
  for(let i=0;i<36;i++){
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
// Uneven bitumen repairs and tar-filled gaps are at a different scale from
// the aggregate. Place sparingly with varying dimensions and rotation.
function roadWear(){
  const c=canvasOf(768),g=c.getContext('2d'),rand=seeded(71);
  g.lineJoin='round';g.lineCap='round';
  function crack(x,y,angle,n,strength){
    const points=[[x,y]];
    for(let i=0;i<n;i++){
      x+=Math.cos(angle)*8+rand()*12-6;
      y+=Math.sin(angle)*8+rand()*12-6;
      if(x<8||x>759||y<8||y>759)break;
      points.push([x,y]);angle+=rand()*.36-.18;
      if(strength>1&&rand()<.11)crack(x,y,angle+(rand()<.5?1:-1)*1.12,8+rand()*15,.72);
    }
    for(const [w,color,offset] of [[7.5,'#301d212a',0],[3.75,'#fbd69955',1.9],[2.33,'#171219c4',0]]){
      g.lineWidth=w*strength;g.strokeStyle=color;g.beginPath();
      points.forEach(([px,py],i)=>i?g.lineTo(px,py+offset):g.moveTo(px,py+offset));g.stroke();
    }
  }
  crack(23,351,.12,115,1.35);crack(402,381,-1.62,64,1.12);crack(372,369,1.06,78,.82);
  for(let i=0;i<78;i++){
    const x=rand()*615+81,y=rand()*615+81,r=rand()**2*53+12;
    const f=g.createRadialGradient(x,y,0,x,y,r);f.addColorStop(0,'rgba(40,28,30,'+(rand()*.23+.04)+')');f.addColorStop(1,'#291f1d00');
    g.fillStyle=f;g.fillRect(x-r,y-r,2*r,2*r);
  }
  return textureOf(c);
}
function wallShade(){
  const c=canvasOf(128),ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,0,128);
  for(const [p,a] of [[0,0],[.32,.08],[.68,.23],[.88,.5],[1,.93]])g.addColorStop(p,'rgba(24,16,24,'+a+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  return textureOf(c);
}
export function cityMaterials(software=false) {
  const surfaces={},result={},colors={road:'#424248',sidewalk:'#bfb2a3',wall:'#e0d1bc',brick:'#a5654f',earth:'#a48764'};
  for(const kind of Object.keys(colors)){
    const tex=textureOf(tile(kind),true);
    const m=new T.MeshStandardMaterial({map:tex,vertexColors:true,roughness:kind==='road'?.76:.96});
    if(!software&&(kind==='road'||kind==='brick'||kind==='sidewalk')){
      m.bumpMap=tex;
      // Three's screen-space bump uses differences of *linear* luminance.
      // Dark aggregate requires a stronger response than pale concrete.
      m.bumpScale=kind==='road'?1.16:kind==='brick'?.38:.66;
      if(kind==='road'){
        m.customProgramCacheKey=()=> 'asphalt-grit';
        m.onBeforeCompile=shader=>{
          // A second larger, oblique frequency masks repetition and drives
          // variations in the specular response of sun-polished stone.
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float aggregate=sampledDiffuseColor.r;
            vec3 binder=texture2D(map,mat2(.194,.134,-.134,.194)*vMapUv+vec2(.36,.55)).rgb;
            diffuseColor.rgb*=clamp(.71+binder*4.05,.74,1.42);
          `).replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            roughnessFactor=clamp(.932-1.56*aggregate-binder.r*.5,.53,.94);
          `);
        };
      }
    }
    m.userData.softwareColor=colors[kind];result[kind]=m;surfaces[kind]=tex;
  }
  // The atlas is optional. Leave the local procedural texture on a load failure.
  new T.TextureLoader().load(new URL('./art/surfaces.webp',import.meta.url).href,atlas=>{
    for(const kind of ['road','sidewalk','wall','brick']){const c=tile(kind,atlas.image,software);surfaces[kind].image=c;surfaces[kind].needsUpdate=true;}
    atlas.dispose();
  },undefined,()=>{});
  result.stems=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  result.solid=new T.MeshStandardMaterial({roughness:.83,vertexColors:true});
  result.paint=new T.MeshStandardMaterial({roughness:.94,map:roadPaint(software),vertexColors:true,
    transparent:!software,depthWrite:software,opacity:software?1:.83});
  result.wear=new T.MeshBasicMaterial({map:wheelTrack(),transparent:true,opacity:.70,depthWrite:false,vertexColors:true});
  result.repair=new T.MeshBasicMaterial({map:roadWear(),transparent:true,opacity:.86,depthWrite:false,vertexColors:true});
  result.recess=new T.MeshBasicMaterial({map:wallShade(),transparent:true,opacity:.79,depthWrite:false,vertexColors:true});
  result.metal=new T.MeshStandardMaterial({roughness:.42,metalness:.18,vertexColors:true});
  result.lit=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const shadow=canvasOf(128),ctx=shadow.getContext('2d'),fill=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [offset,alpha] of [[0,.82],[.52,.62],[.74,.34],[1,0]])fill.addColorStop(offset,'rgba(22,12,17,'+alpha+')');
  ctx.fillStyle=fill;ctx.fillRect(0,0,128,128);
  result.shade=new T.MeshBasicMaterial({map:textureOf(shadow),transparent:true,opacity:.83,depthWrite:false,vertexColors:true,toneMapped:false});
  const c=canvasOf(96),g=c.getContext('2d'),h=g.createRadialGradient(48,48,0,48,48,48);
  for(const [t,a] of [[0,1],[.12,.8],[.31,.43],[.55,.18],[1,0]])h.addColorStop(t,'rgba(255,255,255,'+a+')');
  g.fillStyle=h;g.fillRect(0,0,96,96);
  result.glow=new T.MeshBasicMaterial({map:textureOf(c),vertexColors:true,transparent:true,opacity:.19,
    toneMapped:false,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  result.signal=result.glow.clone();

  // The same photo sheet supplies individual wall bays, metal window frames,
  // fabric awnings and inset balcony fronts. A separate polished glass layer
  // picks up the moving view of the street from the scene's reflection probe.
  const cladding=windowMap();
  result.facade=new T.MeshStandardMaterial({map:cladding,emissiveMap:cladding,emissive:'#ffbc7a',
    emissiveIntensity:.07,vertexColors:true,roughness:.89});
  result.pane=new T.MeshStandardMaterial({metalness:.8,roughness:.135,envMapIntensity:1.04,
    transparent:true,opacity:.32,depthWrite:false,vertexColors:true});
  if(!software){
    // Use a small strip of the same neighbourhood panorama as the cars.
    // The reflection depends on the viewer's angle so shop windows move
    // independently of the clothing, lamps and plants visible inside.
    const street={value:null};
    const loader=new T.TextureLoader();
    loader.load(new URL('./art/env.webp',import.meta.url).href,tex=>{
      const c=canvasOf(1024,342),g=c.getContext('2d');
      g.drawImage(tex.image,0,0,c.width,c.height);
      street.value=textureOf(c,true);tex.dispose();
    },undefined,()=>{});
    result.pane.customProgramCacheKey=()=> 'shop-glass';
    result.pane.onBeforeCompile=shader=>{
      shader.uniforms.streetReflection=street;
      shader.fragmentShader='uniform sampler2D streetReflection;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`
        vec3 viewDir=normalize(vViewPosition);
        vec3 reflectedDir=inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
        vec2 panoUV=vec2(0.5+atan(reflectedDir.x,-reflectedDir.z)*.159155,
          clamp(.394+reflectedDir.y*.76,.012,.98));
        vec3 paneSky=texture2D(streetReflection,panoUV).rgb;
        float grazing=1.-clamp(dot(viewDir,normal),0.,1.);
        outgoingLight=outgoingLight*.38+paneSky*(.54+.42*grazing);
        diffuseColor.a*=.77+.52*grazing;
        #include <opaque_fragment>`);
    };
  }
  const afterDark=canvasOf(1);
  let time=0;
  new T.TextureLoader().load(new URL('./art/fronts.webp',import.meta.url).href,atlas=>{
    cladding.image=atlas.image;cladding.needsUpdate=true;
    // At night only the shop interiors should emit light. Keep the opaque
    // masonry dark and give the upper-floor apartments different intensities.
    const c=afterDark;c.width=c.height=768;
    const g=c.getContext('2d');g.scale(c.width/1254,c.height/1254);
    g.fillStyle='#000';g.fillRect(0,0,1254,1254);
    for(const [x,y,w,h,alpha] of [
      [49,386,539,161,1],[272,542,95,67,.37],[692,320,508,205,.95],[905,522,90,66,.57],
      [47,1025,541,153,.91],[266,1175,99,66,.34],[690,978,525,198,.88],[902,1174,93,64,.55],
      [82,106,108,148,.42],[450,106,110,148,.68],[78,762,103,114,.39],[265,762,100,114,.58],
      [698,706,121,176,.38],[881,716,141,175,.45],[1077,705,121,179,.27]
    ]){
      g.globalAlpha=alpha;
      g.drawImage(atlas.image,x,y,w,h,x,y,w,h);
    }
    result.facade.emissiveMap=textureOf(c);
    result.facade.emissiveIntensity=[.09,.33,.99][time];
    atlas.dispose();
  },undefined,()=>{});
  result.setTime=(index=1)=>{
    time=index;
    const night=index===2,day=index===0;
    result.glow.opacity=day?0:night?.92:.17;
    result.signal.opacity=day?.42:night?.95:.64;
    result.pane.opacity=day?.35:night?.13:.26;
    result.facade.emissiveIntensity=afterDark.width>1?[.09,.33,.99][time]:.07;
    if(result.billboard)result.billboard.color.set(day?'#f2f1ff':night?'#bfafaa':'#f9d1c1');
    result.lit.color.set(day?'#ddd7cd':night?'#fff5de':'#ffffff');
  };
  return result;
}
function windowMap(){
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
  for(let i=0;i<512;i+=13){g.fillStyle='#d9dbdc10';g.fillRect(0,i,1024,2)}
  g.fillStyle='#0a0a13a2';g.fillRect(0,0,1024,13);g.fillRect(0,0,7,512);
  grain(g,8);return textureOf(c,true);
}
export function printMaterial(c) {
  const mat=new T.MeshBasicMaterial({map:textureOf(c),toneMapped:false});
  mat.userData.softwareColor='#d6c5a5';return mat;
}
export function welcomeArt(){
  const c=canvasOf(1536,756),g=c.getContext('2d'),rnd=seeded(521);
  g.save();g.scale(1.5,1.5);
  // Sun-faded screen print on an old, seamed metal panel.
  const sky=g.createLinearGradient(0,0,990,130);
  for(const [u,col] of [[0,'#a69591'],[.31,'#d7c3bb'],[.57,'#cbc1b8'],[.8,'#909db0'],[1,'#476b88']])sky.addColorStop(u,col);
  g.fillStyle=sky;g.fillRect(0,0,1024,504);
  function paint(col,points){
    g.fillStyle=col;g.beginPath();g.moveTo(...points[0]);for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1],[x1,y1]=points[i],n=1+Math.hypot(x1-x0,y1-y0)/6;
      for(let j=1;j<=n;j++)g.lineTo(x0+(x1-x0)*j/n+rnd()*6-3,y0+(y1-y0)*j/n+rnd()*11-5);
    }
    g.closePath();g.fill();
  }
  paint('#4b7899b8',[[657,-7],[1028,0],[1028,510],[66,510],[214,464],[515,438],[588,273],[843,124]]);
  paint('#436a9194',[[1024,352],[936,416],[734,419],[616,462],[282,470],[126,512],[1024,512]]);
  paint('#c495933f',[[0,38],[463,80],[551,-3],[697,0],[725,100],[565,265],[129,287],[0,194]]);
  paint('#aa374c94',[[71,183],[237,126],[448,168],[606,148],[703,34],[761,73],[591,226],[307,312],[174,271]]);
  paint('#b43e525c',[[109,169],[225,144],[499,227],[275,284],[108,242]]);
  paint('#e6d1c575',[[642,0],[731,83],[875,113],[777,135],[650,192],[717,89]]);
  paint('#cbbbad70',[[118,410],[362,329],[643,363],[851,315],[764,389],[866,394],[667,447],[143,425]]);
  const gloss=g.createLinearGradient(0,0,16,504);
  for(const [n,col] of [[0,'#26324e36'],[.15,'#e0e0fc18'],[.6,'#424d770f'],[.94,'#26365934'],[1,'#161f335e']])gloss.addColorStop(n,col);
  g.fillStyle=gloss;g.fillRect(0,0,1024,504);
  // Hand-lettered greeting, deliberately independent of installed fonts.
  g.save();g.translate(282,48);g.scale(1.08,1.05);g.transform(1,0,-.16,1,7,0);
  g.strokeStyle='#1f2130';g.lineJoin=g.lineCap='round';g.lineWidth=9;
  g.beginPath();
  g.moveTo(6,23);g.quadraticCurveTo(10,9,23,4);g.lineTo(15,76);g.lineTo(49,6);g.lineTo(44,76);
  g.bezierCurveTo(55,39,73,-11,78,3);g.quadraticCurveTo(84,11,66,21);
  const e=x=>{
    g.moveTo(x,60);g.bezierCurveTo(x+37,55,x+31,24,x+12,39);
    g.bezierCurveTo(x,47,x-9,94,x+26,68);
  };
  e(74);
  g.moveTo(105,71);g.bezierCurveTo(122,55,142,-6,127,4);g.bezierCurveTo(116,12,95,96,123,73);
  g.moveTo(162,44);g.bezierCurveTo(159,23,133,44,133,66);g.quadraticCurveTo(133,87,159,67);
  const o=x=>{
    g.moveTo(x+23,37);g.bezierCurveTo(x+4,28,x-11,82,x+9,77);g.bezierCurveTo(x+21,77,x+35,39,x+20,38);g.quadraticCurveTo(x+22,50,x+32,45);
  };
  o(166);g.moveTo(205,37);g.lineTo(199,76);
  for(const x of [199,222])g.bezierCurveTo(x+22,18,x+31,24,x+23,76);
  g.quadraticCurveTo(245,79,253,73);e(259);
  g.moveTo(361,10);g.quadraticCurveTo(322,94,355,72);g.moveTo(336,34);g.lineTo(365,31);o(366);
  g.stroke();g.restore();
  function caption(text,width,top,height,ink,line=0){
    g.save();g.translate(512,top+height);g.font='900 200px Arial, sans-serif';g.textAlign='center';g.textBaseline='alphabetic';
    const m=g.measureText(text);
    g.scale(width/(m?.width||1080),height/(m?.actualBoundingBoxAscent||142));
    g.fillStyle='rgba(115,38,32,.37)';g.fillText(text,2,2);
    g.fillStyle=g.strokeStyle=ink;g.lineWidth=line;g.lineJoin='round';
    if(line)g.strokeText(text,0,0);
    g.fillText(text,0,0);g.restore();
  }
  caption('MARYVALE',861,175,168,'#111923',8);
  caption('PHOENIX, ARIZONA',626,383,56,'#222634',4);
  // Old rivets, runoff, torn spots and light-coloured scuffs cross the ink.
  for(const x of [3,256,512,768,1021]){
    g.fillStyle='#19273723';g.fillRect(x-1,0,2,504);g.fillStyle='#fff4c923';g.fillRect(x+1,0,1.2,504);
    for(const y of [8,496]){
      g.fillStyle='#242732';g.beginPath();g.arc(x,y,4.7,0,6.29);g.fill();
      g.fillStyle='#ab9778';g.fillRect(x-2,y-2,3.8,2);
    }
  }
  for(let i=0;i<115;i++){
    const x=rnd()*1024,y=rnd()>.21?0:504,r=.75+rnd()**4*13;
    g.fillStyle=rnd()>.46?'#39252bd4':'#37232092';
    g.beginPath();g.ellipse(x,y,r*1.6,r,0,0,6.29);g.fill();
    if(y===0){g.fillStyle='#4b2e3380';g.fillRect(x,0,r*.3,4+rnd()**4*76);}
  }
  g.restore();dirt(c,142,837);grain(g,24);g.scale(1.5,1.5);
  for(let i=0;i<3300;i++){
    const x=rnd()*1024,y=rnd()*504;g.fillStyle=rnd()>.48?'#3b242448':'#f8e9be68';
    g.fillRect(x,y,.5+rnd()**2*4,.5+rnd()**3*5);
  }
  return c;
}
function shopArt(text,bg,fg){
  const c=canvasOf(850,166),g=c.getContext('2d'),rnd=seeded(text.charCodeAt(0)*35+text.length);
  const number=text.split('').reduce((n,c)=>n+c.charCodeAt(0),0);
  const classic=['MERCADO','PANADERIA','LA FONDA','CANTINA','TACOS','CASA DEL SOL'].includes(text);
  const motel=text.includes('MOTEL')||text.includes('HOTEL');
  const italic=['SUNDOWN','ROADHOUSE','COFFEE','SERVICE','SUNSET AUTO','LAUNDRY'].includes(text);
  const border=(inset,w,col)=>{
    g.strokeStyle=col;g.lineWidth=w;g.strokeRect(inset,inset,c.width-inset*2,c.height-inset*2);
  };
  if(motel){bg='#862a2c';fg='#ffe6bc';}
  if(text==='BARBER'){bg='#1b2832';fg='#f5ecd0';}
  g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
  const patina=g.createLinearGradient(36,0,9,166);
  for(const [t,col] of [[0,'#00000085'],[.11,'#edd7b31a'],[.62,'#422a1b10'],[.9,'#23151245'],[1,'#130d0a6e']])patina.addColorStop(t,col);
  g.fillStyle=patina;g.fillRect(0,0,850,166);
  if(classic){
    border(12,2,fg);border(19,1,fg);
    for(const x of [65,785]){
      g.save();g.translate(x,83);g.fillStyle=fg;
      for(let j=0;j<12;j++){g.rotate(Math.PI/6);g.fillRect(-1.6,15,3.2,j%2?7:13);}
      g.beginPath();g.arc(0,0,11,0,Math.PI*2);g.fill();g.restore();
    }
  }else if(motel||italic){
    g.fillStyle=fg;
    for(const y of [10,147]){
      if(motel)for(let x=14;x<850;x+=23){g.beginPath();g.arc(x,y+3,4,0,6.29);g.fill();}
      else {g.fillRect(16,y,818,4);g.fillRect(16,y+7,818,1);}
    }
  }else{
    border(10,4,fg);
    for(const x of [24,779]){
      for(let j=0;j<3;j++){
        g.fillStyle=text==='BARBER'?['#c64c37','#f7ecd4','#41648d'][j]:fg;
        g.fillRect(x,50+j*22,47,9);
      }
    }
  }
  g.font=(classic?'bold 96px Georgia, serif':italic?'italic 900 106px Arial, sans-serif':'900 99px Arial, sans-serif');
  g.textAlign='center';g.textBaseline='middle';
  const w=classic?627:italic||motel?732:650;
  g.fillStyle='#160f11c4';g.fillText(text,428,92,w);
  g.fillStyle=fg;g.fillText(text,425,88,w);
  for(const x of [8,842])for(const y of [9,157]){
    g.fillStyle='#322926';g.beginPath();g.arc(x,y,3.2,0,Math.PI*2);g.fill();
    g.fillStyle='#ded9b395';g.fillRect(x-1,y-2,3,1.9);
  }
  for(let i=0;i<100+number%45;i++){
    g.fillStyle='#180b0835';g.fillRect(rnd()*850,rnd()*166,.4+rnd()*3,rnd()*6);
  }
  dirt(c,63,number);grain(g,19);return c;
}
export function signArt(text,bg,fg,style=0){
  if(style==='store')return shopArt(text,bg,fg);
  const c=canvasOf(800,160),g=c.getContext('2d');g.save();g.scale(1.25,1.25);g.fillStyle=bg;g.fillRect(0,0,640,128);
  if(style===1){g.strokeStyle=fg;g.lineWidth=3;g.strokeRect(5,5,630,118);}
  if(style===2){g.fillStyle='#fff1cd';g.fillRect(0,7,640,3);g.fillRect(0,118,640,3);}
  g.font=style===2?'bold italic 85px Georgia, serif':'900 76px Arial, sans-serif';g.textBaseline='middle';g.textAlign='center';
  g.fillStyle='#10121b9a';g.fillText(text,323,70,586);g.fillStyle=fg;g.fillText(text,320,66,586);
  g.restore();dirt(c,24);grain(g,12);return c;
}
