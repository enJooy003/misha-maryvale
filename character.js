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
let coatAtlas;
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
  constructor(){super(0);this.n=[];}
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
    };
    const shade0=gain(colour,.72),shade2=gain(colour,1.31);
    const end=start.clone().add(dir).addScaledVector(side,bend);
    if(fine){
      put(start,1,shade0,root,0,.63);put(start,-1,shade0,root,0,.63);
      put(end,0,shade2,tip,1,.065);this.i.push(k,k+1,k+2);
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
      mesh.renderOrder=3;
      mesh.userData.webglOnly=true;mesh.userData.softwareFur=coarse;
    }
  }
}

export function dog(color='#543020', accessory=true) {
  let seed=accessory?1703:6969;
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const brown=accessory?tint(color,'#321c17',.57):shade(color), dark=tint(color,'#150c0b',accessory ? .85:.56);
  const sable=tint(color,'#a86843',accessory ? .20:.16), honey=tint(color,'#d79865',.61);
  const ivory=accessory?'#e7c599':'#fff0ce', caramel=accessory?'#a56e46':'#e0c290';
  const baseMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  // Blend tapered tips over the opaque coat. Both sides of a ribbon share
  // the skin normal, so small changes of view cannot flip a hair to black.
  const furMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide,
    transparent:true,depthWrite:false,forceSinglePass:true});
  furMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(vNormal);
      `)
      .replace('#include <opaque_fragment>', `
        float edge = 1.0 - abs(dot(normal,normalize(vViewPosition)));
        outgoingLight += vec3(.27,.158,.092) * edge*edge*edge*edge;
        float back = max(0., dot(normal,normalize(mat3(viewMatrix)*vec3(.54,.42,.71))));
        outgoingLight += vec3(.32,.151,.059)*pow(back,3.)*edge*edge;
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
  const group=joint(null,accessory?'Misha':'Luna'), trunk=joint(group,'Spine');
  const skull=joint(trunk,'Head',0,1.696,-.899), earJoints=[],eyeJoints=[],legs=[];
  const plume=joint(trunk,'Tail',0,1.111,.784);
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
      const broad=coarse ? .021:.0038;
      const brightness=.755+rng()*.39+(rng()<.064 ? .239:0);
      const c=gain(mix,brightness);
      const len=length*(.52+.68*rng())*(coarse ? .9:1.05);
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
  const ribColor=(p,q)=>tint(tint(brown,dark,.31+q*.5),honey,(-q-.69)*.73);
  const neckColor=(p,q)=>{
    const bib=clamp((-q-.713)*2.08)*clamp((p.y-.738)*2.33);
    return tint(tint(brown,dark,.4+.5*q),ivory,bib);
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
    return [p,n,V(n.x*.43,n.y*.43-.84,.73+n.z*.38),.149+.126*abs(n.x)+.038*max(0,p.z),c];
  });
  coat(trunk,2850,(u,v)=>{
    const [p,n,q]=sampleRing(neck,u,v);
    if(accessory&&q>.035&&p.y<1.78)return;
    const c=tint(neckColor(p,q),q<-.78?'#b38758':sable,.24);
    return [p,n,V(n.x*.47+.09*sin(p.y*16+n.x*6),-.93,n.z*.41+.119),.095+.131*abs(q)+rng()*.038,c];
  });
  body.attach(trunk,baseMat,'Chest & haunches');
  const dome=smooth([[-.156,-.17,.088,.106],[-.11,-.185,.239,.251],[-.04,-.142,.374,.35],[.077,-.122,.45,.432],[.202,-.09,.485,.451],[.312,-.084,.489,.414],[.42,-.073,.472,.423],[.536,-.05,.429,.378],[.628,-.042,.337,.31],[.695,-.04,.184,.174],[.721,-.043,.005,.006]]);
  function faceColor(p,q) {
    const lateral=abs(p.x),lower=clamp((.223-p.y)*4.7);
    const cheek=lower*clamp((-q+.062)*1.39);
    const blaze=clamp(.9-lateral*12)*clamp((.57-p.y)*3)*clamp((-q-.68)*4);
    const shade0=tint(brown,dark,.315+max(0,q)*.22);
    const brow=clamp(1.13-Math.hypot((lateral-.242)*8.8,(p.y-.454)*15))*clamp(-q);
    return tint(tint(tint(shade0,honey,cheek*.77),ivory,blaze*.066),honey,brow*.54);
  }
  face.mapping=(p,u,v)=>[.5+p.x*.78-.20*p.z-.13*p.x*p.y,.22+p.y*.93+.087*p.z];
  face.loft(dome,faceColor,false,40);
  coat(skull,6800,(u,v)=>{
    const [p,n,q]=sampleRing(dome,u,v);
    if(q<-.61&&p.y<.391&&p.y>.14) return;
    const fringe=abs(n.x)*clamp((.6-p.y)*3.2);
    const h=(.103+.232*fringe+.131*max(0,q))*(.88+.12*clamp((p.y+.04)*5))*(1-.41*clamp((-q-.35)*3));
    const c=tint(faceColor(p,q),sable,.02+rng()*.154);
    return [p,n,V(n.x*(.68+.154*sin(p.y*12)),-.92+1.16*clamp((p.y-.48)*6),.25+.7*n.z),h,c];
  });
  // Rounded jaw and short tapered muzzle, each with a soft cream mask.
  face.tile=3;
  face.mapping=p=>[.5+p.x*1.62,.44+p.y*1.76+.47*(p.z+.55)];
  const jaw=joint(skull,'Mandible',0,.027,-.278),chin=joint(jaw,'Chin',0,-.027,.278);
  const lowerMuzzle=new Surface(3);
  lowerMuzzle.mapping=face.mapping;
  lowerMuzzle.oval(0,-.032,-.423,.216,.082,.211,'#a0704c',22,12);
  // The lip follows the upward curve from the chin to both corners.
  const lip=new Surface();
  lip.pipe([[-.158,.02,-.614],[-.109,.011,-.66],[-.055,.009,-.676],[0,.015,-.677],
    [.055,.009,-.676],[.109,.011,-.66],[.158,.02,-.614]],t=>.004+.005*sin(t*PI),'#321c13',7);
  lip.pipe([[0,.015,-.678],[0,.046,-.678],[0,.095,-.691]],.004,'#3b1b10',6);
  lip.attach(skull,new T.MeshLambertMaterial({vertexColors:true}),'Lips',false);
  lowerMuzzle.oval(0,-.025,-.516,.16,.057,.161,(x,y,z)=>tint('#b98558',ivory,clamp(.24+z*2)),22,12);
  lowerMuzzle.attach(chin,baseMat,'Jaw');
  const mouth=new Surface();
  mouth.oval(0,.013,-.509,.158,.046,.161,'#2c1214',18,8);
  mouth.oval(0,.029,-.559,.093,.017,.106,'#a74a56',16,8);
  mouth.attach(chin,wetMat,'Mouth and tongue',false);
  coat(chin,370,(u,v)=>{
    const a=PI*(u-.5),b=PI*(v*.57-.52);
    const n=V(sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.16*n.x,-.025+.055*n.y,-.516+.161*n.z);
    return [p,n,V(n.x*.45,-.66,n.z*.29),.048,tint('#ac8058',ivory,.54)];
  });
  for(const s of [-1,1]) {
    face.tile=3;
    face.oval(.078*s,.085,-.49,.133,.094,.212,(x,y,z)=>{
      const mask=tint(ivory,caramel,clamp(.12+y*2+abs(x)*2.45));
      const fleck=clamp((.61+z*2.65)+1.16*abs(x));
      return tint(mask,brown,fleck);
    },26,14,-.095*s);

    face.tile=2;
    // Follow the brow with actual hairs. Avoid overlapping surfaces on the forehead.
    coat(skull,390,(u,v)=>{
      const x=u*.167-.0835,y=.444+.026*sin(u*PI)+(.036+.048*sin(u*PI))*(v-.5)-.32*x;
      const p=V(s*(.238+x),y,-.451+.63*x+.01*v);
      return [p,V(s*.38,.24,-.87),V(s*.58,.07,-.24),.033+.022*v,tint(sable,honey,.11+.77*sin(PI*u)*sin(PI*v))];
    });
    face.tile=1;
    const eye=joint(skull,'Eyelids',s*.232,.298,-.409);
    eye.rotation.y=-s*.42; eye.rotation.z=s*.071; eye.scale.setScalar(.793); eyeJoints.push(eye);
    const iris=new Surface(),glints=new Surface();
    // A continuous cornea over a dark pupil, amber iris and limbal ring.
    iris.grid(32,13,(u,v)=>{
      const a=2*PI*u,r=sin(v*PI*.52);
      const x=.137*r*sin(a);
      const y=.131*r*cos(a)*(1-.169*sin(a)**2)+.011*r*r;
      const edge=clamp((r-.583)*10)*clamp((.94-r)*9);
      const amber=tint('#2b170f','#74462e',clamp(.33-y*6+.13*sin(a*23)));
      const c=tint(tint('#080708','#211610',clamp((r-.61)*6)),amber,edge);
      return [V(x,y,-.072*cos(v*PI*.52)-.029),c];
    },true,true);
    // The outer fold follows the cheek and the lacrimal rim is a little
    // higher at the outside corner. The iris recedes beneath it on a blink.
    const eyelid=new Surface(0);
    eyelid.mapping=(p,u,v)=>[.5+.93*p.x,.18+1.4*p.y];
    eyelid.grid(36,5,(u,v)=>{
      const a=u*2*PI,sa=sin(a),ca=cos(a);
      const x=sa*(.123+.082*v), y=ca*(.112+.075*v)*(1-.14*sa*sa)+.013;
      const z=-.058-.013*sin(v*PI)+.11*v*v;
      const p=V(x,y,z).applyQuaternion(eye.quaternion).multiplyScalar(.793).add(eye.position);
      const c=tint('#130e0c',ca>0?'#583227':'#7b4928',v*v);
      return [p,c];
    },true,true);
    eyelid.attach(skull,baseMat,'Lid folds',false);
    iris.attach(eye,cornea,'Dark amber eyes',false);
    glints.oval(.022,.044,-.098,.013,.012,.006,'#fff5dd',12,7);
    glints.oval(.053,.03,-.097,.005,.004,.003,'#d7eaff',8,5);
    glints.attach(eye,brightMat,'Catchlights',false);
    for(let j=0;j<3;j++){
      const x=s*(.117+.022*j),y=.097-.022*j,z=-.696+.017*j;
      spots.oval(x,y,z,.009,.008,.006,'#694633',6,4);
      spots.pipe([[x,y,z],[s*.288,y-.002,z-.016],[s*(.405+.04*j),y-.033-j*.026,z+.012]],v=>.0025*(1-v),'#c89e73',3);
    }
  }
  // A fan of short hairs bridges the two surfaces along the stop.
  coat(skull,640,(u,v)=>{
    const y=.123+v*.199,x=(u-.5)*.216*(1.-v*.34);
    const p=V(x,y,-.624+.108*v+.86*x*x);
    return [p,V(x*1.52,.62,-.52),V(x*3.1,-.28,-.38),.044,
      tint(caramel,brown,.18+v*.7)];
  });
  face.tile=2;
  face.oval(0,.137,-.438,.145,.117,.19,(x,y,z)=>tint(tint(caramel,ivory,.44-abs(x)*4),brown,clamp(.22+y*6-z*2.7)),26,14);
  coat(skull,920,(u,v)=>{
    const a=PI*u,b=PI*(v-.5),s=rng()<.5?-1:1;
    const n=V(s*sin(a)*cos(b),sin(b),-cos(a)*cos(b));
    const p=V(.078*s+.133*n.x,.085+.094*n.y,-.49+.212*n.z);
    if(p.z<-.6&&p.y>.128)return;
    const c=tint(tint(ivory,caramel,.14+abs(p.x)*1.31),brown,.26+.36*p.z);
    return [p,n,V(n.x*.72,-.44,n.z*.25),.042+.067*abs(n.x),c];
  });
  nose.loft(smooth([[.094,-.686,.009,.009],[.121,-.684,.069,.049],[.164,-.681,.104,.068],[.201,-.674,.107,.063],[.224,-.665,.078,.042],[.237,-.662,.017,.014]]),
    (p,q)=>tint('#160f0c','#412621',clamp(.44+q*.17-p.y)),false,32);
  for(const s of [-1,1])nose.oval(.056*s,.164,-.737,.024,.016,.009,'#060404',16,8,s*.42);
  wetMat.roughness=.43;
  wetMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 nosePos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nnosePos=position;');
    shader.fragmentShader='varying vec3 nosePos;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 nP=fract(nosePos*vec3(19.34,17.92,16.33));
        nP+=dot(nP,nP.yzx+13.3);
        float pebble=fract((nP.y+nP.z)*nP.x)-.5;
        normal=normalize(normal+vec3(pebble*.29,pebble*.15,0.));
      `);
  };
  nose.attach(skull,wetMat,'Nose',false);spots.attach(skull,new T.MeshLambertMaterial({vertexColors:true}),'Whiskers',false);
  face.attach(skull,baseMat,'Apple dome & muzzle');
  // Cupped triangular pinnae, with a folded helix and fine hanging ear fringes.
  for(const s of [-1,1]){
    const ear=joint(skull,'Ear',.301*s,.426,-.043);
    earJoints.push(ear);
    const shell=new Surface(1);
    function earPoint(a,v,front){
      const w=(.255+.138*sin(PI*(v+.068)))*((1-v**1.45)**.73)+.006;
      const x=s*(.319*v+.078*sin(PI*v)+w*a),y=.692*v+.029*a*(1-v)-.145*(1-v);
      const z=lerp(.055,-.032,v)+.102*sin(PI*v)-.186*a*a*(1-v*.94)+.04*a*(1-v);
      const thickness=.008+.047*(1-v);
      return V(x,y,z+(front?-1:1)*thickness);
    }
    for(const front of [true,false]){
      shell.tile=front?0:1;
      shell.mapping=(p,u,v)=>[.08+.7*u+.165*v,v];
      shell.grid(16,16,(u,v)=>{
        const a=u*2-1;
        const c=front?tint(tint('#190f0c','#512e26',(1-abs(a))*(1-v*.68)),dark,clamp((abs(a)-.65)*3.8+max(0,v-.79)*3.9))
          :tint(tint(dark,brown,.49),sable,.22*abs(a)+v*.10);
        return [earPoint(a,v,front),c];
      },s===1?front:!front);
    }
    for(const a of [-1,1]){
      shell.grid(1,16,(u,v)=>[earPoint(a,v,u>.5),tint(sable,honey,.27)],a*s>0);
    }
    shell.grid(1,8,(u,v)=>[earPoint(v*2-1,1,u>.5),sable],s<0);
    shell.attach(ear,baseMat,'Ear leather');
    coat(ear,380,(u,v)=>{
      const a=u*.24+.76, t=v*.81;
      const p=earPoint(a,t,true);
      return [p,V(s*.83,.18,-.21),V(s*(.47+v*.45),-.62,-.06),.157+.098*(1-v),
        tint(tint(brown,dark,.42),sable,.23+rng()*.31)];
    });
    coat(ear,2550,(u,v)=>{
      const a=u*2-1,front=rng()<.38, b=abs(a);
      const p=earPoint(a,v,front);
      const n=V(s*(.37*a-.21),.16,front?-1:1);
      const fringe=clamp((b-.39)*2)*clamp(1-v*.94);
      const c=tint(tint(brown,dark,.58),honey,.29*fringe+.11*rng());
      return [p,n,V(s*(a*.48+.144),v<.63?-.74:.28+v*.33,front?-.28:.22),.069+.178*fringe+max(0,.39-v)*.23,c];
    });
  }
  // Distinct front elbows and rear hocks. Paws rotate independently to
  // stay flat on the ground through the support part of the stride.
  for(const s of [-1,1]) for(const hind of [false,true]){
    const hip=joint(trunk,hind?'Hip':'Shoulder',s*(hind ? .268:.267),.931,(hind ? .614:-.584)+s*(hind ? .069:.035));
    const bend=hind?-.136:.083;
    const knee=joint(hip,hind?'Stifle':'Elbow',0,-.418,bend);
    const foot=joint(knee,'Foot',0,-.408,-bend);
    const top=new Surface(0),shank=new Surface(2),paw=new Surface(2);
    top.mapping=(p,u,v)=>[.5+1.33*p.x+.65*p.z,.1+.8*v];
    shank.mapping=(p,u,v)=>[.5+2.32*p.x-.8*p.z,.07+.86*v];
    paw.mapping=(p,u,v)=>[.5+p.x*2.73,.65+p.y+p.z*1.63];
    const d=hind ? .228:.173;
    const upper=[[-.54,bend,.023,.023],[-.475,bend,.107,.116],[-.369,bend*.9,d*.75,d*.91],[-.214,bend*.39,d,d*1.15],[-.022,0,d,d*1.27],[.142,.018,d*.82,d*.92],[.221,.009,.071,.071],[.251,.009,.012,.012]];
    const lower=[[-.457,-bend-.018,.082,.09],[-.363,-bend,.106,.114],[-.263,hind ? .189:-.06,.1,.112],[-.201,hind ? .184:-.042,.105,.114],[-.07,hind ? .093:-.013,.103,.119],[.012,0,.106,.106],[.081,0,.027,.027]];
    const cinnamon=accessory?'#a56b43':caramel;
    const toe=accessory?'#c59772':ivory;
    const ankleColor=(p,q)=>tint(tint(brown,dark,.13+.22*q),cinnamon,clamp(-p.y*2.7-.04)*(.74-.21*q));
    top.loft(upper,(p,q)=>tint(tint(brown,dark,.31*q+.12),cinnamon,clamp(-p.y*3.1-1.07)*.42),false,13);
    shank.loft(lower,ankleColor,false,10);
    paw.oval(0,.001,-.07,.127,.1025,.164,(x,y,z)=>tint(cinnamon,toe,clamp(-z*2.8+.16-y*2.64)),14,8);
    for(const t of [-1,0,1]){
      const z=abs(t)*.026-.178;
      paw.oval(t*.067,-.033,z,.053,.064,.08,tint(toe,cinnamon,.09+abs(t)*.18),10,6);
      paw.oval(t*.067,-.059,z-.064,.014,.017,.031,'#655244',6,4);
    }
    top.attach(hip,baseMat,'Upper leg');shank.attach(knee,baseMat,'Lower leg');paw.attach(foot,baseMat,'Tan toes');
    coat(knee,hind?420:325,(u,v)=>{
      const [p,n,q]=sampleRing(lower,u,v);
      const h=clamp((p.y+.46)*2.8);
      return [p,n,V(n.x*.31,-.92,.17+n.z*.45),.035+.034*h+.065*max(0,q)*h,tint(ankleColor(p,q),sable,.11)];
    });
    coat(hip,hind?870:454,(u,v)=>{
      const [p,n,q]=sampleRing(upper,u,v);
      return [p,n,V(n.x*.36,-.87,.22+n.z*.48),.109+max(0,q)*.102,tint(tint(brown,sable,.21),cinnamon,clamp(-p.y*2.2-.75))];
    });
    hip.userData={knee,foot,hind,bend,s};legs.push(hip);
  }
  // An off-centre curled plume. It waves to one side so the emblem remains
  // legible from the chase camera and the tip never intersects the jacket.
  const path=new T.CatmullRomCurve3([[0,0,0],[.142,.045,.182],[.332,.138,.268],[.513,.263,.236],[.6,.403,.128],[.609,.462,.024],[.578,.463,-.072],[.515,.418,-.171]].map(p=>V(...p)));
  const tail=new Surface(0);
  tail.mapping=(p,u,v)=>[.08+.72*abs(2*u-1)+.094*v,.94-.88*v];
  tail.pipe(path.points.map(p=>p.toArray()),v=>.129*(1-.89*v*v),v=>tint(brown,sable,v*.42),14);
  tail.attach(plume,baseMat,'Tail curl');
  const axes=path.computeFrenetFrames(36,false);
  coat(plume,3550,(u,v)=>{
    const a=2*PI*u,k=Math.floor(v*36),dir=path.getTangent(v);
    const n=axes.normals[k].clone().multiplyScalar(cos(a)).addScaledVector(axes.binormals[k],sin(a));
    const p=path.getPoint(v).addScaledVector(n,.137*(1-.86*v*v));
    dir.multiplyScalar(.93).addScaledVector(n,.58);
    dir.y-=.59+.67*v;
    dir.x+=.12*v;
    const t=.039+.112*rng()+.136*v;
    const feather=.19+.195*sin(PI*v)+.061*v;
    return [p,n,dir,feather,tint(tint(brown,dark,.36),honey,t)];
  });
  for(const [parent,[tufts,hairs]] of batches){
    tufts.attach(parent,furMat,'Fringe',true);
    hairs.attach(parent,furMat,'Guard hairs',false);
  }
  batches.clear();
  let glasses,aviators;
  const sleeves=[];
  if(accessory) {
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
    collar.loft([[1.532,-.698,.386,.402],[1.545,-.731,.413,.429],[1.612,-.743,.413,.431],[1.631,-.717,.383,.438]],'#171620',false,24);
    collar.attach(trunk,leather,'Collar');
    trim.oval(0,1.498,-1.167,.069,.081,.017,'#be8539',14,8);
    trim.oval(0,1.59,-1.16,.037,.042,.016,'#f2cd84',8,5);
    jacket.attach(trunk,leather,'Black leather vest');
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
    trim.attach(trunk,metal,'Antique brass');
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
    embroider(trunk,(x,v)=>{const p=cloth(x,.068+v*.913);p.y+=.018;p.z+=.004;return p;});
    glasses=joint(trunk,'Gold edition');glasses.visible=false;
    aviators=joint(glasses,'Aviators',...skull.position.toArray());
    const gold=new T.MeshStandardMaterial({vertexColors:true,roughness:.181,metalness:.74,
      emissive:'#996228',emissiveIntensity:.17,side:T.DoubleSide});
    // Convex teardrop lenses, double bridge and curved arms sit just clear
    // of the eyes. A blue-to-amber sky gradient also works without WebGL.
    const wire=new Surface(),glass=new Surface(),shine=new Surface();
    for(const s of [-1,1]){
      const lens=(a,r)=>{
        const u=r*sin(a),v=r*cos(a);
        const x=.278+.21*u+.014*v*u;
        const y=.319+.183*v-.019*v*v+.016*u;
        const z=-.641+.303*(x-.255)+.046*r*r+.003*v;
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
  group.scale.set(.361,.32,.352);
  trunk.position.y=-.088;
  skull.scale.set(1.126,1.138,1.135);
  if(aviators)aviators.scale.copy(skull.scale);
  // Shortened metacarpals belong in the socket space, *before* the two
  // bone rotations. Otherwise their reach changes as the knee bends.
  const sockets=legs.map(hip=>{
    const p=hip.position.clone(),socket=joint(trunk,'Scapula / pelvis',p.x,p.y,p.z);
    const {foot,bend}=hip.userData;
    socket.scale.y=.895;socket.add(hip);hip.position.set(0,0,0);
    foot.scale.set(1.08,1.13,1.08);
    return {socket,rest:p,contact:false,lockX:0,lockZ:0,placed:false,x:0,z:0,lift:0,
      thigh:Math.hypot(.418,bend),shin:Math.hypot(.408,bend),target:V()};
  });
  const {x:sx,y:sy,z:sz}=group.scale, tau=2*PI;
  const bound=(x,k)=>max(-k,min(k,x));
  const ease=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
  const frac=x=>x-Math.floor(x);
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
    const ds=m?max(0,m.distance-odometer):pace*dt;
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
    const pitch=grade+inertia-.043*sniff-.10*land+.068*compression+.235*up*flight-.123*canter*running*push;
    const sway=.032*sin(u)*push+roll+bank;
    trunk.rotation.set(pitch,.043*sin(u-.3)*(1-running)*push,sway);
    // Keep the pivot on the spine as the dog changes pitch and roll.
    tmp.set(0,.99,0).applyQuaternion(trunk.quaternion);
    const drop=push*(.058+.036*beat+.041*running*beat-.023*walking);
    trunk.position.set(-tmp.x+.022*push*sin(u),.902-tmp.y+terrainY-drop
      -.207*compression-.219*land+.007*still*(breath-1),-tmp.z);
    inverse.copy(trunk.quaternion).invert();
    skull.rotation.x=.067+.023*breath-.39*sniff+.213*bark-.64*pitch-.03*load-.068*running+.04*beat*push;
    skull.rotation.y=look+(.113*sin(q*.93)+.05*sin(q*2.25))*still-.04*push*sin(u);
    skull.rotation.z=.043*sin(q*1.46)*still-.68*sway;
    if(aviators)aviators.quaternion.copy(skull.quaternion);
    jaw.rotation.x=-.41*bark-.19*effort*(.79+.21*sin(q*16));
    const cycle=q%5.8,blink=max(0,1-abs(cycle-4.2)/.083);
    for(let i=0;i<2;i++){
      const s=i*2-1,ear=earJoints[i];
      ear.rotation.z=-s*(.035+.034*sin(q*2+i)+push*.063*sin(u+i*.33)+.11*land);
      ear.rotation.x=.02*sin(q*3+i*1.8)+push*(.135+.165*running+.093*sin(2*u-.78))+.15*flight+.14*land-.057*bark;
      ear.rotation.y=s*(-.052+.075*sin(q*1.7+i*.6))-.41*look;
      eyeJoints[i].scale.y=.793*max(.077,1-.945*blink);
      eyeJoints[i].scale.z=.793*(1-.82*blink);
      eyeJoints[i].position.z=-.409+.046*blink;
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
      const x0=rest.x*sx,z0=rest.z*sz;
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
      const low=-.895*sqrt(max(.08,maxLen*maxLen-target.x**2-target.z**2));
      if(target.y<low){
        const bias=min(.23,low-target.y);
        socket.position.y-=bias;target.y+=bias;
      }
      const ty=target.y/.895,tz=target.z;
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
    plume.rotation.z=.154*sin(q*4.3)+.046*sin(q*7.27)+push*sin(u-.77)*.156-.22*flight;
    plume.rotation.y=.225*sin(q*3.43+.51)+push*.143*canter-.53*look;
    plume.rotation.x=.083*breath+push*.117*sin(2*u-.86)+.28*flight*up+.15*land;
  }
  group.userData={legs,tail:plume,glasses,animate,originalCharacter:true};
  animate(false,0);
  return group;
}
