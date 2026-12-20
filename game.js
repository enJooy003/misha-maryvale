import {createPortraits} from './portraits.js?v=0.6.0';
import {T,makeWorld,dog,foods,bones,racePoints} from './world.js?v=0.6.0';
import {lightCity,followCamera,showDirection} from './cinema.js?v=0.6.0';
import {drawRadar} from './radar.js?v=0.6.0';
import {createGraphics} from './graphics.js?v=0.6.0';
import {fresh,restore,collect,interact,checkpoint,tickRace} from './core.js?v=0.6.0';
import {createSimulation,createSpace,queueJump} from './physics.js?v=0.6.0';
import {createCompanion} from './companion.js?v=0.6.0';
import {createTraffic} from './traffic.js?v=0.6.0';
import {createDynamics} from './dynamics.js?v=0.6.0';
const $=id=>document.getElementById(id),KEY='misha-maryvale-v1';let state=fresh(),storageOK=true;try{state=restore(localStorage.getItem(KEY))}catch{storageOK=false}
const graphics=createGraphics($('world')),{renderer}=graphics;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,innerWidth/innerHeight,.04,280),world=makeWorld(scene,{software:!!renderer.software}),misha=dog();
scene.add(misha);
const space=createSpace(world.boxes),traffic=createTraffic(world);
const dynamics=createDynamics(scene,world,!!renderer.software,space);
const sim=createSimulation(world,traffic,createCompanion(space),space,dynamics);
world.carBodies=sim.cars;
const control={x:0,z:0,run:false,amount:0,yaw:0};
function pose(mesh,a){
  mesh.position.set(a.x,a.y,a.z);
  mesh.rotation.y=a.yaw;
  mesh.userData.animate(a.speed>.05,sim.time,a.speed/3.18,a);
}
function resetBodies(){
  sim.reset(state);
  pose(misha,sim.hero);pose(world.buddy,sim.buddy);
  world.buddyLabel.position.set(sim.buddy.x,sim.buddy.y+1.6,sim.buddy.z);
}
resetBodies();
scene.userData.portrait=false;
const lighting=lightCity(scene,world,renderer,misha),follow=followCamera(camera,world,misha);
let portrait=false,savedAngle=0,savedTilt=0,playing=false,paused=false,elapsed=0,last=performance.now(),yaw=0,camTilt=-.148,jumpY=0,barkTime=0,sound=false,audio=null,moveX=0,moveY=0,sprinting=false,saveTimer=0,hudTimer=0,toastTimer=0,context='',modalKind='',quality='high';const keys=new Set(),joystick={id:null,cx:0,cy:0},look={id:null,x:0,y:0};
const mission=[
  ['Начало','Собери еду у закусочной.'],
  ['Первые друзья','Познакомься с Луной у парка.'],
  ['Уличная гонка','Найди старт у закусочной.'],
  ['Первый дом','Обустрой убежище за 100 монет.'],
  ['Своя стая','Найди золотые косточки в городе.']
];
const preferences=KEY+'-style';
let day=0,wear=false;
try{
  const prefs=JSON.parse(localStorage.getItem(preferences));
  if([0,1,2].includes(prefs?.day))day=prefs.day;
  wear=prefs?.wear===true;
  if(['high','balanced','light'].includes(prefs?.definition))quality=prefs.definition;
}catch{}
function rememberStyle(){
  try{localStorage.setItem(preferences,JSON.stringify({day,wear,definition:quality}))}catch{}
}
function applyStyle(){
  renderer.shadowMap.enabled=quality!=='light';lighting.change(day,renderer.shadowMap.enabled);
  misha.userData.setStyle(wear);
  $('outfit').setAttribute('aria-pressed',String(wear));
  for(let i=0;i<3;i++)$('time'+i).setAttribute('aria-pressed',String(day===i));
}
for(let i=0;i<3;i++)$('time'+i).onclick=()=>{day=i;applyStyle();rememberStyle()};
$('outfit').onclick=()=>{wear=!wear;applyStyle();rememberStyle()};
applyStyle();
let backdrop=0,views;
function selectSet(id){
  backdrop=id;
  if(id){
    if(!views)views=createPortraits(!!renderer.software);
    views.select(id,scene.environment);
  }
  $('studio').hidden=!!id||!portrait;
  for(let i=0;i<3;i++)$('view'+i).setAttribute('aria-pressed',String(i===id));
}
for(let i=0;i<3;i++)$('view'+i).onclick=()=>selectSet(i);

function togglePhoto(){
  if(!playing||paused)return;
  resetInput();portrait=!portrait;scene.userData.portrait=portrait;
  $('hud').hidden=portrait;$('exit-photo').hidden=!portrait;$('settings-view').hidden=!portrait;selectSet(0);
  if(portrait){
    savedAngle=yaw;savedTilt=camTilt;
    yaw=misha.rotation.y+Math.PI-.506;camTilt=.015;
  }else{yaw=savedAngle;camTilt=savedTilt;sync()}
  updateLens();follow(0,yaw,camTilt,jumpY,false,true,portrait);
}
$('photo').onclick=$('exit-photo').onclick=togglePhoto;
function save(){state.x=misha.position.x;state.z=misha.position.z;try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true}catch{if(storageOK)toast('Не удалось сохранить прогресс. Игра продолжится в этой вкладке.');storageOK=false}}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');toastTimer=3}
function beep(freq=440,duration=.13){if(!sound||!audio)return;try{const o=audio.createOscillator(),g=audio.createGain();o.connect(g);g.connect(audio.destination);o.type='triangle';o.frequency.setValueAtTime(freq,audio.currentTime);o.frequency.exponentialRampToValueAtTime(freq*.65,audio.currentTime+duration);g.gain.setValueAtTime(.06,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.start();o.stop(audio.currentTime+duration)}catch{}}
function target(){if(state.stage===0)return foods.find(f=>!state.collected.includes(f.id));if(state.stage===1)return sim.buddy;if(state.stage===2)return state.race?racePoints[state.race.next]:{x:30,z:38};if(state.stage===3)return{x:-39,z:38};return bones.find(f=>!state.collected.includes(f.id))||{x:-39,z:38}}
function resetInput(){keys.clear();moveX=moveY=0;sprinting=false;joystick.id=null;look.id=null;$('stick').style.transform='';$('run').classList.remove('held')}
function openModal(kind){if(!playing)return;paused=true;resetInput();modalKind=kind;$('modal-actions').replaceChildren();$('modal-eyebrow').textContent='CHIHUAHUA GANG / MARYVALE';if(kind==='map'){$('modal-title').textContent='Твой район';$('modal-content').innerHTML='<canvas id="bigmap" width="1200" height="1020" aria-label="Карта района и текущая цель"></canvas><div class="map-legend"><span>▲ Миша</span><span><b>◆</b> Твоя цель</span><span><span style="color:#59e4dc">●</span> Луна</span><span><span style="color:#fb9774">◆</span> Убежище</span></div>';drawMap($('bigmap'),true);addModalButton('Вернуться в город',closeModal)}else if(kind==='reset'){$('modal-title').textContent='Начать заново?';$('modal-content').innerHTML='<p>Миссии, найденные косточки и дом в этом браузере будут сброшены.</p>';addModalButton('Сохранить мою игру',closeModal);addModalButton('Начать с начала',()=>{state=fresh();resetBodies();yaw=0;camTilt=-.148;jumpY=barkTime=elapsed=0;context='';follow(0,yaw,camTilt,0,false,true);closeModal();save();sync();toast('Новая история. Найди еду у закусочной.');})}else{
    $('modal-title').textContent='Пауза';
    $('modal-eyebrow').textContent='MARYVALE / 0.6.0';
    $('modal-content').innerHTML=`
      <div class="quality-caption">Графика</div>
      <div id="quality-picker" role="group" aria-label="Качество графики">
        <button id="quality-high">Максимум</button>
        <button id="quality-balanced">Баланс</button>
        <button id="quality-light">Лёгкая</button>
      </div>
      <div id="resolution" aria-live="polite"></div>
      <details class="instructions"><summary>Как играть</summary>
        <div class="help-grid">
          <div><b>Движение</b>Слева джойстик. На клавиатуре — WASD или стрелки.</div>
          <div><b>Камера</b>Веди пальцем по экрану справа. В фоторежиме можно менять свет и образ.</div>
          <div><b>Бег и прыжок</b>Удерживай «Бег» или Shift. Для прыжка нажми «Прыжок» или пробел.</div>
          <div><b>Действия</b>Иди к золотой метке. Нажми «Гав!» или E. У цели появится кнопка действия. Чтобы погонять мяч, подбеги к нему.</div>
        </div>
      </details>
      <p>Золотые косточки · <b>${state.bones} / 12</b><br>${storageOK?'Прогресс сохраняется автоматически.':'Сохранение недоступно. Не закрывай вкладку.'}</p>`;
    for(const mode of ['high','balanced','light']){
      const button=$('quality-'+mode);
      button.setAttribute('aria-pressed',String(mode===quality));
      button.onclick=()=>{
        if(quality===mode)return;
        $('quality-'+quality).setAttribute('aria-pressed','false');
        quality=mode;button.setAttribute('aria-pressed','true');
        applyStyle();resize();rememberStyle();graphics.render(scene,camera);
      };
    }
    $('resolution').textContent=graphics.describe();
    addModalButton('Продолжить',closeModal);
    addModalButton('Начать заново',()=>openModal('reset'));
  }
  if(!$('dialog').open)$('dialog').showModal()
}
function addModalButton(text,fn){const b=document.createElement('button');b.textContent=text;b.addEventListener('click',fn);$('modal-actions').append(b)}
function closeModal(){$('dialog').close();paused=false;modalKind='';resetInput();last=performance.now()}
$('close-modal').onclick=closeModal;$('dialog').addEventListener('cancel',e=>{e.preventDefault();closeModal()});$('pause').onclick=()=>openModal('pause');$('map-button').onclick=()=>openModal('map');
$('sound').onclick=()=>{sound=!sound;if(sound){audio??=new(window.AudioContext||window.webkitAudioContext)();audio.resume();beep(520)}$('sound').classList.toggle('audible',sound);$('sound').setAttribute('aria-label',sound?'Выключить звук':'Включить звук')};
function bark(){if(!playing||paused||barkTime>0)return;if(context){doInteract();return}barkTime=.7;sim.hero.bark=1;world.barkRing.position.set(misha.position.x,misha.position.y+.18,misha.position.z);beep(180,.2)}
function jump(){if(playing&&!paused&&!portrait)queueJump(sim.hero)}
$('bark').onclick=bark;$('jump').onpointerdown=e=>{e.preventDefault();jump()};
function doInteract(){if(!context||paused)return;const type=context;if(interact(state,type)){beep(650,.24);if(type==='friend'){toast('Луна говорит «Ты быстрый, Миша? Выиграй гонку — хватит на свой дом!»')}if(type==='race'){toast('Гонка началась! Проходи бирюзовые ворота. Удерживай «Бег».')}if(type==='home'){toast('Твой первый дом! Луна теперь в твоей стае. Глава пройдена.')}save();sync()}}
$('interact').onclick=doInteract;
$('start').onclick=()=>{
  if(playing)return;
  $('start').disabled=true;
  $('start-copy').textContent='Открываем город…';
  // Let the pressed state paint before the first WebGL shader compile.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
  playing=true;$('hud').hidden=false;
  yaw=0;sync();last=performance.now();
  follow(0,yaw,camTilt,0,false,true);update(0);drawMap($('minimap'));
  graphics.render(scene,camera);$('intro').hidden=true;
  last=performance.now();if(!storageOK)toast('Сохранение недоступно. Прогресс останется только в этой вкладке.');
  save();$('start').disabled=false;
  }));
};
$('joystick').addEventListener('pointerdown',e=>{if(paused||joystick.id!==null)return;e.preventDefault();const r=$('joystick').getBoundingClientRect();joystick.id=e.pointerId;joystick.radius=r.width*.335;joystick.cx=r.left+r.width/2;joystick.cy=r.top+r.height/2;$('joystick').setPointerCapture(e.pointerId);stickMove(e)});
function stickMove(e){if(e.pointerId!==joystick.id)return;const dx=e.clientX-joystick.cx,dy=e.clientY-joystick.cy,length=Math.hypot(dx,dy),limit=joystick.radius,k=length>limit?limit/length:1;moveX=dx*k/limit;moveY=dy*k/limit;$('stick').style.transform=`translate(${dx*k}px,${dy*k}px)`}
$('joystick').addEventListener('pointermove',stickMove);for(const event of ['pointerup','pointercancel','lostpointercapture'])$('joystick').addEventListener(event,e=>{if(e.pointerId===joystick.id){joystick.id=null;moveX=moveY=0;$('stick').style.transform=''}});
$('run').onpointerdown=e=>{e.preventDefault();if(paused)return;sprinting=true;$('run').classList.add('held');$('run').setPointerCapture(e.pointerId)};for(const event of ['pointerup','pointercancel','lostpointercapture'])$('run').addEventListener(event,()=>{sprinting=false;$('run').classList.remove('held')});
$('world').onpointerdown=e=>{if(!playing||paused||look.id!==null)return;look.id=e.pointerId;look.x=e.clientX;look.y=e.clientY;$('world').setPointerCapture(e.pointerId)};$('world').onpointermove=e=>{if(e.pointerId!==look.id)return;if(backdrop){views.drag(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;return}yaw-=(e.clientX-look.x)*.006;camTilt=T.MathUtils.clamp(camTilt+(e.clientY-look.y)*.004,portrait?-.12:-.16,1.04);look.x=e.clientX;look.y=e.clientY};for(const event of ['pointerup','pointercancel','lostpointercapture'])$('world').addEventListener(event,e=>{if(e.pointerId===look.id)look.id=null});
window.addEventListener('keydown',e=>{if(!playing)return;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)&&!paused)e.preventDefault();
if(e.code==='KeyP'&&!e.repeat){togglePhoto();return}
if(portrait){if(e.code==='Escape'&&!e.repeat)togglePhoto();return}
if(e.code==='Escape'){e.preventDefault();if(e.repeat)return;if($('dialog').open)closeModal();else openModal('pause');return}if(e.code==='KeyM'&&!e.repeat){if($('dialog').open)closeModal();else openModal('map');return}if(paused)return;keys.add(e.code);if(e.code==='Space'&&!e.repeat)jump();if(e.code==='KeyE'&&!e.repeat)bark()});window.addEventListener('keyup',e=>keys.delete(e.code));
// Mobile browser focus changes must never open a modal. Hidden pages pause silently.
window.addEventListener('blur',()=>{resetInput();if(playing)save()});document.addEventListener('visibilitychange',()=>{resetInput();last=performance.now();if(document.hidden&&playing)save()});window.addEventListener('pagehide',()=>{if(playing)save()});
function sync(){const t=target();for(const p of world.pickups)p.mesh.visible=!state.collected.includes(p.id);$('coins').textContent=state.coins;$('pack').textContent=state.friend?2:1;$('quest-title').textContent=mission[state.stage][0];
$('quest-text').textContent=state.race?'Проходи бирюзовые ворота.':mission[state.stage][1];
$('chapter').textContent=String(state.stage+1)+'.';
$('quest-progress').textContent=state.stage===0?`${state.food} / 3 миски`:state.stage===2&&state.race?`${state.race.next} / 6 ворот`:state.stage===3?'К убежищу':state.stage===4?`${state.bones} / 12 косточек`:'Следуй за меткой';$('progress').style.width=`${state.stage===0?state.food/3*100:state.stage===2&&state.race?state.race.next/6*100:state.stage===4?state.bones/12*100:0}%`;world.marker.visible=!!t&&!state.race;
if(t)world.marker.position.set(t.x,world.groundHeight(t.x,t.z)+.075,t.z);world.raceGate.visible=!!state.race;if(state.race){world.raceGate.position.set(t.x,0,t.z);const prev=state.race.next===0?{x:30,z:38}:racePoints[state.race.next-1];world.raceGate.rotation.y=Math.atan2(t.x-prev.x,t.z-prev.z)}world.buddyLabel.visible=!state.friend;world.home.children[0].material.color.set(state.home?'#d3ae69':'#94775b')}
function drawMap(canvas,big=false){
  drawRadar(canvas,big,world,state,misha,target(),racePoints,bones,yaw);
}
function readControl(){
  const right=moveX+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  const back=moveY+Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
  const length=Math.hypot(right,back),inv=length>0?1/length:0;
  control.amount=T.MathUtils.clamp((length-.07)/.93,0,1);
  control.x=(right*Math.cos(yaw)+back*Math.sin(yaw))*inv;
  control.z=(-right*Math.sin(yaw)+back*Math.cos(yaw))*inv;
  control.run=sprinting||keys.has('ShiftLeft')||keys.has('ShiftRight');
  control.yaw=yaw;
}
function update(dt){
  if(!playing||paused||document.hidden)return;
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show')}
  if(portrait){
    if(backdrop){views.frame(camera.aspect,dt);return}
    // Freeze the exact pose, wheel phase and jump for a shot from any angle.
    follow(dt,yaw,camTilt,jumpY,false,false,true);
    lighting.update(jumpY);world.buddyLabel.visible=false;world.raceGate.visible=world.marker.visible=false;
    return;
  }
  readControl();
  dt=sim.advance(dt,control,state.friend);
  elapsed=sim.time;jumpY=sim.hero.jump;
  $('run').style.borderColor=sim.stamina<20?'#df9581':'#ffe7a5';
  pose(misha,sim.hero);pose(world.buddy,sim.buddy);
  follow(dt,yaw,camTilt,jumpY,sim.fast);
  lighting.update(jumpY);
for(const p of world.pickups){if(state.collected.includes(p.id))continue;if(p.type==='bone'){p.mesh.rotation.y=elapsed*1.5;p.mesh.position.y=.9+Math.sin(elapsed*2+p.x)*.15}if(Math.hypot(misha.position.x-p.x,misha.position.z-p.z)<1.76&&space.line(sim.hero.x,sim.hero.z,p.x,p.z,.035,sim.cars)){if(collect(state,p.id,p.type)){beep(p.type==='food'?560:880);toast(p.type==='food'?(state.food===3?'Сытые лапы! +30 монет. Теперь найди Луну.':`Еда найдена · ${state.food} / 3`):`Золотая косточка · ${state.bones} / 12 · +5 монет`);sync();save()}}}
context='';if(state.stage===1&&Math.hypot(misha.position.x-sim.buddy.x,misha.position.z-sim.buddy.z)<4&&space.line(sim.hero.x,sim.hero.z,sim.buddy.x,sim.buddy.z,.04,sim.cars))context='friend';if(state.stage===2&&!state.race&&Math.hypot(misha.position.x-30,misha.position.z-38)<4)context='race';if(state.stage===3&&Math.hypot(misha.position.x+39,misha.position.z-38)<4)context='home';$('interact').hidden=!context;const prompt=context==='friend'?'Познакомиться с Луной':context==='race'?'Начать гонку · 65 сек':'Обустрой дом · 100 ◈';if($('interact').textContent!==prompt)$('interact').textContent=prompt;
if(state.race){if(tickRace(state,dt)){toast('Время вышло. Вернись к старту и попробуй ещё раз.');sync()}else{const p=racePoints[state.race.next];if(Math.hypot(misha.position.x-p.x,misha.position.z-p.z)<3){checkpoint(state,state.race.next);beep(730,.2);if(!state.race){toast('Гонка выиграна! +100 монет. Пора найти свой дом.');save()}sync()}}}$('race-timer').hidden=!state.race;if(state.race)$('race-timer').textContent=`${Math.ceil(state.race.left)} сек · ${state.race.next}/6`;
if(barkTime>0){barkTime-=dt;world.barkRing.material.opacity=Math.max(0,barkTime);world.barkRing.scale.setScalar(1+(1-barkTime/.7)*5)}else world.barkRing.material.opacity=0;world.buddyLabel.lookAt(camera.position);
showDirection($('waypoint'),context?null:target(),camera,misha,yaw);
hudTimer+=dt;if(hudTimer>.12){drawMap($('minimap'));hudTimer=0}saveTimer+=dt;if(saveTimer>3){save();saveTimer=0}}
function frame(now){
  const dt=Math.max(0,Math.min((now-last)/1000,.25));last=now;
  if(playing&&!paused&&!document.hidden){update(dt);if(backdrop)graphics.render(views.scene,views.camera);else graphics.render(scene,camera)}
  requestAnimationFrame(frame);
}
function resize(){
  graphics.resize(quality,innerWidth,innerHeight);
  if($('resolution'))$('resolution').textContent=graphics.describe();
  updateLens();
}
function updateLens(){
  camera.aspect=innerWidth/Math.max(1,innerHeight);
  camera.fov=portrait?(camera.aspect<.94?49:43):(camera.aspect<.94?53:43);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize',resize);$('world').addEventListener('webglcontextlost',e=>{e.preventDefault();save();$('fatal-text').textContent='Графика была приостановлена. Прогресс сохранён, если браузер разрешил сохранение. Обнови страницу.';$('fatal').hidden=false});
resize();sync();
$('start').disabled=false;
$('start-copy').textContent=state.stage>0||state.food>0||state.bones>0?'Продолжить историю':'Начать историю';
requestAnimationFrame(frame);
