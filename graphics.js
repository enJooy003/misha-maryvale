import {makeLens} from './lens.js?v=0.6.0';
import * as T from './vendor/three.js';
import {SoftwareRenderer} from './software-renderer.js?v=0.6.0';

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
    if(quality!=='light'&&gl.getContextAttributes()?.alpha){
      filter??=makeLens(renderer);
      filter.resize(gl.drawingBufferWidth,gl.drawingBufferHeight,samples<2);
      method=samples>1?'WebGL 2 · MSAA ×'+samples:'WebGL 2 · FXAA';
    }else{
      filter?.resize(0,0);
      method=samples>1?'WebGL 2 · MSAA ×'+samples:'WebGL 2';
    }
  }
  function render(scene,camera){
    if(filter)filter.render(scene,camera);else renderer.render(scene,camera);
  }
  function describe(){
    const w=gl?gl.drawingBufferWidth:renderer.domElement.width;
    const h=gl?gl.drawingBufferHeight:renderer.domElement.height;
    return w+' × '+h+' · '+method;
  }
  return {renderer,resize,render,describe};
}
