import * as T from './vendor/three.js';

// Canvas fallback for browsers without WebGL. Rasterize the same animated meshes
// into an inverse-depth buffer, so intersections, feet, and roads occlude correctly.
const clamp = x => Math.min(1, Math.max(0, x));
const atmospheres=[
  {fog:[169,179,210],sky:['#476eae','#8bb7e5','#dce9f3'],sun:[43,33,-55],glass:[.94,.98,1]},
  {fog:[213,149,147],sky:['#464b7a','#db7d77','#ffb67c'],sun:[-45,24,-47],glass:[1,.8,.68]},
  {fog:[48,47,83],sky:['#0d1535','#292651','#7e5478'],sun:[-30,44,-45],glass:[.26,.33,.52]}
];
const vertex = () => ({cx:0,cy:0,z:0,x:0,y:0,q:0,u:0,v:0,r:0,g:0,b:0,opacity:1,s:-1,t:0});
// Approximate exp2 distance fog with a smooth rational curve. This keeps
// the palm-lined first block dark and the distant street in blue air.
function mist(d){
  const t=d*d*.000102;
  return Math.min(.907,t/(1+t*.68));
}
// A sparse tonal curve applied to the cached street layer only. Preserve
// shadow separation in shop windows and roll the brightest clouds to ivory.
const grade = [0,1,2].map(hour=>{
  const ramp=new Uint8ClampedArray(768);
  for(let i=0;i<256;i++){
    const x=i/255;
    const v=i+((hour===2?.14:.43)*255*x*(1-x)*(x*2-1));
    ramp[i]=v+(hour===2?2:x*8);
    ramp[i+256]=v+2;
    ramp[i+512]=v+5-x*8;
  }
  return ramp;
});
function gradeStreet(data,count,hour) {
  const curve=grade[hour];
  for(let i=0;i<count*4;i+=4){
    data[i]=curve[data[i]];
    data[i+1]=curve[data[i+1]+256];
    data[i+2]=curve[data[i+2]+512];
  }
}
const srgb = new Float32Array(4097);
for(let i=0;i<srgb.length;i++) {
  const x=i/4096;
  srgb[i]=255*(x<.0031308 ? 12.92*x : 1.055*Math.pow(x,1/2.4)-.055);
}
function channel(x) { return srgb[Math.round(clamp(x)*4096)] }
function project(v,w,h) {
  v.q=1/v.z;
  v.x=w*(1+v.cx*v.q)*.5;
  v.y=h*(1-v.cy*v.q)*.5;
}
const budgets={high:1600000,balanced:1050000,light:630000};
// Interpolate paired channels with 8-bit weights. Source bytes stay in canvas order.
function mix(a,b,t) {
  const rb=0x00ff00ff;
  const lo=(((a&rb)*(256-t)+(b&rb)*t)>>>8)&rb;
  const hi=(((a>>>8)&rb)*(256-t)+((b>>>8)&rb)*t)&0xff00ff00;
  return lo|hi;
}
function bilinear(tex,u,v) {
  const x=u*(tex.w-1),y=v*(tex.h-1),i=(y|0)*tex.w+(x|0);
  const fx=(x-(x|0))*256|0,fy=(y-(y|0))*256|0;
  const p=tex.rgba,j=i+tex.w;
  return mix(mix(p[i],p[i+1],fx),mix(p[j],p[j+1],fx),fy);
}
// Smooth diagonal silhouettes and isolated highlights, retaining straight lines
// and low-contrast surface detail. Work on the existing pixels, not a second render.
function antialias(frame,w,h) {
  for(let y=1;y<h-1;y++) {
    for(let i=y*w+1,end=i+w-2;i<end;i++) {
      const t=frame[i-w],b=frame[i+w],l=frame[i-1],r=frame[i+1],c=frame[i];
      const dy=Math.abs((t&0xff00)-(b&0xff00)),dx=Math.abs((l&0xff00)-(r&0xff00));
      if(dx<8192 || dy<8192)continue;
      const center=c&0xff00;
      const a=Math.abs((l&0xff00)-center)>Math.abs((r&0xff00)-center)?l:r;
      const d=Math.abs((t&0xff00)-center)>Math.abs((b&0xff00)-center)?t:b;
      frame[i]=mix(c,mix(a,d,128),68);
    }
  }
}

// Orthographic light projection onto a 192 m square around Maryvale.
// It only changes when changing the time of day. Buildings, poles, benches,
// billboard supports and vegetation share the same soft ground shadow.
const shadowSize=2048, units=shadowSize/192;
// A vehicle, leaf or lamp can share a material with a stationary mesh.
// The physics group, never its material, determines the depth layer.
function liveActor(mesh) {
  for(let o=mesh;o;o=o.parent) if(o.userData.dynamic||o.userData.originalCharacter)return true;
  return false;
}
function sameView(a,b) {
  for(let i=0;i<16;i++) if(Math.abs(a.elements[i]-b.elements[i])>1e-5)return false;
  return true;
}
function castShadows(scene,sx,sz) {
  const size=shadowSize,mid=size/2,mask=new Uint8Array(size*size);
  for(const mesh of scene.children) {
    if(!mesh.isMesh||mesh.userData.webglOnly||!mesh.visible||liveActor(mesh)) continue;
    const tree=mesh.material.isMeshLambertMaterial;
    if(!tree&&!(mesh.name.startsWith('Maryvale')&&mesh.castShadow)) continue;
    const geo=mesh.geometry,idx=geo.index?.array,p=geo.attributes.position.array,m=mesh.matrixWorld.elements;
    const xs=new Float32Array(p.length/3),ys=new Float32Array(p.length/3);
    const strength=tree&&mesh.material.alphaTest?138:255;
    for(let i=0,k=0;i<p.length;i+=3,k++) {
      const x=p[i],y=p[i+1],z=p[i+2];
      const lift=m[1]*x+m[5]*y+m[9]*z+m[13];
      xs[k]=mid+units*(m[0]*x+m[4]*y+m[8]*z+m[12]+sx*lift);
      ys[k]=mid+units*(m[2]*x+m[6]*y+m[10]*z+m[14]+sz*lift);
    }
    const count=idx?idx.length:xs.length;
    for(let i=0;i<count;i+=3) {
      let a=idx?idx[i]:i,b=idx?idx[i+1]:i+1,c=idx?idx[i+2]:i+2;
      if(ys[a]>ys[b]){const k=a;a=b;b=k}
      if(ys[b]>ys[c]){const k=b;b=c;c=k}
      if(ys[a]>ys[b]){const k=a;a=b;b=k}
      const ab=(xs[b]-xs[a])/(ys[b]-ys[a]),bc=(xs[c]-xs[b])/(ys[c]-ys[b]),ac=(xs[c]-xs[a])/(ys[c]-ys[a]);
      for(let y=Math.max(0,Math.ceil(ys[a]));y<size&&y<ys[c];y++) {
        const u=xs[a]+(y-ys[a])*ac,v=y<ys[b]?xs[a]+(y-ys[a])*ab:xs[b]+(y-ys[b])*bc;
        const lo=Math.max(0,Math.ceil(Math.min(u,v))),hi=Math.min(size,Math.ceil(Math.max(u,v)));
        for(let x=y*size+lo,end=y*size+hi;x<end;x++) mask[x]=Math.max(mask[x],strength);
      }
    }
  }
  const tmp=new Uint8Array(mask.length);
  for(let i=1;i<mask.length-1;i++) tmp[i]=(mask[i-1]+mask[i]*2+mask[i+1])>>2;
  for(let i=size;i<mask.length-size;i++) mask[i]=(tmp[i-size]+tmp[i]*2+tmp[i+size])>>2;
  return mask;
}

// Separate the background from the hero before drawing the fine hair. This
// prevents light pavement bleeding across the dog's silhouette in portraits.
function focusStreet(frame,depth,scratch,w,h,portrait) {
  const radius=portrait?Math.max(2,Math.round(h/480)):1;
  for(let pass=0;pass<(portrait?2:1);pass++) {
    const s=pass?1:radius;
    const row=s*w;
    for(let y=s;y<h-s;y++) {
      for(let i=y*w+s,end=i+w-s*2;i<end;i++) {
        const a=mix(frame[i-s-row],frame[i+s-row],128);
        const b=mix(frame[i-s+row],frame[i+s+row],128);
        const corners=mix(a,b,128);
        const sides=mix(mix(frame[i-s],frame[i+s],128),mix(frame[i-row],frame[i+row],128),128);
        scratch[i]=mix(corners,sides,128);
      }
    }
    for(let y=s;y<h-s;y++) {
      for(let i=y*w+s,end=i+w-s*2;i<end;i++) {
        const weight=portrait?clamp(1.22-depth[i]*2.65)*237:clamp(1-depth[i]*10)*103;
        if(weight>0)frame[i]=mix(frame[i],scratch[i],weight|0);
      }
    }
  }
}

export class SoftwareRenderer {
  constructor(canvas) {
    this.domElement=canvas;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.shadowMap={enabled:false};
    this.software=true;
    this.ratio=1;
    this.quality='high';
    this.vp=new T.Matrix4();
    this.mvp=new T.Matrix4();
    this.normal=new T.Matrix3();
    this.center=new T.Vector3();
    this.frustum=new T.Frustum();
    this.textures=new WeakMap();
    this.tint=new T.Color();
    this.verts=[];
    this.cut=[vertex(),vertex()];
    this.poly=[];
    this.floors=[];
    this.decals=[];
    this.staticMeshes=[];
    this.foliage=[];
    this.moving=[];
    this.cachedView=new T.Matrix4();
    this.staticState=new WeakMap();
    this.studio=[];
    this.coats=new WeakMap();
    this.translucent=[];
    this.sun=new T.Vector3();
    this.shadows=new WeakMap();
    // Read the same street light probe as WebGL. Use half size on the CPU
    // to keep distant car windows and other glossy details from aliasing.
    if(typeof Image!=='undefined'){
      const source=new Image();
      source.onload=()=>{
        const c=document.createElement('canvas');
        c.width=1086;c.height=362;
        c.getContext('2d').drawImage(source,0,0,c.width,c.height);
        this.probe=this.pixels(c,true);
      };
      source.src=new URL('./art/env.webp',import.meta.url).href;
    }
  }
  setQuality(quality) {this.quality=budgets[quality]?quality:'high'}
  setPixelRatio(p) { this.ratio=Math.max(.1,p||1) }
  setSize(width,height) {
    // Limit pixel work independently of the size of the game UI.
    const budget=budgets[this.quality];
    const s=Math.min(this.ratio,Math.sqrt(budget/(width*height)));
    const w=this.w=this.domElement.width=Math.max(1,Math.round(width*s));
    const h=this.h=this.domElement.height=Math.max(1,Math.round(height*s));
    this.image=this.ctx.createImageData(w,h);
    this.frame=new Uint32Array(this.image.data.buffer);
    this.sky=new Uint32Array(w*h);
    this.depth=new Float32Array(w*h);
    this.street=new Uint32Array(w*h);
    this.streetDepth=new Float32Array(w*h);
    this.cachedView.identity();this.slow=false;
    this.skyKey='';
  }

  // Maps are static canvas art or a loaded image. The city swaps its procedural
  // canvas for another one when the optional atlas arrives.
  pixels(image,mipmaps=false) {
    if(!image?.width || !image.height) return null;
    if(this.textures.has(image)) return this.textures.get(image);
    let result=null;
    try {
      const w=image.width,h=image.height;
      let ctx=image.getContext?.('2d');
      if(!ctx) {
        const c=document.createElement('canvas');
        c.width=w;c.height=h;
        ctx=c.getContext('2d');
        ctx.drawImage(image,0,0,w,h);
      }
      const data=ctx.getImageData(0,0,w,h).data;
      result={w,h,data,rgba:new Uint32Array(data.buffer),levels:[]};
      result.levels.push(result);
      if(mipmaps) {
        let src=image;
        // Prefilter distant roads, windows and lettering to avoid shimmer.
        while(src.width>=32 && src.height>=32) {
          const c=document.createElement('canvas');
          const w=c.width=src.width>>1,h=c.height=src.height>>1;
          const ctx=c.getContext('2d');
          ctx.drawImage(src,0,0,w,h);
          const data=ctx.getImageData(0,0,w,h).data;
          result.levels.push({w,h,data,rgba:new Uint32Array(data.buffer)});
          src=c;
        }
      }
    } catch { /* An unreadable texture uses the material tint instead. */ }
    this.textures.set(image,result);
    return result;
  }

  // Same mirrored projection as the WebGL skyline. Compute spherical UVs on
  // a sparse grid, then interpolate in each cell. Translation doesn't change it.
  background(camera,image) {
    const {w,h,sky}=this,m=camera.matrixWorld.elements,p=camera.projectionMatrix.elements;
    const map=this.pixels(image);
    const key=[this.time,w,h,p[0],p[5],m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]].map(x=>x.toFixed(5)).join(',');
    if(this.skyMap!==map || this.skyKey!==key) {
      this.skyMap=map;this.skyKey=key;
      if(!map) {
        const grad=this.ctx.createLinearGradient(0,0,0,h*.53);
        const colors=atmospheres[this.time].sky;
        grad.addColorStop(0,colors[0]);grad.addColorStop(.65,colors[1]);grad.addColorStop(1,colors[2]);
        this.ctx.fillStyle=grad;this.ctx.fillRect(0,0,w,h);
        sky.set(new Uint32Array(this.ctx.getImageData(0,0,w,h).data.buffer));
      } else {
        const step=8,cols=Math.ceil(w/step)+1;
        let prev=new Float64Array(cols*2),next=new Float64Array(cols*2);
        for(let top=-step;top<h;top+=step) {
          const py=(1-2*(top+step+.5)/h)/p[5];
          for(let col=0;col<cols;col++) {
            const px=(2*(col*step+.5)/w-1)/p[0];
            const x=m[0]*px+m[4]*py-m[8],y=m[1]*px+m[5]*py-m[9],z=m[2]*px+m[6]*py-m[10];
            const u=Math.abs((this.overlook?.54:.5)+Math.atan2(x,-z)*(this.overlook?.27:1/Math.PI));
            next[col*2]=(u>1?2-u:u)*(map.w-1);
            const lat=Math.asin(y/Math.sqrt(1+px*px+py*py));
            const v=this.overlook?.746-.565*Math.max(lat,-.255)+.109*(1-Math.exp(-5.18*Math.max(0,-.255-lat))):.853-.769*lat;
            next[col*2+1]=clamp(v)*(map.h-1);
          }
          if(top>=0) for(let y=top;y<Math.min(top+step,h);y++) {
            const t=(y-top)/step;
            for(let x=0,j=0;x<w;x+=step,j+=2) {
              let u=prev[j]+(next[j]-prev[j])*t,v=prev[j+1]+(next[j+1]-prev[j+1])*t;
              const du=(prev[j+2]+(next[j+2]-prev[j+2])*t-u)/step;
              const dv=(prev[j+3]+(next[j+3]-prev[j+3])*t-v)/step;
              for(let i=y*w+x,end=i+Math.min(step,w-x);i<end;i++,u+=du,v+=dv)
                sky[i]=bilinear(map,u/(map.w-1),v/(map.h-1));
            }
          }
          const swap=prev;prev=next;next=swap;
        }
      }
    }
    this.frame.set(sky.subarray(0,w*h));
  }

  render(scene,camera) {
    scene.updateMatrixWorld();camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.vp);
    this.near=camera.near;
    this.eye=camera.matrixWorld.elements;
    this.lens=camera.projectionMatrix.elements;
    const misha=scene.children.find(o=>o.userData.originalCharacter&&o.name==='Misha');
    this.portrait=scene.userData.portrait??!!(misha&&camera.position.distanceToSquared(misha.position)<5.2);
    this.time=scene.userData.timeOfDay??1;
    this.fog=atmospheres[this.time].fog;
    if(scene.userData.sunVector)this.sun.copy(scene.userData.sunVector);
    else this.sun.fromArray(atmospheres[this.time].sun);
    this.sun.normalize();
    this.sx=-this.sun.x/Math.max(.14,this.sun.y);
    this.sz=-this.sun.z/Math.max(.14,this.sun.y);
    this.inStudio=!!scene.userData.studio;
    this.overlook=!!scene.userData.overlook;
    // Keep an opaque street layer when the camera is stationary. Cars, dogs,
    // pick-ups and translucent shadows still run the depth test every frame.
    const sky=scene.userData.horizonImage;
    const moving=!sameView(this.cachedView,this.vp);
    // Start the low-cost path on the first input frame. A full-size
    // refresh at the start of every pan would block touch handling.
    const fast=moving&&this.slow&&this.cachedPortrait===this.portrait&&this.cachedScene===scene;
    let changed=moving||this.refine||this.cachedPortrait!==this.portrait||this.cachedTime!==this.time||
      this.cachedSky!==sky||this.cachedScene!==scene||this.cachedProbe!==this.probe;
    this.floors.length=this.foliage.length=this.translucent.length=this.moving.length=this.decals.length=0;
    let count=0,poses=0,repaint=false;
    scene.traverseVisible(mesh=>{
      if(!mesh.isMesh) return;
      if(mesh.userData.webglOnly) {
        const fur=mesh.userData.softwareFur;
        if(fur===undefined) return;
        // The finest hair is subpixel except in close portraits.
        const d2=camera.position.distanceToSquared(this.center.setFromMatrixPosition(mesh.matrixWorld));
        if(fur?d2>(fast?100:225):fast||this.quality==='light'||(!this.portrait&&d2>4.5)||d2>10) return;
      }
      const mat=mesh.material;
      if(!mat?.color || !mat.visible || mat.opacity<.01 || !this.frustum.intersectsObject(mesh)) return;
      // In photo mode the game freezes all physics. Watch visibility,
      // stance, light and image changes so holding a still costs next
      // to nothing. Gameplay always paints moving objects, even at rest.
      if(this.portrait) {
        const i=poses++,pose=this.studio[i]??(this.studio[i]={world:new T.Matrix4()});
        if(pose.mesh!==mesh || !mesh.matrixWorld.equals(pose.world) || pose.image!==mat.map?.image ||
          pose.colorVersion!==mesh.geometry.attributes.color?.version || pose.opacity!==mat.opacity) {
          pose.mesh=mesh;pose.world.copy(mesh.matrixWorld);pose.image=mat.map?.image;
          pose.colorVersion=mesh.geometry.attributes.color?.version;pose.opacity=mat.opacity;
          repaint=true;
        }
      }
      // Cache parked cars in the street layer. Traffic only freezes in the
      // studio. Signal lenses and the ball always use the current transform.
      const vehicle=mesh.name.startsWith('vehicle-');
      if(vehicle){
        const d2=camera.position.distanceToSquared(this.center.setFromMatrixPosition(mesh.matrixWorld));
        if(d2>110*110) return;
        if(d2>(fast?52*52:74*74)&&(mesh.name==='vehicle-frontAxle'||mesh.name==='vehicle-rearAxle'||
          mesh.name==='vehicle-trim'))return;
      }
      const street=mesh.parent===scene && (mesh.userData.floor||mesh.name.startsWith('Maryvale')||
           mesh.userData.sign||mat.isMeshLambertMaterial);
      if((vehicle&&this.portrait)||((street||vehicle)&&!liveActor(mesh))) {
        if(fast&&mesh.userData.sign){
          const d2=camera.position.distanceToSquared(this.center.setFromMatrixPosition(mesh.matrixWorld));
          if(d2>45*45&&mesh.geometry.parameters?.width<3.5)return;
        }
        if(fast&&mat.isMeshLambertMaterial) {
          const d2=camera.position.distanceToSquared(this.center.setFromMatrixPosition(mesh.matrixWorld));
          // Below the width of a few screen pixels, leave the distant canopy
          // to the skyline until the view settles. Keep close shrubs intact.
          if(d2>83*83 || (d2>42*42 && mesh.geometry.attributes.position.count<=12))return;
        }
        const map=mat.map?.image;
        let state=this.staticState.get(mesh);
        if(!state) {
          state={world:new T.Matrix4()};
          this.staticState.set(mesh,state);
        }
        if(this.staticMeshes[count]!==mesh || state.image!==map || !state.world.equals(mesh.matrixWorld)) {
          changed=true;
          state.world.copy(mesh.matrixWorld);state.image=map;
        }
        this.staticMeshes[count++]=mesh;
      } else if(mat.transparent) this.translucent.push(mesh);
      else this.moving.push(mesh);
    });
    if(this.portrait&&!changed&&!repaint&&this.studio.length===poses&&this.staticMeshes.length===count)return;
    if(this.portrait)this.studio.length=poses;
    if(changed||this.staticMeshes.length!==count) {
      this.staticMeshes.length=count;
      let light=this.shadows.get(scene);
      if(!light||light.sx!==this.sx||light.sz!==this.sz) {
        light={sx:this.sx,sz:this.sz,mask:castShadows(scene,this.sx,this.sz)};
        this.shadows.set(scene,light);
      }
      this.shade=light.mask;
      this.cachedScene=scene;this.cachedProbe=this.probe;
      const start=performance.now(),w=this.w,h=this.h;
      this.inMotion=fast;
      if(fast) {
        this.w=Math.ceil(w*.5);this.h=Math.ceil(h*.5);
      }
      this.background(camera,sky);
      this.depth.fill(0,0,this.w*this.h);
      for(const mesh of this.staticMeshes) {
        if(mesh.material.transparent) this.decals.push(mesh);
        else if(mesh.userData.floor) this.floors.push(mesh);
        else if(mesh.material.isMeshLambertMaterial) this.foliage.push(mesh);
        else this.draw(mesh);
      }
      // Occlude the far foliage with the opaque walls before sampling
      // overlapping cut-out leaf textures.
      for(const mesh of this.foliage) this.draw(mesh);
      for(let i=this.floors.length-1;i>=0;i--) this.draw(this.floors[i]);
      for(const mesh of this.decals) this.draw(mesh);
      gradeStreet(this.image.data,this.w*this.h,this.time);
      if(fast) {
        // A slow CPU can shade the moving background at a lower density.
        // Reconstruct half-steps with linear filtering. Actors still use the
        // full canvas, and every pixel is rerendered as soon as motion stops.
        const rw=this.w,rh=this.h,src=this.street,frame=this.frame,z=this.depth;
        src.set(frame.subarray(0,rw*rh));
        for(let y=h-1;y>=0;y--) {
          const k=(y>>>1)*rw,offset=(y&1)&&k+rw<rw*rh?rw:0;
          let next=src[k+rw-1];
          for(let x=rw-1;x>=0;x--) {
            const j=k+x,i=y*w+2*x;
            const a=offset?mix(src[j],src[j+offset],128):src[j];
            if(2*x+1<w){frame[i+1]=mix(a,next,128);z[i+1]=z[j]}
            frame[i]=a;z[i]=z[j];next=a;
          }
        }
        this.w=w;this.h=h;
      } else {
        if(this.quality!=='light')focusStreet(this.frame,this.depth,this.street,w,h,this.portrait);
        this.street.set(this.frame);this.streetDepth.set(this.depth);
        if(moving||this.refine)this.slow=performance.now()-start>42;
      }
      this.refine=!!fast;this.cachedPortrait=this.portrait;
      this.cachedView.copy(this.vp);this.cachedTime=this.time;this.cachedSky=sky;
    } else {
      this.frame.set(this.street);this.depth.set(this.streetDepth);
    }

    for(const dog of scene.children) if(dog.visible&&dog.userData.originalCharacter)this.dogShadow(dog);
    for(const mesh of this.moving) this.draw(mesh);
    for(const mesh of this.translucent) this.draw(mesh);
    if(!fast&&this.quality!=='light') antialias(this.frame,this.w,this.h);
    this.ctx.putImageData(this.image,0,0);
  }

  // Project broad body volumes along the same sun direction as the city. The
  // existing paw contact texture stays underneath on cloudy and night presets.
  dogShadow(dog) {
    const p=dog.position,eye=this.eye;
    const dx=p.x-eye[12],dz=p.z-eye[14];
    if(dx*dx+dz*dz>170) return;
    if(!this.blob) {
      const c=document.createElement('canvas');c.width=c.height=128;
      const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
      g.addColorStop(0,'rgba(9,8,19,.78)');g.addColorStop(.55,'rgba(11,10,24,.63)');
      g.addColorStop(.82,'rgba(12,10,24,.26)');g.addColorStop(1,'rgba(12,10,24,0)');
      ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
      this.blob=new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
        new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}));
    }
    const b=this.blob,angle=dog.rotation.y;
    const sx=this.sx,sz=this.sz;
    const curb=Math.min(Math.abs(p.x)-5.5,Math.abs(Math.abs(p.x)-32)-6,Math.abs(Math.abs(p.z)-32)-6);
    const y=.016+.12*clamp(curb*7.08);
    const inShade=this.shade[(shadowSize/2+p.x*units|0)+(shadowSize/2+p.z*units|0)*shadowSize]/255;
    b.material.opacity=(this.time===2?.18:.61)*(1-inShade*.72);
    for(let i=0;i<2;i++) {
      const lift=p.y-y+(i?.81:.39),z=i?-.31:.02;
      b.position.set(p.x+sx*lift+Math.sin(angle)*z,y,p.z+sz*lift+Math.cos(angle)*z);
      b.scale.set(i?.76:.84,1,i?.82:1.28);
      b.rotation.y=angle;
      b.updateMatrixWorld();this.draw(b);
    }
  }

  // A tuft consists of five triangles following the spine of a hair lock.
  // Keep the entire length and taper at a distance, reducing only the
  // number of internal bends. Use the original geometry in stills and the
  // studio, including every individual guard hair.
  motionCoat(geo) {
    if(this.coats.has(geo))return this.coats.get(geo);
    const count=geo.attributes.position.count;
    if(count%7 || geo.index?.count!==count/7*15)return geo;
    const n=count/7,out=new T.BufferGeometry(),indices=[];
    for(const [key,a] of Object.entries(geo.attributes)){
      const stride=a.itemSize,attr=new Float32Array(n*5*stride);
      for(let t=0,k=0;t<n;t++)for(const p of [0,1,2,3,6]){
        const el=(t*7+p)*stride;
        for(let i=0;i<stride;i++)attr[k++]=a.array[el+i];
      }
      out.setAttribute(key,new T.BufferAttribute(attr,stride));
    }
    for(let i=0;i<n*5;i+=5)indices.push(i,i+1,i+2,i+2,i+1,i+3,i+2,i+3,i+4);
    out.setIndex(indices);this.coats.set(geo,out);return out;
  }

  draw(mesh) {
    const reduced=mesh.userData.softwareFur&&this.inMotion&&!this.portrait;
    const geo=reduced?this.motionCoat(mesh.geometry):mesh.geometry,mat=mesh.material,attrs=geo.attributes;
    const p=attrs.position.array,n=attrs.normal?.array,c=mat.vertexColors&&attrs.color?.array,uv=attrs.uv?.array;
    const idx=geo.index?.array,verts=this.verts,near=this.near;
    const m=this.mvp.multiplyMatrices(this.vp,mesh.matrixWorld).elements;
    const nm=this.normal.getNormalMatrix(mesh.matrixWorld).elements;
    const map=uv&&mat.map,tex=this.tex=this.pixels(map?.image,!mat.transparent);
    this.wrapS=map?.wrapS===T.RepeatWrapping;
    this.wrapT=map?.wrapT===T.RepeatWrapping;
    this.opacity=mat.transparent ? mat.opacity : 1;
    this.wall=!!tex&&mat.depthWrite&&!mat.transparent&&!mat.alphaTest&&
      (mesh.name==='Maryvale • wall'||mesh.name==='Maryvale • facade'||mesh.name==='Maryvale • brick');
    this.write=mat.depthWrite;
    this.side=mat.side;
    this.additive=mat.blending===T.AdditiveBlending;
    this.smooth=!!mesh.userData.sign;
    this.emission=this.time>0&&mat.emissiveMap&&mat.emissiveMap!==map?
      this.pixels(mat.emissiveMap.image):null;
    this.emissionGain=mat.emissiveIntensity||0;
    this.cutout=mat.alphaTest;
    this.flat=!!mesh.userData.floor&&this.write&&this.wrapS&&this.wrapT&&mesh.name!=='Maryvale • sandstone';
    // A close ground texture is repeatedly magnified in the lower half of
    // the frame. Precompute its filtered samples once, amortizing the cost
    // across frames instead of doing four texture reads per road pixel.
    if(this.flat&&tex&&!tex.close&&tex.w<=640) {
      const c=document.createElement('canvas'),w=c.width=tex.w*2,h=c.height=tex.h*2;
      const ctx=c.getContext('2d');
      ctx.imageSmoothingEnabled=true;
      ctx.drawImage(map.image,0,0,w,h);
      tex.close={w,h,rgba:new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer)};
    }
    const color=!tex&&(map||!c)&&mat.userData.softwareColor ? this.tint.set(mat.userData.softwareColor) : mat.color;
    const brightness=Math.max(1,color.r,color.g,color.b);
    const tintGain=brightness>1?Math.pow(brightness,.455):1;
    const rgba=c&&attrs.color.itemSize===4;
    const lit=n&&!mat.isMeshBasicMaterial;
    const fur=mesh.userData.softwareFur!==undefined;
    const coat=fur||brightness>1;
    const glossy=lit && mat.roughness<.4;
    const eye=this.eye,time=this.time,world=mesh.matrixWorld.elements,light=this.sun;
    const glass=mesh.name==='vehicle-glass',paint=mesh.name==='vehicle-paint';
    const vehicle=glass||paint,window=mesh.name==='Maryvale • pane';
    const cornea=mat.isMeshPhysicalMaterial,lens=cornea&&mat.metalness>.16;
    const distance=Math.abs(m[15]);
    const shine=this.probe&&!tex&&((vehicle&&distance<(this.inMotion?17:44))||window||cornea);
    this.reflection=0;this.cabin=null;
    if(shine){
      this.tex=this.probe;
      this.wrapS=true;this.wrapT=false;
      this.smooth=!this.inMotion&&distance<12;
      this.reflection=glass?1:paint?2:window?3:lens?4:5;
      if(glass&&uv){
        this.cabin=this.pixels(mat.userData.cabin?.image);
        const dx=eye[12]-world[12],dz=eye[14]-world[14];
        const viewZ=dx*world[8]+dz*world[10];
        this.seatX=.22*(dx*world[0]+dz*world[2])/Math.max(1.3,Math.abs(viewZ));
        this.seatY=.5*(eye[13]-world[13]-1.13)/Math.max(1.3,Math.abs(viewZ));
      }
    }
    // Sample the city shadow field once per moving actor. A car under a
    // palm retains blue fill in the shadow, while direct warm light falls off.
    const shadowIndex=(shadowSize/2+world[12]*units|0)+(shadowSize/2+world[14]*units|0)*shadowSize;
    const shade=(coat||vehicle)&&!this.inStudio?(this.shade[shadowIndex]||0)/255:0;
    const skyGain=1-shade*(coat?.36:.73);
    const foliage=!!mat.alphaTest&&mat.isMeshLambertMaterial;
    while(verts.length<attrs.position.count) verts.push(vertex());
    for(let i=0,j=0;i<attrs.position.count;i++,j+=3) {
      const x=p[j],y=p[j+1],z=p[j+2],a=verts[i];
      a.cx=m[0]*x+m[4]*y+m[8]*z+m[12];
      a.cy=m[1]*x+m[5]*y+m[9]*z+m[13];
      a.z=m[3]*x+m[7]*y+m[11]*z+m[15];
      if(a.z>=near) project(a,this.w,this.h);
      if(tex) {
        a.u=uv[i*2]*map.repeat.x+map.offset.x;
        const v=uv[i*2+1]*map.repeat.y+map.offset.y;
        a.v=map.flipY ? 1-v : v;
      }
      const k=rgba?i*4:j;
      a.opacity=rgba?c[k+3]:1;
      let r=channel(color.r*(c?c[k]:1)/brightness)*tintGain;
      let g=channel(color.g*(c?c[k+1]:1)/brightness)*tintGain;
      let b=channel(color.b*(c?c[k+2]:1)/brightness)*tintGain;
      if(lit) {
        const nx=n[j],ny=n[j+1],nz=n[j+2];
        const wx=nm[0]*nx+nm[3]*ny+nm[6]*nz,wy=nm[1]*nx+nm[4]*ny+nm[7]*nz,wz=nm[2]*nx+nm[5]*ny+nm[8]*nz;
        const inv=1/Math.sqrt(wx*wx+wy*wy+wz*wz||1);
        const sky=wy*inv;
        const sun=Math.max(0,(light.x*wx+light.y*wy+light.z*wz)*inv)*skyGain;
        if(time===0) {
          r*=.702+.148*sky+sun*.86;
          g*=.738+.156*sky+sun*.69;
          b*=.882+.183*sky+sun*.42;
        } else if(time===2) {
          // Cool moonlight on streets and buildings, plus a warm bounce
          // close to the camera, keeping characters legible in the dark.
          const bounce=this.flat?0:.36*clamp((4-a.z)*.65);
          r*=.32+.08*sky+sun*.42+bounce;
          g*=.4+.12*sky+sun*.29+bounce*.76;
          b*=.7+.17*sky+sun*.17+bounce*.46;
        } else {
          r*=.668+.16*sky+sun*.96;
          g*=.688+.15*sky+sun*.61;
          b*=.821+.15*sky+sun*.25;
        }
        if(foliage){
          const soft=.81+.19*sky;
          r*=soft;g*=soft*.87;b*=soft*.78;
        }
        if(coat||glossy) {
          const rim=1-Math.abs((wx*eye[8]+wy*eye[9]+wz*eye[10])*inv);
          const glow=rim*rim*(.28+sun);
          if(coat) {
            // Secondary warm rim and pavement bounce: the cream chest keeps
            // texture in shadow, while backlit ear tips catch the low sun.
            const edgeLight=clamp((wx*.67+wy*.34-wz*.71)*inv);
            const fill=(.87+.28*sky+.59*edgeLight);
            const strand=(glow+rim*rim*(.15+.52*edgeLight))*rim*(fur?2.85:.94);
            r+=170*strand+19*fill;g+=110*strand+11*fill;b+=(time===0?69:37)*strand+4*fill;
            if(fur)a.opacity*=mesh.userData.softwareFur?.69:.96;
          } else if(shine){
            // Reflect the incident view vector in the world normal. Interpolate
            // azimuth and elevation over the curved pane instead of projecting
            // a static image onto it. UV seams are unwrapped per triangle.
            const dx=world[0]*x+world[4]*y+world[8]*z+world[12]-eye[12];
            const dy=world[1]*x+world[5]*y+world[9]*z+world[13]-eye[13];
            const dz=world[2]*x+world[6]*y+world[10]*z+world[14]-eye[14];
            const d=1/Math.sqrt(dx*dx+dy*dy+dz*dz||1);
            const dot=(dx*wx+dy*wy+dz*wz)*inv;
            const s=2*dot*inv;
            const ry=(dy-wy*s)*d;
            const edge=1-clamp(Math.abs(dot)*d);
            const windscreen=glass&&uv&&uv[i*2]>=0;
            // Polar azimuth is undefined when looking straight up. Extend
            // the normal's forward axis into this cap for windshield UVs.
            const pole=windscreen?clamp((ry-.62)*2.68)/d:0;
            a.u=.5+Math.atan2(dx-wx*s-pole*world[8],wz*s-dz+pole*world[10])*.15915494;
            a.v=clamp(.554-ry*(glass?.36:.465));
            if(glass){
              a.s=uv?uv[i*2]:-1;a.t=uv?uv[i*2+1]:0;
              a.opacity=.119+edge*.227;
              r*=.37;g*=.42;b*=.49;
            }else if(paint){
              const ao=.58+.34*clamp(y*1.04)+.076*sky;
              r*=ao;g*=ao;b*=ao;
              a.opacity=.096+.318*edge*edge;
            }else if(window){
              a.opacity=.72;
            }else a.opacity=(lens?.20:.105)+clamp(ry)*.111+edge*.081;
          } else {
            // Clearcoat and eyes reflect a cool sky above the warm horizon.
            const sheen=rim*rim*rim*43+clamp(sky)*clamp(sky)*21;
            r+=sheen;g+=sheen*.98;b+=sheen*1.14;
          }
        }
      } else if(time===2 && !mat.transparent) {
        r*=1.22;g*=.99;b*=.8;
      }
      a.r=r;a.g=g;a.b=b;
    }
    const count=idx?idx.length:attrs.position.count;
    for(let i=0;i<count;i+=3) {
      const a=verts[idx?idx[i]:i],b=verts[idx?idx[i+1]:i+1],c=verts[idx?idx[i+2]:i+2];
      if(a.z>=near&&b.z>=near&&c.z>=near) this.triangle(a,b,c);
      else if(a.z>=near||b.z>=near||c.z>=near) this.clip(a,b,c);
    }
  }

  // Cut crossing edges in homogeneous coordinates before dividing by depth.
  // A road under the camera usually has two vertices behind the eye.
  clip(a,b,c) {
    let count=0,cuts=0;
    const out=this.poly,near=this.near;
    for(let i=0;i<3;i++) {
      if((a.z>=near)!==(b.z>=near)) {
        const v=this.cut[cuts++],t=(near-a.z)/(b.z-a.z);
        v.cx=a.cx+(b.cx-a.cx)*t;v.cy=a.cy+(b.cy-a.cy)*t;v.z=near;
        v.u=a.u+(b.u-a.u)*t;v.v=a.v+(b.v-a.v)*t;
        v.s=a.s+(b.s-a.s)*t;v.t=a.t+(b.t-a.t)*t;
        v.r=a.r+(b.r-a.r)*t;v.g=a.g+(b.g-a.g)*t;v.b=a.b+(b.b-a.b)*t;
        v.opacity=a.opacity+(b.opacity-a.opacity)*t;
        project(v,this.w,this.h);out[count++]=v;
      }
      if(b.z>=near) out[count++]=b;
      const prev=a;a=b;b=c;c=prev;
    }
    this.triangle(out[0],out[1],out[2]);
    if(count===4) this.triangle(out[0],out[2],out[3]);
  }

  groundRow(lo,hi,y,q,tex,r,g,blue,rowU,rowV,ux,vx){
    const w=this.w,h=this.h,eye=this.eye,pm=this.lens,shadow=this.shade;
    const sunLoss=this.time===2?.18:this.time===1?.49:.47;
    const pix=this.image.data,depth=this.depth,haze=this.fog;
    // A level camera has constant depth across each horizontal strip of
    // asphalt. Share its perspective divide and fog across the whole run.
    const d=1/q,fog=mist(d),gain=(1-fog)/255;
    const rr=r*gain,gg=g*gain,bb=blue*gain,fr=haze[0]*fog,fg=haze[1]*fog,fb=haze[2]*fog;
    const stepU=ux*d,stepV=vx*d;
    const samples=tex.close||tex;
    const px=(2*(lo+.5)/w-1)/pm[0],py=(1-2*(y+.5)/h)/pm[5];
    let mx=shadowSize*.5+units*(eye[12]+(px*eye[0]+py*eye[4]-eye[8])*d);
    let mz=shadowSize*.5+units*(eye[14]+(px*eye[2]+py*eye[6]-eye[10])*d);
    const mxStep=2*units*d*eye[0]/(w*pm[0]),mzStep=2*units*d*eye[2]/(w*pm[0]);
    let s=rowU*d,t=rowV*d;
    for(let i=y*w+lo,end=y*w+hi;i<end;i++,s+=stepU,t+=stepV,mx+=mxStep,mz+=mzStep) {
      if(q<=depth[i])continue;
      const u=s-Math.floor(s),v=t-Math.floor(t);
      const rgb=samples.rgba[(u*samples.w|0)+(v*samples.h|0)*samples.w];
      const k=i*4;
      const shade=mx>=0&&mx<shadowSize&&mz>=0&&mz<shadowSize?
        shadow[(mx|0)+(mz|0)*shadowSize]*(sunLoss/255):0;
      pix[k]=(rgb&255)*rr*(1-shade)+fr;
      pix[k+1]=((rgb>>>8)&255)*gg*(1-shade*.92)+fg;
      pix[k+2]=((rgb>>>16)&255)*bb*(1-shade*.68)+fb;
      depth[i]=q;
    }
  }

  // Opaque walls and shop fronts never blend, so avoid the more expensive
  // translucent, cutout and close-character path for their large spans.
  buildingRow(lo,hi,y,q,qx,tex,u,v,ux,vx,r,g,b,rx,gx,bx) {
    const pix=this.image.data,depth=this.depth,haze=this.fog,emission=this.emission;
    const gain=this.emissionGain,repeat=this.wrapS&&this.wrapT;
    const tw=tex.w-1,th=tex.h-1,src=tex.data;
    for(let i=y*this.w+lo,end=y*this.w+hi;i<end;i++,u+=ux,v+=vx,q+=qx,r+=rx,g+=gx,b+=bx){
      if(q<=depth[i])continue;
      const d=1/q,s=u*d,t=v*d;
      const tx=repeat?s-Math.floor(s):clamp(s),ty=repeat?t-Math.floor(t):clamp(t);
      const j=4*((tx*tw+.5|0)+(ty*th+.5|0)*tex.w),k=4*i;
      let red=r*(src[j]/255),green=g*(src[j+1]/255),blue=b*(src[j+2]/255);
      if(emission){
        const e=((tx*(emission.w-1)|0)+(ty*(emission.h-1)|0)*emission.w)*4;
        red+=emission.data[e]*gain;
        green+=emission.data[e+1]*gain*.81;
        blue+=emission.data[e+2]*gain*.54;
      }
      if(d>10) {
        const f=mist(d);
        red+=(haze[0]-red)*f;green+=(haze[1]-green)*f;blue+=(haze[2]-blue)*f;
      }
      pix[k]=red;pix[k+1]=green;pix[k+2]=blue;depth[i]=q;
    }
  }

  triangle(a,b,c) {
    const w=this.w,h=this.h;
    if(Math.max(a.x,b.x,c.x)<0||Math.min(a.x,b.x,c.x)>=w||
       Math.max(a.y,b.y,c.y)<0||Math.min(a.y,b.y,c.y)>=h) return;
    let area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    if(Math.abs(area)<.01 || (this.side===T.FrontSide&&area>=0) || (this.side===T.BackSide&&area<=0)) return;
    if(a.y>b.y) {const t=a;a=b;b=t;area=-area}
    if(b.y>c.y) {const t=b;b=c;c=t;area=-area}
    if(a.y>b.y) {const t=a;a=b;b=t;area=-area}
    const y0=Math.max(0,Math.ceil(a.y-.5)),y1=Math.min(h,Math.ceil(c.y-.5));
    if(y0>=y1) return;
    const ab=(b.x-a.x)/(b.y-a.y),ac=(c.x-a.x)/(c.y-a.y),bc=(c.x-b.x)/(c.y-b.y);
    // Plane gradients for reciprocal depth, UV / depth, and Gouraud lighting.
    const bx=(c.y-a.y)/area,by=(a.x-c.x)/area,cx=(a.y-b.y)/area,cy=(b.x-a.x)/area;
    const qx=bx*(b.q-a.q)+cx*(c.q-a.q),qy=by*(b.q-a.q)+cy*(c.q-a.q);
    const map=this.tex,pix=this.image.data,depth=this.depth,haze=this.fog;
    const flat=map&&this.flat&&Math.abs(qx)<1e-10;
    const emission=this.emission;
    // UV footprint in pixels falls with the cube of reciprocal depth. One
    // mip level per scanline is enough for the boulevard's horizontal planes.
    const probe=this.reflection;
    const bu=probe?b.u-Math.round(b.u-a.u):b.u,cu=probe?c.u-Math.round(c.u-a.u):c.u;
    const footprint=map && map.levels.length>1 ? map.w*map.h*a.q*b.q*c.q*
      Math.abs(((bu-a.u)*(c.v-a.v)-(cu-a.u)*(b.v-a.v))/area) : 0;
    const u=a.u*a.q,v=a.v*a.q;
    const ux=bx*(bu*b.q-u)+cx*(cu*c.q-u),uy=by*(bu*b.q-u)+cy*(cu*c.q-u);
    const vx=bx*(b.v*b.q-v)+cx*(c.v*c.q-v),vy=by*(b.v*b.q-v)+cy*(c.v*c.q-v);
    const rx=bx*(b.r-a.r)+cx*(c.r-a.r),ry=by*(b.r-a.r)+cy*(c.r-a.r);
    const gx=bx*(b.g-a.g)+cx*(c.g-a.g),gy=by*(b.g-a.g)+cy*(c.g-a.g);
    const zx=bx*(b.b-a.b)+cx*(c.b-a.b),zy=by*(b.b-a.b)+cy*(c.b-a.b);
    const ax=bx*(b.opacity-a.opacity)+cx*(c.opacity-a.opacity),ay=by*(b.opacity-a.opacity)+cy*(c.opacity-a.opacity);
    const interior=probe===1&&a.s>=0&&this.cabin;
    const S=a.s*a.q,V=a.t*a.q;
    const sx=interior?bx*(b.s*b.q-S)+cx*(c.s*c.q-S):0, sy=interior?by*(b.s*b.q-S)+cy*(c.s*c.q-S):0;
    const sx2=interior?bx*(b.t*b.q-V)+cx*(c.t*c.q-V):0, sy2=interior?by*(b.t*b.q-V)+cy*(c.t*c.q-V):0;
    const tint=atmospheres[this.time].glass;
    for(let y=y0;y<y1;y++) {
      const dy=y+.5-a.y,edge=a.x+dy*ac;
      const other=y+.5<b.y ? a.x+dy*ab : b.x+(y+.5-b.y)*bc;
      const lo=Math.max(0,Math.ceil(Math.min(edge,other)-.5)),hi=Math.min(w,Math.ceil(Math.max(edge,other)-.5));
      if(lo>=hi)continue;
      let dx=lo+.5-a.x,q=a.q+qy*dy+qx*dx;
      const r=a.r+ry*dy,g=a.g+gy*dy,blue=a.b+zy*dy;
      const opacity=a.opacity+ay*dy;
      const rowU=u+uy*dy,rowV=v+vy*dy;
      let tex=map;
      if(footprint>0) {
        const midQ=q+qx*(hi-lo-1)*.5;
        const level=Math.floor(.5*Math.log2(footprint/(midQ*midQ*midQ))+.22);
        tex=map.levels[Math.max(0,Math.min(map.levels.length-1,level))];
      }
      if(flat) {
        this.groundRow(lo,hi,y,q,tex,r,g,blue,rowU+ux*dx,rowV+vx*dx,ux,vx);
        continue;
      }
      if(this.wall){
        this.buildingRow(lo,hi,y,q,qx,tex,rowU+ux*dx,rowV+vx*dx,ux,vx,r+rx*dx,g+gx*dx,blue+zx*dx,rx,gx,zx);
        continue;
      }
      for(let i=y*w+lo,end=y*w+hi;i<end;i++,dx++,q+=qx) {
        if(q<=depth[i])continue;
        let red=r+rx*dx,green=g+gx*dx,bl=blue+zx*dx,alpha=this.opacity*(opacity+ax*dx);
        const d=1/q;
        if(tex) {
          const s=(rowU+ux*dx)*d,t=(rowV+vx*dx)*d;
          const tx=this.wrapS?s-Math.floor(s):clamp(s),ty=this.wrapT?t-Math.floor(t):clamp(t);
          if(probe){
            const rgb=this.smooth?bilinear(tex,tx,ty):tex.rgba[(tx*(tex.w-1)+.5|0)+(ty*(tex.h-1)+.5|0)*tex.w];
            let weight=opacity+ax*dx;
            alpha=this.opacity;
            if(interior){
              const s=(S+sy*dy+sx*dx)*d,t=(V+sy2*dy+sx2*dx)*d;
              const rim=clamp(Math.min(s*1.72,(1-s)*1.72,t,1-t)*19-.12);
              const seat=bilinear(interior,clamp(s-this.seatX),clamp(1-t+this.seatY));
              red+=(seat&255)*.54*tint[0]*rim;
              green+=((seat>>>8)&255)*.57*tint[1]*rim;
              bl+=((seat>>>16)&255)*.65*tint[2]*rim;
              weight*=.32+rim*(.25+.41*t);
            }
            red+=(rgb&255)*weight*tint[0]*(probe===1?.71:1);
            green+=((rgb>>>8)&255)*weight*tint[1]*(probe===1?.89:1);
            bl+=((rgb>>>16)&255)*weight*tint[2];
          } else if(this.smooth) {
            const rgb=bilinear(tex,tx,ty);
            alpha*=(rgb>>>24)/255;
            if(alpha<=.005 || alpha<this.cutout)continue;
            red*=(rgb&255)/255;green*=((rgb>>>8)&255)/255;bl*=((rgb>>>16)&255)/255;
          } else {
            const j=4*((tx*(tex.w-1)+.5|0)+(ty*(tex.h-1)+.5|0)*tex.w);
            alpha*=tex.data[j+3]/255;
            if(alpha<=.005 || alpha<this.cutout) continue;
            red*=tex.data[j]/255;green*=tex.data[j+1]/255;bl*=tex.data[j+2]/255;
          }
          if(emission){
            const j=((tx*(emission.w-1)|0)+(ty*(emission.h-1)|0)*emission.w)*4;
            red+=emission.data[j]*this.emissionGain;
            green+=emission.data[j+1]*this.emissionGain*.81;
            bl+=emission.data[j+2]*this.emissionGain*.54;
          }
        }
        if(d>10) {
          const fog=mist(d);
          red+=(haze[0]-red)*fog;green+=(haze[1]-green)*fog;bl+=(haze[2]-bl)*fog;
        }
        const k=4*i;
        if(this.additive) {
          red=red*alpha+pix[k];green=green*alpha+pix[k+1];bl=bl*alpha+pix[k+2];
        } else if(alpha<1) {
          red=red*alpha+pix[k]*(1-alpha);
          green=green*alpha+pix[k+1]*(1-alpha);
          bl=bl*alpha+pix[k+2]*(1-alpha);
        }
        pix[k]=red;pix[k+1]=green;pix[k+2]=bl;
        if(this.write) depth[i]=q;
      }
    }
  }
}
