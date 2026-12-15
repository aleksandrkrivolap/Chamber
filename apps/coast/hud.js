import {createIcons, Users, Heart, Star, CarFront, Crosshair, HandFist, Footprints, ArrowUp, Volume2, VolumeX, Maximize, Minimize, Navigation, RotateCcw, MapPin, LogOut, MousePointer2} from 'lucide';
import {keys,district} from './shared.js';
import '@fontsource/yellowtail/latin-400.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow/latin-700.css';
import './hud.css';

const $=id=>document.getElementById(id);
const icon=name=>'<i data-lucide="'+name+'"></i>';
const commands=[
 ['enter','car-front','Enter or exit car (E)'],['punch','hand-fist','Melee (F)'],
 ['fire','crosshair','Pulse (click)'],['jump','arrow-up','Jump or handbrake (Space)'],['sprint','footprints','Sprint (Shift)']
];
export function hud(){
  document.body.classList.add('coast');
  document.title='Sundown Drive | '+document.title;
  const el=document.createElement('main');
  el.id='drive';
  el.innerHTML=`
    <div class="brand"><div class="sunset"></div><div class="word">Sundown <b>Drive</b></div></div>
    <div class="online"><i></i><span id="liveState">Connecting</span></div>
    <div class="finance"><div class="cash"><b>$</b><span id="money">0</span></div>
    <div id="wanted">${icon('star').repeat(5)}</div></div>
    <div id="target"><span id="distance"></span><em></em></div>
    <div id="announcement"></div>
    <div id="clock" hidden></div>
    <div class="radar"><canvas id="map" width="360" height="360"></canvas>
      <div class="location"><small id="road">OCEAN AVENUE</small><div id="district">Solana Beach</div>
      <div class="life">${icon('heart')}<div><i id="health"></i></div></div></div>
    </div>
    <div id="vel" hidden><b id="speed"></b> KM/H <i id="integrity"></i></div>
    <div class="controls">${commands.map(([id,i,label])=>'<button title="'+label+'" aria-label="'+label+'" id="cmd-'+id+'">'+icon(i)+'</button>').join('')}</div>
    <div class="settings">
    <button id="capture" title="Mouse look (V)" aria-label="Mouse look" aria-pressed="false">${icon('mouse-pointer-2')}</button>
    <button id="sound" title="Sound" aria-label="Sound">${icon('volume-2')}${icon('volume-x')}</button>
    <button id="reset" title="Return to start (R)" aria-label="Return to start">${icon('rotate-ccw')}</button>
    <button id="expand" title="Fullscreen" aria-label="Fullscreen">${icon('maximize')}${icon('minimize')}</button>
    <button id="back" title="Leave city" aria-label="Leave city">${icon('log-out')}</button></div>
    <div id="stick"><i></i></div><div id="reticle"><i></i><b></b></div>`;
  document.body.appendChild(el);
  createIcons({icons:{Users,Heart,Star,CarFront,Crosshair,HandFist,Footprints,ArrowUp,Volume2,VolumeX,Maximize,Minimize,Navigation,RotateCcw,MapPin,LogOut,MousePointer2},root:el});
  const ctx=$('map').getContext('2d');
  let last='';
  const audio=synth();
  const input=controller(audio);
  $('sound').onclick=()=>{$('sound').classList.toggle('off',audio.mute())};
  $('expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
  $('back').onclick=()=>location.assign(document.body.dataset.id?'/explore':'/?world=lobby');
  let timer;
  function announce(text){
    clearTimeout(timer);$('announcement').textContent=text;
    timer=setTimeout(()=>$('announcement').textContent='',2200);
  }
  return {input,announce,audio,draw(frame,me,yaw){
    const {cash,gate,heat,stage,cars}=frame.coast;
    const [id,, ,speed,hp,car]=me.data;
    const v=cars.find(c=>c[0]===car);
    const zone=district(me.x,me.z);
    const north=Math.abs(me.x-Math.round(me.x/80)*80)<Math.abs(me.z-Math.round(me.z/80)*80);
    const status=$('status').textContent==='Reconnecting'?'Reconnecting':frame.count+' online';
    const sig=[status,cash,hp,v?.[6],Math.round(speed*3.6),heat,zone,north,car].join();
    if(last!==sig){
      last=sig;
      $('liveState').textContent=status;
      $('money').textContent=cash.toLocaleString('en-US');
      $('health').style.width=hp+'%';
      $('district').textContent=zone;
      $('road').textContent=north?'OCEAN AVENUE':'SUNSET BOULEVARD';
      [...$('wanted').children].forEach((s,i)=>s.classList.toggle('lit',i<Math.ceil(heat/10)));
      $('vel').hidden=!v;
      $('speed').textContent=String(Math.abs(Math.round(speed*3.6))).padStart(2,'0');
      $('integrity').style.width=(v?.[6]||0)+'%';
      el.classList.toggle('driving',!!v);
      input.driving=!!v;
      el.classList.toggle('down',!hp);
      if(!hp)announce('Knocked out');
    }
    el.classList.toggle('near',!!car||cars.some(c=>!c[7]&&c[6]>0&&Math.hypot(c[1]-me.x,c[2]-me.z)<4.9));
    $('distance').textContent=(stage+1)+'/3   •   '+Math.round(Math.hypot(gate[0]-me.x,gate[1]-me.z))+' m';
    $('clock').hidden=!v;
    const seconds=ms=>(ms/1000).toFixed(1)+'s';
    $('clock').textContent=(stage?'SPRINT   '+seconds(frame.coast.elapsed):'SUNSET SPRINT')+
      (frame.coast.best?'    /    BEST   '+seconds(frame.coast.best):'');
    audio.engine(v?Math.abs(speed):null);
    map(ctx,me,yaw,frame,gate);
  }};
}

function map(c,p,yaw,frame,gate){
  c.save();c.translate(180,180);c.fillStyle='#142235';c.fillRect(-180,-180,360,360);
  c.rotate(-yaw); c.scale(1.33,1.33); c.translate(-p.x,-p.z);
  const cx=Math.round(p.x/80)*80,cz=Math.round(p.z/80)*80;
  for(let x=cx-240;x<=cx+240;x+=80)for(let z=cz-240;z<=cz+240;z+=80){
    c.fillStyle='#36506a';c.fillRect(x+9,z+9,62,62);
    c.fillStyle='#23374e';c.fillRect(x+10,z+10,60,60);
    c.fillStyle='#3b5268';for(const i of [14,42])for(const j of [14,42])c.fillRect(x+i,z+j,24,24);
    c.fillStyle='#9ababd';c.fillRect(x-4,z-40,8,80);c.fillRect(x-40,z-4,80,8)
  }
  c.beginPath();c.moveTo(p.x,p.z);
  if(Math.abs(gate[0]-p.x)>20)c.lineTo(p.x,gate[1]);else c.lineTo(gate[0],p.z);
  c.lineTo(...gate);c.strokeStyle='#ff6097';c.lineWidth=5;c.stroke();
  const marker=(x,z,r,color)=>{
    c.fillStyle=color;c.beginPath();c.arc(x,z,r,0,Math.PI*2);c.fill();
    c.strokeStyle='#172132';c.lineWidth=1.8;c.stroke();
  };
  marker(...gate,9,'#ff4080');marker(...gate,3,'white');
  for(const v of frame.coast.cars)if(v[6]&&!v[7])marker(v[1],v[2],4,v[4]===2?'#368aff':'#ffd378');
  for(const o of frame.players)if(o[0]!==p.data[0])marker(o[1],o[2],7,'#89ffdb');
  c.restore();
  c.save();c.translate(180,180);
  c.fillStyle='white';c.font='bold 24px sans-serif';c.textAlign='center';c.fillText('N',-151*Math.sin(yaw),-151*Math.cos(yaw)+8);
  c.beginPath();c.moveTo(0,-18);c.lineTo(14,14);c.lineTo(0,8);c.lineTo(-14,14);c.closePath();
  c.fillStyle='#60ffdf';c.strokeStyle='#102235';c.lineWidth=5;c.stroke();c.fill();c.restore();
}

function controller(audio){
  const scene=$('scene'),down=new Set(),held=new Set(),pointers=new Map();
  const control={yaw:0,pitch:.088,last:0,aim:null,focus:false,driving:false,locked:false,
    get firing(){return held.has('fire')}};
  const keybind={Space:'jump',ShiftLeft:'sprint',ShiftRight:'sprint',KeyE:'enter',KeyF:'punch',KeyR:'reset',KeyQ:'fire'};
  let x=0,z=0,taps=0;
  const change=(cmd,on)=>{if(on){held.add(cmd);taps|=keys[cmd]}else held.delete(cmd)};
  const capture=$('capture');
  capture.hidden=matchMedia('(pointer:coarse)').matches;
  function setLook(enabled){
    control.locked=enabled;
    control.focus=false;control.aim=null;change('fire',false);
    capture.setAttribute('aria-pressed',String(enabled));
    capture.title=enabled?'Release mouse (Esc)':'Mouse look (V)';
    capture.blur();
  }
  capture.onclick=async()=>{
    if(document.pointerLockElement===scene)document.exitPointerLock();
    else if(control.locked)setLook(false);
    else try{await scene.requestPointerLock()}catch{setLook(true)}
  };
  document.addEventListener('pointerlockchange',()=>setLook(document.pointerLockElement===scene));
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.repeat||e.target.closest?.('input,textarea,[contenteditable=true]'))return;
    if(e.code==='Escape'&&control.locked){capture.click();return}
    if(e.code==='KeyV'){capture.click();return}
    if(e.code==='KeyQ'||e.code==='KeyF')control.aim=null;
    if(e.code==='KeyR'){control.yaw=0;control.pitch=.088;control.aim=null}
    if(e.code.startsWith('Arrow'))e.preventDefault();
    down.add(e.code);audio.start();
    if(keybind[e.code]){e.preventDefault();change(keybind[e.code],true)}
  });
  window.addEventListener('keyup',e=>{down.delete(e.code);if(keybind[e.code])change(keybind[e.code],false)});
  for(const cmd of [...commands.map(c=>c[0]),'reset']){
    const b=$(cmd==='reset'?'reset':'cmd-'+cmd);
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);change(cmd,true);audio.start();control.aim=null;
      if(cmd==='reset'){control.yaw=0;control.pitch=.088}
    };
    b.onlostpointercapture=()=>change(cmd,false);
    b.onclick=e=>{if(!e.detail){change(cmd,true);change(cmd,false)}b.blur()};
  }
  scene.oncontextmenu=e=>e.preventDefault();
  const turn=(dx,dy)=>{
    const sensitivity=control.focus?.0023:control.locked?.003:.0045;
    control.yaw+=dx*sensitivity;
    control.pitch=Math.max(-.24,Math.min(.82,control.pitch+dy*sensitivity*.8));
    control.last=performance.now();control.aim=null;
  };
  // Mouse events, unlike pointerdown/up, report a second button while dragging.
  scene.onmousedown=e=>{
    if(e.sourceCapabilities?.firesTouchEvents)return;
    audio.start();
    if(e.button===2){control.focus=true;control.aim=null;control.last=performance.now()}
    if(e.button===0){
      if(!control.locked&&!control.focus)control.aim={x:e.clientX,y:e.clientY};
      change('fire',true);
    }
  };
  window.addEventListener('mouseup',e=>{
    if(e.button===2)control.focus=false;
    if(e.button===0)change('fire',false);
  });
  scene.onmousemove=e=>{
    if(control.locked||control.focus)turn(e.movementX,e.movementY);
    else if(!control.driving)control.aim={x:e.clientX,y:e.clientY};
  };
  scene.onmouseleave=()=>{if(!control.firing)control.aim=null};
  scene.onpointerdown=e=>{
    if(e.pointerType==='mouse'){if(!document.pointerLockElement)scene.setPointerCapture(e.pointerId);return}
    e.preventDefault();scene.setPointerCapture(e.pointerId);audio.start();control.aim=null;
    const stick=e.clientX<innerWidth*.44;
    const f={stick,x:e.clientX,y:e.clientY};
    pointers.set(e.pointerId,f);
    if(stick)Object.assign($('stick').style,{left:f.x+'px',top:f.y+'px',display:'block'});
  };
  scene.onpointermove=e=>{
    const f=pointers.get(e.pointerId);if(!f)return;
    const dx=e.clientX-f.x,dy=e.clientY-f.y;
    if(f.stick){
      const length=Math.hypot(dx,dy);
      const scale=Math.max(0,Math.min(1,(length-6)/41))/(length||1);
      x=dx*scale;z=-dy*scale;
      if(control.driving){x=Math.abs(x)<.13?0:x;z=Math.abs(z)<.15?0:z}
      $('stick').firstChild.style.transform='translate('+x*38+'px,'+(-z*38)+'px)';
    }else{
      turn(dx,dy);f.x=e.clientX;f.y=e.clientY;
    }
  };
  scene.onlostpointercapture=e=>{
    const f=pointers.get(e.pointerId);if(f?.stick){x=z=0;$('stick').style.display='none'}
    pointers.delete(e.pointerId);
  };
  window.addEventListener('blur',()=>{x=z=taps=0;down.clear();held.clear();pointers.clear();
    if(!document.pointerLockElement)setLook(false);
    control.focus=false;control.aim=null;$('stick').style.display='none'});
  const active=(l,r)=>Number(down.has(l)||down.has(r));
  control.read=()=>{
    let buttons=taps;taps=0;for(const k of held)buttons|=keys[k];
    const dx=active('KeyD','ArrowRight')-active('KeyA','ArrowLeft')||x;
    const dz=active('KeyW','ArrowUp')-active('KeyS','ArrowDown')||z;
    if(down.has('KeyZ'))control.yaw-=.09;
    if(down.has('KeyC'))control.yaw+=.09;
    if(down.has('KeyZ')||down.has('KeyC')){control.aim=null;control.last=performance.now()}
    const yaw=(buttons&(keys.fire|keys.punch))&&control.bearing?control.bearing():control.yaw;
    return {x:dx,z:dz,yaw:Math.atan2(Math.sin(control.yaw),Math.cos(control.yaw)),aim:Math.atan2(Math.sin(yaw),Math.cos(yaw)),buttons};
  };
  return control;
}

function synth(){
  let ctx,bus,motor,amp,noise,muted=false;
  return {
    start(){
      if(ctx){if(ctx.state==='suspended')ctx.resume();return}
      ctx=new AudioContext();bus=ctx.createGain();bus.gain.value=muted?0:.18;bus.connect(ctx.destination);
      noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.45),ctx.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      motor=ctx.createOscillator();motor.type='triangle';amp=ctx.createGain();amp.gain.value=0;
      motor.connect(amp).connect(bus);motor.start();
    },
    mute(){muted=!muted;if(ctx)bus.gain.value=muted?0:.18;return muted},
    engine(speed){
      if(!ctx)return;
      motor.frequency.setTargetAtTime(45+speed*3,ctx.currentTime,.06);
      amp.gain.setTargetAtTime(speed===null?0:.42,ctx.currentTime,.1);
    },
    play(type,volume=1,pan=0){
      if(!ctx||muted)return;
      const t=ctx.currentTime;
      if(['fire','open','shut','tumble'].includes(type)){
        const stereo=ctx.createStereoPanner();
        stereo.pan.value=Math.max(-1,Math.min(1,pan*.84));stereo.connect(bus);
        const layer=(wave,delay,duration,start,end,gain)=>{
          const at=t+delay,env=ctx.createGain();
          env.gain.setValueAtTime(.001,at);
          env.gain.linearRampToValueAtTime(gain*volume,at+.004);
          env.gain.exponentialRampToValueAtTime(.001,at+duration);
          env.connect(stereo);
          const burst=wave==='noise';
          const source=burst?ctx.createBufferSource():ctx.createOscillator();
          const tone=burst?ctx.createBiquadFilter():source;
          if(burst){source.buffer=noise;source.connect(tone);tone.type='bandpass';tone.Q.value=.74}
          else source.type=wave;
          tone.frequency.setValueAtTime(start,at);
          tone.frequency.exponentialRampToValueAtTime(end,at+duration);
          tone.connect(env);source.start(at);source.stop(at+duration);
        };
        if(type==='fire'){
          const tune=.93+Math.random()*.14;
          layer('noise',0,.16,7600*tune,390,1.85);
          layer('triangle',0,.23,244*tune,45,1.01);
          layer('sine',.009,.18,1360*tune,174,.28);
          layer('noise',.072,.36,2300,330,.65);
          layer('noise',.166,.42,1290,220,.31);
        }else if(type==='tumble'){
          layer('sine',0,.22,154,42,.83);
          layer('noise',0,.28,940,140,1.1);
          layer('noise',.16,.32,3200,630,.32);
        }else{
          const open=type==='open';
          layer('noise',0,.1,open?4600:1500,260,.77);
          layer('sine',.018,open?.08:.21,open?670:145,open?240:48,.76);
          layer('noise',.063,.24,open?890:480,133,.58);
        }
        return;
      }
      const high=type==='reward'||type==='ride';
      const o=ctx.createOscillator(),g=ctx.createGain(),d=type==='boom'?.82:high?.44:.2;
      if(['boom','impact','punch'].includes(type)){
        const burst=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
        const length=type==='boom'?.45:.13;
        burst.buffer=noise;filter.type='lowpass';
        filter.frequency.setValueAtTime(2200,t);
        filter.frequency.exponentialRampToValueAtTime(240,t+length);
        env.gain.setValueAtTime(1.5*volume,t);
        env.gain.exponentialRampToValueAtTime(.002,t+length);
        burst.connect(filter).connect(env).connect(bus);
        burst.start();burst.stop(t+length);
      }
      o.type=high?'sine':'triangle';
      o.frequency.setValueAtTime(high?440:125,t);
      o.frequency.exponentialRampToValueAtTime(high?1240:22,t+d);
      g.gain.setValueAtTime((high?.65:.85)*volume,t);g.gain.exponentialRampToValueAtTime(.001,t+d);
      o.connect(g).connect(bus);o.start();o.stop(t+d);
    }
  };
}
