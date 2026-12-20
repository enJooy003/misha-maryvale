import * as T from './vendor/three.js';

// Hand-drawn capitals, so the lettering retains its uneven felt-tip strokes
// on a phone even if the user's system has no handwriting fonts installed.
function letterBoard(canvas,rnd){
  const g=canvas.getContext('2d');
  const letters={
    S:'M40 11 Q23 -3 8 12 C-6 34 47 33 38 57 Q27 76 5 60',
    M:'M4 68 L6 5 L23 42 L36 3 L41 69',
    A:'M3 69 L21 3 L41 66 M11 45 L34 44',
    L:'M8 3 L6 67 L38 65',
    D:'M7 68 L6 5 C47 -1 52 62 7 68',
    O:'M22 4 C-3 5 -1 72 22 68 C46 67 44 2 21 4',
    G:'M36 15 C8 -24 -8 68 21 68 Q39 68 38 40 L23 42',
    B:'M7 67 L7 4 C39 -2 48 20 8 32 C51 25 48 64 7 67',
    I:'M17 3 L16 67',
    R:'M6 69 L6 4 C45 -3 44 30 9 34 L41 66',
    E:'M37 5 L6 5 L6 66 L37 66 M5 35 L31 33'
  };
  g.save();g.scale(canvas.width/626,canvas.height/420);g.translate(49,0);g.scale(.735,.98);
  g.lineCap='round';g.lineJoin='round';
  for(const [text,x0,y0] of [['SMALL DOGS',53,102],['BIG DREAMS',73,211]]){
    let x=x0;
    for(const ch of text){
      if(ch===' '){x+=30;continue;}
      g.save();g.translate(x,y0+rnd()*4);g.rotate(rnd()*.12-.06);g.scale(1.03,1.08+rnd()*.09);
      const outline=new Path2D(letters[ch]);
      g.lineWidth=10;g.strokeStyle='#180b0880';g.stroke(outline);
      g.lineWidth=6.9+rnd();g.strokeStyle='#120e10ec';g.stroke(outline);
      g.restore();x+=ch==='I'?29:55;
    }
  }
  g.restore();
}

// One in-game asset contains four distinct materials. Only the paper card
// receives lettering. A separate copy covers the box it is resting against.
function tiles(software,rnd) {
  const tiles={};
  function tile(kind,image){
    const c=document.createElement('canvas'),size=software?512:624;
    c.width=c.height=size;const g=c.getContext('2d');
    const [x,y,tint]={
      card:[0,0,'#a27c5b'],carton:[0,0,'#a27c5b'],iron:[1,0,'#36323b'],
      grit:[0,1,'#433c39'],brick:[1,1,'#3c322e']
    }[kind];
    if(image){
      const w=image.width/2,h=image.height/2;
      g.drawImage(image,x*w+3,y*h+3,w-6,h-6,0,0,size,size);
    }else{
      g.fillStyle=tint;g.fillRect(0,0,size,size);
      for(let j=0;j<size*3;j++){
        g.fillStyle=j%2?'#f2dfba18':'#1b17191a';
        g.fillRect(rnd()*size,rnd()*size,.5+rnd()**3*6,.5+rnd()*3);
      }
    }
    if(kind==='card')letterBoard(c,rnd);
    return c;
  }
  for(const kind of ['card','carton','iron','grit','brick']){
    const tex=new T.CanvasTexture(tile(kind,null));
    tex.anisotropy=8;tex.colorSpace=T.SRGBColorSpace;
    if(kind==='grit'||kind==='brick')tex.wrapS=tex.wrapT=software?T.RepeatWrapping:T.MirroredRepeatWrapping;
    tiles[kind]=new T.MeshStandardMaterial({map:tex,vertexColors:true,
      roughness:kind==='iron'?.49:kind==='grit'?.84:.96,metalness:kind==='iron'?.36:0});
    if(!software){
      tiles[kind].bumpMap=tex;
      tiles[kind].bumpScale=kind==='grit'?.68:kind==='card'?.14:.35;
    }
  }
  const image=new Image();
  image.onload=()=>{
    for(const kind of ['card','carton','iron','grit','brick']){
      const tex=tiles[kind].map;tex.image=tile(kind,image);tex.needsUpdate=true;
    }
  };
  image.src=new URL('./art/alley.webp',import.meta.url).href;
  tiles.rust=new T.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.43});
  tiles.plastic=new T.MeshStandardMaterial({vertexColors:true,roughness:.364,metalness:.22});
  if(!software){
    tiles.plastic.bumpMap=tiles.iron.map;
    tiles.plastic.bumpScale=.79;
    tiles.plastic.flatShading=false;
    tiles.iron.emissiveMap=tiles.iron.map;
    tiles.iron.emissive.set('#9995b3');
    tiles.iron.emissiveIntensity=.49;
  }
  const ao=document.createElement('canvas');
  ao.width=ao.height=96;
  const g=ao.getContext('2d'),fade=g.createRadialGradient(48,48,0,48,48,48);
  for(const [k,v] of [[0,.82],[.36,.74],[.7,.32],[1,0]])fade.addColorStop(k,'rgba(12,9,16,'+v+')');
  g.fillStyle=fade;g.fillRect(0,0,96,96);
  tiles.contact=new T.MeshBasicMaterial({map:new T.CanvasTexture(ao),vertexColors:true,transparent:true,opacity:.91,depthWrite:false});
  tiles.paper=new T.MeshStandardMaterial({map:tiles.carton.map,vertexColors:true,roughness:.9,side:T.DoubleSide});
  tiles.paper.emissiveMap=tiles.carton.map;
  tiles.paper.emissive.set('#696d87');
  tiles.stone=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide});
  return tiles;
}

export function addAlley(scene,software=false){
  let seed=38172;
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const materials=tiles(software,rnd),batches={};
  let origin=new T.Matrix4();
  function frame(x,y,z,yaw=0,pitch=0,roll=0){
    origin.makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
  }
  const v=new T.Vector3(),tint=new T.Color();
  function quad(m,a,b,c,d,col,tw=1,th=1,u=0,w=0,shade=1){
    const batch=batches[m]??={positions:[],uv:[],colors:[],index:[]};
    const n=batch.positions.length/3;
    for(const point of [a,b,c,d]){
      v.fromArray(point).applyMatrix4(origin);batch.positions.push(v.x,v.y,v.z);
    }
    batch.index.push(n,n+1,n+2,n,n+2,n+3);
    batch.uv.push(u,w,u+tw,w,u+tw,w+th,u,w+th);
    tint.set(col);
    for(const k of [shade,shade,1,1])batch.colors.push(k*tint.r,k*tint.g,k*tint.b);
  }
  function box(m,x,y,z,width,height,depth,col){
    const l=x-width/2,r=x+width/2,b=y-height/2,t=y+height/2,f=z+depth/2,k=z-depth/2;
    quad(m,[l,b,f],[r,b,f],[r,t,f],[l,t,f],col,1,1,0,0,.62);
    quad(m,[r,b,k],[l,b,k],[l,t,k],[r,t,k],col);
    quad(m,[l,b,k],[l,b,f],[l,t,f],[l,t,k],col,.41,1,.17,0,.51);
    quad(m,[r,b,f],[r,b,k],[r,t,k],[r,t,f],col,.41,1,.18,0,.51);
    quad(m,[l,t,f],[r,t,f],[r,t,k],[l,t,k],col);
    quad(m,[l,b,k],[r,b,k],[r,b,f],[l,b,f],col);
  }
  function pipe(x,y,z,r,h,col,axis='y'){
    const p=(a,d)=>{
      const s=Math.sin(a)*r,c=Math.cos(a)*r;
      return axis==='y'?[x+s,y+d,z+c]:[x+d,y-s,z+c];
    };
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,b=(i+1)*Math.PI/5;
      quad('rust',p(a,0),p(b,0),p(b,h),p(a,h),col);
    }
  }
  function contact(x,z,w,d){
    const y=.0009;
    quad('contact',[x-w,y,z+d],[x+w,y,z+d],[x+w,y,z-d],[x-w,y,z-d],'#ffffff');
  }
  contact(-.81,-.442,.74,.223);contact(-.5,-.498,.36,.19);contact(-.76,-.88,1.3,.57);
  contact(1.35,-1.21,1.26,.88);contact(1.05,-.56,.72,.24);
  contact(0,-2.81,4,1.85);
  // Near-ground aggregate, a dark return wall and a rain-streaked service
  // recess. Side walls intentionally stop behind the alley's light opening.
  quad('grit',[-6,0,4],[6,0,4],[6,0,-6],[-6,0,-6],'#bdb5b2',9,7.5);
  quad('brick',[-7,-.02,-3.48],[7,-.02,-3.48],[7,4.4,-3.48],[-7,4.4,-3.48],'#646476',6,1.9,0,0,.44);
  for(const side of [-1,1]){
    frame(2.42*side,0,-2,-side*Math.PI/2);
    quad('brick',[-2,0,0],[2,0,0],[2,4,0],[-2,4,0],'#777581',2,2);
    box('rust',0,.096,.04,4,.19,.09,'#312c30');
    for(const x of [-1.4,.51]){
      pipe(x,0,.12,.064,3.8,'#251f22');
      for(const y of [.4,1.6])pipe(x,y,.12,.075,.083,'#645444');
    }
  }
  frame(0,0,-3.44);
  for(const x of [-1.84,-1.7,.98]){
    pipe(x,0,.092,.057,4,'#393337');
    for(const y of [.29,1.18,1.88])pipe(x,y,.092,.066,.062,'#5d4844');
  }
  box('iron',1.72,1.23,.04,1.21,2.4,.04,'#54515b');
  box('rust',1.32,1.14,.085,.03,.19,.05,'#886446');

  // Refuse container. The rolled edge, wheels, gussets and handle have
  // independent silhouettes when the player drags the camera.
  frame(1.55,0,-1.38,-.42);
  box('iron',0,.73,0,1.44,1.24,.82,'#ffffff');
  box('rust',0,.139,.01,1.49,.072,.85,'#373338');
  box('rust',0,1.349,0,1.54,.069,.89,'#51494b');
  box('iron',0,1.399,0,1.56,.038,.87,'#a5a4ae');
  for(const side of [-1,1]){
    box('rust',.7*side,.753,.407,.031,1.16,.038,'#615755');
    pipe(.62*side,1.4,.31,.026,.29,'#494144');
    box('plastic',.6*side,.067,.22,.11,.134,.093,'#1a1517');
    box('rust',.6*side,.094,.27,.078,.099,.009,'#494548');
    box('rust',.66*side,1.276,.43,.091,.128,.018,'#635956');
  }
  pipe(-.648,1.69,.31,.027,1.295,'#514950','x');
  for(const x of [-.35,-.112,.126,.356])box('rust',x,.753,.412,.018,1.108,.016,'#36353b');

  frame(-1.23,0,-.988,.18);
  box('carton',.02,.405,0,.92,.81,.697,'#8e837a');
  box('carton',-.171,.848,0,.551,.096,.64,'#988467');
  box('rust',.17,.408,.352,.059,.815,.005,'#5e493a');
  frame(-.745,.273,-.49,.38,-.238,-.04);
  // A sparse folded surface preserves continuous UVs across the crease.
  const cols=18,rows=9;
  const corners=Array.from({length:rows+1},(_,j)=>Array.from({length:cols+1},(_,i)=>{
    const u=i/cols-.5,w=j/rows-.5;
    return [u*.948+(i===0||i===cols?(rnd()-.5)*.021:0),
      w*.58-(1-j/rows)*(.019-.035*u)+(j===0||j===rows?(rnd()-.5)*.023:0),
      .014*Math.sin(6*u)+.007*Math.cos(8*w)+.013*Math.abs(w*2)+rnd()*.004];
  }));
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    quad('card',corners[j][i],corners[j][i+1],corners[j+1][i+1],corners[j+1][i],
      '#e4edf7',1/cols,1/rows,i/cols,j/rows,.989);
  }
  for(let i=0;i<cols;i++){
    const a=corners[rows][i],b=corners[rows][i+1],back=p=>[p[0],p[1],p[2]-.009];
    quad('stone',a,b,back(b),back(a),'#b79673');
  }

  // Distorted low-poly rings suggest a cinched, glossy trash bag. Random
  // folds vary azimuthally so moving the camera changes the highlights.
  function bag(x,z,r,h){
    frame(x,0,z,rnd()*3);
    const count=software?19:34,n=software?10:17;
    const seam=Array.from({length:count},()=>rnd()*.32+.68);
    const line=[.7,.935,.98,1,.96,.93,.8,.67,.42,.16,.085,.19];
    let last;
    for(let j=0;j<=n;j++){
      const u=j/n*(line.length-1),k=Math.min(line.length-2,Math.floor(u)),height=j/n;
      const width=line[k]+(u-k)*(line[k+1]-line[k]);
      const ring=seam.map((shape,i)=>{
        const a=i/count*Math.PI*2+height*.31+.086*Math.sin(i+height*4);
        const q=r*shape*width*(.72+rnd()*.44);
        return [q*Math.sin(a)-.17*height*r,(height+(j>0?rnd()-.5:0)*.06)*h,q*Math.cos(a)];
      });
      if(last)for(let i=0;i<ring.length;i++){
        const next=(i+1)%ring.length;
        quad('plastic',last[i],last[next],ring[next],ring[i],i%3?'#3e3a42':'#292632',1/count,1/n,i/count,height-1/n);
      }
      last=ring;
    }
    const tie=[-.18*r,h*.96,0];
    last.forEach((v,i)=>quad('plastic',v,last[(i+1)%count],tie,tie,'#36323a'));
  }
  bag(.882,-.48,.237,.309);bag(1.21,-.54,.38,.45);bag(-.45,-1.37,.32,.54);
  // Torn paper and gravel, kept outside of the paw contact patch.
  for(let i=0;i<(software?146:285);i++){
    const x=(rnd()-.5)*3.94,z=rnd()*2.13-1.34;
    if(Math.abs(x)<.33&&z>-.58&&z<.51)continue;
    const r=.009+rnd()**5*(Math.abs(x)<.66?.036:.094);
    frame(x,.001,z,rnd()*6.28);
    if(r>.028)contact(0,0,r*1.6,r*1.23);
    if(i%11===0){
      const w=r+.044,k=rnd()*.03;
      quad('paper',[-w,.002,w*.47],[.1*w,k,w*.5],[0,.008,-w*.5],[-w,.002,-w*.61],'#b9d1ff',.24,.5,.13,.06);
      quad('paper',[.1*w,k,w*.5],[w,.001,w*.5],[.82*w,.009,-w*.45],[0,.008,-w*.5],'#9bbee5',.24,.5,.37,.06);
    }else{
      const col=['#513b2f','#262329','#715947','#493e39','#3c3338'][i%5];
      const p=[-r,0,r*.58],q=[r*.97,0,r*.55],m=[r*.75,.04*r,-r*.76],n=[-r*.64,0,-r*.41],t=[r*.18,r*(.31+rnd()*.57),0];
      quad('stone',p,q,t,t,col);quad('stone',q,m,t,t,col);quad('stone',m,n,t,t,col);quad('stone',n,p,t,t,col);
    }
  }
  for(const [key,batch] of Object.entries(batches)){
    const geo=new T.BufferGeometry();
    for(const [attr,src,size] of [['position',batch.positions,3],['uv',batch.uv,2],['color',batch.colors,3]])
      geo.setAttribute(attr,new T.Float32BufferAttribute(src,size));
    geo.setIndex(batch.index);geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,materials[key]);mesh.name='Maryvale • alley '+key;
    mesh.castShadow=['card','carton','plastic','stone'].includes(key);
    mesh.receiveShadow=key!=='contact';
    if(key==='grit')mesh.userData.floor=true;
    if(key==='card')mesh.userData.sign=true;
    scene.add(mesh);
  }
}
