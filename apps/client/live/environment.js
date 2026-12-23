import voiceSource from './agent-voice.js?raw';
import {agentVoice} from './agent-voice.js';
import { init, parse } from 'es-module-lexer';
import { resolveProjectImport, validProject } from '../../../packages/protocol/project.js';
import { rocks } from '../../../packages/protocol/arena.js';
import bootstrap from './sandbox-boot.js?raw';
import gameInput from '../game-input.js?raw';
import assetModule from './assets.js?raw';
import {worldSpec} from '../../../packages/protocol/world.js';
import {Game,serverSpec} from '../../../packages/protocol/game.js';

export function previewRules(project){
  const spec=serverSpec(project);
  return spec ? new Game(spec,{load(){},commit(){}}) : null;
}

let library;
const catalogs=new Map();
async function modules(files,catalog) {
  if (!validProject(files)) throw Error('Invalid project');
  await init;
  const result = {};
  const spec=worldSpec(files);
  for (const [name,source] of Object.entries(files)) {
    if(!name.endsWith('.js'))continue;
    let code = source;
    for (const {s,e,n,d} of parse(source)[0].reverse()) {
      if (d !== -1) throw Error('Unsupported import in '+name);
      if (n === 'three') continue;
      const path = resolveProjectImport(name,n);
      if (!path || !Object.hasOwn(files,path)) throw Error('Unsupported import in '+name+': '+n);
      code = code.slice(0,s)+'game/'+path+code.slice(e);
    }
    result['game/'+name]=code;
  }
  library ??= fetch('/environment-three.js').then(r=>{
    if (!r.ok) throw Error('Three.js unavailable');
    return r.text();
  }).catch(e=>{library=null;throw e;});
  result.three=await library;
  if(spec)result['sdk/world']='export default '+JSON.stringify(spec);
  if(['nature','lunar'].includes(spec?.assets)||files['old-growth.js']==='// old-growth-v1'){
    const pack=spec?.assets==='lunar'?'lunar':'nature';
    const url='/'+pack+'-v1.json'+(catalog?'?catalog='+encodeURIComponent(catalog):'');
    if(!catalogs.has(url))catalogs.set(url,fetch(url,{cache:'no-store'}).then(async r=>{
      if(!r.ok)throw Error('World assets unavailable');
      return JSON.stringify(await r.json());
    }).catch(e=>{catalogs.delete(url);throw e;}));
    const art=await catalogs.get(url);
    if(spec)result['sdk/assets']=assetModule+'\nexport default await catalog('+art+');';
    else result.three+='\nglobalThis.groveAssets='+art+';\n';
  }
  return result;
}

export function sandbox(parent,{preview=false,watching=false,pointerLock=false,move,action,ready,failed}) {
  const frame=document.createElement('iframe');
  frame.sandbox=pointerLock&&!preview&&!watching?'allow-scripts allow-pointer-lock':'allow-scripts';
  frame.referrerPolicy='no-referrer';
  frame.title=preview?'Private game preview':'World environment';
  frame.className=preview?'game-preview':'game-live';
  if(watching){
    frame.style.pointerEvents='none';
    frame.className='game-spectator';
    frame.title='Live world preview';
    frame.inert=true;
    frame.tabIndex=-1;
  }
  frame.allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; clipboard-write 'none'";
  const nonce=crypto.randomUUID().replaceAll('-','');
  const {port1,port2}=new MessageChannel();
  let loaded=false, active=false, dead=false, welcome, latest, lastMove=0,grove=false;
  let burst=0,windowStart=0;
  const timer=setTimeout(fail,120000);
  function dispose() {
    dead=true;
    clearTimeout(timer);
    port1.close();
    frame.remove();
  }
  function fail() {
    if (dead) return;
    dispose();
    failed();
  }
  function push(msg,id) {
    if (msg.type==='welcome') {welcome={msg,id}; latest=null;}
    else latest={msg,id};
    if (loaded && !dead) port1.postMessage({msg,id});
  }
  port1.onmessage=({data})=>{
    if (dead) return;
    if (data?.type==='failed') return fail();
    if (data?.type==='loaded' && !loaded) {
      loaded=true;
      if (welcome) port1.postMessage(welcome);
      if (latest) port1.postMessage(latest);
    }
    if (data?.type==='ready' && loaded && !active) {
      active=true;
      clearTimeout(timer);
      ready();
    }
    if(watching)return;
    if(data?.type==='gnt.agent.pov'&&active&&!preview&&!watching&&frame.classList.contains('active')){
      if(typeof data.image==='string'&&data.image.length<=26000)
        window.dispatchEvent(new CustomEvent('gnt.agent.frame',{detail:{request:data.request,image:data.image,depth:data.depth}}));
      return;
    }
    if(data?.type==='gnt.voice.position' && active && !preview && frame.classList.contains('active')){
      const {x,y,anchor}=data;
      if((anchor==='agent'||anchor==='user')&&Number.isFinite(x)&&Number.isFinite(y)){
        const rect=frame.getBoundingClientRect();
        window.dispatchEvent(new CustomEvent('gnt.voice.position',{detail:{anchor,x:rect.left+x,y:rect.top+y}}));
      }
      return;
    }
    if(data?.type==='gnt.agent.select' && active && !preview && frame.classList.contains('active') && typeof data.label==='string' && data.label.length<=100){
      window.dispatchEvent(new CustomEvent('gnt.agent.select',{detail:{label:data.label}}));
      return;
    }
    if(active && data?.type==='action' && typeof data.name==='string' && /^[a-z][a-z0-9_]{0,31}$/.test(data.name)){
      action?.(data.name);
      return;
    }
    if(active && grove && data?.type==='run' && [data.x,data.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=1)){
      if(performance.now()-windowStart>=1000){burst=0;windowStart=performance.now()}
      if(++burst<=60)move(0,0,{x:data.x,z:data.z,fast:!!data.fast,jump:!!data.jump,thrust:data.thrust===true});
      return;
    }
    if (active && data?.type==='move' && performance.now()-lastMove>=32 &&
        [data.x,data.z].every(v=>Number.isFinite(v) && Math.abs(v)<=47)) {
      lastMove=performance.now();
      move(data.x,data.z);
    }
  };
  async function start(files,world,catalog) {
    const sources=await modules(files,catalog);
    const media=files['assets.json']?await (await import('./media.js')).gameMedia(files,world,sources):null;
    grove=!!files['world.json']||files['old-growth.js']==='// old-growth-v1';
    if (dead) return;
    let sent=false;
    frame.onload=()=>{
      if (sent) return fail();
      sent=true;
      frame.contentWindow.postMessage({sources,watching,media},'*',[port2]);
    };
    frame.srcdoc=`<!doctype html><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' blob: ${sources['sdk/meshopt']?"'wasm-unsafe-eval'":''}; style-src 'unsafe-inline'; img-src data: blob:; connect-src blob:; media-src blob:; worker-src 'none'; base-uri 'none'; form-action 'none'">
      <style>
      body{margin:0;overflow:hidden;background:#112324;color:white;font:14px system-ui;--mint:#55f4d1;--gold:#ffbf50}
      #scene,#labels{position:fixed;inset:0;width:100%;height:100%;touch-action:none}
      #labels{pointer-events:none;overflow:hidden}
      #labels span{position:absolute;font:bold 11px system-ui;padding:3px 6px;border-radius:4px;background:#102021df;white-space:nowrap}
      </style><body><canvas id="scene"></canvas><div id="labels"></div>
      <script nonce="${nonce}">${gameInput}\n${voiceSource.replace('export function','function')}\n${bootstrap}<\/script>`;
    parent.append(frame);
  }
  function input(msg) {
    if (active && !dead) port1.postMessage({msg});
  }
  return {frame,push,start,dispose,fail,input};
}

export function previewProject(parent,manifest,ready,failed,world) {
  const {project,...settings}=manifest;
  let x=0,z=1,tx=x,tz=z;
  const rules=previewRules(project);
  const game=sandbox(parent,{preview:true,ready,action:name=>rules?.action(1,name,x,z,Date.now()),failed:()=>{clearInterval(timer);failed();},move:(a,b)=>{tx=a;tz=b;}});
  const start=performance.now(), respawn=new Map();
  let harvested=0, frame=0;
  game.push({type:'welcome',id:1,hz:30,rocks},1);
  function tick(){
    const seconds=(performance.now()-start)/1000;
    const step=Math.min(1,.85*settings.speed/100/(Math.hypot(tx-x,tz-z)||1));
    x+=(tx-x)*step; z+=(tz-z)*step;
    const gems=[];
    for(let i=0;i<24;i++) {
      if(respawn.get(i)>seconds) continue;
      const r=4+(i%4)*2;
      const [gx,gz]=rules?.site(i,respawn.get(i)??0)??[Math.sin(i*2.4)*r,Math.cos(i*2.4)*r];
      if ((x-gx)**2+(z-gz)**2<1.4) {respawn.set(i,seconds+(rules?.spec.pickupSeconds??30));harvested++;rules?.harvest(1,Date.now(),null,i);}
      else gems.push([i,gx,gz]);
    }
    rules?.visit(1,x,z,Date.now());
    game.push({type:'frame',progress:rules?.snapshot(1),frame:frame+=3,seconds,gems,harvested,players:[[1,x,z,true,'human','Owner'],[2,3,-2,true,'human','Guest']],
      count:2,courier:[Math.cos(seconds/6)*9,Math.sin(seconds/6)*9],deliveries:0,release:{version:1,manifest:settings}},1);
  }
  tick();
  const timer=setInterval(tick,100);
  game.start(project,world).catch(game.fail);
  return ()=>{clearInterval(timer);game.dispose();};
}

export function environmentPlayer(world,move,renderBase,notify) {
  let welcome, current, pending, version=-1, requested=-1, retryAfter=0;
  let nextHeartbeat=0;
  const header=document.querySelector('header');
  new ResizeObserver(()=>{
    document.body.style.setProperty('--game-top',header.offsetHeight+'px');
  }).observe(header);
  // Never forward chat, editor keystrokes, shortcuts or arbitrary text to a world.
  for (const event of ['keydown','keyup']) window.addEventListener(event,e=>{
    if (!current || e.target!==document.body || e.altKey || e.ctrlKey || e.metaKey ||
        !/^(Key[WASDFQER]|Arrow(Left|Right|Up|Down)|Space|ShiftLeft|ShiftRight)$/.test(e.code)) return;
    current.input({type:'key',event,code:e.code,key:e.key});
  });
  const blur=()=>current?.input({type:'blur'});
  window.addEventListener('blur',blur);
  document.addEventListener('focusin',blur);
  let voiceState;
  const baseVoice=agentVoice(m=>{if(!current)window.dispatchEvent(new CustomEvent(m.type,{detail:m}))});
  window.addEventListener('gnt.agent.capture',({detail})=>{
    current?.input({type:'gnt.agent.capture',request:detail.request,label:detail.label,yaw:Number.isFinite(detail.yaw)?detail.yaw:undefined,pitch:Number.isFinite(detail.pitch)?Math.max(-55,Math.min(55,detail.pitch)):0,fov:[35,60,90,110].includes(detail.fov)?detail.fov:90});
  });
  window.addEventListener('gnt.voice.state',({detail})=>{
    voiceState={type:'gnt.voice.state',label:detail.label,phase:detail.phase,anchor:detail.anchor,live:detail.live};
    baseVoice(voiceState);current?.input(voiceState);
  });
  window.dispatchEvent(new Event('gnt.voice.ready'));
  function activate(target,pointerLock) {
    const candidate=sandbox(document.body,{
      pointerLock,
      action:name=>{if(current===candidate)move(0,0,{type:'action',name,version:target})},
      move, ready:()=>{
        current?.dispose();
        current=candidate;
        if(voiceState)current.input(voiceState);
        pending=null;
        version=target;
        nextHeartbeat=0;
        document.body.classList.add('custom-game');
        candidate.frame.classList.add('active');
        document.body.dataset.version=String(version);
        document.body.dataset.playable='true';
      },
      failed:()=>{
        if (candidate===pending) pending=null;
        if (candidate===current) {
          document.body.classList.remove('custom-game');
          current=null;version=-1;
          document.body.dataset.playable='false';
        }
        retryAfter=Date.now()+15000;
        notify('World unavailable. Retrying…');
      },
    });
    pending=candidate;
    candidate.push(welcome,welcome.id);
    fetch('/v1/environment',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({world,version:target,sdk:2})}).then(r=>r.json())
      .then(({files,catalog})=>candidate.start(files,world,catalog)).catch(candidate.fail);
  }
  return (msg,id)=>{
    if(msg.type==='welcome') {
      welcome=msg;
      nextHeartbeat=0;
      if(!current)version=-1;
      current?.push(msg,id);
      pending?.push(msg,id);
      return;
    }
    const r=msg.release;
    if(requested!==(r?.version??-1)) {
      pending?.dispose();pending=null;
      requested=r?.version??-1;
      retryAfter=0;
    }
    if (!r?.environment) {
      if(version!==requested)renderBase(welcome,id);
      document.body.dataset.playable='true';
      current?.dispose();current=null;version=requested;
      if (document.body.classList.contains('custom-game')) document.body.classList.remove('custom-game');
      return renderBase(msg,id);
    }
    if (r.version!==version && !pending && Date.now()>=retryAfter) activate(r.version,!!msg.pulse?.aims);
    // Retry per connection and release. A delayed iframe must not acknowledge an old world.
    if(current&&version===r.version&&msg.pulse?.aims&&performance.now()>=nextHeartbeat){
      move(0,0,{type:'action',name:'pulse_alive',version});
      nextHeartbeat=performance.now()+(msg.pulse.units[id]?10000:1000);
    }
    pending?.push(msg,id);
    if (current) current.push(msg,id);
  };
}
