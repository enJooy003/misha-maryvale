import * as T from './vendor/three.js';

export function contact(scene,groundHeight) {
  const c=document.createElement('canvas'); c.width=c.height=128;
  const ctx=c.getContext('2d'), g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [x,a] of [[0,.94],[.30,.84],[.58,.44],[.8,.12],[1,0]]) g.addColorStop(x,'rgba(14,7,10,'+a+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  const shade=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false, map:texture, toneMapped:false, polygonOffset:true,polygonOffsetFactor:-2
  }));
  shade.geometry.rotateX(-Math.PI/2);shade.renderOrder=1;scene.add(shade);
  const pawShadows=Array.from({length:4},()=>{
    const s=new T.Mesh(shade.geometry,shade.material.clone());
    s.renderOrder=2;
    scene.add(s);
    return s;
  });
  const point=new T.Vector3();
  return (animal,ground,jump)=>{
    shade.position.set(animal.position.x,ground+.013,animal.position.z);
    const r=1+jump*.28;
    shade.scale.set(.98*r,1,1.56*r);
    shade.material.opacity=.9/(1+jump*2.7);shade.rotation.y=animal.rotation.y;
    for(let i=0;i<4;i++){
      const leg=animal.userData.legs[i],contact=pawShadows[i];
      leg.userData.foot.getWorldPosition(point);
      const pawGround=leg.userData.pawGround??groundHeight(point.x,point.z);
      const lift=Math.max(0,point.y-pawGround-.039);
      contact.material.opacity=.88*Math.exp(-17*lift);
      contact.visible=contact.material.opacity>.02;
      contact.position.set(point.x,pawGround+.016,point.z);
      contact.rotation.y=animal.rotation.y;
      contact.translateZ(-.025);
      contact.scale.set(.23+lift,1,.29+lift);
    }
  };
}


const palettes=[
  {sky:'#b9cbff',ground:'#e6bca2',sun:'#ffe2bf',edge:'#ffd28d',fog:'#b6c1df',haze:.0102,light:1.39,key:6.25,rim:1.24,reflections:.96,dir:[43,33,-55]},
  {sky:'#b3c4f9',ground:'#be8981',sun:'#ffb36b',edge:'#ffac61',fog:'#e0a09c',haze:.0098,light:1.24,key:5.26,rim:1.5,reflections:.8,dir:[-45,24,-47]},
  {sky:'#a9c5ff',ground:'#bc8daa',sun:'#91b8ff',edge:'#ff8750',fog:'#372951',haze:.0118,light:1.13,key:1.52,rim:1.72,reflections:.49,dir:[-30,44,-45]}
];

// Derive daylight and night radiance from the same skyline. Silhouettes remain
// registered while rotating the camera. Cache each preset the first time it's used.
function skyLight(image,index) {
  if(index===1)return image;
  const c=document.createElement('canvas'),w=c.width=image.width,h=c.height=image.height;
  const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
  const rgba=ctx.getImageData(0,0,w,h),a=rgba.data;
  const clamp=T.MathUtils.clamp;
  for(let y=0;y<h;y++){
    const v=y/h,k=clamp(v/.81,0,1);
    for(let i=y*w*4,n=i+w*4;i<n;i+=4){
      const r=a[i],g=a[i+1],b=a[i+2],x=(i/4%w)/w;
      const l=.25*r+.62*g+.13*b;
      const clouds=clamp((l-75-100*k)*1.12,-26,100);
      const sun=clamp(1-Math.hypot((x-.183)*2.65,v-.67)*6.8,0,1);
      const above=1-clamp((v-.64)*38,0,1)*clamp((221-r)*.017,0,1);
      const sky=above*(1-clamp((v-.719)*13,0,1));
      if(index===0){
        const f=k**1.72;
        a[i]=sky*(32+169*f+clouds*.82+sun*75)+(1-sky)*(r*.54+38+g*.19);
        a[i+1]=sky*(82+125*f+clouds*.58+sun*60)+(1-sky)*(g*.78+49);
        a[i+2]=sky*(157+76*k+clouds*.31+sun*50)+(1-sky)*(b*.72+77);
      }else{
        const windows=clamp((r-128)*.016,0,1);
        const t=k**3;
        a[i]=sky*(5+35*t+clouds*.12)+(1-sky)*(r*.16+10+windows*185);
        a[i+1]=sky*(10+27*t+clouds*.09)+(1-sky)*(g*.22+12+windows*(g*.91));
        a[i+2]=sky*(35+55*t+clouds*.19)+(1-sky)*(b*.43+34+windows*b*.62);
      }
    }
  }
  ctx.putImageData(rgba,0,0);
  if(index===2){
    let seed=9100;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<1800;i++){
      const radius=.24+rand()**5*.72;
      ctx.fillStyle='rgba(204,222,255,'+(.25+rand()*.63)+')';
      ctx.beginPath();ctx.arc(w*rand(),.67*h*rand(),radius,0,2*Math.PI);ctx.fill();
    }
  }
  return c;
}

export function skyline(scene,software,overlook=false) {
  const source=new Image(),street=new Image(),summer=new Image(),skies=[];
  let dome,reflections;
  function refresh(){
    if(!source.naturalWidth&&!(scene.userData.timeOfDay===0&&skies[0]))return;
    const time=scene.userData.timeOfDay;
    let image=skies[time];
    if(!image){
      image=skyLight(source,time);
      skies[time]=image;
    }
    scene.userData.horizonImage=image;
    if(software)return;
    if(!dome){
    const panorama=new T.Texture(image);panorama.wrapS=T.MirroredRepeatWrapping;
    panorama.colorSpace=T.SRGBColorSpace;panorama.needsUpdate=true;
    const sky=new T.Mesh(new T.SphereGeometry(195,48,28),new T.ShaderMaterial({
      uniforms:{horizon:{value:panorama}},side:T.BackSide,depthWrite:false,toneMapped:false,
      vertexShader:`
        varying vec3 skyDir;
        void main(){
          skyDir=position;
          vec4 pos=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position=pos.xyww;
        }`,
      fragmentShader:`
        uniform sampler2D horizon;
        varying vec3 skyDir;
        void main(){
          vec3 d=normalize(skyDir);
          float longitude=atan(d.x,-d.z)*0.3183098862;
          vec2 uv=vec2(abs(1.-abs(.5-longitude)),0.147+asin(d.y)*.769);
          ${overlook?`
          float lat=asin(d.y);
          float ground=max(0.,-.255-lat);
          uv.x=abs(.54+atan(d.x,-d.z)*.27);
          uv.y=.254+.565*max(lat,-.255)-.109*(1.-exp(-5.18*ground));
          `:''}
          vec3 color=texture2D(horizon,uv).rgb;
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`
    }));sky.frustumCulled=false;sky.renderOrder=-100;sky.userData.webglOnly=true;scene.add(sky);dome=panorama;
    }else{dome.image=image;dome.needsUpdate=true}

    // Low-cost image-based fill. Use the same distant sunset for reflections in glass, gold and paint.
    const c=document.createElement('canvas');c.width=1024;c.height=512;
    const ctx=c.getContext('2d');ctx.scale(2,2);ctx.fillStyle=['#7cbeff','#586499','#161b39'][time];ctx.fillRect(0,0,512,256);
    ctx.drawImage(image,128,49,256,98);
    ctx.save();ctx.translate(128,0);ctx.scale(-1,1);
    ctx.drawImage(image,0,49,256,98);ctx.drawImage(image,-512,49,256,98);ctx.restore();
    const ground=ctx.createLinearGradient(0,130,0,196);
    ground.addColorStop(0,'rgba(99,58,50,0)');ground.addColorStop(1,'#392b33');ctx.fillStyle=ground;ctx.fillRect(0,130,512,126);
    if(street.naturalWidth){
      // A matched city panorama fills the reflection belt. Fade the poles
      // towards the sky colour where the cylindrical projection ends.
      ctx.drawImage(street,0,24,512,164);
      const veil=ctx.createLinearGradient(0,24,0,188);
      const blue=['104,158,222','80,90,132','18,30,69'][time];
      veil.addColorStop(0,'rgb('+blue+')');
      veil.addColorStop(.38,'rgba('+blue+','+[.25,.04,.68][time]+')');
      veil.addColorStop(.68,'rgba(24,18,24,'+[.05,.14,.56][time]+')');
      veil.addColorStop(1,'#392b33');ctx.fillStyle=veil;ctx.fillRect(0,24,512,164);
    }
    const env=new T.CanvasTexture(c);env.mapping=T.EquirectangularReflectionMapping;
    env.colorSpace=T.SRGBColorSpace;scene.environment=env;
    if(reflections)reflections.dispose();reflections=env;
  }
  if(!software&&!overlook){
    street.onload=refresh;
    street.src=new URL('./art/env.webp',import.meta.url).href;
  }
  summer.onload=()=>{
    // Fit the daylight towers to the same angular height and skyline as dusk.
    // The top strip is stretched up to the zenith, never across the buildings.
    const c=document.createElement('canvas'),w=c.width=2048,h=c.height=854;
    const g=c.getContext('2d');
    const top=.298*h,span=.646*h;
    // Keep scale and colours continuous on both sides of the mirrored band.
    g.drawImage(summer,0,0,summer.width,3,0,0,w,top+1);
    const panel=(x,width)=>{
      g.drawImage(summer,x,top,width,span);
      g.drawImage(summer,0,summer.height-1,summer.width,1,x,top+span-1,width,h);
    };
    panel(w*.09,w*.78);
    g.save();g.scale(-1,1);panel(-w*.09,w*.78);panel(-w*1.65,w*.78);g.restore();
    const haze=g.createLinearGradient(0,.41*h,0,.92*h);
    haze.addColorStop(0,'rgba(190,205,225,.09)');
    haze.addColorStop(.42,'rgba(186,197,225,.18)');
    haze.addColorStop(1,'rgba(180,173,196,.56)');
    g.fillStyle=haze;g.fillRect(0,0,w,h);
    skies[0]=c;
    if(scene.userData.timeOfDay===0)refresh();
  };
  if(!overlook)summer.src=new URL('./art/daylight.webp',import.meta.url).href;
  source.onload=refresh;
  source.src=new URL('./art/horizon.webp',import.meta.url).href;
  return refresh;
}

export function lightCity(scene,world,renderer,hero) {
  const {sun,buddy}=world, ambient=scene.children.find(c=>c.isHemisphereLight);
  scene.background=new T.Color('#fda886');
  scene.fog=new T.FogExp2('#e6a599',.0108);
  if(ambient){ambient.color.set('#cfdbff');ambient.groundColor.set('#c49a91');ambient.intensity=1.48}
  sun.color.set('#ffc082');sun.intensity=4.4;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-17,right:17,top:17,bottom:-17,near:1,far:130});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00015;sun.shadow.normalBias=.012;
  scene.add(sun.target);
  const edge=new T.DirectionalLight('#ffbb78',1.25);
  edge.position.set(-5.4,1.6,-7.2);scene.add(edge);
  const shade=contact(scene,world.groundHeight),friend=contact(scene,world.groundHeight);
  const refresh=skyline(scene,renderer.software);
  // A soft bounce on the coat keeps the ear tufts and paws readable in shadow.
  const coatLight=new T.PointLight('#ffdfaa',1.8,2.4,1.9);
  scene.add(coatLight);
  const offset=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),focus=new T.Vector3();
  const texel=2*sun.shadow.camera.right/sun.shadow.mapSize.x;
  let preset;
  function change(index,high=true){
    preset=palettes[index];
    offset.fromArray(preset.dir);scene.userData.sunVector=offset;
    right.crossVectors(sun.up,offset).normalize();
    up.crossVectors(offset,right).normalize();
    coatLight.intensity=[1.26,1.15,2.1][index];
    coatLight.color.set(['#ffdfb1','#ffd7a1','#c4ceff'][index]);
    if(ambient){ambient.color.set(preset.sky);ambient.groundColor.set(preset.ground);ambient.intensity=preset.light}
    sun.color.set(preset.sun);sun.intensity=preset.key;edge.color.set(preset.edge);edge.intensity=preset.rim;
    scene.fog.color.set(preset.fog);scene.fog.density=preset.haze;
    scene.background.set(preset.fog);scene.environmentIntensity=preset.reflections*(high?1:.5);
    if(scene.userData.timeOfDay!==index){
      scene.userData.timeOfDay=index;world.setTime?.(index);refresh();
    }
    moveSun(hero.position);
  }
  function moveSun(p) {
    // Quantize in shadow-map space to keep silhouettes from crawling as Misha walks.
    focus.set(p.x,0,p.z);
    const x=focus.dot(right),y=focus.dot(up);
    focus.addScaledVector(right,Math.round(x/texel)*texel-x);
    focus.addScaledVector(up,Math.round(y/texel)*texel-y);
    sun.position.copy(focus).add(offset);sun.target.position.copy(focus);
  }
  function update(jump){
    const p=hero.position,b=buddy.position;
    // Keep the solar shadow frustum close enough to resolve paws, wheels and palm fronds.
    moveSun(p);
    coatLight.position.set(p.x-.64,p.y+1.13,p.z+(scene.userData.portrait?-.9:.82));
    shade(hero,world.groundHeight(p.x,p.z),jump);
    friend(buddy,world.groundHeight(b.x,b.z),0);
  }
  return {change,update};
}

export function followCamera(camera,world,hero){
  const aim=new T.Vector3(),eye=new T.Vector3(),ray=new T.Vector3();
  let smoothY=0,lastDistance=4,zoom=0;
  // A camera boom collides with real traffic as well as parked vehicles.
  // Limit the boom at the slab entry, not simply at the object's centre.
  function clearance(list,limit){
    const dx=ray.x||1e-10,dz=ray.z||1e-10,dy=ray.y||1e-10;
    for(const box of list){
      const x=box.x-aim.x,z=box.z-aim.z;
      const w=box.w*.5+.145,d=box.d*.5+.145;
      if(Math.abs(x)>w+limit||Math.abs(z)>d+limit)continue;
      let start,end;
      if(box.r){
        const a=dx*dx+dz*dz, b=(x*dx+z*dz),h=b*b-a*(x*x+z*z-(box.r+.145)**2);
        if(h<=0)continue;
        const root=Math.sqrt(h);
        start=(b-root)/a;end=(b+root)/a;
      }else{
        const x1=(x-w)/dx,x2=(x+w)/dx,z1=(z-d)/dz,z2=(z+d)/dz;
        start=Math.max(Math.min(x1,x2),Math.min(z1,z2));
        end=Math.min(Math.max(x1,x2),Math.max(z1,z2));
      }
      if(start>limit||end<0||start>end)continue;
      const y1=((box.minY??0)-aim.y-.1)/dy,y2=((box.maxY??30)-aim.y+.13)/dy;
      start=Math.max(start,Math.min(y1,y2));
      end=Math.min(end,Math.max(y1,y2));
      if(start>0&&start<=end&&start<limit)limit=start;
    }
    return limit;
  }
  return (dt,yaw,tilt,jump,running,instant=false,photo=false)=>{
    const p=hero.position,base=world.groundHeight(p.x,p.z);
    const portrait=camera.aspect<.94;
    const ease=instant?1:1-Math.exp(-dt*10);
    smoothY+=(base-smoothY)*ease;
    const pull=running?.38:0;
    zoom+=(pull-zoom)*(instant?1:1-Math.exp(-dt*4));
    if(Math.abs(pull-zoom)<.001)zoom=pull;
    if(Math.abs(base-smoothY)<.0005)smoothY=base;
    const dist=photo?(portrait?Math.max(2.04,1.04/camera.aspect):2.11):(portrait?3.76:3.52)+zoom;
    const lift=photo?.506+jump:(portrait?1.26:1.142)+.65*jump;
    const v=Math.sin(tilt),h=Math.cos(tilt);
    aim.set(p.x,smoothY+lift,p.z);
    ray.set(Math.sin(yaw)*h,v,Math.cos(yaw)*h);
    const allowed=clearance(world.carBodies||[],clearance(world.boxes,dist));
    lastDistance=Math.min(allowed,lastDistance+(allowed-lastDistance)*ease);
    if(Math.abs(lastDistance-allowed)<.001)lastDistance=allowed;
    const squeeze=1-lastDistance/dist;
    aim.y-=squeeze*.64;
    eye.copy(aim).addScaledVector(ray,lastDistance);
    eye.y+=squeeze*1.83;
    eye.y=Math.max(eye.y,world.groundHeight(eye.x,eye.z)+.31);
    camera.position.copy(eye);camera.userData.subjectDistance=eye.distanceTo(aim);
    camera.lookAt(aim);camera.updateMatrixWorld();
  };
}

const vector=new T.Vector3();
export function showDirection(el,point,camera,hero,yaw){
  el.hidden=!point;
  if(!point)return;
  const x=point.x-hero.position.x,z=point.z-hero.position.z;
  const depth=-(x*Math.sin(yaw)+z*Math.cos(yaw)),right=x*Math.cos(yaw)-z*Math.sin(yaw);
  const dist=Math.hypot(x,z);
  vector.set(point.x,1.2+Math.min(dist*.035,1),point.z).project(camera);
  const edge=depth<-.4||Math.abs(vector.x)>.84||vector.z>1;
  const sx=edge?(right>0?93:7):50+vector.x*50;
  const sy=edge?52:Math.min(55,Math.max(28,50-vector.y*50-3));
  el.style.left='clamp(35px,'+sx+'%,calc(100% - 35px))';
  el.style.top=sy+'%';
  el.dataset.side=edge?(right>0?'right':'left'):'ahead';
  const distance=Math.round(dist)+' м';
  if(el.lastElementChild.textContent!==distance)el.lastElementChild.textContent=distance;
}
