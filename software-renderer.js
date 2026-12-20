import * as T from './vendor/three.js';

// Canvas fallback for browsers without WebGL. Rasterize the same animated meshes
// into an inverse-depth buffer, so intersections, feet, and roads occlude correctly.
const clamp = x => Math.min(1, Math.max(0, x));
const atmospheres=[
  {fog:[173,199,223],sky:['#476eae','#8bb7e5','#dce9f3']},
  {fog:[236,172,156],sky:['#464b7a','#db7d77','#ffb67c']},
  {fog:[48,53,93],sky:['#0d1535','#292651','#7e5478']}
];
const vertex = () => ({cx:0,cy:0,z:0,x:0,y:0,q:0,u:0,v:0,r:0,g:0,b:0,opacity:1});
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
    this.moving=[];
    this.cachedView=new T.Matrix4();
    this.staticState=new WeakMap();
    this.translucent=[];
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
    this.cachedView.identity();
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
    const key=[this.time,p[0],p[5],m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]].map(x=>x.toFixed(5)).join(',');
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
            const u=Math.abs(.5+Math.atan2(x,-z)/Math.PI);
            next[col*2]=(u>1?2-u:u)*(map.w-1);
            next[col*2+1]=clamp(.81-1.12*Math.asin(y/Math.sqrt(1+px*px+py*py)))*(map.h-1);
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
    this.frame.set(sky);
  }

  render(scene,camera) {
    scene.updateMatrixWorld();camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.vp);
    this.near=camera.near;
    this.eye=camera.matrixWorld.elements;
    this.time=scene.userData.timeOfDay??1;
    this.fog=atmospheres[this.time].fog;
    // Keep an opaque street layer when the camera is stationary. Cars, dogs,
    // pick-ups and translucent shadows still run the depth test every frame.
    const sky=scene.userData.horizonImage;
    const moving=!this.cachedView.equals(this.vp);
    let changed=moving||this.cachedTime!==this.time||this.cachedSky!==sky;
    this.floors.length=this.translucent.length=this.moving.length=this.decals.length=0;
    let count=0;
    scene.traverseVisible(mesh=>{
      if(!mesh.isMesh) return;
      if(mesh.userData.webglOnly) {
        const fur=mesh.userData.softwareFur;
        if(fur===undefined) return;
        // The finest hair is subpixel except in close portraits.
        if(!fur && (this.quality==='light' ||
           camera.position.distanceToSquared(this.center.setFromMatrixPosition(mesh.matrixWorld))>4.5)) return;
      }
      const mat=mesh.material;
      if(!mat?.color || !mat.visible || mat.opacity<.01 || !this.frustum.intersectsObject(mesh)) return;
      if(mesh.parent===scene && (mesh.userData.floor||mesh.name.startsWith('Maryvale')||mesh.userData.sign
                || mat.isMeshLambertMaterial)) {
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
    if(changed||this.staticMeshes.length!==count) {
      this.staticMeshes.length=count;
      this.background(camera,sky);
      this.depth.fill(0);
      for(const mesh of this.staticMeshes) {
        if(mesh.material.transparent) this.decals.push(mesh);
        else if(mesh.userData.floor) this.floors.push(mesh);
        else this.draw(mesh);
      }
      for(let i=this.floors.length-1;i>=0;i--) this.draw(this.floors[i]);
      for(const mesh of this.decals) this.draw(mesh);
      this.street.set(this.frame);this.streetDepth.set(this.depth);
      this.cachedView.copy(this.vp);this.cachedTime=this.time;this.cachedSky=sky;
    } else {
      this.frame.set(this.street);this.depth.set(this.streetDepth);
    }
    for(const mesh of this.moving) this.draw(mesh);
    for(const mesh of this.translucent) this.draw(mesh);
    if(this.quality!=='light') antialias(this.frame,this.w,this.h);
    this.ctx.putImageData(this.image,0,0);
  }

  draw(mesh) {
    const geo=mesh.geometry,mat=mesh.material,attrs=geo.attributes;
    const p=attrs.position.array,n=attrs.normal?.array,c=mat.vertexColors&&attrs.color?.array,uv=attrs.uv?.array;
    const idx=geo.index?.array,verts=this.verts,near=this.near;
    const m=this.mvp.multiplyMatrices(this.vp,mesh.matrixWorld).elements;
    const nm=this.normal.getNormalMatrix(mesh.matrixWorld).elements;
    const map=uv&&mat.map,tex=this.tex=this.pixels(map?.image,!mat.transparent);
    this.wrapS=map?.wrapS===T.RepeatWrapping;
    this.wrapT=map?.wrapT===T.RepeatWrapping;
    this.opacity=mat.transparent ? mat.opacity : 1;
    this.write=mat.depthWrite;
    this.side=mat.side;
    this.additive=mat.blending===T.AdditiveBlending;
    this.smooth=!!mesh.userData.sign;
    this.cutout=mat.alphaTest;
    this.flat=!!mesh.userData.floor&&this.write&&this.wrapS&&this.wrapT;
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
    const rgba=c&&attrs.color.itemSize===4;
    const lit=n&&!mat.isMeshBasicMaterial;
    const fur=mesh.userData.softwareFur!==undefined;
    const eye=this.eye,time=this.time;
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
      let r=channel(color.r*(c?c[k]:1)),g=channel(color.g*(c?c[k+1]:1)),b=channel(color.b*(c?c[k+2]:1));
      if(lit) {
        const nx=n[j],ny=n[j+1],nz=n[j+2];
        const wx=nm[0]*nx+nm[3]*ny+nm[6]*nz,wy=nm[1]*nx+nm[4]*ny+nm[7]*nz,wz=nm[2]*nx+nm[5]*ny+nm[8]*nz;
        const inv=1/Math.sqrt(wx*wx+wy*wy+wz*wz||1);
        const sky=wy*inv;
        const sun=Math.max(0,(-.695*wx+.47*wy-.545*wz)*inv);
        if(time===0) {
          const light=Math.max(0,(-.458*wx+.812*wy-.36*wz)*inv);
          r*=.82+.13*sky+light*.48;
          g*=.88+.12*sky+light*.39;
          b*=1+.12*sky+light*.24;
        } else if(time===2) {
          // Cool moonlight on streets and buildings, plus a warm bounce
          // close to the camera, keeping characters legible in the dark.
          const bounce=this.flat?0:.36*clamp((4-a.z)*.65);
          r*=.32+.08*sky+sun*.42+bounce;
          g*=.4+.12*sky+sun*.29+bounce*.76;
          b*=.7+.17*sky+sun*.17+bounce*.46;
        } else {
          r*=.79+.16*sky+sun*.77;
          g*=.76+.15*sky+sun*.48;
          b*=.86+.15*sky+sun*.19;
        }
        if(fur) {
          const rim=1-Math.abs((wx*eye[8]+wy*eye[9]+wz*eye[10])*inv);
          const glow=rim*rim*(.25+sun);
          r+=(time===0?91:112)*glow;g+=67*glow;b+=(time===0?48:29)*glow;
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
    // UV footprint in pixels falls with the cube of reciprocal depth. One
    // mip level per scanline is enough for the boulevard's horizontal planes.
    const footprint=map && map.levels.length>1 ? map.w*map.h*a.q*b.q*c.q*
      Math.abs(((b.u-a.u)*(c.v-a.v)-(c.u-a.u)*(b.v-a.v))/area) : 0;
    const u=a.u*a.q,v=a.v*a.q;
    const ux=bx*(b.u*b.q-u)+cx*(c.u*c.q-u),uy=by*(b.u*b.q-u)+cy*(c.u*c.q-u);
    const vx=bx*(b.v*b.q-v)+cx*(c.v*c.q-v),vy=by*(b.v*b.q-v)+cy*(c.v*c.q-v);
    const rx=bx*(b.r-a.r)+cx*(c.r-a.r),ry=by*(b.r-a.r)+cy*(c.r-a.r);
    const gx=bx*(b.g-a.g)+cx*(c.g-a.g),gy=by*(b.g-a.g)+cy*(c.g-a.g);
    const zx=bx*(b.b-a.b)+cx*(c.b-a.b),zy=by*(b.b-a.b)+cy*(c.b-a.b);
    const ax=bx*(b.opacity-a.opacity)+cx*(c.opacity-a.opacity),ay=by*(b.opacity-a.opacity)+cy*(c.opacity-a.opacity);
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
        // A level camera has constant depth across each horizontal strip of
        // asphalt. Share its perspective divide and fog across the whole run.
        const d=1/q,fog=Math.max(0,Math.min(.91,(d-10)*.007)),gain=(1-fog)/255;
        const rr=r*gain,gg=g*gain,bb=blue*gain,fr=haze[0]*fog,fg=haze[1]*fog,fb=haze[2]*fog;
        const stepU=ux*d,stepV=vx*d;
        const samples=tex.close||tex;
        let s=(rowU+ux*dx)*d,t=(rowV+vx*dx)*d;
        for(let i=y*w+lo,end=y*w+hi;i<end;i++,s+=stepU,t+=stepV) {
          if(q<=depth[i])continue;
          const u=s-Math.floor(s),v=t-Math.floor(t);
          const rgb=samples.rgba[(u*samples.w|0)+(v*samples.h|0)*samples.w];
          const k=i*4;
          pix[k]=(rgb&255)*rr+fr;pix[k+1]=((rgb>>>8)&255)*gg+fg;pix[k+2]=((rgb>>>16)&255)*bb+fb;
          depth[i]=q;
        }
        continue;
      }
      for(let i=y*w+lo,end=y*w+hi;i<end;i++,dx++,q+=qx) {
        if(q<=depth[i])continue;
        let red=r+rx*dx,green=g+gx*dx,bl=blue+zx*dx,alpha=this.opacity*(opacity+ax*dx);
        const d=1/q;
        if(tex) {
          const s=(rowU+ux*dx)*d,t=(rowV+vx*dx)*d;
          const tx=this.wrapS?s-Math.floor(s):clamp(s),ty=this.wrapT?t-Math.floor(t):clamp(t);
          if(this.smooth) {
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
        }
        if(d>10) {
          const fog=Math.min(.91,(d-10)*.007);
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
