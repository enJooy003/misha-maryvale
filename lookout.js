import * as T from './vendor/three.js';

const tau=Math.PI*2;
const seeded=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

function painted(w,h,paint,repeat=false){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  paint(c.getContext('2d'),seeded(2813));
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  if(repeat)map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;return map;
}

// Periodic strata, granules and fractures. The grain drives the relief
// as well as the albedo, so the highlights follow the rock as the lens orbits.
function sandstone(n){
  return painted(n,n,(g,rnd)=>{
    const image=g.getImageData(0,0,n,n),rgba=image.data;
    const value=new Float32Array(n*n);
    for(let k=4;k<=n;k*=2){
      const size=n/k,amp=17+1.6*Math.log2(k);
      const grid=Float32Array.from({length:k*k},()=>rnd()-.5);
      for(let y=0;y<n;y++){
        const a=y/size|0,b=(a+1)%k,v=y/size-a;
        for(let x=0;x<n;x++){
          const i=x/size|0,j=(i+1)%k,u=x/size-i;
          value[y*n+x]+=amp*((grid[a*k+i]*(1-u)+grid[a*k+j]*u)*(1-v)+
            (grid[b*k+i]*(1-u)+grid[b*k+j]*u)*v);
        }
      }
    }
    for(let i=0;i<value.length;i++){
      const delta=value[i],j=i*4;
      const seam=Math.sin((i%n)*tau*4/n+(i/n|0)*tau*17/n+.045*delta);
      const lum=94+delta+seam*6+(rnd()-.5)*35-(seam<-.94?16:0);
      rgba[j]=lum+12;rgba[j+1]=lum*.86+3;rgba[j+2]=lum*.79+1;rgba[j+3]=255;
    }
    g.putImageData(image,0,0);
    for(let i=0;i<25;i++){
      let x=rnd()*n,y=rnd()*n;
      const length=(8+rnd()*24)|0,dx=(rnd()-.5)*n*.027;
      g.beginPath();g.moveTo(x,y);
      for(let j=0;j<length;j++){
        x+=dx+(rnd()-.5)*n*.018;y+=(rnd()-.3)*n*.009;
        g.lineTo(x,y);
      }
      g.strokeStyle='#211827ad';g.lineWidth=.6+rnd()*1.5;g.stroke();
      g.translate(0,-1.3);g.strokeStyle='#dbb18461';g.lineWidth=.7;g.stroke();g.translate(0,1.3);
    }
  },true);
}

function leafMask(){
  return painted(128,256,(g,rnd)=>{
    g.fillStyle='white';
    g.fillRect(62,0,4,256);
    for(let s of [-1,1])for(let i=0;i<49;i++){
      const t=i/49,y=253-t*236;
      const w=s*(.72+.28*rnd())*61*Math.sin((.08+.91*t)*Math.PI)**.62;
      const dy=-4-rnd()*19;
      g.beginPath();g.moveTo(64,y+4);g.lineTo(64+w*.57,y+dy*.6+3);
      g.lineTo(64+w,y+dy);g.lineTo(64+w*.4,y+dy*.44-4);
      g.lineTo(64,y-3);g.fill();
    }
  });
}

class Surface{
  constructor(){this.p=[];this.c=[];this.uv=[];this.i=[]}
  point(x,y,z,color,scale=1,u=x*.9+y*.35,v=z*.91+y*.67){
    const c=new T.Color(color).multiplyScalar(scale);
    this.p.push(x,y,z);this.c.push(c.r,c.g,c.b);this.uv.push(u,v);
    return this.p.length/3-1;
  }
  quad(a,b,c,d){this.i.push(a,b,d,b,c,d)}
  mesh(name,material){
    const geo=new T.BufferGeometry();
    for(const [key,data,size] of [['position',this.p,3],['color',this.c,3],['uv',this.uv,2]])
      geo.setAttribute(key,new T.Float32BufferAttribute(data,size));
    geo.setIndex(this.i);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.name='Maryvale • '+name;return mesh;
  }
}

function ledge(software){
  const b=new Surface(),rnd=seeded(47732);
  const nx=software?36:68,nz=software?24:40;
  for(let i=0;i<=nx;i++){
    const x=(i/nx-.5)*6.8;
    const edge=-.66+.079*Math.sin(x*6)+.047*Math.sin(x*2)-.08*rnd();
    for(let j=0;j<=nz;j++){
      const z=edge+j/nz*3.7;
      const r=Math.hypot(x,z*.84),outside=Math.min(1,Math.max(0,(r-.33)*3.3));
      const y=-.004+outside*(.031*Math.sin(x*7+z*2)+.029*(rnd()-.5)+.013*Math.sin(z*12+x))-
        Math.max(0,Math.abs(x)-1.2)*.24;
      const shade=.56+.34*outside+.23*rnd();
      const p=b.point(x,y,z,'#f1e7de',shade);
      if(i&&j)b.quad(p-nz-2,p-nz-1,p,p-1);
    }
  }
  // Broken slate at the lip. Each fragment has its own tilted crown and
  // bevel, with an occluded base extending down into the larger shelf.
  for(let i=0;i<(software?100:190);i++){
    const a=rnd()*tau,r=.53+1.5*rnd(),x=r*Math.sin(a),z=Math.max(-.57,r*Math.cos(a));
    if(Math.hypot(x,z)<.51)continue;
    const h=.01+.125*rnd()**3,w=h*(1.53+2.01*rnd()),d=h*(1.25+1.39*rnd());
    const slope=Math.max(0,Math.abs(x)-1.2)*.24;
    const col=['#c8afad','#e6cebc','#a3a2aa','#cac7c9','#ad998a'][i%5];
    const top=b.point(x,h*.93-slope,z,col,1.1),ring=[];
    for(let j=0;j<6;j++){
      const t=a+j*tau/6,dx=Math.sin(t)*w*(.46+rnd()*.69),dz=Math.cos(t)*d*(.54+rnd()*.48);
      ring.push([b.point(x+dx*.62,h*(.48+.38*rnd())-slope,z+dz*.59,col,.66+.44*rnd()),
        b.point(x+dx,h*.12-slope,z+dz,col,.38),
        b.point(x+dx*1.14,-.066-slope,z+dz*1.17,col,.12)]);
    }
    for(let j=0;j<6;j++){
      const [u,v,w]=ring[j],[q,s,t]=ring[(j+1)%6];
      b.i.push(top,u,q);b.quad(u,v,s,q);b.quad(v,w,t,s);
    }
  }
  const map=sandstone(software?256:512);
  const mesh=b.mesh('sandstone',new T.MeshStandardMaterial({map,vertexColors:true,
    side:T.DoubleSide,roughness:.89,bumpMap:map,bumpScale:.012}));
  mesh.receiveShadow=true;mesh.userData.floor=true;
  return mesh;
}

export function addLookout(scene,software=false){
  const stem=new Surface(),leaves=new Surface(),rnd=seeded(3628);
  function palm(x,y,z,size,lean){
    for(let i=0;i<=8;i++){
      const t=i/8,h=y-9*(1-t)*size,w=(.17-.066*t)*size;
      for(let j=0;j<=6;j++){
        const angle=tau*j/6;
        const p=stem.point(x+lean*(1-t*t)+w*Math.sin(angle),h,z+w*Math.cos(angle),'#26191d',.56+.61*t);
        if(i&&j)stem.quad(p-8,p-7,p,p-1);
      }
    }
    for(let i=0;i<30;i++){
      const angle=i*2.39996+rnd()*.32,s=Math.sin(angle),c=Math.cos(angle);
      const droop=i/30,k=.97+1.33*rnd(),height=1.56-droop*2.55;
      const span=size*(.35+.19*rnd());
      for(let j=0;j<=5;j++)for(let side of [-1,1]){
        const v=j/5,w=side*span,reach=size*k*(v-.22*v*v);
        const h=size*(v*height+.6*v-1.09*v*v)+w*Math.sin(i)*.56;
        const p=leaves.point(x+reach*s+w*c,y+h,z+reach*c-w*s,
          i<22?'#17161d':'#291a1b',.58+.59*rnd(),side<0?0:1,v);
        if(j&&side>0)leaves.quad(p-3,p-2,p,p-1);
      }
    }
  }
  palm(7.25,1.17,-11.6,1.16,.52);
  palm(9.4,-.54,-18.5,.87,-.58);
  // Rim-lit bunchgrass grows in the cracks well clear of the paws.
  for(let i=0;i<15;i++){
    const x=(i%2?1:-1)*(.93+rnd()*.97),z=-.52+rnd()*.83;
    const y=-Math.max(0,Math.abs(x)-1.2)*.24;
    for(let j=0;j<20;j++){
      const a=rnd()*tau,h=.035+.16*rnd(),dx=Math.sin(a)*.12,dz=Math.cos(a)*.09;
      const u=stem.point(x,y-.05,z,'#25151b'),v=stem.point(x+.013,y-.05,z+.009,'#281b1a');
      const p=stem.point(x+dx,y+h,z+dz,j%3?'#72502d':'#c48f4e');stem.i.push(u,v,p);
    }
  }
  const meshes=[ledge(software),
    stem.mesh('rim',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})),
    leaves.mesh('palms',new T.MeshBasicMaterial({map:leafMask(),vertexColors:true,
      side:T.DoubleSide,alphaTest:.32,alphaToCoverage:true}))];
  scene.add(...meshes);return meshes;
}
