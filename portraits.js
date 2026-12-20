import * as T from './vendor/three.js';
import {contact,skyline} from './cinema.js?v=0.6.0';
import {addLookout} from './lookout.js?v=0.6.0';
import {addAlley} from './alley.js?v=0.6.0';
import {dog} from './character.js?v=0.6.0';

// Build only the sets the player visits, sharing one rig. Neither camera nor
// actor can move the simulation or change its wardrobe during a photo.
export function createPortraits(software){
  const actor=dog(),camera=new T.PerspectiveCamera(38,1,.02,250);
  const sets=[],clamp=T.MathUtils.clamp;
  let active,angle=0,tilt=0,elapsed=0;

  function build(hill){
    const scene=new T.Scene();
    scene.background=new T.Color(hill?'#cb8682':'#14131e');
    const sun=new T.DirectionalLight(hill?'#ffc181':'#ffb979',hill?6.6:6.25);
    sun.position.set(...(hill?[-4,2.4,-5]:[4,3,-2]));
    sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.05,far:16});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias=-.00015;sun.shadow.normalBias=.0025;
    const fill=new T.DirectionalLight(hill?'#ffd3b4':'#fff4df',hill?.84:1.81);
    fill.position.set(1.65,1.3,2.8);
    scene.add(sun,new T.HemisphereLight('#cfdeff','#ad8075',hill?.91:1.23),fill);
    scene.userData={studio:true,portrait:true,timeOfDay:hill?1:0,sunVector:sun.position,overlook:hill};
    if(hill){
      skyline(scene,software,true);
      addLookout(scene,software);
    }else addAlley(scene,software);
    scene.environmentIntensity=hill?.48:.31;
    return {scene,shadow:contact(scene,()=>0),hill};
  }

  return {
    camera,
    get scene(){return active.scene},
    select(index,environment){
      active=sets[index]??(sets[index]=build(index===2));
      if(!active.hill)active.scene.environment=environment;
      actor.rotation.y=active.hill?-.07:Math.PI+.523;
      actor.userData.animate(false,0,0,{sit:1});
      actor.userData.setBare(!active.hill);
      actor.userData.setStyle(active.hill);
      active.scene.add(actor);
      elapsed=angle=tilt=0;
    },
    drag(dx,dy){
      angle=clamp(angle-dx*.0032,-.43,.43);
      tilt=clamp(tilt+dy*.0022,-.19,.25);
    },
    frame(aspect,dt){
      const {hill,shadow}=active;
      const narrow=clamp((1.22-aspect)/.65,0,1);
      const yaw=angle+(hill?-.26:0),radius=(hill?2.16:2.1)+narrow*.28;
      camera.aspect=aspect;
      camera.fov=(hill?39:35.8)+narrow*5;
      camera.updateProjectionMatrix();
      camera.position.set(radius*Math.sin(yaw),(hill?.67:.47)+tilt,radius*Math.cos(yaw));
      camera.lookAt((hill?-.35:-.11)*(1-narrow*.54)*Math.cos(yaw),hill?.479:.451,0);
      camera.userData.subjectDistance=radius;
      elapsed+=dt;
      // The software renderer keeps a still portrait until the camera moves.
      actor.userData.animate(false,4.87+(software?0:elapsed),0,{sit:1});
      actor.updateMatrixWorld(true);
      shadow(actor,0,0);
    }
  };
}
