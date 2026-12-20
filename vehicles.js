import * as T from './vendor/three.js';

// A longitudinal coachwork loft. Every colour of a body style shares the same
// indexed buffers. Only a moving car gets independently rotating axles.
const garage = new Map(), paints = new Map();
const dark = '#090c11', chrome = '#a4b1b8', rubber = '#151619';
// Keep sharp street reflections separate from the prefiltered sky lighting.
// The world-space reflection vector follows the viewer and the car's rotation.
const cabin={value:null},streetMap={value:null},streetGain={value:new T.Vector3()};
// An interior depth slice behind the laminated glass adds parallax for the
// front seats, mirror, dashboard and wheel. Shared by the entire fleet.
function cabinTexture(){
  const c=document.createElement('canvas');c.width=512;c.height=192;
  const ctx=c.getContext('2d');
  function shape(ink,...points){
    ctx.fillStyle=ink;ctx.beginPath();
    for(let i=0;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
    ctx.closePath();ctx.fill();
  }
  function grad(y,e,a,b){
    const g=ctx.createLinearGradient(0,y,0,e);
    g.addColorStop(0,a);g.addColorStop(1,b);return g;
  }
  function oval(x,y,r,h,ink){
    ctx.fillStyle=ink;ctx.beginPath();ctx.ellipse(x,y,r,h,0,0,Math.PI*2);ctx.fill();
  }
  // Opposite glass, roof liner and quarter pillars.
  ctx.fillStyle=grad(5,150,'#393c44','#17191d');ctx.fillRect(0,0,512,192);
  shape(grad(48,142,'#607689','#363645'),37,156,89,51,423,51,475,156);
  shape('#252937',6,157,6,69,55,47,81,51,25,156);
  shape('#252937',506,157,506,69,457,47,431,51,487,156);
  for(const x of [193,319]) oval(x,135,27,22,'#171722');
  shape('#21232c',0,72,125,32,388,32,512,72,512,0,0,0);
  for(const x of [142,370]){
    ctx.fillStyle='#575555';ctx.fillRect(x-21,100,4,36);ctx.fillRect(x+17,100,4,36);
    oval(x,169,72,48,grad(121,172,'#5e554d','#121217'));
    oval(x,172,70,48,grad(124,155,'#353131','#100e10'));
    const shade=grad(64,112,'#564e46','#131116');
    oval(x,85,40,26,'#696259');oval(x,87,40,26,shade);
    ctx.fillStyle=shade;ctx.fillRect(x-40,83,80,24);oval(x,105,40,12,shade);
    oval(x,106,38,10,'#191619');
    shape('#111018',x-66,37,x-56,24,x+61,24,x+60,45,x-61,45);
  }
  ctx.strokeStyle='#151419';ctx.lineWidth=9;
  ctx.beginPath();ctx.arc(150,166,45,0,Math.PI*2);ctx.stroke();
  shape(grad(151,192,'#383535','#070810'),0,160,91,157,256,163,421,157,512,160,512,192,0,192);
  ctx.fillStyle='#14131a';ctx.fillRect(250,0,10,52);ctx.fillRect(221,45,70,17);
  oval(256,59,35,6,'#14131a');ctx.fillStyle='#5e5651';ctx.fillRect(225,61,62,1);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  return texture;
}
function clearcoat(material,glass=false){
  material.customProgramCacheKey=()=>glass?'tinted-window':'enamel';
  material.onBeforeCompile=shader=>{
    if(glass){
      shader.uniforms.cabin=cabin;
      const io='varying vec3 pane; varying vec3 glance;\n';
      shader.vertexShader=io+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        pane=vec3(uv, uv.x<0.?0.:(position.z<0.?(uv.y>1.5?2.:1.):-1.));
        if(pane.z>1.5)pane.y-=2.;
        glance=(vec4(cameraPosition-(modelMatrix*vec4(position,1.)).xyz,0.)*modelMatrix).xyz;
      `);
      shader.fragmentShader=io+'uniform sampler2D cabin;\n'+shader.fragmentShader;
    }
    shader.uniforms.streetMap=streetMap;
    shader.uniforms.streetGain=streetGain;
    shader.fragmentShader='uniform sampler2D streetMap; uniform vec3 streetGain;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      vec3 V=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      vec2 streetUV=vec2(0.5+atan(R.x,-R.z)*0.159155,
                         clamp(0.45+R.y*.415,0.015,.985));
      vec3 street=texture2D(streetMap,streetUV).rgb;
      // The panorama has no zenith or nadir. Fade the polar cap into
      // skylight before the azimuth becomes undefined on the windshield.
      vec3 cap=R.y>0.?vec3(.39,.52,.78):vec3(.095,.076,.068);
      street=mix(street,cap,smoothstep(.72,.975,abs(R.y)));
      float edge=1.-clamp(dot(V,normal),0.,1.);
      vec3 reflected=street*streetGain;
      ${glass?
       `
       vec3 ray=normalize(glance);
       vec2 p=vec2(abs(pane.x),pane.y);
       vec2 interiorUV=p-.18*vec2(ray.x,ray.y*2.6)/max(.52,abs(ray.z));
       vec3 seats=texture2D(cabin,interiorUV).rgb*streetGain;
       // Through the front glass, a moving car has an occupant in the
       // left seat. The silhouette is closer to the glass than the headrest.
       vec2 driver=(p-vec2(.286,.535)-.123*vec2(ray.x,ray.y*2.6)/max(.52,abs(ray.z)));
       float head=length(driver*vec2(13.9,4.35));
       float coat=length((driver+vec2(.0,.39))*vec2(6.7,3.8));
       float silhouette=1.-smoothstep(.93,1.05,min( min(head,coat),length((driver+vec2(0.,.21))*vec2(24.,5.)) ));
       seats=mix(seats,vec3(.012,.009,.012)*streetGain,silhouette*step(1.5,pane.z));
       // Tint the hatch glass more deeply and add heated rear window traces.
       float heater=step(0.,-pane.z-.5)*(1.-smoothstep(.016,.073,abs(fract(p.y*11.)-.5)))*(1.-smoothstep(.009,.058,fwidth(p.y)));
       seats*=mix(.41,.91,step(.5,pane.z));
       vec2 border=min(p,1.-p);
       float gasket=smoothstep(.008,.045,min(border.x*1.72,border.y));
       float tint=mix(.93,.36,smoothstep(.72,1.,p.y));
       vec3 daylight=mix(vec3(.24,.45,.86),vec3(.42,.64,.98),p.y);
       // High-angled windshields see only the polar cap. Project the
       // sides of the street as well, so passing palms sweep across the glass.
       vec3 skyRay=normalize(vec3(R.x,max(.15,R.y),R.z));
       float h=1.-pow(max(0.,1.-abs(2.*p.x-1.)),.75);
       vec2 canopyUV=vec2(0.5+atan(skyRay.x+.00001,-skyRay.z)*.159155,
                            clamp(.526+skyRay.y*.278-h*.16,.28,.92));
       vec3 canopy=texture2D(streetMap,canopyUV).rgb*streetGain;
       vec3 vertical=mix(canopy,daylight*streetGain,smoothstep(.73,.982,skyRay.y)*(1.-h*h*(1.-smoothstep(.87,.982,skyRay.y))));
       float windscreen=min(1.,abs(pane.z));
       vec3 interior=mix(vec3(.006,.009,.013)*streetGain,seats*.75,windscreen);
       vec3 gleam=mix(reflected*(.217+.36*edge),vertical*(.126+.21*edge*edge)*tint,windscreen)
           *mix(.42,1.,gasket)*vec3(.69,.86,.99);
       outgoingLight=outgoingLight*.16+gleam+interior*gasket+heater*.007*streetGain;
       `:
       'outgoingLight+=reflected*(.092+.64*edge*edge)*(.49+.51*diffuseColor.rgb);'}
      #include <opaque_fragment>`);
  };
  return material;
}
const tints=[new T.Vector3(1,1,1),new T.Vector3(1,.63,.4),new T.Vector3(.088,.121,.217)];
function streetReflections(){
  if(streetMap.value||typeof document==='undefined')return;
  cabin.value=materials.glass.userData.cabin??=cabinTexture();
  const map=new T.TextureLoader().load(new URL('./art/env.webp',import.meta.url).href,()=>{
    map.userData.ready=true;
  });
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;
  streetMap.value=map;
}
function tuneReflection(renderer,scene){
  if(streetMap.value?.userData.ready)streetGain.value.copy(tints[scene.userData.timeOfDay]||tints[0]);
}
const materials = {
  trim: new T.MeshStandardMaterial({vertexColors:true, roughness:.37, metalness:.43}),
  glass: clearcoat(new T.MeshStandardMaterial({vertexColors:true, roughness:.112, metalness:.25, envMapIntensity:.46}),true),
  lights: new T.MeshBasicMaterial({vertexColors:true, toneMapped:false}),
  shade: new T.MeshBasicMaterial({vertexColors:true, transparent:true, depthWrite:false})
};
const brakes=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
function build(kind,low,moving) {
  const suv=kind===1, sport=kind===2;
  const H=suv?1.695:sport?1.27:1.449, belt=suv?1.03:sport?.87:.94;
  const rise=suv?.08:sport?-.035:0, tire=suv?.385:.348;
  const nose=suv?-2.28:-2.32, rear=sport?2.23:2.33;
  const frontAxle=-1.39, rearAxle=sport?1.31:1.38;
  const glassUV=[],buff={}, coord=new T.Vector3(), col=new T.Color(), palette=new Map();
  let wheelZ=0;
  function bucket(k){
    if(moving&&k==='trim'&&wheelZ)k=wheelZ<0?'frontAxle':'rearAxle';
    return buff[k]??={p:[], c:[], i:[]};
  }
  function add(k, p, color='#ffffff', brightness=1, opacity=1) {
    const b=bucket(k), id=b.p.length/3;
    if(!palette.has(color))palette.set(color,new T.Color(color));
    col.copy(palette.get(color)).multiplyScalar(brightness);
    b.p.push(...p);b.c.push(col.r,col.g,col.b);if(k==='shade')b.c.push(opacity);

    return id;
  }
  function sheet(k, rows, color, reverse=false) {
    const batch=bucket(k),start=batch.p.length/3,w=rows[0].length,ix=batch.i;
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
    return belt+.045-(suv?.139:sport?.188:.154)*f*f-.049*Math.max(0,z-1.6);
  }
  function arch(z){
    const distance=Math.min(Math.abs(z-frontAxle),Math.abs(z-rearAxle));
    const R=tire+.045;
    return distance<R?tire+Math.sqrt(R*R-distance*distance):.206+rise;
  }
  function sweep(x,z,y){
    const front=Math.max(0,1-(z-nose)/.61), back=Math.max(0,1-(rear-z)/.51);
    const round=(suv?.102:.122)*x*x+(suv?.12:.108)*Math.pow((y-.51)*2.4,2);
    return z+(front*front-back*back)*round;
  }
  const lengths=[nose,nose+.065,nose+.19,-1.92,-.9,0,.92,1.9,rear-.16,rear-.04,rear];
  if(!low)lengths.push(-.857,-.511,sport?.524:.211,.732);
  for(const z of [frontAxle,rearAxle]){
    const R=tire+.045;
    lengths.push(z-R-.018,z+R+.018);
    for(let j=0;j<=(low?5:12);j++)lengths.push(z-R*.9995*Math.cos(Math.PI*j/(low?5:12)));
  }
  lengths.sort((a,b)=>a-b);
  function cross(z){
    const w=width(z),h=top(z),y=arch(z), below=Math.max(0,h-y);
    const flat=Math.max(0,1-Math.abs(z)/2.21);
    const sculpt=flat*Math.max(0,1-y/.8);
    const half=[[w-.082,y],[w-.029,y+.032],[w-.016,y+.26*below],[w-.023*sculpt,y+.67*below],[w,h-.078],[w-.034,h-.035],[w-.114,h-.014],[w*.674,h+.012]];
    const pts=low?[half[0],half[4],half[6]]:half;
    return [...pts.map(([x,v])=>[-x,v,z]),[0,h+.016,z],...pts.slice().reverse().map(([x,v])=>[x,v,z])].map(([x,y,z])=>[x,y,sweep(x,z,y)]);
  }
  sheet('paint',lengths.map(cross),(i,j)=>['#ffffff',low?1:[.48,.63,.79,.93,.91,1,.97,.99,1][Math.min(j,16-j)]]);
  for(const s of [-1,1]){
    const z=s===1?rear:nose, cap=cross(z);
    const face=[];
    for(let j=0;j<=(low?4:14);j++){
      const a=j/(low?4:14);
      const half=cap.slice(0,Math.floor(cap.length/2)+1);
      face.push(half.map(([x,y])=>{
        const xx=(1-a*2)*Math.abs(x);
        return [xx,y,sweep(xx,z,y)];
      }));
    }
    sheet('paint',face,(i,j)=>['#ffffff',.59+.40*j/(face[0].length-1)],s>0);
  }
  block('trim',0,.243+rise,0,1.58,.11,3.98,dark);
  const start=sport?-.985:suv?-1.127:-1.22, end=suv?2.119:sport?1.843:1.63;
  const apex=sport?-.17:suv?-.41:-.304, aft=suv?1.636:sport?.554:.76;
  const frontY=top(start)-.033,backY=top(end)-.035,Roof=H-.045;
  const roofW=suv?.751:sport?.678:.707;
  const path=[[start,frontY,.85],[start+.063,frontY+.025,.85],[apex-.089,Roof-.04,roofW+.022],[apex,Roof,roofW],[(apex+aft)*.5,Roof+.018,roofW-.013],[aft,Roof-.012,roofW],[aft+.086,Roof-.043,roofW+.014],[end-.045,backY+.025,suv?.86:.824],[end,backY,.833]];
  const lat=low?[-1,0,1]:[-1,-.95,-.77,-.45,0,.45,.77,.95,1];
  function row([z,y,w]){return lat.map(t=>[w*t,y+(1-t*t)*.038,z+(1-t*t)*.084*Math.max(-1,Math.min(1,z-.15))]);}
  sheet('paint',path.slice(2,7).map(p=>row(p)),'#ffffff');
  // Curvature at the perimeter rolls the reflection around the A pillars.
  for(const front of [true,false]){
    const bottom=row(path[front?1:7]),peak=row(path[front?2:6]),sign=front?-1:1;
    // UVs encode side windows with negative U. In the GPU path we reserve
    // V + 2 to identify occupied front cabins without another material pass.
    const steps=low?[0,1]:[0,.13,.47,.86,1];
    const pane=(u,j)=>bottom[j].map((v,k)=>
       v+(peak[j][k]-v)*u + (k===2?sign*.058:k===1?.028:0)*u*(1-u)*(1-lat[j]**2));
    sheet('paint',front?[row(path[0]),bottom]:[bottom,row(path[8])],'#ffffff');
    sheet('glass',steps.map(u=>lat.map((_,j)=>pane(u,j))),(i,j)=>{
      const u=steps[i];glassUV.push((1-lat[j]*sign)*.5,u+(!low&&front&&moving?2:0));
      return front?(i?'#364655':'#091320'):(i?'#334558':'#101422');
    },!front);
    const rim=(u,j)=>pane(u,j).map((v,k)=>v+(k===1?.004:k===2?sign*.005:0));
    if(!low){
      // Black ceramic frit, narrow weatherstrip and bottom cowl.
      for(const [a,b] of [[.001,.096],[.956,.999]]){
        sheet('trim',[a,b].map(u=>lat.map((_,j)=>rim(u,j))),dark,!front);
      }
      for(const j of [0,lat.length-2]){
        sheet('trim',steps.map(u=>[rim(u,j),rim(u,j+1)]),dark,(!front));
      }
      if(front||suv){
        for(const j of (front?[1,4]:[3])){
          const blade=front?[[j,.125],[j+1,.122],[j+2,.101],[j+3,.089]]:[[j,.115],[j+1,.112],[j+2,.094]];
          for(let i=1;i<blade.length;i++){
            const [k,u]=blade[i-1],[l,v]=blade[i];
            beam('trim',rim(u,k),rim(v,l),.009,'#0d0e12');
          }
          beam('trim',rim(.043,j+1),rim(.12,j+2),.011,'#1d2025');
        }
      }
    }
  }
  for(const s of [-1,1]){
    const edge=path.map(([z,y,w])=>[s*w,y,z]);
    const base=path.map(([z])=>[s*(width(z)-.072),top(z)-.029,z]);
    for(let i=0;i<edge.length;i++)for(let j=0;j<3;j++)glassUV.push(-.5,j*.5);
    sheet('glass',edge.map((p,i)=>[base[i],p.map((x,j)=>.5*(x+base[i][j])+(j?0:s*.018)),p]),(i,j)=>j?'#253042':'#0a1119',s>0);
    if(low){
      const dz=sport?.524:.211;
      beam('trim',[s*(width(dz)-.057),top(dz)-.022,dz],[s*roofW,Roof,dz+.025],.045,dark);
      beam('paint',edge[0],edge[2],.038,'#ffffff');
      beam('paint',edge[6],edge[8],.044,'#ffffff');
      beam('trim',[s*.925,belt+.054,-.777],[s*1.054,belt+.113,-.788],.04,dark);
      block('paint',s*1.065,belt+.129,-.776,.217,.094,.127,'#ffffff');
      beam('trim',[s*.916,belt+.013,-.931],[s*.916,belt+.013,1.179],.012,chrome);
      for(const z of [dz-.1,...(sport?[]:[1.065])])block('trim',s*(width(z)+.006),top(z)-.135,z,.028,.034,.163,chrome);
    }else{
      for(const [i,j] of [[0,2],[6,8]])beam('paint',edge[i],edge[j],i===0?.036:.056,'#ffffff');
      beam('paint',edge[2],edge[3],.038,'#ffffff');beam('paint',edge[5],edge[6],.036,'#ffffff');
      for(let j=3;j<=4;j++)beam('paint',edge[j],edge[j+1],.035,'#ffffff');
      for(let j=1;j<base.length;j++)beam('trim',base[j-1],base[j],.013,chrome);
      const pillar=sport?.524:.211;beam('trim',[s*(width(pillar)-.064),top(pillar)-.022,pillar],[s*roofW,Roof,pillar+.025],.045,dark);
      if(suv)beam('trim',[s*.91,top(1.23),1.23],[s*roofW,Roof,1.23],.042,dark);
      // Window rain channels, shadow line along rocker and roof rails.
      for(let j=2;j<=5;j++){
        const gasket=p=>[p[0]+s*.005,p[1]-.028,p[2]];
        beam('trim',gasket(edge[j]),gasket(edge[j+1]),.014,'#101317');
      }
      if(suv){
        for(const z of [apex+.158,aft-.103])block('trim',s*.655,H+.002,z,.046,.069,.136,'#151921');
        beam('trim',[s*.655,H+.039,apex+.1],[s*.655,H+.039,aft-.06],.023,chrome);
      }
      const seam=[-.92,-.75,-.53,0,.4,.7,.985,1.31,1.54,1.76].map(z=>[s*(width(z)-.005),top(z)-.089,z]);
      for(let j=1;j<seam.length;j++)beam('trim',seam[j-1],seam[j],.004,'#363737');
      const crease=[nose+.015,nose+.065,nose+.19,-1.92,-1.68,-1.36,start].map(z=>{
        const w=width(z),x=w*.671, y=top(z)+.011;
        return [s*x,y,sweep(x,z,y)];
      });
      for(let j=1;j<crease.length;j++)beam('trim',crease[j-1],crease[j],.004,'#29282c');
      for(const dz of [pillar-.11,...(sport?[]:[1.065])])block('trim',s*(width(dz)+.002),top(dz)-.132,dz,.026,.032,.168,chrome);
      for(const z of [pillar,-.857,...(sport?[]:[1.12])]){
        const pts=cross(z).slice(1,6).map(([x,y,z])=>[s*(-x+.001),y,z]);
        for(let i=1;i<pts.length;i++)beam('trim',pts[i-1],pts[i],.0035,'#383835');
      }
      const sill=[-.946,-.768,-.52,0,.41,.724,.93].map(z=>[s*(width(z)-.024),.267+rise,z]);
      for(let j=1;j<sill.length;j++)beam('trim',sill[j-1],sill[j],.014,suv?dark:chrome);
      beam('trim',[s*.928,.272+rise,-.95],[s*.935,.272+rise,.85],.025,dark);
      beam('trim',[s*.89,belt+.054,-.777],[s*1.03,belt+.126,-.788],.035,dark);
      const mirror=new T.SphereGeometry(1,8,5);mirror.scale(.13,.067,.089);part('paint',mirror,[s*1.065,belt+.151,-.76]);
      block('trim',s*1.064,belt+.144,-.698,.167,.077,.014,'#98a9af');
      block('trim',s*1.064,belt+.115,-.759,.219,.031,.106,'#151619');
      block('lights',s*1.105,belt+.148,-.837,.137,.011,.014,'#e1cf9e');
    }
  }
  // Curved fascia panels follow the bumper including the swept corner lights.
  function stripe(k,front,x0,x1,y0,y1,h0,h1,depth,color) {
    const rows=[],n=low?Math.max(1,Math.ceil(Math.abs(x1-x0)*3)):Math.max(1,Math.ceil(Math.abs(x1-x0)*8));
    for(let i=0;i<=n;i++) {
      const t=i/n,x=x0+(x1-x0)*t, y=y0+(y1-y0)*t+rise, h=h0+(h1-h0)*t;
      rows.push([-.5,.5].map(a=>[x,y+a*h,sweep(x,front?nose:rear,y+a*h)+(front?-depth:depth)]));
    }
    sheet(k,rows,color,(x1<x0)!==front);
  }
  const grille=sport?.43:suv?.527:.51, gw=suv?.466:sport?.552:.475;
  // Swept trapezoids follow the crest of the bumper. The three front
  // ends share the loft but use different throat depth, rake and louvers.
  const throat=suv?.134:sport?.103:.086;
  function intake(y,half,topW,baseW,bevel,depth,ink){
    const panels=[];
    for(const [dy,width] of [[-half,baseW-bevel],[-half+bevel,baseW],[half-bevel,topW],[half,topW-bevel]]){
      const row=[],n=low?4:12;
      for(let i=0;i<=n;i++){
        const x=width*(2*i/n-1),h=y+rise+dy;
        row.push([x,h,sweep(x,nose,h)-depth]);
      }
      panels.push(row);
    }
    sheet('trim',panels,ink);
  }
  const tilt=sport?.135:suv?-.027:-.072;
  intake(grille,throat+.014,gw+.016,gw+tilt+.016,.041,.025,sport?dark:chrome);
  intake(grille,throat,gw,gw+tilt,.036,.034,'#05080b');
  if(!sport)intake(.291,.061,.497,.564,.015,.022,'#070a10');
  stripe('trim',true,-.691,.691,.222,.222,.047,.047,.016,dark);
  stripe('trim',false,-.745,.745,.307,.307,.133,.133,.012,dark);
  stripe('trim',false,-.256,.256,.61,.61,.194,.194,.018,dark);
  stripe('trim',false,-.242,.242,.61,.61,.174,.174,.023,'#e1d8be');
  if(low){
    for(let i=-1;i<=1;i++)stripe('trim',true,-gw+.017,gw-.017,grille+.043*i,grille+.043*i,.012,.012,.045,i===1?chrome:'#414854');
    stripe('trim',true,-.069,.069,grille,grille,.077,.077,.053,chrome);
    stripe('trim',true,-.046,.046,grille,grille,.036,.036,.059,dark);
    stripe('trim',false,-.61,.61,.735,.735,.016,.016,.027,chrome);
    stripe('trim',false,-.24,.24,.673,.673,.031,.031,.029,'#588896');
    for(let i=0;i<6;i++)stripe('trim',false,-.182+.063*i,-.153+.063*i,.602,.602,.079,.079,.031,'#252531');
  }else{
    const rows=suv?6:sport?5:3;
    for(let i=0;i<rows;i++){
      const u=(i+.5)/rows,y=grille+throat*(2*u-1),span=gw+tilt*(1-u)-.007;
      stripe('trim',true,-span,span,y,y,.014,.014,.043,sport?'#333640':i%2?'#7f888f':'#47484c');
    }
    if(!sport)for(let i=0;i<3;i++)stripe('trim',true,-.524+i*.017,.524-i*.017,.257+i*.035,.257+i*.035,.008,.008,.032,'#36373c');
    for(let i=-7;i<=7;i++){
      const x=i*(gw+Math.min(0,tilt)-.015)/7;
      stripe('trim',true,x-.004,x+.004,grille,grille,throat*1.91,throat*1.91,.039,'#26282b');
    }
    stripe('trim',true,-.592,.592,.243,.243,.012,.012,.029,suv?chrome:'#434647');
    stripe('trim',false,-.704,.704,.237,.237,.016,.016,.019,suv?chrome:'#262625');
    stripe('trim',true,-.382,.382,grille+throat+.046,grille+throat+.046,.006,.006,.009,'#11161b');
    for(const front of [true,false]){
      const y=(front?grille:.795)+rise,z=sweep(0,front?nose:rear,y)+(front?-.051:.014);
      const mark=new T.SphereGeometry(1,10,6);mark.scale(.062,.047,.022);part('trim',mark,[0,y,z],chrome);
      const emblem=new T.SphereGeometry(1,10,5);emblem.scale(.051,.037,.006);
      part('trim',emblem,[0,y,z+(front?-.022:.022)],'#16232f');
      for(const s of [-1,1]){
        beam('trim',[0,y-.022,z+(front?-.03:.03)],[s*.034,y+.016,z+(front?-.03:.03)],.006,chrome);
      }
    }
    stripe('trim',false,-.24,.24,.673,.673,.031,.031,.026,'#588896');
    // Stamped license characters.
    const plates=[['acdefg','abcdef','abfg','bcf','acdeg','abcdeg'],
                  ['abcdef','abdeg','abdg','abfg','acdefg','bce'],
                  ['abcdg','abdef','abcf','bcde','acdfg','abfg']];
    plates[kind].forEach((letter,j)=>{
      const x=-.164+j*.065;
      ['a','b','c','d','e','f','g'].forEach((segment,i)=>{
        if(!letter.includes(segment))return;
        const vertical=i>2,dx=vertical?(i%2?.018:-.018):0, y=vertical?(i>4?.58:.62):.64-i*.04;
        stripe('trim',false,x+dx-(vertical?.005:.019),x+dx+(vertical?.005:.019),y,y,vertical?.04:.009,vertical?.04:.009,.031,'#152033');
      });
    });
    stripe('trim',false,-.67,.67,.734,.734,.013,.013,.022,chrome);
    stripe('trim',false,-.62,.62,.433,.433,.009,.009,.019,'#242327');
  }
  for(const s of [-1,1]){
    const f=sport?.61:suv?.728:.664,r=sport?.714:suv?.827:.777;
    const lens=(front,k,a,b,y,h,H,d,col,slope=.026)=>stripe(k,front,a*s,b*s,y,y+slope,h,H,d,col);
    lens(true,'trim',.376,.781,f,.095,.16,.026,'#070d17');
    lens(true,'trim',.398,.769,f,.051,.125,.032,'#272e37');
    lens(true,'lights',.416,.774,f-.017,.013,.026,.036,'#ffe8b5');
    lens(true,'lights',.755,.777,f,.03,.071,.039,'#fdac36');
    lens(false,'trim',.329,.836,r,.065,.166,.019,'#490912');
    lens(false,'lights',.362,.812,r+.011,.014,.028,.028,'#ff3622');
    lens(false,'lights',.53,.81,r-.012,.012,.018,.028,'#ff2310');
    if(moving){
      lens(false,'brake',.349,.822,r+.013,.045,.112,.046,'#ff2110');
      lens(false,'brake',.383,.756,r+.022,.017,.024,.051,'#ffb486');
      // The centre repeater sits on the trailing edge below the glass.
      if(s>0){
        const repeater=sport?.865:suv?.914:.878;
        stripe('brake',false,-.184,.184,repeater,repeater,.019,.019,.044,'#ff3217');
      }
    }
    lens(false,'trim',.422,.676,r-.019,.023,.028,.029,'#ced4d8',-.004);
    if(low){
      lens(true,'trim',.59,.738,.385,.117,.075,.028,dark);
      lens(true,'lights',.63,.713,.381,.016,.021,.036,'#ffe9c2');
      lens(true,'lights',.538,.592,f+.023,.037,.051,.044,'#fff8e9',.004);
      lens(true,'lights',.65,.716,f+.025,.046,.054,.044,'#fff8e9',.004);
    }else{
      lens(true,'trim',.593,.76,.392,.182,.123,.021,dark);
      lens(true,'trim',.589,.757,.492,.009,.009,.031,chrome,-.013);
      lens(true,'trim',.414,.748,f+.034,.009,.009,.042,chrome,.057);
      lens(true,'trim',.601,.758,.329,.011,.011,.024,'#616367');
      lens(true,'trim',.625,.755,.362,.008,.008,.026,'#434951');
      lens(true,'trim',.645,.747,.425,.012,.012,.026,chrome);
      lens(true,'lights',.651,.736,.389,.021,.024,.027,'#fff6dc');
      lens(false,'trim',.477,.68,.289,.076,.073,.023,chrome);
      lens(false,'trim',.489,.665,.289,.059,.056,.028,dark);
      lens(false,'lights',.65,.762,.393,.017,.024,.024,'#a1240d');
      for(const x of [.576,.694]){
        const hy=f+.029+rise;
        const bulb=new T.SphereGeometry(1,10,5);bulb.scale(.047,.039,.018);
        const z=sweep(x,nose,hy)-.035;
        part('trim',bulb,[x*s,hy,z],chrome);
        const lamp=new T.SphereGeometry(1,8,4);lamp.scale(.025,.022,.008);
        const halo=new T.SphereGeometry(1,10,4);halo.scale(.037,.03,.008);
        part('trim',halo,[x*s,hy,z-.013],'#263344');
        part('lights',lamp,[x*s,hy,z-.018],'#fff4dd');
      }
      // Wrap the lamp around the fender instead of terminating it in mid-air.
      const rounded=[[.764,sweep(.772,nose,f+.024+rise)-.035],[width(nose+.045),sweep(width(nose+.045),nose+.045,f+.035+rise)],[width(nose+.137),sweep(width(nose+.137),nose+.137,f+.048+rise)],[width(nose+.258),sweep(width(nose+.258),nose+.258,f+.067+rise)]];
      for(const [offset,height,ink,k] of [[0,1,'#141920','trim'],[.004,.62,'#79441d','trim'],[.008,.29,'#ea852c','lights']]){
        const rows=rounded.map(([x,z],i)=>[-1,1].map(dy=>[s*(x+.004+offset),f+rise+.025+i*.018+height*dy*(.058-.017*i),z]));
        sheet(k,rows,ink,s>0);
      }
      beam('lights',[s*.8,r+.03+rise,sweep(.8,rear,r+rise)+.018],[s*(width(rear-.31)+.002),r+.049+rise,rear-.31],.021,'#a62616');
    }
  }
  for(const z of [frontAxle,rearAxle])for(const s of [-1,1]){
    const x=s*(width(z)-.108);
    wheelZ=z;
    function disk(r,h,x0,color,res=low?8:16){part('trim',new T.CylinderGeometry(r,r,h,res),[x0,tire,z],color,[0,0,Math.PI/2])}
    if(low){
      // A low-cost sidewall and five tapered spokes for the CPU renderer.
      const tyre=[], outer=[[-.1,.01],[-.1,.965],[.076,1],[.111,.90],[.114,.667],[.109,.598],[.099,.58],[.099,.001]];
      for(let j=0;j<=12;j++){
        const a=j*Math.PI/6;
        tyre.push(outer.map(([d,r])=>[x+s*d,tire+r*tire*Math.cos(a),z+r*tire*Math.sin(a)]));
      }
      sheet('trim',tyre,(i,j)=>[dark,dark,rubber,'#15171a','#28282a','#757983','#181a20',dark][j],s<0);
      for(let j=0;j<5;j++){
        const a=2*j*Math.PI/5;
        const ray=(r,t)=>[x+s*.12,tire+r*tire*Math.cos(a+t),z+r*tire*Math.sin(a+t)];
        sheet('trim',[[ray(.09,-.63),ray(.09,.63)],[ray(.63,-.12),ray(.63,.12)]],'#89949e',s<0);
      }
    }else{
      // One continuous radial section from the inner shoulder through the
      // tread, sidewall, rolled lip, recess and brake disk. Radius and
      // axial offsets are in tire-relative units and metres respectively.
      const lip=suv?.594:sport?.687:.643;
      const profile=[
        [.005,-.107,'#06070a'],[.84,-.107,'#090a0d'],[.97,-.091,rubber],[1,-.068,'#171719'],
        [1,-.039,'#222328'],[.984,-.034,'#060609'],[1,-.026,'#191a1d'],[1,.024,'#232328'],
        [.984,.031,'#07080a'],[1,.036,'#18191d'],[1,.063,'#171815'],[.987,.086,'#1c1c1e'],[.943,.104,'#0e1114'],
        [.84,.113,'#191a20'],[lip+.036,.107,'#0c0d0f'],[lip+.025,.110,'#38383a'],
        [lip,.115,'#a4a8ae'],[lip-.035,.115,'#bcc2cc'],[lip-.056,.094,'#2d3034'],
        [lip-.056,.041,'#0e1114'],[lip-.119,.041,'#191a1c'],[lip-.12,.048,'#575656'],
        [.19,.051,'#27282a'],[.01,.058,'#1b1a1e']
      ];
      const rimSteps=22,sections=[];
      for(let j=0;j<=rimSteps;j++){
        const a=j/rimSteps*2*Math.PI;
        sections.push(profile.map(([r,d])=>[x+s*d,tire+r*tire*Math.cos(a),z+r*tire*Math.sin(a)]));
      }
      sheet('trim',sections,(i,j)=>[profile[j][2],.54+.46*Math.min(1,Math.max(0,1+Math.cos(i*2*Math.PI/rimSteps)))],s<0);
      const count=suv?6:5;
      for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2+.145;
        for(const arm of [-1,1]){
          const angle=a+.173*arm, length=tire*(lip-.17);
          const centre=[x+s*.101,tire+Math.cos(a)*tire*.165+Math.cos(angle)*length*.5,z+Math.sin(a)*tire*.165+Math.sin(angle)*length*.5];
          block('trim',...centre,.025,length,suv?.029:.02,sport?'#6c737a':'#97999e',[angle,0,0]);
          centre[0]+=s*.013;
          block('trim',...centre,.006,length,.009,chrome,[angle,0,0]);
        }
      }
      disk(tire*.205,.055,x+s*.087,'#777c83',12);
      disk(.033,.014,x+s*.115,'#24292f',10);
      disk(.021,.01,x+s*.121,chrome,8);
      for(let i=0;i<5;i++){
        const a=2*i*Math.PI/5+.54;
        const bolt=new T.CylinderGeometry(.008,.01,.01,6,1,true);
        part('trim',bolt,[x+s*.119,tire+.053*Math.cos(a),z+.053*Math.sin(a)],'#303234',[0,0,Math.PI/2]);
      }
      wheelZ=0;
      block('trim',x+s*.065,tire,z+tire*.392,.033,tire*.406,.046,sport?'#a32e19':'#6e6862');
      // Back the opening with a dark wheel well, keeping the far pavement out.
      const R=tire+.052, rim=[],liner=[];
      for(let i=0;i<=12;i++){
        const a=i*Math.PI/12,tz=z+R*Math.cos(a),yy=tire+R*Math.sin(a);
        rim.push([[s*(width(tz)-.052),yy-.031,tz],[s*(width(tz)+.004),yy+.012,tz]]);
        liner.push([[s*.56,yy-.005,tz],[s*(width(tz)-.012),yy-.005,tz]]);
      }
      sheet('trim',rim,suv?'#282930':'#36363b',s<0);
      sheet('trim',liner,'#060608',s>0);
      block('trim',s*.73,tire+.17,z,.105,tire+.143,.78,'#0e0e11');
    }
    // Contact darkening is attached to each axle patch on the road.
    {
      const patch=[];
      for(const size of [.008,.55,1]){
        const row=[];
        const sides=low?6:14;
        for(let i=0;i<=sides;i++){
          const a=2*i*Math.PI/sides;
          row.push([x+.265*size*Math.cos(a),.022,z+.455*size*Math.sin(a)]);
        }
        patch.push(row);
      }
      sheet('shade',patch,i=>['#0b0709',1,[.98,.82,0][i]],true);
    }
    wheelZ=0;
  }
  // The soft penumbra also anchors parked cars when dynamic shadows are off.
  const shade=[];for(const scale of [.01,.57,.765,1]){
    const row=[];for(let i=0;i<=28;i++){
      const a=i*Math.PI/14,c=Math.cos(a),d=Math.sin(a),round=t=>Math.sign(t)*Math.pow(Math.abs(t),.51);
      row.push([1.51*scale*round(c),.013,2.965*scale*round(d)]);
    }shade.push(row)}sheet('shade',shade,i=>['#140f19',1,[.93,.86,.52,0][i]],true);
  if(!low) for(const side of [-1,1]) {
    // Thin lens halos and a diffuse reflection on the asphalt. These use
    // the same alpha batch as the contact shadow, without any light objects.
    for (const front of [true,false]){
      const x=side*(front?.619:.643);
      const y=(front?(suv?.757:sport?.639:.693):(suv?.85:sport?.74:.802))+rise;
      const z=sweep(x,front?nose:rear,y)+(front?-.07:.038);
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
      sheet('shade',glow,i=>[hue,1,[.18,.098,.029,0][i]],front);
      sheet('shade',bounce,i=>[hue,1,[front?.083:.065,.05,.024,0][i]],true);
    }
  }
  const meshes=[];
  for(const [type,b] of Object.entries(buff)){
    const geo=new T.BufferGeometry();geo.setIndex(b.i);
    geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
    // Axle coordinates are local to the unsprung hub, not the chassis.
    const z=type==='frontAxle'?frontAxle:type==='rearAxle'?rearAxle:0;
    if(z)geo.translate(0,-tire,-z);
    geo.setAttribute('color',new T.Float32BufferAttribute(b.c,type==='shade'?4:3));
    if(type==='glass') geo.setAttribute('uv',new T.Float32BufferAttribute(glassUV,2));
    geo.computeVertexNormals();geo.computeBoundingSphere();meshes.push({type,geo,z,tire});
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
  if(!headlightFill.map&&typeof document!=='undefined'){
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
      quad(.619*side,(kind===1?.757:kind===2?.639:.693)+lift,kind===1?-2.302:-2.34,.9,.51,false,'#fff2d6',.79);
      quad(.643*side,(kind===1?.85:kind===2?.74:.802)+lift,back-.032,.72,.34,false,'#ff4328',.69);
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
  const key=(variant%3)+(software?3:0)+(moving?6:0), g=new T.Group();
  const sprung=[],wheels=[];
  let brake;
  g.userData.dynamic=moving;
  g.userData.height=[1.49,1.79,1.35][variant%3];
  if(!garage.has(key))garage.set(key,build(variant%3,software,moving));
  if(!software)streetReflections();
  else if(typeof document!=='undefined')materials.glass.userData.cabin??=cabinTexture();
  if(!paints.has(color))paints.set(color,clearcoat(new T.MeshStandardMaterial({color,vertexColors:true,roughness:.154,metalness:.39,envMapIntensity:1.12})));
  for(const {type,geo,z,tire} of garage.get(key)){
    const mat=z?materials.trim:type==='paint'?paints.get(color):type==='brake'?brakes:materials[type];

    const mesh=new T.Mesh(geo,mat);mesh.name='vehicle-'+type;
    if(!software&&(type==='paint'||type==='glass'))mesh.onBeforeRender=tuneReflection;
    if(z){mesh.position.set(0,tire,z);wheels.push(mesh)}
    else if(moving&&type!=='shade')sprung.push(mesh);
    if(type==='brake'){brake=mesh;brake.visible=false}
    mesh.castShadow=type==='paint'||type==='glass';mesh.receiveShadow=type!=='shade';g.add(mesh);
  }
  if(moving){
    addHeadlights(g,variant%3);
    const radius=wheels[0].position.y;
    g.userData.drive=(travel,pitch,heave,braking)=>{
      const roll=-(travel/radius)%(2*Math.PI);
      for(const wheel of wheels)wheel.rotation.x=roll;
      for(const part of sprung){
        part.rotation.x=pitch;
        part.position.y=heave;
      }
      brake.visible=braking;
    };
  }
  return g;
}
