import * as T from 'three';
import {mountain,course,height} from './mountain.js';
import {skier} from './skier.js';

export function mount(canvas,network){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.09,2100);
  const {sky,gates}=mountain(scene);
  const hero=skier(scene),others=new Map();
  const hud=document.createElement('div');
  hud.innerHTML=`<style>
    body{overflow:hidden;margin:0}
    canvas{display:block;touch-action:none}
    #race{position:fixed;inset:0;pointer-events:none;font:800 13px system-ui;color:white;text-shadow:0 2px 8px #14365888;font-variant-numeric:tabular-nums}
    #race header{display:flex;justify-content:space-between;padding:22px 24px;align-items:start;background:linear-gradient(#13324d88,transparent)}
    #race em{display:block;font:800 12px system-ui;color:#fff;border-left:3px solid #ff562a;padding:3px 7px;margin-top:6px;background:#102748ba}
    #race b{display:block;font:italic 1000 27px Arial,sans-serif}
    #race small{font-size:11px}
    #race label{display:block;text-align:right}
    #race footer{position:absolute;bottom:11%;left:6%;color:#102a48;text-shadow:0 1px 6px white}
    #race strong{font:italic 1000 48px Arial}
    #race aside{position:absolute;top:22%;width:100%;text-align:center;font-size:23px}
    #race button{pointer-events:auto;color:white;background:#f13c17;border:1px solid #ffffff70;border-radius:6px;font:italic 900 17px Arial;padding:13px 28px;box-shadow:0 4px 15px #1b364430;cursor:pointer}
    #race section{position:absolute;bottom:8%;left:50%;transform:translateX(-50%);text-align:center;white-space:nowrap}
    @media(max-height:880px){#race section{bottom:82px;left:auto;right:11%;transform:none}}
    @media(max-width:560px){#race section{bottom:96px;left:50%;right:auto;transform:translateX(-50%)}}
    #race progress{accent-color:#ff4e21;display:block;width:116px;height:7px}
    @media(max-width:560px){#race header{padding:12px}#race b{font-size:21px}#race footer{bottom:24%}#race strong{font-size:34px}}
  </style><div id="race">
    <header><div><b>FROSTLINE</b><small>VAL D'ISÈRE &nbsp; / &nbsp; SLALOM</small><em>404 M TO GO</em></div>
      <label><b id="time">0.00</b><span id="score"></span></label></header>
    <aside></aside><section><button>Start run</button></section>
    <footer><strong>0</strong> KM/H<progress max="404" value="0"></progress></footer></div>`;
  document.body.append(hud);
  const $=s=>hud.querySelector(s);
  const keys=new Set();
  let pointer=0,turn=0,x=0,d=0,speed=0,time=0,index=0,passed=0,penalty=0,active=false,finished=false,flash=0,streak=0;
  function start(){
    if(active)return;
    active=true;finished=false;
    x=d=time=turn=index=passed=penalty=streak=0;speed=5;
    $('button').hidden=true;
    for(const g of gates)for(const p of g.panels)p.material.color.set(g.color);
  }
  $('button').onclick=start;
  window.addEventListener('keydown',e=>{
    keys.add(e.code);
    if(!e.repeat&&['Enter','Space','ArrowUp','KeyW'].includes(e.code))start();
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();pointer=0});
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start();pointer=e.clientX<innerWidth/2?-1:1};
  canvas.onpointermove=e=>{if(pointer)pointer=e.clientX<innerWidth/2?-1:1};
  canvas.onpointerup=canvas.onpointercancel=()=>pointer=0;
  function size(){
    renderer.setPixelRatio(Math.min(1.8,devicePixelRatio));
    renderer.setSize(innerWidth,innerHeight);
    camera.aspect=innerWidth/innerHeight;camera.fov=camera.aspect<1?76:59;camera.updateProjectionMatrix();
  }
  size();window.addEventListener('resize',size);
  const spray=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(480*3),3);
  spray.setAttribute('position',positions);
  const snow=new T.Points(spray,new T.PointsMaterial({color:0xffffff,size:.064,transparent:true,opacity:.73}));
  scene.add(snow);snow.frustumCulled=false;
  const down=(a,b)=>keys.has(a)||keys.has(b);
  let last=performance.now();
  function draw(t){
    const dt=Math.min(.06,(t-last)/1000);last=t;
    const tuck=Number(down('KeyW','ArrowUp')),brake=down('KeyS','ArrowDown');
    if(active){
      const input=pointer||Number(down('KeyD','ArrowRight'))-Number(down('KeyA','ArrowLeft'));
      turn+=(input-turn)*(1-Math.exp(-dt*7));
      const rough=Math.abs(x-course(d))>9;
      speed+=dt*(5.5-speed*speed*(tuck?.006:.011)-2.15*Math.abs(turn)-(brake?13:0)-(rough?14:0));
      speed=T.MathUtils.clamp(speed,4,32);
      x+=dt*turn*speed*.64;d+=dt*speed;time+=dt;
      x=course(d)+T.MathUtils.clamp(x-course(d),-10.7,10.7);
      if(gates[index]&&d>=gates[index].d){
        const gate=gates[index++],ok=Math.abs(x-gate.x)<3.5;
        if(ok){passed++;streak++;if(streak%3===0)speed+=4}
        else{penalty+=2;streak=0}
        for(const panel of gate.panels)panel.material.color.set(ok?0x00ddab:0x344a62);
        flash=t+650;$('aside').textContent=ok?(streak%3===0?'BOOST +14 KM/H':'CLEAN × '+streak):'+2.00 s';
      }
      if(d>=404){
        finished=true;active=false;speed=turn=0;
        $('button').textContent='Race again';$('button').hidden=false;
        $('aside').textContent='Finish  /  '+(time+penalty).toFixed(2)+' s';
      }
    }
    if(!finished&&t>flash)$('aside').textContent='';
    const y=height(x,d);
    hero.pose(x,d,turn,t*.001,active?tuck:0);
    sky.position.copy(camera.position);
    camera.position.set(x-turn*.77,y+2.87,-d+5.35+.027*speed);
    camera.lookAt(x+turn*1.75,y+.55,-d-6.45);
    camera.rotateZ(-turn*.047);
    snow.visible=active;
    for(let i=0;i<positions.count;i++){
      const a=(i*.321+t*.002)%1,s=i%2?1:-1;
      positions.setXYZ(i,x+s*(.19+a*(.14+.9*Math.abs(turn)))-a*turn*.6,
        y+.12+a*(1.02+Math.abs(turn))*Math.sin(i*28.2)**2,-d+.28+a*2.2);
    }
    positions.needsUpdate=true;
    $('strong').textContent=Math.round(speed*3.6);
    $('progress').value=d;
    $('em').textContent=Math.max(0,Math.round(404-d))+' M TO GO';
    $('#score').textContent=passed+' / '+gates.length+' GATES';
    $('#time').textContent=(time+penalty).toFixed(2)+' s';
    const peers=network?.sync(x,d)??[];
    for(const other of others.values())other.root.visible=false;
    for(const peer of peers){
      if(!others.has(peer.id))others.set(peer.id,skier(scene,0x026eeb));
      const rival=others.get(peer.id);
      rival.root.visible=peer.y>=-1&&peer.y<410;
      const offset=Math.abs(peer.x-x)<.9&&Math.abs(peer.y-d)<2?1.3:0;
      rival.pose(peer.x+offset,peer.y,0,t*.001,1);
    }
    renderer.render(scene,camera);
  }
  renderer.setAnimationLoop(draw);
}
