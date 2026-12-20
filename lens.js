import * as T from './vendor/three.js';

// Keep the original multisampled frame. After opaque lighting the otherwise
// unused alpha channel holds the circle of confusion (inverse eye distance).
// The screen pass consumes it before the canvas is ever presented.
export function makeLens(renderer){
  const focus={value:0},owned=new Set();
  const receding=[];
  let world=null,enabled=false;
  function enable(scene,on){
    if(world===scene&&on===enabled)return;
    world=scene;enabled=on;
    for(const mat of receding)mat.blendDstAlpha=on?T.OneMinusSrcAlphaFactor:T.OneFactor;
    if(!on){focus.value=0;return;}
    scene.traverse(o=>{
      if(!o.isMesh)return;
      const mat=o.material;
      if(!mat||owned.has(mat)||mat.isShaderMaterial||mat.alphaToCoverage)return;
      owned.add(mat);
      if(mat.transparent){
        if(mat.blending===T.NormalBlending||mat.blending===T.AdditiveBlending){
          // Preserve underlying depth on decals. The translucent coat must
          // instead bring the focal plane out to the wisps along its edge.
          const additive=mat.blending===T.AdditiveBlending;
          mat.blending=T.CustomBlending;
          mat.blendSrc=T.SrcAlphaFactor;
          mat.blendDst=additive?T.OneFactor:T.OneMinusSrcAlphaFactor;
          mat.blendSrcAlpha=T.ZeroFactor;
          if(o.userData.softwareFur!==undefined)receding.push(mat);
          mat.blendDstAlpha=o.userData.softwareFur!==undefined?T.OneMinusSrcAlphaFactor:T.OneFactor;
        }
        return;
      }
      const previous=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey();
      mat.customProgramCacheKey=()=>cacheKey+'-optical-depth';
      mat.onBeforeCompile=function(shader,r){
        previous.call(this,shader,r);
        shader.uniforms.focusDistance=focus;
        shader.fragmentShader='uniform float focusDistance;\n'+shader.fragmentShader.replace(
          '#include <dithering_fragment>',`#include <dithering_fragment>
            if(focusDistance>0.) {
              float f=1.-gl_FragCoord.w*focusDistance;
              gl_FragColor.a=smoothstep(.15,.96,f);
            }
          `);
      };
      mat.needsUpdate=true;
    });
  }
  const screen=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const uniforms={frame:{value:null},pixel:{value:new T.Vector2()},radius:{value:1},
    fx:{value:0},hour:{value:0},portrait:{value:0},sun:{value:new T.Vector3()}};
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
      uniform float radius,fx,hour,portrait;
      uniform vec3 sun;
      vec3 at(vec2 d){return texture2D(frame,coord+d*pixel).rgb;}
      float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
      vec3 antialias(vec3 base){
        float m=luma(base);
        float a=luma(at(vec2(-1.,1.))), b=luma(at(vec2(1.,1.)));
        float c=luma(at(vec2(-1.,-1.))), d=luma(at(vec2(1.,-1.)));
        float low=min(m,min(min(a,b),min(c,d))), high=max(m,max(max(a,b),max(c,d)));
        if(high-low<max(.04,high*.12))return base;
        vec2 axis=vec2(c+d-a-b,a+c-b-d);
        float norm=min(abs(axis.x),abs(axis.y))+max(.008,(a+b+c+d)*.033);
        axis=clamp(axis/norm,vec2(-6.),vec2(6.));
        vec3 nearPair=(at(axis/6.)+at(-axis/6.))*.5;
        vec3 smoothPair=nearPair*.5+(at(axis*.5)+at(axis*-.5))*.25;
        float y=luma(smoothPair);
        return mix(base,(y<low||y>high)?nearPair:smoothPair,.85);
      }
      void gather(inout vec4 acc,vec2 offset,float aperture,float blur){
        vec4 tap=texture2D(frame,coord+offset*aperture*pixel);
        // Reject nearer silhouettes; bright pinpoints keep their light energy.
        float w=smoothstep(-.23,-.025,tap.a-blur);
        w*=1.+3.*smoothstep(.59,.98,luma(tap.rgb));
        acc+=vec4(tap.rgb*w,w);
      }
      vec3 defocus(vec4 center){
        float ap=radius*center.a;
        if(ap<.49)return fx>.5?antialias(center.rgb):center.rgb;
        vec4 sum=vec4(center.rgb,1.);
        if(portrait>.5 && ap>2.){
          // A golden-angle sampling pattern avoids repeated silhouettes.
          vec2 offset=vec2(1.,0.);
          for(int i=0;i<24;i++){
            offset=mat2(-.73737,.67549,-.67549,-.73737)*offset;
            gather(sum,offset*sqrt((float(i)+1.)/24.),ap,center.a);
          }
          return sum.rgb/sum.a;
        }
        gather(sum,vec2(.41,.125),ap,center.a);
        gather(sum,vec2(-.125,.41),ap,center.a);
        gather(sum,vec2(-.41,-.125),ap,center.a);
        gather(sum,vec2(.125,-.41),ap,center.a);
        gather(sum,vec2(.86,.0),ap,center.a);
        gather(sum,vec2(-.86,.0),ap,center.a);
        gather(sum,vec2(.0,.86),ap,center.a);
        gather(sum,vec2(.0,-.86),ap,center.a);
        if(portrait>.5||ap>1.75){
          gather(sum,vec2(.62,.62),ap,center.a);
          gather(sum,vec2(.62,-.62),ap,center.a);
          gather(sum,vec2(-.62,.62),ap,center.a);
          gather(sum,vec2(-.62,-.62),ap,center.a);
        }
        return mix(center.rgb,sum.rgb/sum.a,smoothstep(.45,1.2,ap));
      }
      void main(){
        vec4 raw=texture2D(frame,coord);
        vec3 rgb=defocus(raw);
        float brightness=luma(rgb);
        float evening=step(.5,hour),night=step(1.5,hour);
        // A gentle contrast curve, cooler shadows and warm highlight roll-off.
        rgb+=(.29+.035*portrait)*rgb*(1.-rgb)*(2.*rgb-1.);
        rgb=mix(vec3(luma(rgb)),rgb,.956-.054*evening);
        rgb+=vec3(.017,.017,.031)*(1.-smoothstep(.045,.44,brightness));
        rgb+=vec3(.032,.016,-.009)*smoothstep(.40,.98,brightness);
        vec2 diff=(coord-sun.xy)*vec2(pixel.y/pixel.x,1.);
        float d2=dot(diff,diff);
        float haze=(.034+.093*evening)*(1.-night)*sun.z;
        rgb+=haze*vec3(1.,.605,.31)*(.19/(.19+d2)+.028/(.028+d2));
        if(brightness>.55)rgb+=vec3(.043,.029,.012)*smoothstep(.56,.93,brightness);
        // Very fine, stationary luminance grain breaks up 8-bit sky banding.
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        rgb+=grain*(.018+.013*brightness)*(1.-.52*raw.a);
        gl_FragColor=vec4(clamp(rgb,0.,1.),1.);
      }
    `
  }));
  pass.frustumCulled=false;screen.add(pass);
  const v=new T.Vector3();
  return {
    resize(w,h,fxaa){
      uniforms.fx.value=fxaa?1:0;
      const texture=uniforms.frame.value;
      if(texture&&texture.image.width===w&&texture.image.height===h)return;
      texture?.dispose();uniforms.frame.value=null;
      if(!w||!h)return;
      const frame=new T.FramebufferTexture(w,h);
      frame.minFilter=frame.magFilter=T.LinearFilter;
      uniforms.frame.value=frame;uniforms.pixel.value.set(1/w,1/h);
    },
    render(scene,eye){
      const texture=uniforms.frame.value;
      enable(scene,!!texture);
      if(!texture){renderer.render(scene,eye);return;}
      const portrait=!!scene.userData.portrait;
      focus.value=eye.userData.subjectDistance||3.7;
      uniforms.radius.value=Math.min(16,texture.image.height*(portrait?(scene.userData.studio?.0048:.0072):.00165));
      uniforms.portrait.value=portrait?1:0;
      uniforms.hour.value=scene.userData.timeOfDay||0;
      const direction=scene.userData.sunVector;
      if(direction){
        v.copy(direction).transformDirection(eye.matrixWorldInverse);
        const intensity=T.MathUtils.smoothstep(-v.z,.12,.67);
        v.applyMatrix4(eye.projectionMatrix);
        uniforms.sun.value.set(.5+.5*v.x,.5+.5*v.y,intensity);
      }
      renderer.render(scene,eye);
      renderer.copyFramebufferToTexture(texture);
      renderer.render(screen,camera);
    }
  };
}
