import {cat} from './belka.js?v=0.7.0';
import * as T from './vendor/three.js';
import {contact,skyline} from './cinema.js?v=0.7.0';
import {addLookout} from './lookout.js?v=0.7.0';
import {addAlley} from './alley.js?v=0.7.0';
import {dog} from './character.js?v=0.7.0';

// Build only the sets the player visits, reusing both rigs. Neither camera nor
// actor can move the simulation or change its wardrobe during a photo.
export function createPortraits(software){
  const actor=dog(),camera=new T.PerspectiveCamera(38,1,.02,250);
  const sets=[],clamp=T.MathUtils.clamp;
  let active,kitty,view,angle=0,tilt=0,elapsed=0;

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
    function anchor(){
      const group=new T.Group();
      scene.add(group);
      return {group,shade:contact(group,()=>0)};
    }
    return {scene,main:anchor(),other:hill?null:anchor(),hill,sun,fill};
  }

  return {
    camera,
    get scene(){return active.scene},
    select(index,environment){
      const key=index===2?2:1,duo=index===4;
      view=index;
      active=sets[key]??(sets[key]=build(key===2));
      const {hill,main,other,scene,sun,fill}=active;
      if(!hill){
        scene.environment=environment;
        const daylight=index>=3;
        // Register both materials on entry so the depth pass can keep either subject in focus.
        if(!kitty)kitty=cat();
        scene.add(kitty);
        kitty.visible=daylight;
        sun.color.set(daylight?'#ffe9cf':'#ffb979');
        sun.intensity=daylight?3.5:6.25;
        fill.color.set(daylight?'#fff9ef':'#fff4df');
        fill.position.set(daylight?-1.7:1.65,1.3,2.8);
        fill.intensity=duo?2.12:daylight?1.59:1.81;
        other.group.visible=daylight;
        if(daylight){
          kitty.position.set(duo?.282:0,0,duo?.047:0);
          kitty.rotation.y=Math.PI-(duo?.078:0);
          kitty.userData.animate(false,0,0,{sit:1});
        }
      }
      scene.add(actor);
      main.group.visible=actor.visible=index!==3;
      if(index!==3){
        actor.rotation.y=hill?-.07:Math.PI+(duo?.39:.523);
        actor.position.set(duo?-.342:0,0,duo?-.037:0);
        actor.userData.animate(false,0,0,{sit:duo?0:1});
        actor.userData.setBare(!(hill||duo));
        actor.userData.setStyle(hill);
      }
      elapsed=angle=tilt=0;
    },
    drag(dx,dy){
      angle=clamp(angle-dx*.0032,-.43,.43);
      tilt=clamp(tilt+dy*.0022,-.19,.25);
    },
    frame(aspect,dt){
      const {hill,main,other}=active,duo=view===4,solo=view===3;
      const narrow=clamp((1.22-aspect)/.65,0,1);
      const yaw=angle+(hill?-.26:0);
      const short=clamp((565-window.innerHeight)/245,0,1);
      const radius=solo?Math.max(1.34,.27+.925/aspect)+.15*short:
        duo?Math.max(2.18,.27+1.91/aspect)+.33*short:(hill?2.16:2.1)+narrow*.28;
      camera.aspect=aspect;
      camera.fov=view>=3?36:(hill?39:35.8)+narrow*5;
      camera.updateProjectionMatrix();
      const y=solo?.644:duo?.424:hill?.479:.451;
      camera.position.set(radius*Math.sin(yaw),(solo?.697:duo?.574:hill?.67:.47)+tilt,radius*Math.cos(yaw));
      camera.lookAt(view>=3?0:(hill?-.35:-.11)*(1-narrow*.54)*Math.cos(yaw),y-.047*short,0);
      camera.userData.subjectDistance=radius-(solo?.31:duo?.35:0);
      elapsed+=dt;
      // The software renderer keeps a still portrait until the camera moves.
      const t=4.87+(software?0:elapsed);
      if(!solo){
        actor.userData.animate(false,t,0,{sit:duo?0:1});
        actor.updateMatrixWorld(true);
        main.shade(actor,0,0);
      }
      if(duo||solo){
        kitty.userData.animate(false,t,0,{sit:1});
        kitty.updateMatrixWorld(true);
        other.shade(kitty,0,0);
      }
    }
  };
}
