import * as T from 'three';
import { makeActor } from './actors.js';
import { makeCar } from './cars.js';
import { createCity } from './city.js';
import { createStreet } from './street.js';
import { sky } from './sky.js';
import { hud } from './hud.js';
import { lots,SIZE,block,contact,silhouette,pulseRange,nameplate,separate,doorSeconds } from './shared.js';

const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const colors=[0x11ceb7,0xffb650,0x485db7,0xe54d82,0xf1e5dc];
const $=id=>document.getElementById(id);
function effects(scene){
  const active=[];
  const ball=new T.IcosahedronGeometry(1,1);
  function add(obj,life,step){
    scene.add(obj);active.push({obj,t:0,life,step});
  }
  return {
    tick(dt){
      for(let i=active.length-1;i>=0;i--){
        const f=active[i];f.t+=dt;
        if(f.t>=f.life){
          scene.remove(f.obj);f.obj.material.dispose();
          if(f.obj.geometry!==ball)f.obj.geometry.dispose();
          active.splice(i,1);
        }else f.step(f.obj,f.t/f.life);
      }
    },
    emit(e,origin){
      if(e.type==='fire'){
        const start=origin||new T.Vector3(e.x,1.44,e.z);
        const end=new T.Vector3(e.tx,e.ty,e.tz);
        const flash=new T.Mesh(ball,new T.MeshBasicMaterial({color:0xfff6cd,transparent:true,blending:T.AdditiveBlending}));
        flash.position.copy(start);flash.scale.setScalar(.14);
        add(flash,.085,(o,t)=>{o.scale.setScalar(.19*(1-t));o.material.opacity=1-t});
        const geom=new T.BufferGeometry().setFromPoints([start,end]);
        add(new T.Line(geom,new T.LineBasicMaterial({color:0xffebbb,transparent:true})),.085,(l,t)=>l.material.opacity=1-t);
        if(!e.hit&&!e.blocked)return;
      }
      if(!['reward','boom','impact','fire','punch','repair','smoke'].includes(e.type))return;
      const boom=e.type==='boom',smoke=e.type==='smoke';
      for(let i=0;i<(boom?42:smoke?1:13);i++){
        const color=e.type==='reward'?0x70ffe0:smoke?0x433447:[0xff6425,0xffc44c,0xffeee8][i%3];
        const spark=new T.Mesh(ball,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false}));
        const r=boom?5:smoke?.6:1.3,dx=(Math.random()-.5)*r,dz=(Math.random()-.5)*r,dy=Math.random()*r;
        add(spark,boom?1+Math.random()*.8:smoke?2:.52,(o,t)=>{
          o.position.set((e.tx??e.x)+dx*t,(e.ty??.85)+(dy+(smoke?3:0))*t-(e.type==='fire'?1.7*t*t:0),(e.tz??e.z)+dz*t);
          o.scale.setScalar(smoke?.14+t*.66:(boom?.95:.1)*(1-t));
          o.material.opacity=(smoke?.55:1)*(1-t);
        });
      }
    }
  };
}

function passenger(o,vehicle){
  const {door,progress:u,type}=vehicle.state;
  const {model,state}=o;
  state.sedan=type!==0;
  state.seat=1;
  model.position.set(-.435,0,.105);
  if(!door)return;
  const [mode,side,,x,z]=door;
  const entering=mode==='enter';
  const t=entering?u:1-u;
  const ease=T.MathUtils.smoothstep;
  const slide=ease(t,.36,.73);
  const bend=ease(t,.28,.69);
  const across=ease(t,.65,.94);
  const approach=ease(t,0,.3);
  const a=vehicle.shell.a,rx=x-vehicle.shell.x,rz=z-vehicle.shell.z;
  const fromX=rx*Math.cos(a)+rz*Math.sin(a),fromZ=rz*Math.cos(a)-rx*Math.sin(a);
  // Move around the swinging panel, lower into the cabin, then face forward.
  const outerX=side*Math.max(1.69,Math.abs(fromX));
  const startX=entering?T.MathUtils.lerp(fromX,outerX,approach):side*1.74;
  const startZ=entering?T.MathUtils.lerp(fromZ,.37,approach):.37*approach;
  model.position.set(T.MathUtils.lerp(startX,side*.435,slide)-Math.max(0,side)*.87*across,
    .08*Math.sin(bend*Math.PI),T.MathUtils.lerp(startZ,.105,slide));
  model.rotation.y=side*(1-slide)*1.04;
  state.seat=bend;state.side=side;
  state.reach=ease(t,.04,.22)*(1-ease(t,.46,.67));
  state.speed=entering&&t<.28?3.6:0;
}

function gate(scene){
  const root=new T.Group();
  const pink=new T.MeshBasicMaterial({color:0xff3379,transparent:true,opacity:.82,side:T.DoubleSide});
  const hoop=new T.Mesh(new T.TorusGeometry(4,.073,6,58),pink);
  root.add(hoop);hoop.position.y=.04;
  const ring=new T.Mesh(new T.RingGeometry(3.7,4,50),pink);
  ring.rotation.x=-Math.PI/2;ring.position.y=.04;root.add(ring);
  scene.add(root);return root;
}

function cameraClear(x,z,yaw,d){
  const i=Math.floor(x/SIZE),j=Math.floor(z/SIZE);
  const rects=lots(i,j);
  for(let n=.4;n<d;n+=.23){
    const tx=x-Math.sin(yaw)*n,tz=z+Math.cos(yaw)*n;
    if(rects.some(l=>Math.abs(tx-l.x)<l.w/2+1.1&&Math.abs(tz-l.z)<l.d/2+1.1))return Math.max(.72,n-.3);
  }
  return d;
}
function sidewalk(x,z){
  const edge=Math.min(Math.abs(x-Math.round(x/80)*80),Math.abs(z-Math.round(z/80)*80));
  return T.MathUtils.smoothstep(edge,9.65,10.3)*.14;
}
export function play(send){
  const renderer=new T.WebGLRenderer({canvas:$('scene'),antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.06,410);
  function resize(){
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.fov=innerWidth<innerHeight?72:58;
    camera.updateProjectionMatrix();
  }
  resize();window.addEventListener('resize',resize);
  const ui=hud();
  const light=sky(scene,renderer),city=createCity(scene),street=createStreet(scene);
  const fx=effects(scene),goal=gate(scene);
  const entities=new Map();
  let frame,me,id;
  const v3=new T.Vector3(),point=new T.Vector3();
  const reticle=$('reticle'),input=ui.input;
  let locked,blocks=[],cell='',feedbackUntil=0,hurtUntil=0,shake=0,kick=0;
  let received=0,zoom=0,follow=4.25,doorView=0,driveView=0;
  function aim(){
    if(!me)return input.yaw;
    const key=Math.floor(me.x/SIZE)+':'+Math.floor(me.z/SIZE);
    if(cell!==key){
      cell=key;blocks=[];
      const i=Math.floor(me.x/SIZE),j=Math.floor(me.z/SIZE);
      // Include both sides of the nearest intersection out to pulse range.
      for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++)blocks.push(...block(u,v));
    }
    if(!me.data[4]||me.data[5]){locked=null;return input.yaw}
    const x=input.aim?.x??innerWidth/2,y=input.aim?.y??innerHeight*.44;
    let best=Infinity,target,left=x,top=y;
    for(const o of entities.values()){
      if(o===me||!o.root.visible||o.state.hp===0||o.data?.[5]||o.state.passenger)continue;
      const range=Math.hypot(o.x-me.x,o.z-me.z);
      if(range>pulseRange||range<.1)continue;
      point.copy(o.root.position);point.y+=o.state.car?.86:1.2;
      point.project(camera);
      if(Math.abs(point.x)>1||Math.abs(point.y)>1||Math.abs(point.z)>1)continue;
      const px=(point.x+1)*innerWidth/2,py=(1-point.y)*innerHeight/2;
      const radius=Math.min(105,innerHeight*(o.state.car?.95:.42)/(range+4));
      const assist=input.aim?34:Math.min(innerHeight,innerWidth)*.185;
      const score=Math.hypot(px-x,py-y)/(radius+assist)*(o===locked?.74:1);
      if(score>1||score>=best)continue;
      const dx=(o.x-me.x)/range,dz=(o.z-me.z)/range;
      const visible=contact(me,dx,dz,silhouette(o,o.state.car),range);
      if(blocks.some(w=>contact(me,dx,dz,w,visible)<visible))continue;
      let obscured=false;
      for(const other of entities.values()){
        if(other===me||other===o||!other.root.visible||other.data?.[5]||other.state.passenger)continue;
        if(contact(me,dx,dz,silhouette(other,other.state.car),visible)<visible){
          obscured=true;break;
        }
      }
      if(obscured)continue;
      best=score;target=o;left=px;top=py;
    }
    locked=target;
    reticle.style.left=left+'px';reticle.style.top=top+'px';
    reticle.classList.toggle('lock',!!locked);
    if(locked)return Math.atan2(locked.x-me.x,me.z-locked.z);
    // Project a miss along the cursor rather than snapping back to centre.
    point.set(2*x/innerWidth-1,1-2*y/innerHeight,.5).unproject(camera).sub(camera.position);
    return Math.atan2(point.x,-point.z);
  }
  input.bearing=aim;
  let last=performance.now(),smoke=0;
  const shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#160c27dd');g.addColorStop(1,'#160c2700');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const shadowGeometry=new T.PlaneGeometry(1,1);
  const shadowMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false});
  function entity(key,x,z,a,y,state,factory,data){
    let o=entities.get(key);
    if(!o){
      o=factory();
      scene.add(o.root);o.root.position.set(x,y,z);o.root.rotation.y=-a;
      o.shadow=new T.Mesh(shadowGeometry,shadowMat);
      o.shadow.rotation.order='YXZ';o.shadow.rotation.x=-Math.PI/2;
      o.shadow.scale.set(state.car?3.45:1.36,state.car?6.6:1.1,1);
      scene.add(o.shadow);
      entities.set(key,o);
    }
    Object.assign(o,{x,z,a,y,state,data,stamp:frame.frame});
    o.root.visible=o.shadow.visible=!state.hidden;
    return o;
  }
  function remove(key,o){
    o.tag?.remove();
    if(o.state.car)o.root.traverse(child=>{
      if(['paint','red','blue'].includes(child.name))child.material.dispose();
      if(child.isInstancedMesh)child.dispose();
    });
    scene.remove(o.root,o.shadow);entities.delete(key);
  }
  function badge(o,label,kind,account=false,self=false){
    const {role,text}=nameplate(label,kind,account,self);
    if(!o.tag)o.tag=$('labels').appendChild(document.createElement('span'));
    if(o.tag.textContent!==text){
      o.tag.textContent=text;
      o.tag.dataset.role=role;
      o.tag.classList.toggle('self',self);
    }
  }
  function handle(msg,self){
    if(msg.type==='welcome'){
      for(const [key,o] of entities)remove(key,o);
      frame=me=locked=null;id=self;input.aim=null;return;
    }
    if(!msg.coast)return;
    frame=msg;received=performance.now();
    for(const [pid,x,z,account,kind,label] of msg.players){
      const data=msg.coast.actors.find(a=>a[0]===pid);
      const [,a,y,speed,hp,car,action]=data;
      const o=entity('p'+pid,x,z,a,y,{speed,air:y>0,action,fall:data[10],hidden:!hp},()=>makeActor(colors[(pid-1)%colors.length],pid===id),data);
      if(pid===id)me=o;
      badge(o,label,kind,account,pid===id);
    }
    for(const [n,x,z,a,fall,officer,speed,outfit] of msg.coast.people){
      const o=entity('n'+n,x,z,a,0,{speed:speed??1.25,fall},()=>makeActor(officer?0x1c3152:colors[(outfit??n)%colors.length]));
      badge(o,officer?'Patrol':['Kai','Nico','Val','Remy','Sam','Jo','Alex','Drew','Sol','Jules','Lou','Ray'][n%12],'npc');
    }
    for(const [n,x,z,a,type,color,hp,driver,speed,steer,npc,door] of msg.coast.cars){
      const o=entity('v'+n,x,z,a,0,{car:true,hp,speed,steer,driver,npc,door,type},()=>makeCar(color,type));
      if(npc)badge(o,type===2?'Patrol':'Driver','npc');
      if(npc&&hp&&Math.hypot(x-me.x,z-me.z)<32)
        entity('seat'+n,x,z,a,0,{speed:0,passenger:n},()=>makeActor(type===2?0x1c3152:colors[n%colors.length]));
    }
    for(const [k,o] of entities)if(o.stamp!==msg.frame)remove(k,o);
    for(const e of msg.coast.events){
      const shooter=e.type==='fire'&&entities.get('p'+e.id);
      let origin;
      if(shooter){
        shooter.state.armed=true;
        shooter.armedUntil=received+3600;
        shooter.root.rotation.y=-shooter.a;
        shooter.update(.07,shooter.state);
        origin=shooter.pulse.localToWorld(new T.Vector3(0,-.685,.078));
      }
      fx.emit(e,origin);
      const range=Math.hypot(e.x-me.x,e.z-me.z);
      if(e.id===id&&e.type==='slow')ui.announce('Brake to exit');
      if(e.id===id&&e.type==='blocked')ui.announce('Door blocked');
      if(range<32&&!['slow','blocked'].includes(e.type))ui.audio.play(e.type,1-range/33,
        ((e.x-me.x)*Math.cos(input.yaw)+(e.z-me.z)*Math.sin(input.yaw))/Math.max(1,range));
      if(e.id===id&&e.type==='fire')kick=.024;
      if(e.id===id&&e.hit)feedbackUntil=received+135;
      if(e.victim===id||['tumble','impact'].includes(e.type)&&e.id===id){shake=.04;hurtUntil=received+175}
      if(e.type==='boom'&&range<18)shake=.075*(1-range/18);
      if(e.type==='reward'&&e.id===id)ui.announce(e.amount===500?'Run complete  +$500':'+$'+e.amount);
      if(e.type==='finish'&&e.id===id)ui.announce((e.best?'City record':'Finish')+'  '+(e.elapsed/1000).toFixed(2)+'s   +$500');
    }
    document.body.dataset.playable='true';
  }
  function draw(t){
    requestAnimationFrame(draw);
    const dt=Math.min(.09,(t-last)/1000);
    last=t;
    if(!me||!frame)return;
    const time=t/1000,alpha=1-Math.exp(-dt*22);
    const lead=Math.min(.085,Math.max(0,(t-received)/1000)+.02);
    const driving=!!me.data[5],pos=me.root.position;
    const cars=[];
    for(const o of entities.values()){
      if(!o.state.car)continue;
      cars.push(o);
    }
    // Place bodies against the same interpolated car transforms used for rendering.
    for(const o of [...cars,...Array.from(entities.values()).filter(o=>!o.state.car)]){
      const p=o.root.position;
      const state=o.state,vehicle=entities.get('v'+(state.passenger||o.data?.[5]));
      if(state.car){
        const door=state.door;
        state.doorSide=door?.[1]||0;
        state.progress=door?Math.min(1,door[2]+Math.max(0,t-received)/1000/doorSeconds):0;
        const u=state.progress;
        state.opening=T.MathUtils.smoothstep(u,.1,.37)*(1-T.MathUtils.smoothstep(u,.72,1));
      }
      const base=sidewalk(o.x,o.z);
      const local=o===me||o.state.driver===id;
      const data=o.state.driver===id?me.data:o.data;
      const vx=data?.[7]??(o.state.speed*Math.sin(o.a));
      const vz=data?.[8]??(-o.state.speed*Math.cos(o.a));
      const rate=local?1-Math.exp(-dt*42):alpha;
      const snap=Math.abs(o.x-p.x)+Math.abs(o.z-p.z)>8;
      p.lerp(v3.set(o.x+vx*lead,base+Math.max(0,o.y+(data?.[9]||0)*lead),o.z+vz*lead),snap?1:rate);
      o.root.rotation.y+=wrap(-o.a-o.root.rotation.y)*rate;
      if(state.car){
        o.shell={x:p.x,z:p.z,a:-o.root.rotation.y};
      }else{
        o.model.position.set(0,0,0);
        o.model.rotation.set(0,0,0);
        state.seat=state.reach=0;
        if(vehicle){
          p.copy(vehicle.root.position);
          o.root.rotation.copy(vehicle.root.rotation);
          passenger(o,vehicle);
        }else{
          const fall=state.fall;
          if(fall){
            if(o.fallSample!==fall){o.fallSample=fall;o.fallAge=fall[0]}
            fall[0]=o.fallAge+Math.max(0,t-received)/1000;
            o.model.rotation.y=-fall[1]-o.root.rotation.y;
          }
          for(const car of cars){
            if(Math.abs(car.shell.x-p.x)>4||Math.abs(car.shell.z-p.z)>4)continue;
            const out=separate(p.x,p.z,car.shell,fall?1.14:.46);
            if(out){p.x=out.x;p.z=out.z}
          }
        }
        o.shadow.visible=!state.hidden&&!vehicle;
      }
      o.shadow.position.set(p.x,base+.022,p.z);
      o.shadow.rotation.y=o.root.rotation.y;
      if(o.root.visible){
        o.state.time=time;
        o.state.aiming=o===me&&!driving&&(input.focus||input.firing);
        o.state.armed=t<o.armedUntil||o.state.aiming;
        o.update(dt,o.state);
        if(o.state.car&&o.state.hp<45&&t>smoke)fx.emit({type:'smoke',x:o.x,z:o.z});
      }
    }
    if(t>smoke)smoke=t+128;
    const boarding=entities.get('v'+me.data[5])?.state.door;
    if(boarding){
      const side=boarding[1];
      input.yaw+=wrap(me.a-side*1.07-input.yaw)*(1-Math.exp(-dt*7));
    }else if(driving&&t-input.last>550&&!input.focus){
      input.yaw+=wrap(me.a-input.yaw)*(1-Math.exp(-dt*8));
      input.pitch+=(.088-input.pitch)*(1-Math.exp(-dt*4));
    }
    const yaw=input.yaw;
    const focus=!driving&&(input.focus||input.firing);
    zoom+=(Number(focus)-zoom)*(1-Math.exp(-dt*14));
    const rush=driving?Math.min(1,Math.abs(me.state.speed)/36):Math.max(0,me.state.speed-5)/6;
    const fov=(innerWidth<innerHeight?72:58)+rush*9-zoom*7;
    camera.fov+=(fov-camera.fov)*(1-Math.exp(-dt*7));
    camera.updateProjectionMatrix();
    doorView+=(Number(!!boarding)-doorView)*(1-Math.exp(-dt*12));
    driveView+=(Number(driving)-driveView)*(1-Math.exp(-dt*7));
    const ideal=boarding?6.6:driving?7.6+rush:((innerWidth<650?5.25:4.25)-zoom*.75);
    const clear=cameraClear(pos.x,pos.z,yaw,ideal);
    follow=Math.min(clear,follow+(clear-follow)*(1-Math.exp(-dt*9)));
    const d=follow;
    const pitch=Math.max(input.pitch,Math.atan2(-1.1,d))+driveView*.135+doorView*.096-kick;
    const y=1.24+driveView*.35+zoom*.22-doorView*1.02+pos.y*.56;
    const shoulder=zoom*.62*Math.min(1,d/2.7);
    camera.position.set(pos.x-Math.sin(yaw)*d*Math.cos(pitch)+Math.cos(yaw)*shoulder,
      y+d*Math.sin(pitch)+.66+Math.sin(t*.092)*shake,pos.z+Math.cos(yaw)*d*Math.cos(pitch)+Math.sin(yaw)*shoulder);
    camera.rotation.set(-pitch,-yaw,0,'YXZ');
    camera.updateMatrixWorld();
    kick*=Math.exp(-dt*19);shake*=Math.exp(-dt*11);
    aim();
    reticle.classList.toggle('hit',t<feedbackUntil);
    $('drive').classList.toggle('hurt',t<hurtUntil);
    city(pos.x,pos.z);street(pos.x,pos.z,time);light(camera);
    const [gx,gz]=frame.coast.gate;
    goal.position.set(gx,0,gz);
    goal.rotation.y=frame.coast.stage===1?Math.PI/2:0;
    goal.scale.setScalar(1+Math.sin(time*3)*.025);
    point.set(gx,5,gz).project(camera);
    const target=$('target');
    target.style.left=100*Math.max(.13,Math.min(.87,point.z>1?(point.x>0?0:1):.5+.5*point.x))+'%';
    target.style.top=100*Math.max(innerHeight<700?.35:.25,Math.min(.76,point.z>1?.51:.5-.5*point.y))+'%';
    drawBadges(pos);
    ui.draw(frame,me,yaw);fx.tick(dt);
    renderer.render(scene,camera);
    document.body.classList.remove('coast-loading');
  }
  function drawBadges(pos){
    const placed=[],mobile=innerWidth<650;
    const tags=[];
    for(const o of entities.values())if(o.tag){
      const npc=o.tag.dataset.role==='NPC';
      const distance=Math.hypot(o.x-pos.x,o.z-pos.z);
      const tag=o.tag;
      tag.hidden=true;
      if(o.data?.[4]===0||o.state.car&&(!o.state.npc||!o.state.hp)||distance>(npc?24:52))continue;
      point.copy(o.root.position);
      point.y+=o.state.car||o.data?.[5]?1.82:2.02;
      point.project(camera);
      if(Math.abs(point.z)>1||Math.abs(point.x)>1||Math.abs(point.y)>1)continue;
      const x=Math.round((.5+.5*point.x)*innerWidth);
      const y=Math.round((.5-.5*point.y)*innerHeight);
      const half=Math.min(innerWidth*.28,tag.textContent.length*(mobile?2.95:3.45)+9);
      if(y<30||y>innerHeight-68)continue;
      if(y<(mobile?117:155)&&(x<half+175||x>innerWidth-half-190))continue;
      const range=Math.hypot(o.x-camera.position.x,o.z-camera.position.z);
      if(range>1&&blocks.some(w=>contact(camera.position,(o.x-camera.position.x)/range,
        (o.z-camera.position.z)/range,w,range-.45)<range))continue;
      tags.push({x:Math.max(half+4,Math.min(innerWidth-half-4,x)),y,half,tag,priority:o===me?-1:npc?100+distance:distance});
    }
    if(!me.data[5])placed.push({x:parseFloat(reticle.style.left),y:parseFloat(reticle.style.top)+10,half:15});
    const gate=$('target').getBoundingClientRect();
    placed.push({x:gate.x+gate.width/2,y:gate.bottom,half:gate.width/2+4},
      {x:gate.x+gate.width/2,y:gate.top+12,half:gate.width/2+4});
    for(const b of tags.sort((a,b)=>a.priority-b.priority)){
      const initial=b.y;
      const overlaps=()=>placed.some(p=>Math.abs(p.y-b.y)<23&&Math.abs(p.x-b.x)<p.half+b.half);
      while(overlaps()&&initial-b.y<66)b.y-=23;
      if(overlaps()||b.y<30)continue;
      b.tag.hidden=false;
      b.tag.style.transform='translate(-50%,-100%) translate('+b.x+'px,'+b.y+'px)';
      placed.push(b);
    }
  }
  requestAnimationFrame(draw);
  setInterval(()=>{if(frame)send(ui.input.read())},1000/30);
  return handle;
}
