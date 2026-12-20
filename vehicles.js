import * as T from './vendor/three.js';

// A longitudinal coachwork loft. Every colour of a body style shares the same
// indexed buffers. Only a moving car gets independently rotating axles.
const garage = new Map(), paints = new Map();
const dark = '#090c11', chrome = '#a4b1b8', rubber = '#151619';
// Keep sharp street reflections separate from the prefiltered sky lighting.
// The world-space reflection vector follows the viewer and the car's rotation.
const streetMap={value:null},streetGain={value:new T.Vector3()};
function clearcoat(material,glass=false){
  material.customProgramCacheKey=()=>glass?'tinted-window':'enamel';
  material.onBeforeCompile=shader=>{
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
       'outgoingLight=outgoingLight*.57+reflected*(.239+.28*edge)*vec3(.69,.85,1.);':
       'outgoingLight+=reflected*(.105+.60*edge*edge)*(.55+.45*diffuseColor.rgb);'}
      #include <opaque_fragment>`);
  };
  return material;
}
const tints=[new T.Vector3(1,1,1),new T.Vector3(1,.63,.4),new T.Vector3(.088,.121,.217)];
function streetReflections(){
  if(streetMap.value||typeof document==='undefined')return;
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
  glass: clearcoat(new T.MeshStandardMaterial({vertexColors:true, roughness:.10, metalness:.48, envMapIntensity:1}),true),
  lights: new T.MeshBasicMaterial({vertexColors:true, toneMapped:false}),
  shade: new T.MeshBasicMaterial({vertexColors:true, transparent:true, depthWrite:false})
};
const brakes=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
function build(kind,low,moving) {
  const suv=kind===1, sport=kind===2;
  const H=suv?1.72:sport?1.31:1.46, belt=suv?1.03:sport?.87:.94;
  const rise=suv?.08:sport?-.035:0, tire=suv?.385:.348;
  const nose=suv?-2.28:-2.32, rear=sport?2.23:2.33;
  const frontAxle=-1.39, rearAxle=sport?1.31:1.38;
  const buff={}, coord=new T.Vector3(), col=new T.Color(), palette=new Map();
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
    return belt+.045-.145*f*f-.037*Math.max(0,z-1.6);
  }
  function arch(z){
    const distance=Math.min(Math.abs(z-frontAxle),Math.abs(z-rearAxle));
    const R=tire+.045;
    return distance<R?tire+Math.sqrt(R*R-distance*distance):.206+rise;
  }
  function sweep(x,z,y){
    const front=Math.max(0,1-(z-nose)/.61), back=Math.max(0,1-(rear-z)/.51);
    const round=.093*x*x+.093*Math.pow((y-.51)*2.4,2);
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
    const half=[[w-.071,y],[w-.026,y+.032],[w-.015,y+.38*below],[w-.003,y+.67*below],[w,h-.078],[w-.034,h-.035],[w-.11,h-.012],[w*.64,h+.008]];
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
  const start=sport?-.9:-1.12, end=suv?2.075:sport?1.78:1.69;
  const apex=sport?-.235:-.39, aft=suv?1.48:sport?.69:.91;
  const frontY=top(start)-.033,backY=top(end)-.035,Roof=H-.045;
  const roofW=suv?.791:.759;
  const path=[[start,frontY,.85],[start+.063,frontY+.025,.85],[apex-.089,Roof-.04,roofW+.022],[apex,Roof,roofW],[(apex+aft)*.5,Roof+.018,roofW-.013],[aft,Roof-.012,roofW],[aft+.086,Roof-.043,roofW+.014],[end-.045,backY+.025,suv?.86:.824],[end,backY,.833]];
  const lat=low?[-1,0,1]:[-1,-.95,-.63,0,.63,.95,1];
  function row([z,y,w]){return lat.map(t=>[w*t,y+(1-t*t)*.038,z+(1-t*t)*.084*Math.max(-1,Math.min(1,z-.15))]);}
  sheet('paint',path.slice(2,7).map(p=>row(p)),'#ffffff');
  for(const [a,b] of [[0,1],[6,7]]){
    const A=path[a],B=path[a+1],C=path[b+1];
    if(!a){sheet('paint',[row(A),row(B)],'#ffffff');sheet('glass',[row(B),row(C)],i=>i?'#364655':'#091320');}
    else {sheet('glass',[row(A),row(B)],i=>i?'#101422':'#334558');sheet('paint',[row(B),row(C)],'#ffffff');}
  }
  for(const s of [-1,1]){
    const edge=path.map(([z,y,w])=>[s*w,y,z]);
    const base=path.map(([z])=>[s*(width(z)-.072),top(z)-.029,z]);
    sheet('glass',edge.map((p,i)=>[base[i],p.map((x,j)=>.5*(x+base[i][j])+(j?0:s*.018)),p]),(i,j)=>j?'#253042':'#0a1119',s>0);
    if(!low){
      for(const [i,j] of [[0,2],[6,8]])beam('paint',edge[i],edge[j],i===0?.036:.056,'#ffffff');
      beam('paint',edge[2],edge[3],.038,'#ffffff');beam('paint',edge[5],edge[6],.036,'#ffffff');
      for(let j=3;j<=4;j++)beam('paint',edge[j],edge[j+1],.035,'#ffffff');
      for(let j=1;j<base.length;j++)beam('trim',base[j-1],base[j],.013,chrome);
      const pillar=sport?.524:.211;beam('trim',[s*(width(pillar)-.064),top(pillar)-.022,pillar],[s*roofW,Roof,pillar+.025],.045,dark);
      if(suv)beam('trim',[s*.91,top(1.23),1.23],[s*roofW,Roof,1.23],.042,dark);
      if(suv)beam('trim',[s*.69,H-.006,apex+.1],[s*.69,H-.006,aft-.06],.025,chrome);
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
    }
  }
  // Curved fascia panels follow the bumper including the swept corner lights.
  function stripe(k,front,x0,x1,y0,y1,h0,h1,depth,color) {
    const rows=[],n=low?2:Math.max(1,Math.ceil(Math.abs(x1-x0)*8));
    for(let i=0;i<=n;i++) {
      const t=i/n,x=x0+(x1-x0)*t, y=y0+(y1-y0)*t+rise, h=h0+(h1-h0)*t;
      rows.push([-.5,.5].map(a=>[x,y+a*h,sweep(x,front?nose:rear,y+a*h)+(front?-depth:depth)]));
    }
    sheet(k,rows,color,(x1<x0)!==front);
  }
  const grille=sport?.44:suv?.565:.5, gw=suv?.59:.492;
  stripe('trim',true,-gw,gw,grille,grille,.155,.155,.009,chrome);
  stripe('trim',true,-gw+.011,gw-.011,grille,grille,.148,.148,.017,dark);
  stripe('trim',true,-.57,.57,.316,.316,.121,.121,.012,dark);
  stripe('trim',false,-.745,.745,.307,.307,.133,.133,.012,dark);
  stripe('trim',false,-.256,.256,.61,.61,.194,.194,.018,dark);
  stripe('trim',false,-.242,.242,.61,.61,.174,.174,.023,'#e1d8be');
  if(!low){
    for(let i=0;i<4;i++)stripe('trim',true,-gw+.026,gw-.026,grille-.048+i*.032,grille-.048+i*.032,.012,.012,.024,i===3?chrome:'#414854');
    for(let i=0;i<3;i++)stripe('trim',true,-.544,.544,.277+i*.035,.277+i*.035,.008,.008,.019,'#32343c');
    for(let i=-6;i<=6;i++)stripe('trim',true,i*.064-.004,i*.064+.004,grille,grille,.13,.13,.022,'#2a2a2b');
    for(const front of [true,false]){
      const y=(front?grille:.783)+rise,z=sweep(0,front?nose:rear,y)+(front?-.026:.012);
      const mark=new T.SphereGeometry(1,10,6);mark.scale(.068,.042,.024);part('trim',mark,[0,y,z],chrome);
      block('trim',0,y,z+(front?-.024:.024),.08,.026,.008,'#0c1825');
    }
    stripe('trim',false,-.24,.24,.673,.673,.031,.031,.026,'#588896');
    // Stamped license characters.
    ['abcefg','abdeg','abdg','abfg','acdefg','bce'].forEach((letter,j)=>{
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
    lens(true,'trim',.367,.795,f,.081,.155,.026,'#070d17');
    lens(true,'trim',.398,.788,f,.052,.125,.032,'#4d515b');
    lens(true,'lights',.416,.774,f-.017,.013,.026,.036,'#ffe8b5');
    lens(true,'lights',.754,.792,f,.049,.097,.039,'#ff9428');
    lens(false,'trim',.329,.836,r,.065,.166,.019,'#490912');
    lens(false,'lights',.362,.812,r+.011,.014,.028,.028,'#ff3622');
    lens(false,'lights',.53,.81,r-.012,.012,.018,.028,'#ff2310');
    if(moving){
      lens(false,'brake',.349,.822,r+.013,.045,.112,.046,'#ff2110');
      lens(false,'brake',.383,.756,r+.022,.017,.024,.051,'#ffb486');
      // The centre repeater sits on the trailing edge below the glass.
      if(s>0)stripe('brake',false,-.201,.201,.804,.804,.036,.036,.044,'#ff3217');
    }
    lens(false,'trim',.422,.676,r-.019,.023,.028,.029,'#ced4d8',-.004);
    if(!low){
      lens(true,'trim',.593,.76,.392,.182,.123,.021,dark);
      lens(true,'trim',.645,.747,.425,.012,.012,.026,chrome);
      lens(true,'lights',.651,.736,.389,.021,.024,.027,'#fff6dc');
      lens(false,'trim',.477,.68,.289,.076,.073,.023,chrome);
      lens(false,'trim',.489,.665,.289,.059,.056,.028,dark);
      lens(false,'lights',.65,.762,.393,.017,.024,.024,'#a1240d');
      for(const x of [.576,.694]){
        const hy=f+.029+rise;
        const bulb=new T.SphereGeometry(1,10,6);bulb.scale(.049,.041,.025);
        const z=sweep(x,nose,hy)-.042;
        part('trim',bulb,[x*s,hy,z],chrome);
        const lamp=new T.SphereGeometry(1,8,4);lamp.scale(.036,.031,.013);
        part('lights',lamp,[x*s,hy,z-.018],'#fff4dd');
      }
      beam('lights',[s*.778,f+.026+rise,sweep(.778,nose,f+rise)-.01],[s*(width(nose+.21)+.003),f+.062+rise,nose+.22],.017,'#cb631e');
      beam('lights',[s*.8,r+.03+rise,sweep(.8,rear,r+rise)+.018],[s*(width(rear-.31)+.002),r+.049+rise,rear-.31],.021,'#a62616');
    }
  }
  for(const z of [frontAxle,rearAxle])for(const s of [-1,1]){
    const x=s*(width(z)-.108), face=x+s*.097;
    wheelZ=z;
    function disk(r,h,x0,color,res=low?8:16){part('trim',new T.CylinderGeometry(r,r,h,res),[x0,tire,z],color,[0,0,Math.PI/2])}
    if(low){
      disk(tire,.205,x,rubber);disk(tire*.645,.018,face+s*.007,chrome);
    }else{
      // One continuous radial section from the inner shoulder through the
      // tread, sidewall, rolled lip, recess and brake disk. Radius and
      // axial offsets are in tire-relative units and metres respectively.
      const lip=suv?.594:sport?.687:.643;
      const profile=[
        [.84,-.107,'#090a0d'],[.97,-.091,rubber],[1,-.068,'#171719'],
        [1,.063,'#171815'],[.987,.086,'#1c1c1e'],[.943,.104,'#0e1114'],
        [.84,.113,'#191a20'],[lip+.036,.107,'#0c0d0f'],[lip+.025,.110,'#38383a'],
        [lip,.115,'#a4a8ae'],[lip-.035,.115,'#bcc2cc'],[lip-.056,.094,'#2d3034'],
        [lip-.056,.041,'#0e1114'],[lip-.119,.041,'#191a1c'],[lip-.12,.048,'#575656'],
        [.19,.051,'#27282a'],[.01,.058,'#1b1a1e']
      ];
      const rimSteps=20,sections=[];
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
      const patch=[];
      for(const size of [.008,.55,1]){
        const row=[];
        for(let i=0;i<=10;i++){
          const a=i*Math.PI/5;
          row.push([x+.243*size*Math.cos(a),.019,z+.364*size*Math.sin(a)]);
        }
        patch.push(row);
      }
      sheet('shade',patch,i=>['#0b0709',1,[.93,.75,0][i]],true);
    }
    wheelZ=0;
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
      sheet('shade',glow,i=>[hue,1,[.28,.157,.046,0][i]],front);
      sheet('shade',bounce,i=>[hue,1,[front?.24:.15,.14,.05,0][i]],true);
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
  if(!paints.has(color))paints.set(color,clearcoat(new T.MeshStandardMaterial({color,vertexColors:true,roughness:.195,metalness:.32,envMapIntensity:1.02})));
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
