import * as T from './vendor/three.js';
import {SoftwareRenderer} from './software-renderer.js?v=0.3.1';

// Try hardware rendering without samples before giving up on WebGL altogether.
// Some mobile GPUs refuse an antialiased drawing buffer at Retina resolution.
function initialize(canvas){
  let context=null;
  for(const attributes of [
    {antialias:true,powerPreference:'high-performance'},
    {antialias:true}, {antialias:false}
  ]){
    try{
      // RGBA is required when copying into the four-channel FXAA texture.
      context=canvas.getContext('webgl2',{alpha:true,depth:true,stencil:false,...attributes});
    }catch{}
    if(context)break;
  }
  if(context){
    try{
      const renderer=new T.WebGLRenderer({canvas,context,alpha:context.getContextAttributes().alpha});
      renderer.shadowMap.type=T.PCFSoftShadowMap;
      renderer.outputColorSpace=T.SRGBColorSpace;
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.06;
      return renderer;
    }catch{
      // A canvas with a WebGL context cannot also acquire a 2D context.
      const clean=canvas.cloneNode(false);canvas.replaceWith(clean);canvas=clean;
    }
  }
  return new SoftwareRenderer(canvas);
}

// An edge-directed filter for devices without hardware multisampling. The
// framebuffer is already in display space, so don't tone map the result twice.
function edgeFilter(renderer){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const uniforms={frame:{value:null},pixel:{value:new T.Vector2()}};
  const pass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 coord;
      uniform sampler2D frame;
      uniform vec2 pixel;
      vec3 at(vec2 d){return texture2D(frame,coord+d*pixel).rgb;}
      float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
      void main(){
        vec3 base=at(vec2(0.));
        float m=luma(base);
        float a=luma(at(vec2(-1.,1.))), b=luma(at(vec2(1.,1.)));
        float c=luma(at(vec2(-1.,-1.))), d=luma(at(vec2(1.,-1.)));
        float low=min(m,min(min(a,b),min(c,d))), high=max(m,max(max(a,b),max(c,d)));
        if(high-low<max(.04,high*.12)){
          gl_FragColor=vec4(base,1.);return;
        }
        vec2 axis=vec2(c+d-a-b,a+c-b-d);
        float norm=min(abs(axis.x),abs(axis.y))+max(.008,(a+b+c+d)*.033);
        axis=clamp(axis/norm,vec2(-6.),vec2(6.));
        vec3 nearPair=(at(axis/6.)+at(-axis/6.))*.5;
        vec3 smoothPair=nearPair*.5+(at(axis*.5)+at(axis*-.5))*.25;
        float y=luma(smoothPair);
        vec3 result=(y<low||y>high)?nearPair:smoothPair;
        gl_FragColor=vec4(mix(base,result,.85),1.);
      }
    `
  }));
  pass.frustumCulled=false;scene.add(pass);
  return {
    resize(w,h){
      const texture=uniforms.frame.value;
      if(texture&&texture.image.width===w&&texture.image.height===h)return;
      texture?.dispose();uniforms.frame.value=null;
      if(!w||!h)return;
      const frame=new T.FramebufferTexture(w,h);
      frame.minFilter=frame.magFilter=T.LinearFilter;
      uniforms.frame.value=frame;uniforms.pixel.value.set(1/w,1/h);
    },
    render(){
      if(!uniforms.frame.value)return;
      renderer.copyFramebufferToTexture(uniforms.frame.value);
      renderer.render(scene,camera);
    }
  };
}

export function createGraphics(canvas){
  const renderer=initialize(canvas);
  const gl=renderer.software?null:renderer.getContext();
  const maxSide=gl?Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE)):0;
  let samples=gl?gl.getParameter(gl.SAMPLES):0;
  let filter=null,lastSize='',method='';
  function resize(quality,width,height){
    const w=Math.max(1,width),h=Math.max(1,height);
    const dpr=window.devicePixelRatio||1;
    const key=[quality,w,h,dpr].join('/');
    if(lastSize===key)return;
    lastSize=key;
    if(!gl){
      renderer.setQuality(quality);
      renderer.setPixelRatio(quality==='high'?Math.max(1.4,dpr):quality==='balanced'?Math.min(1.4,dpr):1);
      renderer.setSize(w,h,false);
      method='Canvas';
      return;
    }
    const ratio=quality==='high'?Math.min(3,Math.max(samples>1?1.35:1.55,dpr)):
      quality==='balanced'?Math.max(1,Math.min(dpr,1.7)):Math.min(dpr,1.25);
    const pixels=quality==='high'?6300000:quality==='balanced'?2700000:1300000;
    const scale=Math.min(ratio,Math.sqrt(pixels/(w*h)),maxSide/w,maxSide/h);
    renderer.setDrawingBufferSize(w,h,scale);
    samples=gl.getParameter(gl.SAMPLES);
    if(samples<2&&quality!=='light'&&gl.getContextAttributes()?.alpha){
      filter??=edgeFilter(renderer);
      filter.resize(gl.drawingBufferWidth,gl.drawingBufferHeight);
      method='WebGL 2 · FXAA';
    }else{
      filter?.resize(0,0);
      method=samples>1?'WebGL 2 · MSAA ×'+samples:'WebGL 2';
    }
  }
  function render(scene,camera){
    renderer.render(scene,camera);filter?.render();
  }
  function describe(){
    const w=gl?gl.drawingBufferWidth:renderer.domElement.width;
    const h=gl?gl.drawingBufferHeight:renderer.domElement.height;
    return w+' × '+h+' · '+method;
  }
  return {renderer,resize,render,describe};
}
