import * as T from './vendor/three.js';
import {printMaterial,signArt,welcomeArt} from './materials.js?v=0.6.0';

// Each surface family is issued in one draw. UVs are dimensioned in metres so
// adjacent buildings, sidewalks and strips of asphalt keep the same texel scale.
export class Streets {
  constructor(scene,mats,software){this.scene=scene;this.mats=mats;this.software=software;this.batches=new Map();this.set(0,0);this.seed=64751;}
  random(){return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296}
  set(x,z,angle=0){this.x=x;this.z=z;this.a=angle;this.c=Math.cos(angle);this.s=Math.sin(angle);}
  point(x,y,z){return [this.x+this.c*x+this.s*z,y,this.z+this.c*z-this.s*x]}
  // Keep the solid footprint in the same local frame as the corresponding
  // mesh. Shop fronts are cardinal, the two billboard feet turn with the sign.
  obstacle(boxes,kind,x,z,w,d,minY,maxY){
    const [wx,,wz]=this.point(x,0,z),c=Math.abs(this.c),s=Math.abs(this.s);
    boxes.push({kind,x:wx,z:wz,w:w*c+d*s,d:w*s+d*c,minY,maxY});
  }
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
    const meshes={};
    for(const [key,batch] of this.batches){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(batch.uv,2));
      geo.setAttribute('color',new T.Float32BufferAttribute(batch.color,3));geo.setIndex(batch.index);geo.computeVertexNormals();geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,this.mats[key]);mesh.name='Maryvale • '+key;
      mesh.castShadow=['wall','brick','solid','metal'].includes(key);mesh.receiveShadow=key!=='shade'&&key!=='lit';
      if(key==='wear'||key==='repair')mesh.renderOrder=-2;
      if(key==='paint')mesh.renderOrder=-1;
      if(key==='shade')mesh.renderOrder=1;if(['road','sidewalk','earth'].includes(key))mesh.userData.floor=true;
      this.scene.add(mesh);meshes[key]=mesh;
    }
    this.batches.clear();
    return meshes;
  }
}
const plotsX=[[-85,-38],[-26,-5.5],[5.5,26],[38,85]],plotsZ=[[-85,-38],[-26,26],[38,85]];
export function groundHeight(x,z) {
  // Fast curb approximation shared by the player, chase camera and NPCs.
  const clearance=Math.min(Math.abs(x)-5.5,Math.abs(Math.abs(x)-32)-6,Math.abs(Math.abs(z)-32)-6);
  return Math.max(0,Math.min(.12,clearance*.85));
}
// The sign, curb and shop patina must not consume the placement generator,
// which is shared by the physics colliders on both rendering paths.
function weather(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function curbDetail(s,half,side,a,b,rnd){
  const inner=side*half,x=side*(half-.016);
  // Individual concrete pours and small chips in the outer lip.
  let start=a;
  while(start<b){
    const end=Math.min(b,start+1.9+rnd()*.8),span=end-start,mid=(end+start)*.5;
    const dx=.012+rnd()*.021,h=.117+rnd()*.008;
    const f=side>0?start:end,t=side>0?end:start;
    s.quad('sidewalk',[inner-side*dx,.008,f],[inner-side*dx,.008,t],
      [inner,h,t],[inner,h,f],['#bcad97','#b4a08c','#d7cbba','#c8b7a3'][Math.floor(rnd()*4)],
      span/2.5,h/2.5,rnd(),rnd(),.46);
    s.flat(inner+side*.11,.128,start+.006,.246,.013,'#675c54');
    if(rnd()<.31){
      const zz=start+span*.57;
      s.flat(x,.129,zz,.054,.083,'#8a7662','sidewalk',1.8);
      s.flat(x+side*.108,.131,zz+.037,.16,.017,'#9b8e7c');
    }
    start=end;
  }
  // Dry Bermuda grass rooting in the seam between the lip and the gutter.
  for(let i=0;i<2;i++){
    const z=(i===0?a+3:b-3)+(rnd()-.5)*2.1;
    s.flat(x,.018,z,.61,1.27,'#c4b8ac','shade');
    for(let k=0;k<37;k++){
      const dz=(rnd()-.5)*.8,xx=x-side*rnd()*.091,zz=z+dz;
      const h=.053+Math.pow(rnd(),2)*.24*(1-.98*Math.abs(dz)),lean=(rnd()-.5)*h*1.41;
      const ext=xx-side*rnd()*h*.9;
      const col=['#847130','#d0a65e','#a59746','#716731','#adab57'][k%5];
      s.quad('stems',[xx-.011,.01,zz-.009],[xx+.011,.01,zz+.009],
        [ext,h,zz+lean],[xx*.56+ext*.44-.009,h*.63,zz+lean*.34],col,1,1,0,0,.32);
    }
  }
}
function climbingVine(s,beam){
  const rnd=weather(949);
  function shoot(x,y,dx,dy,n,depth){
    for(let i=0;i<n;i++){
      const u=x+dx+(rnd()-.5)*.07,v=y+dy+(rnd()-.5)*.04;
      const z=.27+.08*Math.sin(i*.6);
      s.quad('stems',[x-.016,y-.012,z],[x+.016,y+.012,z],[u+.015,v+.012,z],[u-.015,v-.012,z],'#594926');
      for(let j=0;j<4;j++){
        const a=rnd()*6.28,r=.068+rnd()*.103,sx=Math.cos(a)*r,sy=Math.sin(a)*r;
        const tint=['#52602b','#817c2d','#535424','#a59f4f','#777839'][Math.floor(rnd()*5)];
        s.quad('stems',[x,y,z],[x+sx*.48-sy*.39,y+sy*.48+sx*.39,z+.048],
          [x+sx,y+sy,z+rnd()*.166],[x+sx*.57+sy*.42,y+sy*.57-sx*.42,z+.033],tint,1,1,0,0,.43);
      }
      if(depth&&rnd()<.35)shoot(x,y,(rnd()-.5)*.17,rnd()*.12-0.053,5,0);
      x=u;y=v;
    }
  }
  shoot(-1.72,beam,-.085,.009,22,1);
  shoot(-3.31,beam,.001,.067,13,1);
  shoot(-3.58,beam,.028,.05,12,1);
  shoot(3.43,beam,-.09,.011,11,1);
  shoot(3.55,beam,-.019,.051,14,1);
}
export function avenues(s) {
  const rnd=weather(884);
  s.set(0,0);
  // Extend the asphalt past both the fog and the outermost traffic spawn.
  s.flat(0,0,0,480,480,'#e7e4dc','road',3.35);
  for(const [x,z,r,a] of [[-.85,40.5,4.35,.17],[2.65,33.12,3.8,1.24],[-3.29,28.6,4.31,1.65],
    [1.71,12.41,3.5,.51],[-2.8,-7.2,3.2,1.25],[.92,-32.62,5.01,.22],[-32,-17.29,5.42,3.27],
    [32,8.52,4.6,1.1],[12.08,33.1,3.9,.45],[-20.86,32.62,4.64,1.76],[-16.7,-32.55,3.6,.89]]){
    s.set(x,z,a);s.flat(0,.002,0,r,r*.79,'#ffffff','repair');
  }
  s.set(0,0);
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
        if(!s.software)curbDetail(s,half,side,a,b,rnd);
        for(const lane of [.91,2.52]){
          const dx=side*lane,depth=range+.3;
          s.quad('wear',[dx-.33,.003,mid+depth/2],[dx+.33,.003,mid+depth/2],
            [dx+.33,.003,mid-depth/2],[dx-.33,.003,mid-depth/2],'#ffffff',1,range/4);
        }
        const setback=!mode&&road===0&&a===38?4.7:0;
        s.flat(side*.105,.007,mid+setback/2,.073,range-2.9-setback,amber,'paint',3.3);
        for(let v=a+3;v<b-2;v+=5){
          s.flat(side*3.13,.007,v,.077,1.9,paint,'paint',3.3);
          if(!s.software&&v>a+setback)s.flat(side*.11,.015,v,.13,.087,'#dbaf50','lit');
        }
        for(const z of [a+4.4,b-4.4]){
          s.flat(side*(half-.175),.011,z,.305,.93,'#242528');
          if(!s.software)for(let f=-4;f<=4;f++)s.flat(side*(half-.175),.013,z+f*.092,.31,.043,'#514f4d');
          if(!s.software){
            // Fallen leaves collect in the gutters in small uneven patches.
            const rand=i=>Math.abs(Math.sin(z*12.77+side*2.9+road*28.7+i*546.51))%1;
            for(let i=0;i<9;i++){
              const x=side*(half-.09-.57*rand(i+9)**4),y=z+(rand(i)*2-1)*1.85;
              const k=.029+.045*rand(i+36),a=i*2.47,b=Math.sin(a)*k,c=Math.cos(a)*k;
              s.quad('solid',[x-c,.016,y+b],[x+b*.37,.016,y+c*.37],[x+c,.021,y-b],[x-b*.39,.03,y-c*.39],
                ['#a98153','#76522e','#cab283','#6c6236'][i%4]);
            }
          }
        }
      }
      for(const v of [a,b]){
        if(Math.abs(v)>80||(!mode&&road===0&&v===38))continue;const dir=v===a?1:-1;
        s.flat(0,.01,v+dir*1.25,half*2-.82,.13,paint,'paint',3.3);
        for(let j=-5;j<=5;j++)s.flat(j*(half-.78)/5,.006,v-dir*.13,.47,1.7,'#aaa796','paint',3.3);
      }
    }
  }
  // Faded lane guide where traffic enters the boulevard.
  s.set(-1.64,36.76,-.28);
  s.flat(0,.008,0,.13,2.38,'#daa337','paint',3.3);
  s.flat(0,.008,-3.38,.13,2.38,'#daa337','paint',3.3);
  s.set(0,0);
}
export function welcome(s,boxes) {
  // Retain the grounded supports and collision envelopes when replacing the
  // upper span. The print angles towards the traffic entering from the south.
  s.set(8.3,22.7,-.23);
  const steel='#3b3939',rw=7.4,rh=3.68,base=8.31,beam=base-rh*.5-.14;
  for(const x of [-2.58,2.58]) {
    const z=-.265;
    s.box(x,beam/2,z,.33,beam,.32,'#463635','metal',0,.52);
    s.box(x,.25,z,.58,.35,.58,'#aa9782','wall',1,.4);
    s.box(x,1.24,z,.395,1.74,.35,'#393636');s.flat(x,.139,z,1.7,1.2,'#ffffff','shade');
    for(const y of [.5,2.1,beam-.28])s.box(x,y,z,.42,.09,.38,'#272326','metal');
    s.box(x,beam-.044,z,.44,.19,1.38,steel,'metal');
    s.obstacle(boxes,'billboard',x,z,.58,.58,.075,beam);
  }
  s.set(7.45,22.7,-.08);
  if(!s.software)climbingVine(s,beam);
  s.box(0,base,0,rw+.068,rh+.06,.167,steel,'metal');
  s.mats.billboard=s.sign(0,base,.094,rw,rh,welcomeArt()).material;
  s.box(0,beam,-.14,rw+.33,.185,.62,'#312c29','metal');
  for(const y of [base-rh*.5,base+rh*.5-.04])s.box(0,y,-.17,rw+.2,.087,.19,'#393638');
  for(const x of [-3.4,-1.7,0,1.7,3.4])s.box(x,base,-.19,.08,rh+.06,.13,steel);
  for(const x of [-2.51,0,2.51]){
    s.box(x,beam,.43,.045,.055,1.04,steel);
    s.box(x,beam+.051,.81,.39,.09,.26,steel);
    s.box(x,beam+.109,.81,.32,.034,.18,'#ffdea6','lit');
    s.face(x,beam+.158,.82,.96,.41,'#ffe0ae','glow');
  }
  s.set(0,0);
}
const themes=[
  ['#e7d2b7','#6c4033','#25403d','#ffc38e'],['#f5d6b1','#b86646','#8e3126','#ffdeb1'],
  ['#b2cdca','#2d504f','#163e40','#ead29e'],['#dfb599','#533b3a','#9d3727','#ffe6c0'],
  ['#d3bf9e','#70493b','#243340','#e5b55d'],['#ded0c2','#943e2a','#293c4b','#eeeecc']
];
// Crop in native atlas pixels. Keep the edges inside masonry to avoid
// atlas bleed at distant mip levels. The dimensions below also drive the
// positions of frames, awning seams, recessed doors and overhanging balconies.
const shopTypes=[
  {x:0,y:0,top:4,bottom:613,cap:291,hem:359,edge:388,window:549,door:[265,373],glass:[51,585],cloth:'#34584d',sills:[134,321,508],sillY:259},
  {x:627,y:0,top:86,bottom:596,cap:229,hem:287,edge:318,window:525,door:[273,376],glass:[64,575],cloth:'#51453f',sills:[]},
  {x:0,y:627,top:88,bottom:616,cap:306,hem:366,edge:397,window:550,door:[267,373],glass:[46,584],cloth:'#973f31',sills:[130,316,503],sillY:256},
  {x:627,y:627,top:7,bottom:615,cap:264,hem:286,edge:351,window:549,door:[268,371],glass:[65,582],cloth:'#312d2a',sills:[]}
];
function dressBay(s,type,cx,width,h,z,tint,upperStories,mirror,boxes){
  const tile=shopTypes[type],dir=mirror?-1:1;
  const {x:x0,y:y0,top,bottom,cap,hem,edge,window,glass,door}=tile;
  const X=u=>cx+dir*(u-313.5)*width/619;
  const Y=v=>.12+(bottom-v)*h/(bottom-top);
  const W=(a,b)=>Math.abs(X(a)-X(b));
  // Raised thresholds and door surrounds sit in front of the masonry.
  const doorX=X((door[0]+door[1])/2),dw=W(...door);
  s.obstacle(boxes,'porch',doorX,z+.23,dw+.14,.53,.108,.188);
  function panel(l,t,r,b,front,back=front,shade=1,color=tint){
    const x1=mirror?X(r):X(l),x2=mirror?X(l):X(r);
    s.quad('facade',[x1,Y(b),z+front],[x2,Y(b),z+front],[x2,Y(t),z+back],[x1,Y(t),z+back],
      color,(r-l)*dir/1254,(b-t)/1254,(x0+(mirror?r:l))/1254,1-(y0+b)/1254,shade);
  }
  panel(4,top,623,bottom,.01,.01,.78);
  const dark='#342729',frame='#302d2e';
  // A projecting canopy is made from the same material as the original wall.
  const length=type===3?.67:type===1?.96:1.04;
  panel(20,cap,610,hem,length,.025,.79);
  panel(20,hem,610,type===3?hem+11:edge,length+.008,length+.008,.85);
  s.box(cx,Y(hem)-.052,z+length*.5,width*.95,.082,length,tile.cloth);
  s.face(cx,Y(edge)+.035,z+.026,width*.94,.65,'#ffffff','recess',1,-1,0,1);
  if(type===3){
    s.box(cx,Y(265)+.059,z+.36,width*.82,.13,.74,frame,'metal');
    s.box(cx,Y(189),z+.668,width*.82,.066,.059,frame,'metal');
    if(!s.software)for(let k=-8;k<=8;k++)s.box(cx+width*.05*k,Y(227),z+.668,.038,Y(189)-Y(265),.038,frame,'metal');
  }
  if(type===2){
    s.box(cx,Y(92),z+.212,width*.93,.24,.46,'#783f2a');
    panel(43,38,580,80,.51,.065,.73);
    panel(43,78,580,91,.51,.51,.47);
    s.box(cx,(Y(38)+Y(86))*.5,z+.02,width*.82,Y(38)-Y(86),.221,'#a57359','brick',2.4,.74);
  }
  if(!s.software){
    for(const mid of tile.sills){
      const base=Y(tile.sillY);
      s.box(X(mid),base,z+.11,W(0,128),.094,.25,type===2?'#dec7a9':'#8c5c45','wall',1.25);
      s.face(X(mid),base-.105,z+.025,W(0,123),.16,'#ffffff','recess',1,-1,0,1);
      const top=type===2?135:113;
      s.face(X(mid),(base+Y(top))/2,z+.034,W(0,92),Y(top)-base,'#c7ab93','pane');
    }
    for(const off of [29,599]){
      s.box(X(off),Y(hem)-.17,z+.24,.049,.35,.47,frame,'metal');
      s.box(X(off),Y(hem)-.36,z+.13,.049,.27,.25,frame,'metal');
    }
    if(type!==3)for(const off of [119,512]){
      s.box(X(off),Y(hem)-.118,z+.38,.22,.076,.24,'#402f2b','metal');
      s.box(X(off),Y(hem)-.164,z+.38,.15,.035,.15,'#ffb96a','lit');
      s.face(X(off),Y(hem)-.19,z+.52,.93,.69,'#ffba61','glow');
    }
    for(const [a,b] of [[glass[0],door[0]],[door[1],glass[1]]]){
      s.face(X((a+b)*.5),.5*(Y(edge)+Y(window)),z+.042,W(a,b),Y(edge)-Y(window),'#e2c4ac','pane');
      s.box(X((a+b)*.5),Y(window),z+.089,W(a,b),.054,.151,frame,'metal');
    }
    for(const u of door)s.box(X(u),Y(edge)*.5+.056,z+.073,.056,Y(edge)-.12,.123,frame,'metal');
    s.box(X(door[1]-11),1.2,z+.115,.035,.43,.089,'#b79a68','metal');
  }
  s.box(doorX,.148,z+.23,dw+.14,.079,.53,'#c5b39e','sidewalk',2.2);
  // Upper floors reuse only the apartment part of the sheet.
  if(upperStories){
    const upper=Y(top);
    for(let i=0;i<upperStories;i++){
      const span=(tile.cap-top-4)/1254;
      s.face(cx,upper+1.55+i*3.1,z+.01,width,3.1,tint,'facade',.493*dir,span,
        (x0+(mirror?623:4))/1254,1-(y0+tile.cap-4)/1254,.79);
      s.box(cx,upper+i*3.1,z+.065,width,.093,.198,dark);
    }
  }
}
export function storefront(s,entry,id,boxes){
  const [x,z,w,d,h,angle,name]=entry;
  const [wall,trim,bg,fg]=themes[id%themes.length];
  const sideways=Math.abs(Math.sin(angle))>.5,W=sideways?d:w,D=sideways?w:d;
  // The ground floor plinth, glass frames and corner pilasters project
  // 16.5 cm from the rendered wall on all four sides.
  boxes.push({x,z,w:w+.33,d:d+.33,kind:'building',minY:.1,maxY:h+.34});
  s.set(x,z,angle);
  const type=h<7?1:[2,0,3,2,0,1,2,3,0,2,1,0,0,1,1,3][id]??0;
  const brick=type===0||type===3,wallKey=brick?'brick':'wall',facade=brick?'#f7decf':wall;
  s.box(0,h/2+.1,0,W,h,D,facade,wallKey,brick?2.54:4.7,.54);
  s.box(0,h+.164,0,W+.3,.185,D+.29,brick?'#895544':'#ad795c','wall',2.36);
  s.box(0,h+.288,0,W+.19,.094,D+.18,wall,'wall',2.22);
  const mech=1.1+s.random()*1.8;
  s.box(W*.2,h+.72,1.1,mech*1.7,.93,mech,'#8a847a');
  s.box(W*.2,h+1.24,1.1,mech*1.7+.26,.12,mech+.08,'#524e4b');
  if(id%2===1){s.pole(-W*.31,h+.32,D*.15,.12,1.85,'#504c43');s.pole(-W*.31,h+2.17,D*.15,.23,.22,'#635750');}
  const upperStories=Math.max(0,Math.round((h-7.9)/3.1)),first=h-upperStories*3.1;
  const choices=brick?[0,3]:[1,2];
  for(const side of [0,1,-1,2]){
    s.set(x,z,angle+side*Math.PI/2);
    const span=Math.abs(side)===1?D:W,front=(Math.abs(side)===1?W:D)/2;
    const count=Math.max(1,Math.round(span/(h<7?6.28:7.56))),bay=span/count;
    if(side===2){
      // Service entrances, utility vent, paired drainpipes and unlit back rooms.
      for(let j=0;j<count;j++){
        const cx=(j+.5-count/2)*bay;
        const key=brick?0:2,mask=shopTypes[key];
        if(h>7)s.face(cx,5.94,front+.011,bay,3.09,'#dbccc3','facade',.49,.18,(mask.x+5)/1254,1-(mask.y+288)/1254);
        s.box(cx,1.39,front+.081,1.47,2.54,.166,'#504842','metal');
        s.obstacle(boxes,'door',cx+.49,front+.22,.15,.086,1.21,1.27);
        s.face(cx,1.39,front+.17,1.34,2.46,'#63594d','wall',.51,.94);
        s.box(cx+.49,1.24,front+.22,.15,.057,.086,'#98897c','metal');
        if(!s.software)for(let j=0;j<7;j++)s.box(cx,2+j*.068,front+.207,.82,.039,.061,'#362f2e','metal');
      }
    }else{
      for(let j=0;j<count;j++){
        const cx=(j+.5-count/2)*bay;
        const variant=first<7?1:j===0?type:choices[(j+id)%2];
        const tint=['#fff6ea','#edd7c8','#f5e6db','#e8e3df','#ead9ba'][(id+j+side+6)%5];
        dressBay(s,variant,cx,bay,first,front,tint,upperStories,(id+side+j)%2===0,boxes);
        const tile=shopTypes[variant],mid=.12+(tile.bottom-tile.hem)*first/(tile.bottom-tile.top);
        if(side===0&&j===Math.floor((count-1)/2)){
          const sw=Math.min(bay*.79,5.43),sh=sw*.158,depth=(variant===3?.67:variant===1?.96:1.04);
          s.box(cx,mid+.16,front+depth+.05,sw+.13,sh+.101,.145,'#443634','metal');
          s.sign(cx,mid+.16,front+depth+.135,sw,sh,signArt(name,bg,fg,'store'));
          if(!s.software){
            // Pair of enamel shades on a stepped brass arm; the lit underside
            // and diffuse pools remain attached when viewed from the side.
            const y=mid+.19+sh*.5;
            for(const sign of [-1,1]){
              const u=cx+sign*sw*.286;
              s.box(u,y+.143,front+depth+.203,.046,.054,.91,'#393130','metal');
              s.box(u,y+.063,front+depth+.562,.086,.157,.081,'#856344','metal');
              s.pole(u,y-.056,front+depth+.562,.165,.096,bg,.061);
              s.box(u,y-.069,front+depth+.562,.156,.016,.155,'#ffe9b5','lit');
              s.face(u,y-.079,front+depth+.573,1.11,.67,'#ffb566','glow');
            }
          }
        }
        s.flat(cx,.148,front+1.24,5.4,2.4,'#ffb968','glow');
        if(j>0)s.box(cx-bay/2,h*.5+.1,front+.041,.132,h,.16,trim,'wall',1.42,.63);
      }
    }
    for(const sign of [-1,1]){
      s.box(sign*(span/2-.078),h*.5+.1,front+.075,.16,h,.174,brick?'#b48b74':'#e6d3bf','wall',1.72,.66);
    }
    s.obstacle(boxes,'pipe',-span/2+.298,front+.176,.32,.23,.12,h+.12);
    if(!s.software){
      s.pole(-span/2+.298,.12,front+.144,.051,h,'#8b7b68',.052,7);
      for(let j=0;j<h-1;j+=2.1)s.box(-span/2+.298,j+.62,front+.123,.141,.064,.19,'#664c3d','metal');
    }
    s.box(-span/2+.298,.67,front+.176,.32,.54,.23,'#79766a','metal');
    s.flat(0,.141,front+.32,span,1.36,'#ffffff','recess');
    s.flat(0,.139,front+.39,span*1.2,2.32,'#eee9df','shade');
  }
  s.set(0,0);
}
