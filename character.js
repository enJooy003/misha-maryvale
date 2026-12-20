import * as T from './vendor/three.js';

// Local axes: up +Y, muzzle -Z. All geometry is made once, then posed about
// the neck, shoulders, hips, elbows, hocks, paws, ear roots and tail base.
const {abs, sin, cos, sqrt, PI, max, min, atan2} = Math;
const V = (x=0, y=0, z=0) => new T.Vector3(x,y,z);
const lerp = (a,b,t) => a+(b-a)*t;
const clamp = x => max(0,min(1,x));
// Interleave profile stations with cubic midpoints. Reuse the same profiles
// when growing fur to keep roots just under the smoothed skin.
function smooth(points){
  const sections=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[max(0,i-1)],b=points[i],c=points[i+1],d=points[min(points.length-1,i+2)];
    sections.push(b,b.map((v,j)=>j===0?(b[j]+c[j])*.5:(9*(v+c[j])-a[j]-d[j])*.0625));
  }
  sections.push(points[points.length-1]);
  return sections;
}
const swatches = new Map();
function shade(rgb) {
  if (rgb.isColor) return rgb;
  if (!swatches.has(rgb)) swatches.set(rgb,new T.Color(rgb));
  return swatches.get(rgb);
}
const tint = (a,b,w) => shade(a).clone().lerp(shade(b),clamp(w));
const gain = (c,s) => shade(c).clone().multiplyScalar(s);
function joint(parent,name,x=0,y=0,z=0) {
  const g = new T.Group();
  g.position.set(x,y,z);
  g.name=name;
  if(parent) parent.add(g);
  return g;
}

// One shared atlas for the undercoat and translucent guard hairs. Normalize
// each swatch separately so the vertex paint can vary within a continuous
// patch of photographed hair. Geometry retains its paint if the file is absent.
let coatAtlas,espresso;
function forehead(){
  if(!espresso&&typeof Image!=='undefined'){
    espresso=new T.TextureLoader().load(new URL('./art/espresso.webp',import.meta.url).href);
    espresso.colorSpace=T.SRGBColorSpace;
    espresso.anisotropy=4;
  }
  return espresso||null;
}
function dress(materials){
  if(typeof Image==='undefined' || typeof document==='undefined')return;
  if(!coatAtlas)coatAtlas=new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>{
      const canvas=document.createElement('canvas');
      const n=min(640,Math.floor(min(image.width,image.height)/2));
      canvas.width=canvas.height=n*2;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx){resolve(null);return;}
      ctx.drawImage(image,0,0,n*2,n*2);
      for(let piece=0;piece<4;piece++){
        const x=(piece%2)*n,y=(piece>>1)*n;
        const patch=ctx.getImageData(x,y,n,n),a=patch.data;
        let sum=0,squares=0,red=0,blue=0;
        for(let i=0;i<a.length;i+=4){
          const l=a[i]*.32+a[i+1]*.54+a[i+2]*.14;
          sum+=l;squares+=l*l;red+=a[i];blue+=a[i+2];
        }
        const mean=sum/(n*n),std=sqrt(max(1,squares/(n*n)-mean*mean));
        const factor=min(4,[32,28,26,22][piece]/std);
        for(let i=0;i<a.length;i+=4){
          const l=a[i]*.32+a[i+1]*.54+a[i+2]*.14;
          const value=151+(l-mean)*factor;
          a[i]=value+(a[i]-red/(n*n)-l+mean)*.48;
          a[i+1]=value;
          a[i+2]=value+(a[i+2]-blue/(n*n)-l+mean)*.48;
          a[i+3]=255;
        }
        ctx.putImageData(patch,x,y);
      }
      const texture=new T.CanvasTexture(canvas);
      texture.colorSpace=T.SRGBColorSpace;
      texture.anisotropy=4;texture.name='Chocolate, sable, tan and cream coat';
      resolve(texture);
    };
    image.onerror=()=>resolve(null);
    image.src=new URL('./art/coat.webp',import.meta.url).href;
  });
  coatAtlas.then(texture=>{
    if(!texture)return;
    for(const material of materials){
      material.map=texture;
      material.color.setRGB(2.86,2.86,2.86);
      material.needsUpdate=true;
    }
  });
}
function swatch(uv,tile,x,y){
  uv.push(.5*(tile%2)+.027+.446*clamp(x),.5*(1-(tile>>1))+.027+.446*clamp(y));
}

// Batch parts that move together. This keeps the number of GPU draw calls
// independent of the number of locks of hair, stitches and facial markings.
class Surface {
  constructor(tile=null) {
    this.p=[];this.c=[];this.i=[];
    this.tile=tile;
    this.uv=tile===null?null:[];
  }
  point(p,c) {
    const k=this.p.length/3, a=shade(c);
    this.p.push(p.x,p.y,p.z); this.c.push(a.r,a.g,a.b);
    return k;
  }
  grid(n,m,fn,reverse=false,wrap=false) {
    const off=this.p.length/3, stride=n+(wrap?0:1);
    for(let i=0;i<=m;i++) for(let j=0;j<stride;j++) {
      const [p,c]=fn(j/n,i/m,i,j);
      this.point(p,c);
      if(this.uv){
        const x=j/n,y=i/m;
        const [u,v]=this.mapping?this.mapping(p,x,y):[wrap?abs(2*x-1):x,y];
        swatch(this.uv,this.tile,u,v);
      }
      if(i===m||j===n) continue;
      const a=off+stride*i+j,b=off+stride*i+(j+1)%stride,d=a+stride,e=b+stride;
      if(reverse) this.i.push(a,d,b,d,e,b); else this.i.push(a,b,d,d,b,e);
    }
  }
  oval(cx,cy,cz,rx,ry,rz,c,n=10,m=7,roll=0) {
    this.grid(n,m,(u,v)=>{
      const h=PI*(v-.5), a=u*2*PI;
      const x=sin(a)*cos(h)*rx,y=sin(h)*ry,z=cos(a)*cos(h)*rz;
      return [V(cx+x*cos(roll)-y*sin(roll),cy+y*cos(roll)+x*sin(roll),cz+z),typeof c==='function'?c(x,y,z):c];
    },false,true);
  }
  // An anatomical profile consists of [axis, centre, horizontal radius,
  // depth radius]. Adjacent sections share normals. No coincident spheres.
  loft(rings,c,alongZ=false,n=16) {
    this.grid(n,rings.length-1,(u,v,k)=>{
      const [l,h,a,b]=rings[k],x=sin(2*PI*u)*a,q=cos(2*PI*u);
      const p=alongZ?V(x,h+b*q,l):V(x,l,h+b*q);
      return [p,typeof c==='function'?c(p,q):c];
    },alongZ,true);
  }
  pipe(points,r,c,n=6) {
    const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)));
    const count=max(1,points.length-1)*2;
    const frame=curve.computeFrenetFrames(count,false);
    this.grid(n,count,(u,v,k)=>{
      const p=curve.getPointAt(v),a=u*2*PI,R=typeof r==='function'?r(v):r;
      p.addScaledVector(frame.normals[k],R*cos(a)).addScaledVector(frame.binormals[k],R*sin(a));
      return [p,typeof c==='function'?c(v):c];
    },false,true);
  }
  attach(parent,mat,name,shadow=true) {
    if(!this.p.length) return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,this.n?4:3));
    if(this.uv)g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.i);
    if(this.n)g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3));
    else g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,mat);mesh.name=name;mesh.castShadow=shadow;
    mesh.receiveShadow=false; parent.add(mesh);return mesh;
  }
}

// A lock has a bent spine, varying width and a continuous normal field.
// Roots are darker; the golden guard hairs catch light along the outline.
class Locks extends Surface {
  constructor(){super(0);this.n=[];this.st=[];}
  add(start,dir,normal,width,colour,rng,fine) {
    const axis=dir.clone().normalize(),side=V().crossVectors(normal,axis);
    if(side.lengthSq()<.00001)side.set(1,0,0);
    side.normalize();
    const stroke=width*(.81+rng()*.39);
    const bend=(rng()-.5)*width*1.6;
    const k=this.p.length/3, length=dir.length();
    const tile=colour.g>.27?3:colour.r>.205?2:colour.r<.071?1:0;
    const u=.098+rng()*.804,v=.48+rng()*.49;
    const span=min(.092,stroke*1.28),drop=min(.46,length*1.25);
    const root=normal.clone().addScaledVector(axis,-.09).normalize();
    const tip=normal.clone().addScaledVector(axis,.23).normalize();
    const put=(p,dx,c,n,t,alpha)=>{
      this.point(p.clone().addScaledVector(side,dx*stroke),c);
      this.c.push(alpha);
      this.n.push(n.x,n.y,n.z);
      swatch(this.uv,tile,u+dx*span,v-drop*t);
      this.st.push(dx,t,fine?-1:u*387.);
    };
    const shade0=gain(colour,.56),shade2=gain(colour,1.53);
    const end=start.clone().add(dir).addScaledVector(side,bend);
    if(fine){
      put(start,1,shade0,root,0,.83);put(start,-1,shade0,root,0,.83);
      put(end,0,shade2,tip,1,.153);this.i.push(k,k+1,k+2);
    }else{
      // The broad lock curves away from the hide, then drapes down.
      // Individual guard hairs break up the translucent feathered edge.
      const mid=start.clone().addScaledVector(dir,.38).addScaledVector(normal,length*.126).addScaledVector(side,-bend*.22);
      const low=start.clone().addScaledVector(dir,.73).addScaledVector(normal,length*.098).addScaledVector(side,bend*.58);
      end.y-=.088*length;
      put(start,1,shade0,root,0,.36);put(start,-1,shade0,root,0,.36);
      put(mid,.98,colour,normal,.38,.77);put(mid,-.98,colour,normal,.38,.77);
      put(low,.64,colour,normal,.73,.46);put(low,-.64,colour,normal,.73,.46);
      put(end,0,shade2,tip,1,.016);
      this.i.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4,k+4,k+3,k+5,k+4,k+5,k+6);
    }
  }
  attach(parent,material,name,coarse){
    const mesh=super.attach(parent,material,name,false);
    if(mesh) {
      mesh.geometry.setAttribute('comb',new T.Float32BufferAttribute(this.st,3));
      mesh.renderOrder=3;
      mesh.userData.webglOnly=true;mesh.userData.softwareFur=coarse;
    }
  }
}

export function dog(color='#28191b', accessory=true) {
  let seed=accessory?1703:6969;
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const brown=accessory?tint(color,'#27191c',.76):shade(color), dark=tint(color,'#120d11',accessory ? .98:.56);
  const sable=accessory?shade('#352426'):tint(color,'#8c6047',.18);
  const honey=accessory?shade('#60413c'):tint(color,'#bc926c',.48);
  const ivory=accessory?'#593c36':'#fff0ce', caramel=accessory?'#3b2624':'#e0c290';
  const baseMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  // Blend tapered tips over the opaque coat. Both sides of a ribbon share
  // the skin normal, so small changes of view cannot flip a hair to black.
  const furMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide,
    transparent:true,depthWrite:false,forceSinglePass:true});
  furMat.onBeforeCompile=shader=>{
    // Fine fibres along each curved lock soften the outline independently
    // of the direction of the underlying fur texture. Fade high frequencies
    // below a pixel to avoid a shimmering fringe while running.
    shader.vertexShader='attribute vec3 comb; varying vec3 vComb;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvComb=comb;');
    shader.fragmentShader='varying vec3 vComb;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(vNormal);
      `)
      .replace('#include <opaque_fragment>', `
        float l = vComb.y;
        float q = vComb.x/max(.03,1.-l);
        float side = abs(q);
        float phase = vComb.x*17.+vComb.z+2.6*l+sin(7.*l+vComb.z);
        float wave = .5+.5*sin(phase)*sin(phase*.47+l);
        float strand = mix(.70,.40+.74*wave,1.-smoothstep(.75,3.8,fwidth(phase)));
        float fine = 1.-step(0.,vComb.z);
        diffuseColor.a*=mix(strand*(1.-smoothstep(.43,1.23,abs(vComb.x)+.31*l)),
          1.-smoothstep(.4,1.45,side)*.44, fine);
        float edge = 1.0 - abs(dot(normal,normalize(vViewPosition)));
        float back = max(0., dot(normal,normalize(mat3(viewMatrix)*vec3(.54,.42,.71))));
        float rim = edge*edge*edge*(.7+fine*.84)*(.7+1.12*l);
        outgoingLight += vec3(.52,.295,.185)*rim*(.23+back*back*1.12);
        // Long, pale guard hairs transmit sky light on the shaded side.
        outgoingLight += vec3(.010,.006,.005)*l*(.58+edge);

        #include <opaque_fragment>
      `);
  };
  dress([baseMat,furMat]);
  const wetMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.29,side:T.DoubleSide});
  const cornea=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.094,clearcoat:.19,
    clearcoatRoughness:.11,ior:1.343,side:T.DoubleSide});
  const mirror=new T.MeshPhysicalMaterial({vertexColors:true,roughness:.065,metalness:.27,
    clearcoat:1,clearcoatRoughness:.038,ior:1.65,side:T.DoubleSide});
  const brightMat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.32,metalness:.54,side:T.DoubleSide,emissive:'#4b2b0a',emissiveIntensity:.19});
  const leather=new T.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.08,side:T.DoubleSide});
  // Direction-independent leather grain uses local position, so it travels
  // with the dog rather than swimming as the orbit camera moves.
  leather.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 patchPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\npatchPos=position;');
    shader.fragmentShader='varying vec3 patchPos;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 cell=fract(patchPos * vec3(15.1,18.3,17.1));
        cell += dot(cell,cell.yxz+17.71);
        float pebble=fract((cell.x+cell.z)*cell.y)-0.5;
        float closeUp=1.0-smoothstep(0.009,0.036,length(fwidth(patchPos)));
        diffuseColor.rgb *= 1.0 + (0.25+closeUp*.39)*pebble;
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor += pebble*.12;
      `);
  };
  const group=joint(null,accessory?'Misha':'Companion'), trunk=joint(group,'Spine');
  const skull=joint(trunk,'Head',0,1.729,-.791), earJoints=[],eyeJoints=[],legs=[];
  const plume=joint(trunk,'Tail',0,1.048,.795);
  // A harness leaves more of the short saddle visible than the evening
  // jacket. The longer undercoat can be hidden without rebuilding any mesh.
  const exposed=accessory?joint(trunk,'Saddle fur'):trunk;
  const batches=new Map();
  const coat=(parent,amount,config) => {
    if(!batches.has(parent))batches.set(parent,[new Locks(),new Locks()]);
    const [tufts,hairs]=batches.get(parent);
    const count=Math.floor(amount*(accessory?1:.33));
    for(let i=0;i<count;i++){
      const coarse=i%9===0;
      const sample=config(rng(),rng(),coarse);if(!sample) continue;
      const [point,normal,dir,length,mix]=sample;
      normal.normalize();
      const broad=parent===plume?(coarse?.043:.0049):(coarse?.023:.0032);
      const brightness=.755+rng()*.39+(rng()<.064 ? .239:0);
      const c=gain(mix,brightness);
      const len=length*(.52+.68*rng())*(coarse ? .74:1.09);
      const ripple=sin(point.y*15+point.x*19+point.z*9);
      dir.x+=(rng()-.5)*.15+.079*ripple;
      dir.z+=(rng()-.5)*.12-.065*ripple;
      dir.y+=(rng()-.5)*.08;
      dir.normalize().multiplyScalar(len);
      (coarse?tufts:hairs).add(point,dir,normal,broad*min(1.15,.42+length*2),c,rng,!coarse);
    }
  };
  function sampleRing(rings,u,v,alongZ=false) {
    const k=min(rings.length-2,Math.floor(v*(rings.length-1))),f=v*(rings.length-1)-k;
    const l=lerp(rings[k][0],rings[k+1][0],f),h=lerp(rings[k][1],rings[k+1][1],f),
          rx=lerp(rings[k][2],rings[k+1][2],f),rz=lerp(rings[k][3],rings[k+1][3],f);
    const a=2*PI*u,dx=sin(a),dz=cos(a);
    const slope=(rings[k+1][1]-rings[k][1])*dz+(rings[k+1][2]-rings[k][2])*dx*dx+(rings[k+1][3]-rings[k][3])*dz*dz;
    const axial=-slope/(rings[k+1][0]-rings[k][0]);
    const n=alongZ?V(dx,dz,axial):V(dx,axial,dz);
    const p=alongZ?V(rx*dx,h+rz*dz,l):V(rx*dx,l,h+rz*dz);
    return [p,n.normalize(),dz];
  }
  const body=new Surface(0), face=new Surface(1),nose=new Surface(),spots=new Surface();
  const ribs=smooth([[-.99,1.17,.01,.015],[-.91,1.145,.24,.315],[-.73,1.085,.367,.454],[-.5,1.048,.425,.506],[-.21,1.029,.405,.465],[.133,1.045,.35,.393],[.398,1.051,.36,.368],[.633,1.036,.404,.389],[.803,1.042,.335,.325],[.903,1.072,.19,.207],[.958,1.1,.01,.01]]);
  const neck=smooth([[.668,-.585,.113,.137],[.884,-.619,.34,.324],[1.135,-.665,.39,.395],[1.358,-.675,.363,.407],[1.55,-.734,.326,.35],[1.735,-.79,.325,.328],[1.891,-.862,.388,.292],[2.033,-.889,.09,.13]]);
  // The white tuft peeks out just below the chest strap. It is not a
  // symmetrical cream bib. Keep a broken outline, offset to Misha's right.
  const chestTuft=(p,c)=>{
    if(!accessory||p.z>-.743)return c;
    const centre=.055+.028*sin(19*p.y)+.018*cos(38*p.x+11*p.y);
    const width=.072+.031*sin(22*p.y+.2);
    const weight=clamp((width-abs(p.x-centre))*16)*clamp((.216-abs(p.y-.868))*7)*clamp((-p.z-.743)*9);
    return tint(c,'#beb5ac',weight*.84);
  };
  const ribColor=(p,q)=>{
    const colour=tint(tint(brown,dark,.31+q*.5),honey,(-q-.69)*.73);
    const chest=clamp((-p.z-.81)*6.06)*clamp((.261-abs(p.x))*4.3)*clamp((p.y-.763)*3.94);
    return chestTuft(p,tint(colour,ivory,.23*chest));
  };
  const neckColor=(p,q)=>{
    const bib=clamp((-q-.77+.038*sin(p.y*27+p.x*11)+.04*cos(p.x*36+p.y*14))*6.22)*clamp((p.y-.845)*2.26)*(.76+.23*sin(p.y*8.15+.61));
    return chestTuft(p,tint(tint(brown,dark,.43+.39*q),sable,bib*.49));
  };
  body.mapping=(p,u,v)=>[.48+.38*p.z+.19*p.x,.5+.74*(p.y-1)-.113*p.z];
  body.loft(ribs,ribColor,true,26);
  body.tile=3;
  body.mapping=(p,u,v)=>[.5+.86*p.x-.17*p.z,.04+.72*(p.y-.65)];
  body.loft(neck,neckColor,false,26);
  coat(trunk,4150,(u,v)=>{
    const [p,n,q]=sampleRing(ribs,u,v,true);
    if(accessory&&q>-.35&&p.z>-.78&&p.z<.484)return;
    const c=tint(ribColor(p,q),sable,.12+rng()*.2);
    return [p,n,V(n.x*.44,n.y*.43-.84,.61+n.z*.33),.187+.133*abs(n.x)+.084*max(0,p.z),c];
  });
  coat(trunk,2850,(u,v)=>{
    const [p,n,q]=sampleRing(neck,u,v);
    if(accessory&&q>.035&&p.y<1.78)return;
    const c=tint(neckColor(p,q),sable,.16);
    return [p,n,V(n.x*.59+.14*sin(p.y*16+n.x*6),-.93,n.z*.42+.129),.138+.136*abs(q)+rng()*.058,c];
  });
  if(accessory) {
    coat(exposed,1670,(u,v)=>{
      const [p,n,q]=sampleRing(ribs,u,v,true);
      if(q<=-.35||p.z<-.8||p.z>.498)return;
      const c=tint(ribColor(p,q),sable,.17);
      return [p,n,V(n.x*.31,n.y*.49-.66,.61+n.z*.28),.201+.111*abs(n.x),c];
    });
    coat(exposed,856,(u,v)=>{
      const [p,n,q]=sampleRing(neck,u,v);
      if(q<.012||p.y>=1.8)return;
      return [p,n,V(n.x*.35,-.84,n.z*.31+.13),.089+.105*abs(q),tint(neckColor(p,q),sable,.15)];
    });
  }
  // Long downward tufts bridge the neck and ribcage on a sitting dog.
  if(accessory)coat(exposed,2260,(u,v)=>{
    const a=PI+(u-.5)*1.97;
    const [p,n,q]=sampleRing(neck,a/(2*PI),.24+.39*v);
    p.z-=.016+.044*(1-v);
    const w=clamp(.215+v*.215-abs(p.x)+sin(54*p.x+v*5)*.031);
    const c=chestTuft(p,tint(brown,sable,clamp((w-.132)*6.13)*(.21+.21*v)));
    return [p,n,V(n.x*.25+.14*sin(p.x*14+v*6),-.93,-.412+v*.34),.219+.189*v,c];
  });
  // The short body coat grows into a much longer, darker collar just below
  // the ears. Relax its curl at the shoulder where it falls into the saddle.
  if(accessory)coat(trunk,2330,(u,v)=>{
    const a=PI+(u-.5)*4.98;
    const [p,n,q]=sampleRing(neck,a/(2*PI),.506+.232*v);
    const lock=sin(14*a-4*v),side=abs(n.x);
    const c=tint(tint(brown,dark,.48+.19*lock),sable,.11+.232*v+.108*lock);
    return [p,n,V(.73*n.x+.20*lock,-.92,.291*n.z+.34*side+.092*lock),
      .262+.175*side+.090*lock+.057*v,c];
  });
  body.attach(trunk,baseMat,'Chest & haunches');
  const dome=smooth([[-.168,-.151,.074,.097],[-.133,-.144,.201,.217],[-.061,-.111,.324,.291],[.071,-.106,.417,.352],[.201,-.088,.463,.424],[.312,-.084,.474,.431],[.42,-.071,.465,.424],[.536,-.05,.425,.384],[.644,-.042,.332,.324],[.712,-.04,.207,.229],[.751,-.04,.128,.139],[.763,-.036,.005,.007]]);
  function faceColor(p,q) {
    const lateral=abs(p.x),lower=clamp((.22-p.y)*6.3);
    const feather=.083*sin(28*p.x+42*p.y)+.066*cos(p.y*49+q*7);
    const cheek=lower*clamp((-q+.018+feather)*1.29);
    const shade0=tint(brown,dark,.33+max(0,q)*.42);
    const brow=clamp(1.21-Math.hypot((lateral-.244)*10,(p.y-.434)*15))*clamp(-q);
    const mask=clamp(1.48-Math.hypot((lateral-.251)*4.8,(p.y-.30)*5.9))*clamp(-q*2);
    return tint(tint(tint(shade0,caramel,cheek*.35),sable,brow*.28),dark,mask);
  }
  face.mapping=(p,u,v)=>[.5+p.x*.78-.20*p.z-.13*p.x*p.y,.22+p.y*.93+.087*p.z];
  if(accessory&&forehead()){
    // The local projection includes only forehead and cheek fur. Keep the
    // animated eyes, lids, nose, jaw and ears on their own separate surfaces.
    const mask=new Surface(),skin=new T.MeshStandardMaterial({
      map:forehead(),vertexColors:true,roughness:.9,side:T.DoubleSide});
    mask.loft(dome,(p,q)=>tint('#f9efea','#aa9997',clamp(.65+q)),false,56);
    mask.uv=[];
    for(let i=0;i<mask.p.length;i+=3){
      const x=mask.p[i],y=mask.p[i+1],z=mask.p[i+2];
      const k=clamp((z+.23)*2.65);
      mask.uv.push(clamp(.5-x*.897*(1-.44*k)),clamp(.5+(y-.287)*.93*(1-k)+.19*k));
    }
    mask.attach(skull,skin,'Chocolate forehead');
  }else face.loft(dome,faceColor,false,40);
  coat(skull,8550,(u,v)=>{
    const [p,n,q]=sampleRing(dome,u,v);
    if(q<-.61&&p.y<.392&&p.y>.194) return;
    const fringe=abs(n.x)*clamp((.6-p.y)*3.2);
    const h=(.071+.22*fringe+.198*max(0,q))*(.93+.07*clamp((p.y+.04)*5))*(1-.45*clamp((-q-.35)*3));
    const c=tint(faceColor(p,q),sable,.012+rng()*.078+max(0,q)*.19);
    return [p,n,V(n.x*(.35+.174*sin(p.y*16)),-.88+1.24*clamp((p.y-.33)*6),.43+.58*n.z),h,c];
  });
  // The white patch stops under Misha's chin. Keep it attached to the
  // moving lower jaw so it always stays below the pink lip.
  const cocoa='#48312d',chestnut='#372426',chinWhite='#e0d9cf';
  face.tile=3;
  face.mapping=p=>[.5+p.x*1.62,.44+p.y*1.76+.47*(p.z+.55)];
  const jaw=joint(skull,'Mandible',0,.031,-.278),chin=joint(jaw,'Chin',0,-.027,.278);
  const lowerMuzzle=new Surface(3);
  lowerMuzzle.mapping=face.mapping;
  lowerMuzzle.oval(0,-.048,-.417,.188,.071,.202,chestnut,22,12);
  // The lip follows the upward curve from the chin to both corners.
  const lip=new Surface();
  lip.pipe([[-.212,-.025,-.501],[-.188,-.029,-.585],[-.157,-.012,-.619],[-.107,.001,-.658],[-.051,.004,-.664],[0,.009,-.657],
    [.051,.004,-.664],[.107,.001,-.658],[.157,-.012,-.619],[.188,-.029,-.585],[.212,-.025,-.501]],t=>.009+.004*sin(t*PI),'#1b0e13',7);
  lip.pipe([[0,.009,-.673],[0,.046,-.683],[0,.097,-.685]],.004,'#25161a',6);
  lip.attach(skull,new T.MeshLambertMaterial({vertexColors:true}),'Lips',false);
  const chinColour=(x,y,z)=>tint(chestnut,chinWhite,
    clamp((-z-.033-.226*abs(x))*14.2)*clamp((.02-y)*25)*clamp((.163-abs(x)) *18));
  lowerMuzzle.oval(0,-.042,-.508,.171,.061,.16,chinColour,26,13);
  lowerMuzzle.attach(chin,baseMat,'Jaw');
  const mouth=new Surface(),cavity=new Surface(),teeth=new Surface();
  const throat=joint(skull,'Gape',0,.031,-.278),tongue=joint(chin,'Tongue');
  cavity.oval(0,-.042,-.213,.188,.078,.131,'#1c0810',24,12);
  cavity.attach(throat,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),'Inside cheeks',false);
  mouth.oval(0,.008,-.513,.181,.027,.161,(x,y,z)=>tint('#281017','#54242b',clamp((-z-.098)*20)),24,10);
  mouth.pipe([[-.176,.012,-.534],[-.122,.016,-.639],[0,.021,-.668],[.122,.016,-.639],[.176,.012,-.534]],
    .012,'#351c1f',8);
  mouth.attach(chin,wetMat,'Lower lip',false);
  const pink=new Surface();
  pink.oval(0,.035,-.536,.115,.029,.141,(x,y,z)=>tint('#260914','#732c3d',
    clamp((.001-z)*6.8)*(.61+.39*clamp(abs(x)*48))),24,12);
  pink.attach(tongue,wetMat,'Tongue tip',false);
  for(const s of [-1,1]){
    teeth.pipe([[s*.101,.014,-.636],[s*.103,.041,-.644],[s*.108,.057,-.64]],
      t=>.001+.014*(1-t*t),'#ac9a90',8);
  }
  teeth.attach(chin,wetMat,'Canines',false);
  coat(chin,1130,(u,v)=>{
    const a=PI*(u-.5),b=PI*(v*.478-.505);
    const n=V(sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.171*n.x,-.042+.061*n.y,-.508+.16*n.z);
    const c=chinColour(.171*n.x,.061*n.y,.16*n.z);
    return [p,n,V(n.x*.42,-.64,n.z*.36),.033+.024*rng(),c];
  });
  const eyeSize=.778;
  cornea.roughness=.207;
  cornea.envMapIntensity=.48;
  cornea.clearcoat=.042;
  cornea.ior=1.278;
  for(const s of [-1,1]) {
    face.tile=3;
    face.oval(.074*s,.094,-.489,.144,.101,.204,(x,y,z)=>{
      const mask=tint(cocoa,chestnut,clamp(.1+y*2.65+abs(x)*2.71));
      const fleck=clamp((.61+z*2.16)+1.55*abs(x)+sin(91*x+49*y)*.073);
      return tint(mask,brown,fleck);
    },26,14,-.095*s);

    face.tile=2;
    // Follow the brow with actual hairs. Avoid overlapping surfaces on the forehead.
    coat(skull,505,(u,v)=>{
      const x=u*.194-.097,y=.446+.026*sin(u*PI)+(.036+.065*sin(u*PI))*(v-.5)-.37*x;
      const p=V(s*(.222+x),y,-.47+.60*x+.018*v+.87*x*x);
      return [p,V(s*.38,.24,-.87),V(s*.58,.07,-.24),.035+.026*v,tint(dark,brown,.15+.62*sin(PI*u)*sin(PI*v))];
    });
    // Longer hairs swept away from the whisker pad.
    coat(skull,543,(u,v)=>{
      const x=.27+u*.16,y=.081+.139*v-.055*u;
      const z=-.119-.439*sqrt(max(.01,1-(x/.459)**2));
      const p=V(x*s,y,z-.002),n=V(s*x/.456,-.066,(z+.116)/.439);
      return [p,n,V(s*.36,-.63,-.23+.46*u),.086+.055*v,tint(brown,dark,clamp(.36+.46*sin(v*PI)-.44*u))];
    });
    // Sideburns feather out from the orbital ridge into the lighter cheek.
    coat(skull,720,(u,v)=>{
      const x=.119+u*.285,y=.143+.09*v+.027*u-.073*sin(PI*u);
      const z=-.098-.414*sqrt(max(.03,1-(x/.478)**2));
      const n=V(s*x/.478,-.22,(z+.098)/.446);
      const warm=clamp(.19+.54*sin(PI*u)*sin(PI*v)+.07*sin(8*u-7*v));
      return [V(x*s,y,z-.007),n,V(.86*s,-.68,.22+.38*u),.106+.115*u,tint(dark,caramel,warm)];
    });
    face.tile=1;
    const eye=joint(skull,'Eyelids',s*.213,.291,-.414);
    eye.rotation.y=-s*.319; eye.rotation.z=s*.081; eye.scale.setScalar(eyeSize); eyeJoints.push(eye);
    const iris=new Surface(),glints=new Surface();
    // A continuous cornea over a dark pupil, coffee iris and limbal ring.
    const orbit=(a,r)=>{
      const x=.14*r*sin(a);
      const y=.126*r*cos(a)*(1-.22*sin(a)**2)+.004*r*r;
      return V(x,y,-.04-.075*sqrt(max(0,1-r*r)));
    };
    iris.grid(48,17,(u,v)=>{
      const a=2*PI*u,r=sin(v*PI*.50),p=orbit(a,r);
      const radial=sin(a*39+cos(a*13)*.75+r*4);
      const amber=tint('#26191b','#594238',clamp(.31-p.y*3.47+.159*radial+.064*sin(31*a-3*r)));
      const edge=clamp((r-.525)*18)*clamp((.923-r)*14);
      const tint0=tint(tint('#100c0c','#291c19',clamp((r-.58)*6)),amber,edge);
      const sky=clamp((p.y-.006+p.x*.18)*21)*clamp((.97-r)*6);
      return [p,tint(tint0,'#727c91',sky*.138)];
    },true,true);
    // Two rounded lid folds cover the eye and meet along the blink.
    // The thin dark lining and reflected sky beneath follow their motion.
    const eyelid=new Surface(0);
    eyelid.mapping=(p,u,v)=>[.5+.93*p.x,.5+1.56*p.y];
    eyelid.grid(40,8,(u,v)=>{
      const a=u*2*PI,sa=sin(a),ca=cos(a);
      const x=sa*(.126+.116*v), y=ca*(.109+.106*v)*(1-.22*sa*sa)+.005;
      const z=-.069-.009*sin(PI*v*2)+.1*v*v+.052*v;
      const p=V(x,y,z);
      const c=tint('#3c2b28',ca>0?'#231615':'#2d2222',v*.74);
      return [p,c];
    },true,true);
    const liner=new Surface();
    for(const upper of [false,true]) {
      const row=Array.from({length:15},(_,j)=>{
        const a=PI*(j/14-.5)+(upper?0:PI),p=orbit(a,.89);
        p.z-=.006;
        return p.toArray();
      });
      liner.pipe(row,t=>(upper?.012:.009)*(.53+.47*sin(PI*t)),t=>tint('#170e0e',upper?'#392c2c':'#2f2324',sin(PI*t)),6);
    }
    liner.attach(eye,wetMat,'Lacrimal edge',false);
    eyelid.attach(eye,baseMat,'Lid folds',false);
    iris.attach(eye,cornea,'Dark amber eyes',false);
    glints.oval(.026,.046,-.112,.008,.006,.003,'#c7c5c6',12,7);
    glints.oval(.046,.037,-.111,.003,.003,.002,'#c7daff',8,5);
    // Soft reflection under the upper lid; wet edge tapers at the tear duct.
    glints.grid(14,2,(u,v)=>{
      const a=(u-.51)*1.25,p=orbit(a,.69+v*.039*sin(u*PI));
      p.z-=.002;
      return [p,tint('#231816','#78869b',sin(u*PI)*.36)];
    });
    glints.attach(eye,brightMat,'Catchlights',false);
    for(let j=0;j<3;j++){
      const x=s*(.117+.022*j),y=.097-.022*j,z=-.688+.017*j;
      spots.oval(x,y,z,.005,.006,.003,'#221819',6,4);
      spots.pipe([[x,y,z],[s*.288,y-.002,z-.016],[s*(.405+.04*j),y-.033-j*.026,z+.012]],v=>.0015*(1-v),'#483b3a',3);
    }
  }
  // A fan of short hairs bridges the two surfaces along the stop.
  coat(skull,640,(u,v)=>{
    const y=.142+v*.171,x=(u-.5)*.25*(1.-v*.44);
    const p=V(x,y,-.659+.117*v+.86*x*x);
    return [p,V(x*1.52,.62,-.52),V(x*3.1,-.28,-.38),.044,
      tint(caramel,brown,.27+v*.72)];
  });
  face.tile=2;
  face.oval(0,.148,-.458,.141,.129,.207,(x,y,z)=>tint(tint(caramel,ivory,.44-abs(x)*4),brown,clamp(.22+y*6-z*2.7)),26,14);
  coat(skull,1950,(u,v)=>{
    const a=PI*u,b=PI*(v-.5),s=rng()<.5?-1:1;
    const n=V(s*sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.074*s+.144*n.x,.094+.102*n.y,-.489+.205*n.z);
    if(p.z<-.6&&p.y>.128)return;
    const c=tint(tint(cocoa,caramel,.26+abs(p.x)*1.27),brown,.28+.36*p.z);
    return [p,n,V(n.x*.82,-.36,n.z*.25+.26*abs(n.x)),.032+.053*abs(n.x),tint(c,caramel,.2+.39*abs(n.x))];
  });
  nose.loft(smooth([[.099,-.679,.012,.016],[.117,-.683,.061,.041],[.151,-.68,.101,.063],[.178,-.677,.111,.068],[.204,-.673,.094,.061],[.222,-.667,.066,.048],[.231,-.662,.009,.011]]),
    (p,q)=>tint('#201418','#382726',clamp(.62+q*.17-p.y)),false,32);
  for(const s of [-1,1]){
    nose.oval(.054*s,.164,-.737,.03,.021,.009,'#020202',18,10,s*.43);
    nose.pipe([[.032*s,.158,-.747],[.048*s,.18,-.744],[.071*s,.187,-.734],[.093*s,.179,-.717],[.104*s,.162,-.7]],
      v=>.003+.004*sin(v*PI),'#2d1f1b',6);
    nose.pipe([[.062*s,.153,-.736],[.088*s,.158,-.721],[.099*s,.163,-.704]],.004,'#090507',5);
  }
  nose.pipe([[0,.105,-.705],[0,.124,-.731],[0,.148,-.744]],.0028,'#0b0706',5);
  wetMat.roughness=.49;
  wetMat.envMapIntensity=.31;
  wetMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 nosePos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nnosePos=position;');
    shader.fragmentShader='varying vec3 nosePos;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 nP=fract(nosePos*vec3(19.34,17.92,16.33));
        nP+=dot(nP,nP.yzx+13.3);
        float pebble=fract((nP.y+nP.z)*nP.x)-.5;
        normal=normalize(normal+vec3(pebble*.165,pebble*.114,0.));
      `);
  };
  const leatherNose=nose.attach(skull,wetMat,'Nose',false);
  leatherNose.scale.x=.864;
  leatherNose.position.y=.013;
  spots.attach(skull,new T.MeshLambertMaterial({vertexColors:true}),'Whiskers',false);
  face.attach(skull,baseMat,'Apple dome & muzzle');
  // Cupped triangular pinnae, with a folded helix and fine hanging ear fringes.
  for(const s of [-1,1]){
    const ear=joint(skull,'Ear',.298*s,.403,-.023);
    earJoints.push(ear);
    const shell=new Surface(1);
    function earPoint(a,v,front){
      const w=(.179+.084*sin(PI*(v+.09)))*((1-v**1.68)**.46)+.01;
      const x=s*(.236*v+.047*sin(PI*v)+w*a),y=.659*v+.033*a*(1-v)-.145*(1-v)-.013*a*a*v;
      const z=lerp(.052,-.007,v)+.125*sin(PI*v)-.187*a*a*(1-v*.94)+.074*a*(1-v);
      const thickness=.008+.047*(1-v);
      return V(x,y,z+(front?-1:1)*thickness);
    }
    for(const front of [true,false]){
      shell.tile=front?0:1;
      shell.mapping=(p,u,v)=>[.08+.7*u+.165*v,v];
      shell.grid(16,16,(u,v)=>{
        const a=u*2-1;
        const c=front?tint(tint('#0e0a0d','#25181c',(1-abs(a))*(.59+.22*sin(PI*v))),dark,clamp((abs(a)-.63)*3.8+max(0,v-.79)*3.9))
          :tint(tint(dark,brown,.49),sable,.22*abs(a)+v*.10);
        return [earPoint(a,v,front),c];
      },s===1?front:!front);
    }
    for(const a of [-1,1]){
      shell.grid(1,16,(u,v)=>[earPoint(a,v,u>.5),tint(sable,honey,.27)],a*s>0);
    }
    shell.grid(1,8,(u,v)=>[earPoint(v*2-1,1,u>.5),sable],s<0);
    // Raised rim and an inner cartilaginous fold along the pinna.
    for(const a of [-1,1]){
      const row=Array.from({length:11},(_,j)=>earPoint(a*(.84+.12*j/10),j/10,true).toArray());
      shell.pipe(row,v=>.008+.017*sin(PI*(v**.67)),v=>tint(dark,brown,.4+.4*v),6);
    }
    shell.pipe([[-.161*s,.014,-.029],[-.048*s,.126,.013],[.111*s,.199,.092],[.152*s,.315,.102]],v=>.013+.029*(1.-v),v=>tint(dark,'#2d191d',.43+.2*sin(PI*v)),7);
    // Pinna filaments curl inwards over the antitragus and partly veil
    // the ear canal. Split the growth along the natural central crease.
    coat(ear,352,(u,v)=>{
      const a=.87-.25*u,b=.12+v*.69;
      const p=earPoint(a,b,true);
      const n=V(.74*s,.03,-.33);
      const colour=tint(dark,brown,.035+.28*u+.02*v);
      return [p,n,V(s*(-.8-.22*u),-.49-.22*v,-.23),.084+.26*(1-v),colour];
    });
    // The top edge folds inwards, catching a few light flyaway hairs.
    coat(ear,480,(u,v)=>{
      const h=.14+.78*v;
      const a=.39+u*.58;
      const p=earPoint(a,h,true);
      const n=V(s*.5,.34,-.76);
      return [p,n,V(-s*(.96-.3*h),-.61+.48*sin(v*9),-.45),.09+.13*(1-v),tint(dark,brown,.15+.42*u)];
    });
    shell.attach(ear,baseMat,'Ear leather');
    coat(ear,1050,(u,v)=>{
      const a=(u<.5?-1:1)*(.87+.13*rng());
      const p=earPoint(a,v,rng()<.62);
      const n=V(s*a*1.14,.39,.025-.12*a);
      const c=tint(tint(dark,brown,.59),sable,.33*rng()+.07);
      return [p,n,V(s*(a*.38-.082),.48,-.11),.044+.085*clamp(.93-v),c];
    });
    // At the tips the fringe fans out, arches and then falls. Nearer the
    // ear roots it drapes over the ruff. Give each curl an independent
    // sweep, splitting it into fine tapering strands in the same fur batch.
    const [bundles,silk]=batches.get(ear),curlCount=accessory?32:12;
    for(let curl=0;curl<curlCount;curl++){
      const t=.084+.89*(curl+rng())/curlCount;
      const fall=clamp(1.44-1.51*t),sweep=.25+.145*rng()-.096*fall;
      const drop=.48*fall+.061+.146*rng(),lift=.032+.067*rng();
      const phase=t*22+1.8*rng(),shade0=tint(dark,sable,.069+.37*rng());
      for(let hair=0;hair<11;hair++){
        const broad=hair<3,locks=broad?bundles:silk;
        const anchor=earPoint(.76+.24*rng(),t+.057*(rng()-.5),false);
        const width=broad?.018:.0036,du=.18+rng()*.57;
        const reach=(broad?.66:.77)+.31*rng();
        const dx=sweep*reach,dy=drop*reach,dz=.074+.189*rng();
        const tone=gain(shade0,.68+.64*rng());
        for(let i=0;i<=5;i++){
          const v=i*.2,arc=sin(PI*v),wave=.022*v*sin(v*8+phase);
          const p=V(anchor.x+s*(dx*v+wave+.055*arc),anchor.y-dy*v+arc*lift+wave,anchor.z+dz*v);
          const n=V(s*(.23+.46*v),.23+.28*arc,.63-v*.36).normalize();
          const ray=V(-dy+lift*PI*cos(PI*v),-s*dx,.044).normalize();
          const c=gain(tone,.54+v*.93),fade=broad?.29:.85;
          const k=locks.p.length/3;
          for(const j of [-1,1]){
            const taper=j*(1-v);
            locks.point(p.clone().addScaledVector(ray,width*taper),c);
            locks.c.push(fade*(1-v*v*.92));
            locks.n.push(n.x,n.y,n.z);
            swatch(locks.uv,1,du+width*taper,.89-.44*v);
            locks.st.push(taper,v,broad?du*309:-1);
          }
          if(i)locks.i.push(k-2,k-1,k,k,k-1,k+1);
        }
      }
    }
    coat(ear,900,(u,v)=>{
      const a=u*.37+.63, t=v*.71;
      const p=earPoint(a,t,true);
      return [p,V(s*.53,.18,-.64),V(s*(.42+v*.47),-.55+.54*sin(v*4.5)+.1*u,.03),.113+.19*(1-v),
        tint(tint(brown,dark,.52),sable,.35+rng()*.41)];
    });
    coat(ear,2550,(u,v)=>{
      const a=u*2-1,front=rng()<.38, b=abs(a);
      const p=earPoint(a,v,front);
      const n=V(s*(.37*a-.21),.16,front?-1:1);
      const fringe=clamp((b-.32)*2)*clamp(1-v*.94);
      const c=tint(tint(brown,dark,.66),sable,.23*fringe+.079*rng()+(!front?.085:0));
      return [p,n,V(s*(a*.31+.124),v<.54?-.74:.32+v*.33,front?-.28:.22),.062+.115*fringe+max(0,.39-v)*.17,c];
    });
  }
  // Distinct front elbows and rear hocks. Paws rotate independently to
  // stay flat on the ground through the support part of the stride.
  for(const s of [-1,1]) for(const hind of [false,true]){
    const hip=joint(trunk,hind?'Hip':'Shoulder',s*(hind ? .271:.287),.931,(hind ? .614:-.584)+s*(hind ? .069:.035));
    const bend=hind?-.136:.083;
    const knee=joint(hip,hind?'Stifle':'Elbow',0,-.418,bend);
    const foot=joint(knee,'Foot',0,-.408,-bend);
    const top=new Surface(0),shank=new Surface(2),paw=new Surface(2);
    top.mapping=(p,u,v)=>[.5+1.01*p.z+.065*p.x,.5+1.02*p.y+.042*p.x];
    shank.mapping=(p,u,v)=>[.5+1.09*p.x-.72*p.z,.71+1.09*p.y+.095*p.x];
    paw.mapping=(p,u,v)=>[.5+p.x*1.78,.65+p.y+p.z*1.13];
    // The top of the thigh recedes under the saddle. The stifle is
    // narrower than the muscle above it, and offset towards the belly.
    const upper=smooth(hind?[
      [-.533,bend,.026,.034],[-.475,bend,.092,.102],[-.387,-.129,.134,.155],
      [-.282,-.083,.165,.22],[-.136,-.031,.197,.282],[.009,-.018,.205,.317],
      [.153,-.016,.199,.298],[.265,-.027,.158,.232],[.343,-.046,.072,.118],[.366,-.052,.014,.025]
    ]:[
      [-.524,bend,.023,.023],[-.475,bend,.094,.1],[-.369,.076,.113,.133],
      [-.214,.044,.141,.174],[-.022,0,.169,.217],[.142,.018,.158,.184],
      [.244,.009,.086,.091],[.277,.009,.012,.012]
    ]);
    const lower=smooth([[-.446,-bend-.015,.081,.081],[-.37,-bend,.094,.104],
      [-.281,hind ? .176:-.062,.081,.088],[-.215,hind ? .183:-.042,.09,.097],
      [-.123,hind ? .137:-.018,.088,.103],[-.052,hind ? .068:-.004,.101,.121],
      [.013,0,.107,.116],[.088,0,.036,.034]]);
    const cinnamon=accessory?'#382521':caramel;
    const toe=accessory?'#55403a':ivory;
    const sock=accessory&&!hind&&s===-1;
    // The left foreleg has an uneven light stocking with islands of the
    // base coat. Its pattern lives in local coordinates so it follows the
    // joint during every stride and is continuous across the ankle.
    const marking=(x,y,z,colour)=>{
      if(!accessory)return colour;
      const top=(sock?.237:hind?-.008:.035)+.016*sin(39*x+16*z)+.011*cos(57*z);
      const spot=.38*sin(49*x-12*y+5*z)+.3*cos(45*y+21*z)+.22*cos(69*z-44*x+23*y)+.16*sin(x*137+y*106);
      const fleck=clamp(.63-2.36*spot);
      const tintAmt=clamp((top-y)*(sock?31:65))*(sock?.018+.93*fleck:hind?.23*fleck:.54*fleck);
      return tint(colour,'#c7c6c7',tintAmt);
    };
    const ankleColor=(p,q)=>marking(p.x,p.y+.408,p.z+bend,
      tint(tint(brown,dark,.24+.26*q),cinnamon,clamp(-p.y*2.9-.04)*(.79-.21*q)));
    const thighColor=(p,q)=>tint(tint(brown,dark,.19*q+.32+max(0,p.y)*.86),cinnamon,clamp(-p.y*3.1-1.08)*.33);
    const blendHip=p=>{
      p.x-=s*clamp((p.y+.11)*2.12)**2*(hind?.126:.071);
      return p;
    };
    top.grid(16,upper.length-1,(u,v)=>{
      const [p,,q]=sampleRing(upper,u,v);
      return [blendHip(p),thighColor(p,q)];
    },false,true);
    shank.loft(sock?smooth(lower):lower,ankleColor,false,sock?28:13);
    // Four weight-bearing digits. The longer middle pair lead the outside
    // toes, with a dark pad underneath and a short, hooked nail at the tip.
    const pawShade=(p,q)=>marking(p.x,p.y,p.z,
      tint(cinnamon,toe,clamp(-p.z*3.01-p.y*1.45-.072)));
    paw.loft([[-.09,-.061,.077,.068],[-.072,-.072,.107,.129],
      [-.034,-.067,.111,.129],[.003,-.061,.108,.12],
      [.043,-.041,.095,.105],[.078,-.019,.078,.086],[.112,-.012,.049,.048],
      [.126,-.008,.016,.018]],pawShade,false,14);
    paw.oval(0,-.077,-.033,.079,.023,.083,'#322425',10,5);
    for(const t of [-1.5,-.5,.5,1.5]){
      const outside=abs(t)-.5,x=t*.059,z=-.171+.033*outside;
      const length=.072-.006*outside;
      paw.oval(x,-.038,z,.042,.058-.005*outside,length,(a,b,c)=>{
        const base=tint(tint(toe,cinnamon,.20+.25*outside),brown,
          clamp((abs(a)-.023)*26+(-b-.028)*7+.14+2*c));
        return tint(base,marking(x+a,b-.038,z+c,base),clamp(.43+5*c+3*b));
      },10,7);
      paw.oval(x,-.083,z-.012,.035,.017,.046,'#392528',8,5);
      const end=z-length;
      paw.pipe([[x,-.04,end+.025],[x,-.047,end+.003],[x+.002*t,-.059,end-.017],
        [x+.004*t,-.079,end-.026]],v=>.014*(1-v*v*.91),v=>tint('#2c1f1c','#896547',v*.71),6);
    }
    top.attach(hip,baseMat,'Upper leg');shank.attach(knee,baseMat,'Lower leg');paw.attach(foot,baseMat,'Speckled toes');
    // The short fringe above the pastern overlaps the moving ankle seam.
    // These locks share the shank batch, including during toe flexion.
    coat(knee,248,(u,v)=>{
      const [p,n,q]=sampleRing(lower,u,.052+.245*v);
      const h=clamp((-p.y-.3)*7);
      return [p,n,V(n.x*.36,-.88,-.08-.42*h+.48*q),.037+.046*h,
        tint(ankleColor(p,q),toe,.2*h)];
    });
    coat(knee,hind?535:441,(u,v)=>{
      const [p,n,q]=sampleRing(lower,u,v);
      const h=clamp((p.y+.46)*2.8);
      return [p,n,V(n.x*.31,-.92,.17+n.z*.45),.056+.032*h+.063*max(0,q)*h,tint(ankleColor(p,q),sable,.11)];
    });
    coat(hip,hind?1150:741,(u,v)=>{
      const [p,n,q]=sampleRing(upper,u,v);
      const length=.106+max(0,q)*.147+(hind?.112:.066)*clamp((p.y+.38)*3.2);
      return [blendHip(p),n,V(n.x*.26,-.87,.18+n.z*.44),length,tint(thighColor(p,q),sable,.14)];
    });
    hip.userData={knee,foot,hind,bend,s};legs.push(hip);
  }
  // The tail rises from the croup, leans to Misha's right and curls forward
  // over his back. The actual vertebrae end before the long feathering does.
  const path=new T.CatmullRomCurve3([[0,0,0],[.061,.12,.171],[.138,.284,.227],
    [.214,.476,.224],[.276,.681,.158],[.325,.826,.009],[.343,.892,-.178],
    [.327,.898,-.345]].map(p=>V(...p)));
  const tail=new Surface(0);
  tail.mapping=(p,u,v)=>[.08+.72*abs(2*u-1)+.094*v,.94-.88*v];
  const tailRadius=v=>.079*(1-.54*v-.45*v*v)+.036*sin(PI*v);
  const tailColor=v=>tint(tint(brown,dark,.45),honey,.041+.51*v**1.6);
  tail.pipe(path.getSpacedPoints(21).map(p=>p.toArray()),tailRadius,tailColor,14);
  tail.attach(plume,baseMat,'Tail curl');
  const axes=path.computeFrenetFrames(36,false);
  coat(plume,4120,(u,v)=>{
    const a=2*PI*u,k=Math.floor(v*36),dir=path.getTangentAt(v);
    const n=axes.normals[k].clone().multiplyScalar(cos(a)).addScaledVector(axes.binormals[k],sin(a));
    const p=path.getPointAt(v).addScaledVector(n,tailRadius(v));
    const radial=n.clone();
    n.multiplyScalar(1-.51*v).addScaledVector(dir,.14+.33*v*v);
    // Silky strands sweep along the tail rather than sticking out from
    // the centreline. Vary their lift so some cover the darker undercoat.
    dir.lerp(path.getTangentAt(min(1,v+.144)),.74);
    dir.addScaledVector(radial,.25+.48*sin(PI*v)+.135*cos(9*a+12*v));
    dir.y-=.071+.39*v*v;
    dir.x+=.107*cos(4*a+v*9);
    const feather=.204+.387*sin(2.24*v)+.058*cos(7*a-2*v);
    return [p,n,dir,feather,tint(tailColor(v),'#806053',(.02+.14*rng())*v)];
  });
  // Soft ridges of darker hair follow the outer bend. These cover the
  // quill when the camera trails Misha and the sun catches the long tips.
  coat(plume,1390,(u,v)=>{
    const t=v*.75,a=2*PI*u,k=Math.floor(t*36);
    const n=axes.normals[k].clone().multiplyScalar(cos(a)).addScaledVector(axes.binormals[k],sin(a));
    const p=path.getPointAt(t).addScaledVector(n,tailRadius(t)+.008);
    const dir=path.getTangentAt(t).addScaledVector(n,.46+.32*cos(11*a-3*v));
    dir.x+=.145*sin(9*a+5*v);
    const c=tint(tailColor(t),honey,.167+.39*v+.081*sin(7*a));
    return [p,n,dir,.188+.128*v+.069*cos(8*a),c];
  });
  for(const [parent,[tufts,hairs]] of batches){
    tufts.attach(parent,furMat,'Fringe',true);
    hairs.attach(parent,furMat,'Guard hairs',false);
  }
  batches.clear();
  let glasses,aviators,wardrobe,harness;
  const sleeves=[];
  if(accessory) {
    wardrobe=joint(trunk,'Wardrobe');
    harness=joint(wardrobe,'Maryvale harness');
    glasses=joint(wardrobe,'Gold edition');glasses.visible=false;
    const jacket=new Surface(),trim=new Surface();
    const coatProfile=[[-.697,1.185,.385,.48],[-.564,1.154,.449,.557],[-.385,1.087,.474,.583],[-.181,1.049,.47,.544],[.077,1.059,.451,.452],[.292,1.048,.443,.406],[.438,1.023,.438,.399]];
    const cloth=(u,v)=>{
      const a=2.03*u;
      const t=clamp(v)*(coatProfile.length-1),k=min(5,Math.floor(t));
      const [z,h,x,y]=coatProfile[k].map((p,i)=>lerp(p,coatProfile[k+1][i],t-k));
      const ripple=.007*sin(a*7+v*8)*abs(u)+.004*sin(a*18+v*7)*abs(u);
      return V((x+ripple)*sin(a),h+(y+ripple)*cos(a)+.082*(1-v)*(1-v),z);
    };
    jacket.grid(28,16,(u,v)=>{
      const x=u*2-1;
      const c=tint('#080b0f','#292832',.091+.29*abs(sin(x*5.1+v*2))+.166*abs(x));
      return [cloth(x,v),c];
    },true);
    // Fitted collar and brass tag on the front.
    const collar=new Surface();
    collar.loft([[1.532,-.698,.317,.396],[1.545,-.731,.356,.413],[1.612,-.743,.361,.42],[1.631,-.717,.349,.419]],'#171620',false,24);
    collar.attach(wardrobe,leather,'Collar');
    const ribbon=new Surface(),hardware=new Surface();
    // Narrow, padded chest band with a denim insert and bound edges.
    // The saddle follows the shirt's curve but only covers the shoulders.
    const strap=(x,v)=>{
      const r=cloth(x,.139+.277*v+.25*x*x);
      r.x*=1.02;
      r.y+=.045*cos(1.94*x);
      return r;
    };
    ribbon.grid(30,8,(u,v)=>{
      const band=v<.2||v>.81;
      const c=band?'#150f16':tint('#0e264a','#4163a7',.36+.45*sin(u*17));
      return [strap(u*2-1,v),c];
    },true);
    for(const v of [.05,.92]){
      const row=Array.from({length:18},(_,j)=>strap(j/8.5-1,v).toArray());
      ribbon.pipe(row,.011,'#161321',5);
    }
    for(const side of [-1,1]){
      const b=strap(side*.63,.53);
      // The Y-strap lies against the dog's neck and closes on centre chest.
      const strapEnd=[b.toArray(),[side*.405,1.342,-.66],[side*.37,1.290,-.898],
        [side*.277,1.221,-1.001],[side*.149,1.159,-1.078],[0,1.13,-1.112]];
      ribbon.pipe(strapEnd,.035,'#141624',7);
      hardware.oval(b.x*1.014,b.y+.004,b.z,.034,.035,.038,'#e5af53',7,6);
      const rim=strap(side*.36,.51);
      hardware.oval(rim.x,rim.y+.013,rim.z,.021,.022,.021,'#deb575',6,4);
    }
    // Tuck the return strap into the brisket instead of ending in midair.
    ribbon.pipe([[0,1.133,-1.109],[0,1.026,-1.039],[0,.946,-.975],
      [0,.879,-.929],[0,.817,-.866],[0,.77,-.758]],.033,'#141624',7);
    hardware.oval(0,1.132,-1.126,.034,.038,.019,'#cd995d',10,6);
    const plate=strap(0,.52);
    hardware.oval(0,plate.y+.015,plate.z,.079,.023,.067,'#d19651',12,6);
    hardware.oval(0,1.498,-1.146,.053,.064,.017,'#be8539',14,8);
    hardware.oval(0,1.56,-1.142,.022,.028,.016,'#f2cd84',8,5);
    hardware.attach(harness,metal,'Harness fittings');
    ribbon.attach(harness,leather,'Blue shoulder straps');
    jacket.attach(glasses,leather,'Black leather vest');
    // Brass piping and canvas-bound seam along the hem.
    for(const v of [.02,.984]) {
      const row=Array.from({length:15},(_,j)=>cloth(j/7-1,v).toArray());
      trim.pipe(row,.008,'#976435',4);
      for(let j=0;j<20;j++){
        const a=-.96+j*.098;
        const seam=v<.5?.046:.955;
        const start=cloth(a,seam),end=cloth(a+.056,seam);
        start.y+=.004;end.y+=.004;
        trim.pipe([start.toArray(),end.toArray()],.005,'#bc935a',4);
      }
    }
    for(const s of [-1,1]){
      const row=Array.from({length:8},(_,j)=>cloth(s*.707,j/7).toArray());
      trim.pipe(row,.009,'#b5864d',5);
      for(const v of [.15,.83]) {
        const p=cloth(s*.58,v);
        trim.oval(p.x*1.022,p.y+.006,p.z,.029,.03,.03,'#e2af4d',6,4);
      }
    }
    trim.attach(glasses,metal,'Antique brass');
    // Raised, gold-stitched crown and custom letterforms follow the surface
    // of the sloping back, including in the low-resolution fallback renderer.
    const thread=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.55,metalness:.46,emissive:'#ffbc4a',emissiveIntensity:.53});
    function embroider(parent,badge) {
      const emblem=new Surface();
      function ink(points,width,c='#e3a745') {
        for(let i=1;i<points.length;i++){
          const [x0,y0]=points[i-1],[x1,y1]=points[i];
          const dx=x1-x0,dy=y1-y0,len=Math.hypot(dx,dy)||1;
          const ax=dy*width/len,ay=-dx*width/len;
          const divs=Math.max(1,Math.ceil(len*9));
          emblem.grid(1,divs,(u,v)=>[badge(lerp(x0,x1,v)+ax*(2*u-1),lerp(y0,y1,v)+ay*(2*u-1)),c]);
        }
      }
      ink([[-.277,.353],[-.22,.548],[.22,.548],[.277,.353],[.126,.429],[0,.275],[-.126,.429],[-.277,.353]],.017);
      ink([[-.211,.587],[.211,.587]],.011);
      for(const [x,v] of [[-.276,.338],[0,.268],[.276,.338]]){
        const p=badge(x,v);emblem.oval(p.x,p.y,p.z,.023,.015,.023,'#ffdc87',6,4);
      }
      const letters=[
        [[0,1],[0,0],[.5,.57],[1,0],[1,1]],
        [[.5,0],[.5,1]],
        [[1,.11],[.73,0],[.26,0],[0,.16],[0,.35],[.27,.47],[.76,.53],[1,.65],[1,.84],[.74,1],[.22,1],[0,.87]],
        [[0,0],[0,1],[0,.5],[1,.5],[1,0],[1,1]],
        [[0,1],[.45,0],[.55,0],[1,1],[.86,.68],[.14,.68]]
      ];
      letters.forEach((letter,i)=>ink(letter.map(([x,v])=>[(i-2)*.144+(x-.5)*.105+(i===1 ? .018:0),.65+v*.202]),.015));
      emblem.attach(parent,thread,'MISHA crown',false);
    }
    embroider(glasses,(x,v)=>{const p=cloth(x,.068+v*.913);p.y+=.018;p.z+=.004;return p;});
    aviators=joint(glasses,'Aviators',...skull.position.toArray());
    const gold=new T.MeshStandardMaterial({vertexColors:true,roughness:.181,metalness:.74,
      emissive:'#996228',emissiveIntensity:.17,side:T.DoubleSide});
    // Convex teardrop lenses, double bridge and curved arms sit just clear
    // of the eyes. A blue-to-amber sky gradient also works without WebGL.
    const wire=new Surface(),glass=new Surface(),shine=new Surface();
    for(const s of [-1,1]){
      const lens=(a,r)=>{
        const u=r*sin(a),v=r*cos(a);
        const x=.259+.214*u+.014*v*u;
        const y=.312+.179*v-.019*v*v+.016*u;
        const z=-.617+.322*(x-.255)+.046*r*r+.003*v;
        return V(s*x,y,z);
      };
      glass.grid(32,8,(u,r)=>{
        const p=lens(2*PI*u,r);
        const sky=clamp((p.y-.27)*5.2);
        const c=tint(tint('#0e0e12','#2e1b14',clamp((.261-p.y)*5)), '#283447',sky**2);
        const glow=clamp(1-abs(p.y-.303)*24);
        return [p,tint(c,'#7e5141',glow*.05)];
      },s===1,true);
      const rim=Array.from({length:25},(_,k)=>lens(k*PI/12,1).toArray());
      wire.pipe(rim,.012,v=>tint('#d8964a','#fff2c1',.38+.36*cos(PI*2*v)),6);
      wire.pipe([[s*.495,.385,-.524],[s*.541,.392,-.443],[s*.56,.377,-.246],
        [s*.545,.347,-.116],[s*.491,.27,.005]],.014,'#e1ac55',6);
      wire.oval(s*.501,.385,-.524,.026,.023,.024,'#ffecb3',8,5);
      // Slender, discontinuous reflected highlights along the upper edge.
      for(const [a0,a1,w,col] of [[-.48,.41,.022,'#8894a8'],[.47,.66,.013,'#d79865']]){
        shine.grid(8,1,(u,v)=>{
          const p=lens(lerp(a0,a1,u),.844+sin(u*PI)*w*(v*2-1));
          p.z-=.006;return [p,col];
        });
      }
    }
    wire.pipe([[-.109,.439,-.657],[0,.454,-.677],[.109,.439,-.657]],.012,'#ffdf84',6);
    wire.pipe([[-.071,.316,-.681],[0,.362,-.698],[.071,.316,-.681]],.014,'#ffdb85',6);
    glass.attach(aviators,mirror,'Smoked lenses',false);
    shine.attach(aviators,brightMat,'Reflections',false);
    wire.attach(aviators,gold,'Gold frames',false);

    // Drape a creased black chest panel under a chain of individually
    // oriented links. Both follow the rib cage while the glasses turn.
    const bib=new Surface(),chain=new Surface(),edging=new Surface();
    const jersey=(a,v)=>{
      const fold=sin(a*14+v*5)*.014*min(1,abs(a))+.004*sin(a*22-v*7);
      const w=.431+.066*sin(v*PI)-.104*v**3+fold;
      const h=1.576-.916*v+.138*(1-cos(a))*v-.16*max(0,cos(a))*(1-v)**3;
      const depth=.558-.021*v-.155*v**7+fold;
      return V(w*sin(a),h,-.686-depth*cos(a));
    };
    bib.grid(32,18,(u,v)=>{
      const a=(u-.5)*3.95;
      return [jersey(a,v),tint('#0e1018','#32323a',.19+.23*abs(sin(v*2-a*9))+.16*abs(a))];
    });
    for(const v of [.024,.947,1]){
      const edge=Array.from({length:20},(_,i)=>jersey(3.95*(i/19-.5),v).toArray());
      edging.pipe(edge,v===.947 ? .008:.018,v===.947?'#655747':'#1c1e28',5);
    }
    // Continue the bronze side seam from the vest onto the shoulder.
    for(const s of [-1,1]){
      const row=[cloth(s*.707,.113).toArray()];
      for(let j=0;j<=8;j++) {
        const a=s*(1.71-j*.122),p=jersey(a,.339+j*.027);
        p.addScaledVector(V(sin(a),0,-cos(a)),.008);
        row.push(p.toArray());
      }
      edging.pipe(row,.009,'#a68157',4);
    }
    bib.attach(glasses,leather,'Black chest panel');
    edging.attach(glasses,leather,'Binding',false);
    embroider(glasses,(x,v)=>{const p=jersey(-1.27*x,.234+.756*v);p.z-=.017;return p;});

    const chainAt=a=>{
      const v=.119+.199*Math.exp(-1.6*a*a);
      const p=jersey(a,v);
      return p.addScaledVector(V(sin(a),0,-cos(a)),.038-.138*clamp((abs(a)-1.51)*2.87));
    };
    for(let i=-12;i<=12;i++){
      const a=i*.154,centre=chainAt(a);
      const dx=chainAt(a+.014).sub(chainAt(a-.014)).normalize();
      const dy=V().crossVectors(dx,V(sin(a),0,-cos(a))).normalize();
      dy.applyAxisAngle(dx,i%2 ? .64:-.64);
      const dz=V().crossVectors(dx,dy);
      chain.grid(6,14,(u,v)=>{
        const r=2*PI*u,t=2*PI*v;
        const p=centre.clone().addScaledVector(dx,(.063+.014*cos(r))*cos(t))
          .addScaledVector(dy,(.038+.014*cos(r))*sin(t)).addScaledVector(dz,.014*sin(r));
        return [p,tint('#bd7932','#ffe395',clamp(.52+.28*sin(t)+.23*cos(r)))];
      },true,true);
    }
    chain.attach(glasses,gold,'Interlocking gold chain',false);
    for(const leg of legs){
      if(leg.userData.hind)continue;
      const sleeve=joint(glasses,'Sleeve',...leg.position.toArray());
      sleeves.push({leg,sleeve});
      const drape=new Surface();
      drape.loft([[-.361,.07,.131,.15],[-.33,.066,.171,.189],[-.278,.062,.174,.196],
        [-.248,.053,.166,.193],[-.197,.043,.194,.211],[-.104,.017,.217,.254],
        [.018,-.015,.232,.264],[.128,.01,.198,.238],[.2,.03,.115,.162]],
        (p,q)=>tint('#0e1018','#38363d',.25*abs(q)+.15*sin(p.y*29+p.x*11)+(p.y<-.25 ? .23:0)));
      drape.attach(sleeve,leather,'Ribbed cuff');
    }
  }
  // Scale is fixed so chase camera, collision and mission reach stay stable.
  // A young, compact long-haired Chihuahua. Keep the metacarpals short
  // and broaden the head and chest without altering ground contact.
  group.scale.set(.356,.32,.343);
  trunk.position.y=-.088;
  skull.scale.set(1.065,1.117,1.067);
  if(aviators)aviators.scale.copy(skull.scale);
  // Shortened metacarpals belong in the socket space, *before* the two
  // bone rotations. Otherwise their reach changes as the knee bends.
  const sockets=legs.map(hip=>{
    const p=hip.position.clone(),socket=joint(trunk,'Scapula / pelvis',p.x,p.y,p.z);
    const {foot,bend}=hip.userData;
    socket.scale.y=.956;socket.add(hip);hip.position.set(0,0,0);
    foot.scale.set(1.14,1.16,1.13);
    return {socket,rest:p,contact:false,lockX:0,lockZ:0,placed:false,x:0,z:0,lift:0,
      thigh:Math.hypot(.418,bend),shin:Math.hypot(.408,bend),target:V()};
  });
  const {x:sx,y:sy,z:sz}=group.scale, tau=2*PI;
  const bound=(x,k)=>max(-k,min(k,x));
  const ease=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
  const frac=x=>x-Math.floor(x);
  const glance=time=>ease(0,.27,time)*(1-ease(.93,1.51,time));
  const inverse=new T.Quaternion(),tmp=V(),toePitch=new T.Quaternion(),axisX=V(1,0,0);
  const prev=V(),clockShift=accessory?0:1.73;
  let phase=0,last=null,odometer=0,lastYaw=0,load=0,roll=0,look=0,inertia=0,effort=0;
  let walking=1,running=0;
  function animate(moving,t,speed=1,m=null){
    const p=group.position,yaw=group.rotation.y,cy=cos(yaw),sn=sin(yaw);
    const reset=last===null||t<last||t===0||(m&&m.distance<odometer-.0001);
    if(!reset&&last===t)return;
    if(reset){
      phase=accessory?0:.32;load=roll=look=inertia=effort=running=0;walking=1;
      last=t;lastYaw=yaw;prev.copy(p);odometer=m?.distance??0;
      for(const leg of sockets)leg.contact=leg.placed=false;
    }
    const dt=min(.25,max(0,t-last)),fast=1-Math.exp(-dt*22);
    const dx=p.x-prev.x,dz=p.z-prev.z,da=atan2(sin(yaw-lastYaw),cos(yaw-lastYaw));
    const pace=m?.speed??(moving?3.18*speed:0);
    const ds=m?max(0,(m.distance??0)-odometer):pace*dt;
    last=t;lastYaw=yaw;prev.copy(p);odometer=m?.distance??0;
    // An idle companion can turn to face a visitor before joining the pack.
    const turn=m?.turn||bound(da/max(.001,dt),10.4);
    const air=m?.grounded===false,crouch=m?.crouch??0,land=m?.land??0;
    const up=bound((m?.vy??0)/3.3,1),flight=air?ease(0,.14,m.jump):0;
    const terrain=m?.groundHeight,base=p.y-(m?.jump??0);
    const bark=sin(PI*(m?.bark??0))**2;
    const moveSpeed=max(pace,.223*abs(turn));
    // Spacing of contacts comes from the actual path covered, including a
    // pivot in place. A shorter stance permits a suspension phase at speed.
    load+=(ease(.03,.54,moveSpeed)-load)*fast;
    walking+=(1-ease(1.16,1.98,moveSpeed)-walking)*fast;
    running+=(ease(3.35,4.93,moveSpeed)-running)*(1-Math.exp(-dt*13));
    effort+=(clamp(pace/6)-effort)*(1-Math.exp(-dt*(pace>2?1.7:.6)));
    const stride=.23+.126*min(8,moveSpeed)+.17*ease(.08,1.45,moveSpeed)+.205*running;
    const support=min(.69,lerp((.236+.06*running)/stride,max(.52,.236/stride),walking));
    const path=max(ds,.223*abs(da));
    phase=frac(phase+path/stride);
    const u=phase*tau,beat=cos(2*u-support*tau),canter=sin(u-.54);
    const still=(1-load)*(1-flight),q=t+clockShift;
    const breath=sin(2.61*q+.32*sin(q)),sniff=still*ease(.48,.98,sin(q*.88-1.42))*(.85+.15*sin(q*16));
    const compression=air&&up>0 ? .9*(1-ease(0,.098,m.jump)):crouch;
    const push=load*(1-flight)*(1-.47*max(compression,land));
    // Estimate a support plane across the front and back of the body.
    // Remaining terrain error is solved separately at each paw below.
    const floor=(x,z)=>terrain?terrain(p.x+cy*x+sn*z,p.z-sn*x+cy*z):base;
    const lf=floor(-.094,-.23),rf=floor(.094,-.23),lh=floor(-.094,.19),rh=floor(.094,.19);
    const grade=bound((lf+rf-lh-rh)*1.12,.32)*(1-flight);
    const bank=bound((rf+rh-lf-lh)*2.12,.29)*(1-flight);
    const terrainY=bound(((lf+rf+lh+rh)*.25-base)/sy,.23)*(1-flight);
    roll+=(bound(turn*pace*.021,.235)-roll)*(1-Math.exp(-dt*12));
    look+=(bound(turn*.058,.37)-look)*(1-Math.exp(-dt*15));
    inertia+=(bound((m?.accel??0)*.006,.095)-inertia)*(1-Math.exp(-dt*12));
    // A seated dog loads its folded rear legs. Rotate the spine around
    // the centre of its ribcage, keeping the forepaws under the shoulders.
    const sit=m?.sit??0;
    const pitch=.479*sit+grade+inertia-.043*sniff-.10*land+.068*compression+.235*up*flight-.123*canter*running*push;
    const sway=.032*sin(u)*push+roll+bank;
    trunk.rotation.set(pitch,.043*sin(u-.3)*(1-running)*push,sway);
    // Keep the pivot on the spine as the dog changes pitch and roll.
    tmp.set(0,.99,0).applyQuaternion(trunk.quaternion);
    const drop=push*(.058+.036*beat+.041*running*beat-.023*walking);
    trunk.position.set(-tmp.x+.022*push*sin(u),.953-tmp.y+terrainY-drop-.209*sit
      -.207*compression-.219*land+.007*still*(breath-1),-tmp.z);
    inverse.copy(trunk.quaternion).invert();
    skull.position.y=1.729-.124*sit;
    skull.position.z=-.791-.023*sit;
    if(aviators)aviators.position.copy(skull.position);
    skull.rotation.x=.142-.070*sit+.023*breath-.39*sniff+.213*bark-(.64+.27*sit)*pitch-.03*load-.068*running+.04*beat*push;
    // A pinna turns first, then the dog holds his gaze for a moment.
    // Separate attack, hold and release keep the pose from swaying like
    // a pendulum. Suppress the glance when sniffing, barking or in flight.
    const attention=still*(1-sniff)*(1-bark);
    const listen=q%13.7;
    const glanceL=glance(listen-1.11),glanceR=glance(listen-6.49);
    const tracking=attention*(glanceL-.81*glanceR)*(1-.29*sit);
    skull.rotation.y=.042*sit+look+(.061*sin(q*.93)+.033*sin(q*2.25))*still-.04*push*sin(u)+.31*tracking;
    skull.rotation.z=-.242*sit+(.053+.043*sin(q*1.46))*still-.68*sway+.103*tracking;
    if(aviators)aviators.quaternion.copy(skull.quaternion);
    const pant=.5+.5*sin(q*(6.35+effort*4.4));
    jaw.rotation.x=-.244-.039*pant-.253*bark-.149*effort*(.79+.21*sin(q*16))+.197*sniff;
    throat.rotation.x=.49*jaw.rotation.x;
    tongue.position.z=.029-.011*pant-.064*effort;
    tongue.position.y=.006*pant+.006*effort;
    const cycle=q%5.8,blink=max(0,1-abs(cycle-4.2)/.083);
    for(let i=0;i<2;i++){
      const s=i*2-1,ear=earJoints[i];
      const cue=listen-(i===0?.97:6.35);
      const twitch=attention*(glance(cue)*.46+.54*ease(0,.08,cue)*(1-ease(.09,.23,cue)));
      ear.rotation.z=(i===1?.101:.246)*sit-s*(.035+.034*sin(q*2+i)+push*.063*sin(u+i*.33)+.11*land+.112*twitch);
      ear.rotation.x=.132*twitch+.02*sin(q*3+i*1.8)+push*(.135+.165*running+.093*sin(2*u-.78))+.15*flight+.14*land-.057*bark;
      ear.rotation.y=s*(-.052+.075*sin(q*1.7+i*.6)-.31*twitch)-.41*look;
      eyeJoints[i].scale.y=eyeSize*max(.091,1-.91*blink);
      eyeJoints[i].scale.z=eyeSize*(1-.48*blink);
      eyeJoints[i].position.z=-.414-.026*blink;
    }
    // Same-side hind paw leads the forepaw in a walk. At a trot, diagonal
    // pairs land together. Gallop separates each pair, hind then fore.
    const lateral=path>.00001?(cy*dx-sn*dz)/path:0;
    const fore=path>.00001&&m?(sn*dx+cy*dz)/path:-1;
    const yawStep=path>.00001?da/path:0;
    for(let i=0;i<4;i++){
      const hip=legs[i],{hind,s}=hip.userData,leg=sockets[i];
      const {rest,socket,target}=leg;
      const offset=(i===1||i===2 ? .5:0)+(hind ? .25*walking:0)-s*.18*running;
      const f=frac(phase-offset),swing=clamp((f-support)/(1-support));
      const lift=sin(PI*swing)**2;
      let stance=f<support&&push>.25&&!air;
      const x0=(rest.x+s*sit*(hind?.096:.019))*sx,z0=(rest.z-sit*(hind?.50:.012))*sz;
      const vx=lateral+yawStep*z0,vz=fore-yawStep*x0;
      // Smooth recovery with matching ground velocity at both ends.
      const sweep=(f-support*.5-swing*swing*(3-2*swing))*stride;
      const reach=bound(sweep,.157+.032*running)*push;
      let x=x0-bound(vx*reach,.098),z=z0-bound(vz*reach,.189);
      // Keep the paw fixed while supporting weight. Save its world-space
      // contact, also when the moving pivot is braking or changing heading.
      if(stance&&leg.contact&&path<stride*.44){
        const lx=leg.lockX-p.x,lz=leg.lockZ-p.z;
        x=cy*lx-sn*lz;z=sn*lx+cy*lz;
        if(abs(x-x0)>.114||abs(z-z0)>.182){
          stance=false;
          x=x0+bound(x-x0,.114);z=z0+bound(z-z0,.182);
        }
      }
      const takeoff=ease(-.48,.93,up);
      z=lerp(z,z0+(hind?.111*takeoff-.039:-.105+.14*takeoff),flight);
      // A late change of lead or an abrupt stop can leave a foot planted
      // far from its new target. Finish a short step instead of snapping.
      let high=lift*push*(.073+.032*running-.02*walking);
      if(!stance&&leg.contact&&!air)high=max(high,.008*push);
      if(leg.placed&&dt<.1&&!air){
        const spanX=x-leg.x,spanZ=z-leg.z,change=Math.hypot(spanX,spanZ);
        const limit=dt*max(1.05,moveSpeed*1.65+abs(turn)*.23);
        if(change>limit&&!(stance&&leg.contact)){
          x=leg.x+spanX*limit/change;z=leg.z+spanZ*limit/change;
          high=max(high,min(.03,(change-limit)*.58));
        }
        high=leg.lift+bound(high-leg.lift,dt*(1.15+moveSpeed*.29));
      }
      leg.placed=true;leg.x=x;leg.z=z;leg.lift=high;
      leg.contact=stance&&high<.001;
      if(leg.contact){
        leg.lockX=p.x+cy*x+sn*z;leg.lockZ=p.z-sn*x+cy*z;
      }
      hip.userData.planted=leg.contact||(!air&&moveSpeed<.015&&load<.02&&high<.001);
      const h=floor(x,z-.026);
      hip.userData.pawGround=h;
      const tuck=flight*(hind?.094-.058*takeoff:.02+.103*takeoff);
      const y=lerp(h-p.y,0,flight)+.033+high+tuck;
      target.set(x/sx,y/sy,z/sz).sub(trunk.position).applyQuaternion(inverse);
      // The scapula glides against the ribcage during reach and recovery.
      socket.position.copy(rest);
      socket.position.z+=bound((target.z-rest.z)*(hind?.19:.295),hind?.10:.154);
      socket.position.x+=bound((target.x-rest.x)*.22,.058);
      target.sub(socket.position);
      const maxLen=leg.thigh+leg.shin-.001;
      const low=-.956*sqrt(max(.08,maxLen*maxLen-target.x**2-target.z**2));
      if(target.y<low){
        const bias=min(.23,low-target.y);
        socket.position.y-=bias;target.y+=bias;
      }
      const ty=target.y/.956,tz=target.z;
      const spread=atan2(target.x,-ty),down=Math.hypot(ty,target.x);
      const len=min(maxLen,max(.08,Math.hypot(down,tz)));
      const a=atan2(tz,down),b=Math.acos(bound((len*len+leg.thigh**2-leg.shin**2)/(2*len*leg.thigh),1));
      const thigh=a+(hind?-b:b),shin=atan2(tz-sin(thigh)*leg.thigh,down-cos(thigh)*leg.thigh);
      const {knee,foot,bend}=hip.userData;
      const upper=atan2(bend,.418)-thigh,lower=atan2(-bend,.408)-shin;
      hip.rotation.set(upper,0,spread,'ZXY');knee.rotation.x=lower-upper;
      foot.quaternion.copy(hip.quaternion).multiply(knee.quaternion).invert().multiply(inverse);
      const curl=-.47*lift*push*(1-swing)-.52*flight*(hind?1-takeoff:takeoff);
      foot.quaternion.multiply(toePitch.setFromAxisAngle(axisX,curl));
    }
    for(const {leg,sleeve} of sleeves){
      sleeve.position.copy(leg.parent.position);sleeve.quaternion.copy(leg.quaternion);
    }
    // Keep the plumed arch while walking and running. When seated the
    // raised arc rolls onto its side, curling around the right haunch.
    const wag=.118*sin(q*4.3)+.026*sin(q*7.27)+push*sin(u-.77)*.15;
    plume.rotation.z=lerp(-.135+wag-.22*flight,-1.105+.029*wag,sit);
    plume.rotation.y=lerp(.123*sin(q*3.43+.51)+push*.151*canter-.49*look,-.62+.016*sin(q*2.7),sit);
    plume.rotation.x=lerp(.048*breath+push*(.129+.134*sin(2*u-.86))+.26*flight*up+.14*land,-.48+.009*breath,sit);
  }
  function refreshOutfit(){
    harness.visible=!glasses.visible;
    exposed.visible=!glasses.visible||!wardrobe.visible;
  }
  function setStyle(wear=false){
    if(!accessory)return;
    glasses.visible=!!wear;
    refreshOutfit();
  }
  function setBare(value=true){
    if(!accessory)return;
    wardrobe.visible=!value;
    refreshOutfit();
  }
  group.userData={legs,tail:plume,glasses,animate,setStyle,setBare,originalCharacter:true};
  animate(false,0);
  return group;
}

// Shared surface and strand geometry for the two pets.
export {Surface,Locks,joint,V,tint,shade,gain,smooth,dress};
