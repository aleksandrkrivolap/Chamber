import Matter from 'matter-js';
import { HZ } from '@gnt/protocol/arena';
import { SIZE, block, rand, controls, keys, contact, silhouette, pulseRange, separate,doorSeconds } from './shared.js';

const { Engine, Bodies, Body, Composite, Query } = Matter;
const dt=1/HZ, stepMs=1000/HZ;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const round=x=>Math.round(x*100)/100;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
const delta=a=>Math.atan2(Math.sin(a),Math.cos(a));
const dir=a=>[Math.sin(a),-Math.cos(a)];
const grid=x=>Math.round(x/SIZE)*SIZE;
const doorTicks=Math.round(HZ*doorSeconds);
const personBody=(x,z)=>Bodies.circle(x,z,.46,{frictionAir:0,inertia:Infinity,friction:0,slop:.005});
const approach=(v,to,step)=>v+clamp(to-v,-step,step);
const stopped={x:0,z:0,yaw:0,buttons:0};
const palette=[0xff3756,0x1dd3cd,0xffae1a,0xede6cc,0x844ac6,0x2e698e];
const spawn=(id)=>({x:3-(id-1)%4*1.16,z:12+Math.floor((id-1)/4)*1.7});
const nextGate=(p)=> {
  const {x,z}=p.origin;
  const route=[[x+4,z-52],[x+53,z-83],[x+84,z-144]];
  return route[p.stage];
};
function pose(o,x,z){
  o.x=x;o.z=z;
  Body.setPosition(o.body,{x,y:z});
}
function velocity(o,x,z){
  // Matter uses pixels per base 60 Hz frame; here one metre is one unit.
  Body.setVelocity(o.body,{x:x/60,y:z/60});
}
export class Coast {
  constructor(saved){
    this.state=saved??{epoch:Date.now(),mode:'coast',active:false,deliveries:0,record:0};
    this.players=new Map();
    this.cars=new Map();
    this.chunks=new Map();
    this.engine=Engine.create({gravity:{x:0,y:0}});
    this.frame=0; this.serial=0;
    this.events=[];
    this.hits=new Map();
    this.extras=new Set();
    Matter.Events.on(this.engine,'collisionStart',({pairs})=>{
      for(const {bodyA,bodyB} of pairs){
        const car=bodyA.vehicle||bodyB.vehicle,person=bodyA.person||bodyB.person;
        if(!car||!person||person.car||person.fall||!person.hp)continue;
        const motion=Body.getVelocity(car.body);
        const speed=Math.hypot(motion.x,motion.y)*60;
        if(speed>5.5)this.hits.set(person,{car,speed,angle:Math.atan2(motion.x,-motion.y)});
      }
    });
  }
  advance(){}
  presence(){
    const humans=new Set(),agents=new Set();
    for(const p of this.players.values())(p.kind==='agent'?agents:humans).add(p.identity);
    return {players:this.players.size,humans:humans.size,agents:agents.size};
  }
  join(socket,account=false,{label,kind='human',identity}={}){
    if(this.players.size>=24)return false;
    let id=1;
    while(this.players.has(id))id++;
    const {x,z}=spawn(id);
    const body=personBody(x,z);
    Composite.add(this.engine.world,body);
    const p={socket,account,kind,identity:identity||id,label:label||'Rider '+String(id).padStart(2,'0'),
      id,x,z,body,y:0,vy:0,a:0,speed:0,hp:100,heat:0,car:null,seq:0,
      input:stopped,taps:0,until:0,act:'idle',cool:0,cash:0,stage:0,origin:{x:0,z:0}};
    this.players.set(id,p);
    this.rosterChanged=true;
    body.person=p;
    socket.send(JSON.stringify({type:'welcome',id,hz:HZ,mode:'coast',rocks:[]}));
    return id;
  }
  leave(id){
    const p=this.players.get(id);
    if(!p)return;
    if(p.car)this.exit(p);
    Composite.remove(this.engine.world,p.body);
    this.players.delete(id);
    this.rosterChanged=true;
    for(const o of this.extras)if(o.target===id)this.dropNpc(o);
    for(const v of this.cars.values()){
      if(v.target===id)v.target=null;
      if(v.door?.waiting===id)v.door.waiting=null;
    }
    if(!this.players.size){
      this.stream();
      this.events.length=0;
      this.frame=0;
    }
  }
  input(id,data,now=Date.now()){
    const p=this.players.get(id);
    if(!p)return;
    const m=controls(data,p.seq);
    if(!m)return;
    p.taps|=m.buttons&~p.input.buttons;
    p.seq=m.seq;p.input=m;p.at=now;
  }
  addCar(chunk,x,z,a,type,color,traffic=false){
    const id=++this.serial;
    const body=Bodies.rectangle(x,z,2.04,4.58,{angle:-a,inertia:Infinity,frictionAir:0,friction:0,density:.045});
    Composite.add(this.engine.world,body);
    this.cars.set(id,{id,body,x,z,a,type,color,chunk,traffic,hp:100,speed:0,steer:0,driver:0});
    body.vehicle=this.cars.get(id);
    return this.cars.get(id);
  }
  stream(){
    const needed=new Set();
    for(const p of this.players.values()){
      const cx=Math.floor(p.x/SIZE),cz=Math.floor(p.z/SIZE);
      for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
        const key=i+':'+j;
        needed.add(key);
        if(this.chunks.has(key))continue;
        const x=i*SIZE,z=j*SIZE;
        const shapes=block(i,j);
        const bodies=shapes.map(l=>l.r?Bodies.circle(l.x,l.z,l.r,{isStatic:true}):
          Bodies.rectangle(l.x,l.z,l.w,l.d,{isStatic:true}));
        Composite.add(this.engine.world,bodies);
        const people=[];
        for(let n=0;n<3;n++){
          const side=n===0?-1:1;
          const offset=rand(i,j,23+n)*100;
          const lane=x+side*(12.5+n*.62);
          const start=z+15+Math.abs(offset%100-50);
          const body=personBody(lane,start);
          const walker={id:++this.serial,x:lane,z:start,lane,body,base:z+15,age:offset,hp:100,a:0};
          body.person=walker;people.push(walker);
          Composite.add(this.engine.world,body);
        }
        this.chunks.set(key,{bodies,people,shapes});
        const paint=palette[Math.floor(rand(i,j,9)*palette.length)];
        if(i===0&&j===0)this.addCar(key,5.94,9.58,-.035,0,0xff3156);
        else this.addCar(key,x+8,z+26,0,rand(i,j,8)>.5?0:1,paint);
        this.addCar(key,x-8,z+48,Math.PI,1,palette[Math.floor(rand(i,j,20)*palette.length)]);
        if(rand(i,j,5)>.35)this.addCar(key,x+38,z-8,Math.PI/2,0,paint);
        if(i!==0||j!==0)this.addCar(key,x+2.2,z+41,0,1,paint,true);
        if(i===0 && j===-1)this.addCar(key,-2.6,-28,Math.PI,0,0x17bace,true);
      }
    }
    for(const [k,v] of this.chunks)if(!needed.has(k)){
      Composite.remove(this.engine.world,v.bodies);
      for(const o of v.people)Composite.remove(this.engine.world,o.body);
      this.chunks.delete(k);
    }
    for(const o of this.extras)if(!needed.has(o.home.chunk))this.dropNpc(o);
    for(const [id,v] of this.cars)if(!v.driver&&!needed.has(v.chunk)){
      Composite.remove(this.engine.world,v.body); this.cars.delete(id);
    }
  }
  event(type,o,extra={}){
    this.events.push({type,x:round(o.x),z:round(o.z),...extra});
  }
  freeSide(v,p){
    const obstacles=Composite.allBodies(this.engine.world).filter(b=>b!==p?.body&&b!==v.body);
    const preferred=p&&((p.x-v.x)*Math.cos(v.a)+(p.z-v.z)*Math.sin(v.a))>0?1:-1;
    for(const side of [preferred,-preferred]){
      const x=v.x+Math.cos(v.a)*side*1.74,z=v.z+Math.sin(v.a)*side*1.74;
      const opening=Bodies.rectangle(x,z,1.36,1.94,{angle:-v.a});
      if(!Query.collides(opening,obstacles).length)return {side,x,z};
    }
  }
  dropNpc(o){
    Composite.remove(this.engine.world,o.body);
    this.extras.delete(o);
    if(o.home.officer===o)o.home.officer=null;
  }
  exit(p,spot){
    const v=p.car;
    const out=spot||this.freeSide(v,p)||{x:v.x-3.1*Math.sin(v.a),z:v.z+3.1*Math.cos(v.a)};
    v.door=null;v.driver=0;p.car=null;
    pose(p,out.x,out.z);
    Composite.add(this.engine.world,p.body);
    p.speed=0;p.a=v.a;velocity(p,0,0);
    p.jumpUntil=0;
  }
  door(v,spot,mode,p){
    v.door={...spot,mode,start:this.frame,fromX:p?.x??spot.x,fromZ:p?.z??spot.z};
    v.speed=0;velocity(v,0,0);
    this.event('open',v);
  }
  interact(p){
    if(p.car){
      const v=p.car;
      if(v.door)return;
      if(Math.abs(v.speed)>3){this.event('slow',v,{id:p.id});return}
      const spot=this.freeSide(v,p);
      if(spot)this.door(v,spot,'exit',p);
      else this.event('blocked',v,{id:p.id});
      return;
    }
    const v=[...this.cars.values()].filter(c=>!c.driver&&!c.door&&c.hp&&dist(c,p)<4.9)
      .sort((a,b)=>dist(p,a)-dist(p,b))[0];
    if(!v||!this.clear(p,v))return;
    if(v.traffic||v.target&&!v.officer){
      const out=this.freeSide(v);
      if(!out){this.event('blocked',v,{id:p.id});return}
      this.door(v,out,v.traffic?'driver':'patrol');
      v.door.waiting=p.id;
      return;
    }
    this.board(p,v);
  }
  board(p,v){
    const spot=this.freeSide(v,p);
    if(!spot){this.event('blocked',v,{id:p.id});return}
    this.door(v,spot,'enter',p);
    Composite.remove(this.engine.world,p.body);
    p.car=v;v.driver=p.id;v.traffic=false;v.target=null;
    p.y=p.vy=0;
  }
  finishDoor(v){
    const door=v.door;
    v.door=null;
    const driver=this.players.get(v.driver);
    if(door.mode==='enter'&&driver)driver.heat=Math.max(driver.heat,19);
    if(door.mode==='exit'&&driver)this.exit(driver,this.freeSide(v,door)||door);
    if((door.mode==='patrol'||door.mode==='driver')&&v.hp){
      const spot=this.freeSide(v,door);
      const district=this.chunks.get(v.chunk);
      if(spot&&district){
        const {x,z}=spot,body=personBody(x,z);
        const o={id:++this.serial,x,z,a:v.a,hp:100,body,age:0};
        body.person=o;
        Composite.add(this.engine.world,body);
        if(door.mode==='patrol'){
          o.home=v;o.target=v.target;v.officer=o;
          this.extras.add(o);
        }else{
          v.traffic=false;
          o.lane=grid(x)+(x<grid(x)?-12.5:12.5);o.base=z-50;
          o.outfit=v.id;
          district.people.push(o);
        }
        o.speed=0;
        this.people.push(o);
        // Hand over the seat only if the original requester is still nearby.
        const p=this.players.get(door.waiting);
        if(p?.hp&&!p.car&&!p.fall&&dist(p,v)<4.9&&this.clear(p,v))this.board(p,v);
      }
    }
    this.event('shut',v);
  }
  fall(o,{car,speed,angle:a}){
    const [dx,dz]=dir(a);
    const rx=o.body.position.x-car.body.position.x,rz=o.body.position.y-car.body.position.y;
    const side=rx*(-dz)+rz*dx>0?1:-1;
    o.fall={start:this.frame,a,side,speed:Math.min(18,speed)};
    o.y=o.vy=0;
    this.event('tumble',o,o.socket?{id:o.id}:{npc:o.id});
  }
  falling(o){
    if(!o.fall)return false;
    const {start,a,side,speed}=o.fall;
    const age=(this.frame-start)/HZ;
    if(age>=2.35){o.fall=null;velocity(o,0,0);return false}
    const [dx,dz]=dir(a);
    const push=speed*Math.exp(-age*3.8),roll=side*9*Math.exp(-age*3.1);
    velocity(o,dx*push-dz*roll,dz*push+dx*roll);
    return true;
  }
  walker(o,now){
    if(!o.hp&&now>=o.back)o.hp=100;
    if(!o.hp){velocity(o,0,0);return}
    if(this.falling(o))return;
    let dest;
    if(o.home){
      const target=this.players.get(o.target);
      if(!target?.heat||!o.home.hp||++o.age>HZ*14){
        o.home.target=null;this.dropNpc(o);return;
      }
      dest=target;
    }else{
      o.age+=dt*1.25;
      dest={x:o.lane,z:o.base+Math.abs(o.age%100-50)};
    }
    o.a=angle(o,dest);
    const speed=o.home?clamp((dist(o,dest)-1.35)*3,0,4.3):Math.min(1.6,dist(o,dest)*HZ);
    velocity(o,Math.sin(o.a)*speed,-Math.cos(o.a)*speed);
  }
  obstacles(){return [...this.chunks.values()].flatMap(c=>c.bodies)}
  clear(a,b){
    return !Query.ray(this.obstacles(),{x:a.x,y:a.z},{x:b.x,y:b.z}).length;
  }
  damage(o,n,now){
    if(!o.hp)return;
    o.hp=Math.max(0,o.hp-n);
    if(o.hp)return;
    o.back=now+(o.socket?3100:10000);
    if(o.socket){
      if(o.car)this.exit(o);
      o.heat=0;o.stage=0;o.runAt=0;
      this.event('down',o,{id:o.id});
    }else if(o.body.vehicle){
      this.event('boom',o);
      if(o.driver){
        const driver=this.players.get(o.driver);
        this.exit(driver);this.damage(driver,65,now);
      }
      o.traffic=false;o.speed=0;o.target=null;
    }
  }
  attack(p,now,melee){
    if(now<p.cool||!p.hp)return;
    const a=p.input.aim??p.input.yaw;
    p.cool=now+(melee?425:205);
    p.act=melee?'punch':'fire';p.until=now+(melee?310:150);
    p.a=a;p.heat=Math.min(48,p.heat+(melee?3:5));
    const [dx,dz]=dir(a);
    let reach=melee?2.65:pulseRange,hit=null,blocked=false;
    const targets=[...this.players.values(),...this.cars.values(),...this.people];
    if(melee){
      hit=targets.filter(o=>o!==p&&o.hp&&!o.car&&dist(p,o)<reach&&Math.abs(delta(angle(p,o)-a))<1.24)
        .sort((a,b)=>dist(p,a)-dist(p,b)).find(o=>this.clear(p,o));
      if(hit)reach=dist(p,hit);
    }else{
      for(const chunk of this.chunks.values())for(const wall of chunk.shapes){
        const t=contact(p,dx,dz,wall,reach);
        if(t<reach){reach=t;blocked=true}
      }
      for(const o of targets){
        const car=!!o.body.vehicle;
        if(o===p||o.car||(!o.hp&&!car)||dist(p,o)>reach+3)continue;
        const t=contact(p,dx,dz,silhouette(o,car),reach);
        if(t<reach){reach=t;hit=o.hp?o:null;blocked=!o.hp}
      }
    }
    this.event(p.act,p,{id:p.id,tx:round(melee&&hit?hit.x:p.x+reach*dx),
      tz:round(melee&&hit?hit.z:p.z+reach*dz),ty:hit?.body.vehicle ? .85 : 1.2+(hit?.y||0),
      hit:!!hit,blocked,victim:hit?.socket?hit.id:undefined});
    if(hit){
      this.damage(hit,melee?34:25,now);
      if(!hit.hp&&hit.socket){p.cash+=100; this.event('reward',p,{id:p.id,amount:100})}
    }
  }
  walk(p,now){
    if(now-p.at>350){p.input=stopped;p.taps=0}
    if(p.kind==='agent'&&p.target){
      const distance=dist(p,p.target);
      p.input=distance<.35?stopped:{...stopped,z:Math.min(1,distance),yaw:angle(p,p.target)};
    }
    const {x,z,yaw,buttons:b}=p.input;
    const taps=p.taps;p.taps=0;
    if(!p.hp){
      if(now<p.back){velocity(p,0,0);return}
      p.hp=100;p.y=p.vy=0;
      velocity(p,0,0);
      pose(p,grid(p.x)+3,grid(p.z)+12);
    }
    if(this.falling(p))return;
    if(taps&keys.reset){
      if(p.car)this.exit(p);
      const start=spawn(p.id);
      velocity(p,0,0);p.y=p.vy=p.jumpUntil=0;
      pose(p,start.x,start.z);p.a=0;p.heat=0;p.origin={x:0,z:0};p.stage=0;p.runAt=0;
    }
    if(taps&keys.enter)this.interact(p);
    p.heat=Math.max(0,p.heat-dt);
    if(p.car)return;
    const m=Math.hypot(x,z);
    const firing=(b|taps)&keys.fire;
    const speed=(firing?3.6:b&keys.sprint?8.6:4.6)/Math.max(1,m);
    const vx=(Math.cos(yaw)*x+Math.sin(yaw)*z)*speed;
    const vz=(Math.sin(yaw)*x-Math.cos(yaw)*z)*speed;
    if(firing)p.a=p.input.aim??yaw;
    else if(m>.05&&now>=p.until)p.a+=delta(Math.atan2(vx,-vz)-p.a)*.42;
    if(taps&keys.jump)p.jumpUntil=now+125;
    const takeoff=!p.y&&p.jumpUntil>now;
    const current=Body.getVelocity(p.body);
    const dx=vx-current.x*60,dz=vz-current.y*60;
    const accel=p.y?7:takeoff?165:m?39:52;
    const scale=Math.min(1,accel*dt/(Math.hypot(dx,dz)||1));
    velocity(p,current.x*60+dx*scale,current.y*60+dz*scale);
    if(takeoff){p.vy=7.1;p.jumpUntil=0}
    p.vy-=19*dt;p.y=Math.max(0,p.y+p.vy*dt);
    if(!p.y)p.vy=0;
    if((b|taps)&keys.punch)this.attack(p,now,true);
    else if((b|taps)&keys.fire)this.attack(p,now,false);
  }
  drive(v,now){
    if(!v.hp){
      v.door=null;
      if(now>=v.back){v.hp=100;this.event('repair',v)}
      velocity(v,0,0);return;
    }
    if(v.door){
      if(this.frame-v.door.start>=doorTicks)this.finishDoor(v);
      v.speed=0;velocity(v,0,0);return;
    }
    const p=this.players.get(v.driver);
    if(p){
      const {x,z,buttons}=p.input;
      const brake=buttons&(keys.jump|keys.brake);
      // Keep the collision solver's momentum. Resolve it along the tyres
      // separately from lateral slip, so a turn cannot rotate velocity instantly.
      const vel=Body.getVelocity(v.body);
      const [fx,fz]=dir(v.a);
      let forward=60*(vel.x*fx+vel.y*fz);
      const speed=Math.abs(forward);
      v.steer=approach(v.steer,x,dt*(x?5.5:8));
      if(brake)forward=approach(forward,0,dt*18);
      else if(z*forward<0)forward=approach(forward,0,dt*24*Math.abs(z));
      else if(z)forward+=dt*z*(z>0?15:7.5);
      forward=approach(forward,0,dt*((z?.25:1.75)+.008*speed*speed));
      forward=clamp(forward,-11,39);
      const wheel=v.steer*.52/(1+speed*speed*.006);
      const turn=clamp(forward*Math.tan(wheel)/2.65,-1.65,1.65)*dt*(brake?1.65:1);
      v.a=delta(v.a+turn);
      const [dx,dz]=dir(v.a);
      const lateral=60*(-vel.x*fz+vel.y*fx);
      const slip=(lateral*Math.cos(turn)-forward*Math.sin(turn))*Math.exp(-dt*(brake?2.3:15));
      v.speed=forward*Math.cos(turn)+lateral*Math.sin(turn);
      velocity(v,dx*v.speed-dz*slip,dz*v.speed+dx*slip);
      Body.setAngle(v.body,-v.a);
      return;
    }else if(v.target){
      const t=this.players.get(v.target);
      if(!t?.heat){v.target=null;v.speed=0}
      else if(v.officer){v.speed=0}
      else if((!t.car||Math.abs(t.car.speed)<3)&&dist(v,t)<6.2){
        v.speed=0;
        const side=this.freeSide(v);
        if(side)this.door(v,side,'patrol');
      }else{
        v.a+=clamp(delta(angle(v,t)-v.a),-.09,.09);
        v.speed=Math.min(23,dist(v,t)*1.05+1);
        if(dist(v,t)<3&&now>(v.next||0)){
          this.damage(t.car||t,15,now);v.next=now+1300;
          this.event('impact',v);
        }
      }
    }else if(v.traffic){
      const dz=-Math.cos(v.a);
      const ahead=o=>o!==v && Math.abs(o.x-v.x)<1.7 && (o.z-v.z)*dz>0 && (o.z-v.z)*dz<6;
      v.speed=[...this.players.values(),...this.cars.values()].some(ahead)?0:8.5;
    }
    else {
      v.steer=0;
      const vel=Body.getVelocity(v.body);
      v.speed=approach(60*(vel.x*Math.sin(v.a)-vel.y*Math.cos(v.a)),0,dt*5);
    }
    const [dx,dz]=dir(v.a);
    Body.setAngle(v.body,-v.a);
    velocity(v,dx*v.speed,dz*v.speed);
  }
  step(now){
    if(this.frame%9===0)this.stream();
    this.people=[...this.chunks.values()].flatMap(c=>c.people).concat([...this.extras]);
    for(const o of this.people)this.walker(o,now);
    this.people=this.people.filter(o=>!o.home||this.extras.has(o));
    for(const p of this.players.values())this.walk(p,now);
    for(const v of this.cars.values())this.drive(v,now);
    Engine.update(this.engine,stepMs/2);
    Engine.update(this.engine,stepMs/2);
    for(const [person,hit] of this.hits)this.fall(person,hit);
    this.hits.clear();
    for(const v of this.cars.values()){
      const {x,y:z}=v.body.position;
      const vel=Body.getVelocity(v.body);
      const actual=60*(vel.x*Math.sin(v.a)-vel.y*Math.cos(v.a));
      const loss=Math.abs(v.speed)-Math.abs(actual);
      if(v.driver&&loss>6&&now>=(v.bumpUntil||0)){
        this.event('impact',v,{id:v.driver,force:round(loss)});
        this.damage(v,Math.min(40,Math.round((loss-4)*1.35)),now);
        v.bumpUntil=now+450;
      }
      if(v.hp)v.speed=actual;
      v.x=x;v.z=z;
      // Evict idle vehicles with their current neighbourhood, not their spawn.
      v.chunk=Math.floor(x/SIZE)+':'+Math.floor(z/SIZE);
    }
    for(const o of [...this.people,...this.players.values()]){
      if(o.car)continue;
      for(const car of this.cars.values()){
        const {x,y:z}=o.body.position;
        if(Math.abs(x-car.x)>4||Math.abs(z-car.z)>4)continue;
        const out=separate(x,z,car,o.fall?1.09:.48);
        if(out)Body.setPosition(o.body,{x:out.x,y:out.z});
      }
      if(!o.socket){
        const {x,y:z}=o.body.position;
        o.speed=Math.min(6,dist({x,z},o)*HZ);o.x=x;o.z=z;
      }
    }
    for(const p of this.players.values()){
      const o=p.car||p;
      const {x,y:z}=o.body.position;
      p.speed=p.car?p.car.speed:Math.min(10,dist({x,z},p)*HZ);
      p.x=x;p.z=z;
      if(p.car){
        p.a=p.car.a;
        const [gx,gz]=nextGate(p);
        if(!p.car.door&&Math.hypot(gx-x,gz-z)<6){
          const amount=p.stage===2?500:100;
          p.cash+=amount;
          if(!p.stage)p.runAt=now;
          this.event('reward',p,{amount,id:p.id});
          if(++p.stage===3){
            const elapsed=now-p.runAt;
            if(!this.state.best||elapsed<this.state.best)this.state.best=elapsed;
            this.event('finish',p,{id:p.id,elapsed,best:this.state.best===elapsed});
            p.runAt=0;
            this.state.deliveries++;p.heat=0;p.stage=0;
            p.origin={x:grid(x),z:grid(z)};
          }
          this.state.record=Math.max(this.state.record,p.cash);
        }
      }
      if(p.heat>16&&now>=(p.chaseAt||0)&&![...this.cars.values()].some(c=>c.target===p.id)){
        p.chaseAt=now+12000;
        // Reuse abandoned patrols rather than accumulating new bodies in a district.
        const idle=[...this.cars.values()].find(c=>c.type===2&&!c.driver&&!c.target&&!c.officer&&!c.door&&c.hp&&dist(p,c)<90);
        if(idle){idle.target=p.id;continue}
        const police=this.addCar(Math.floor(x/SIZE)+':'+Math.floor(z/SIZE),grid(x)-3,z+25,0,2,0x182847);
        police.target=p.id;
      }
    }
    if(++this.frame%2)return;
    this.broadcast(now);
    this.events=[];
  }
  broadcast(now){
    const players=[...this.players.values()];
    const presence=this.presence();
    // Membership changes promptly; repeat occasionally for slow consumers.
    const roster=this.rosterChanged||this.frame%(HZ*2)===0
      ? players.map(({id,label,kind})=>({id,label,kind})) : undefined;
    this.rosterChanged=false;
    const vehicles=[...this.cars.values()];
    for(const p of players){
      if(p.socket.readyState!==1||p.socket.bufferedAmount>65536)continue;
      const near=o=>dist(p,o)<115;
      const nearby=players.filter(near);
      const fall=o=>o.fall?[round((this.frame-o.fall.start)/HZ),round(o.fall.a),o.fall.side,round(o.fall.speed)]:null;
      const cars=vehicles.filter(near).map(v=>[v.id,round(v.x),round(v.z),round(v.a),v.type,v.color,v.hp,v.driver,round(v.speed),v.steer,
        !!(v.traffic||v.target&&!v.officer),v.door?[v.door.mode,v.door.side,round((this.frame-v.door.start)/doorTicks),round(v.door.fromX),round(v.door.fromZ)]:null]);
      const people=this.people.filter(o=>o.hp&&dist(p,o)<58).map(o=>[o.id,round(o.x),round(o.z),round(o.a),fall(o),!!o.home,round(o.speed),o.outfit]);
      p.socket.send(JSON.stringify({type:'frame',frame:this.frame,seconds:Math.floor((now-this.state.epoch)/1000),
        count:players.length,presence,players:nearby.map(o=>[o.id,round(o.x),round(o.z),o.account,o.kind,o.label]),
        roster,deliveries:this.state.deliveries,harvested:0,courier:null,gems:[],
        coast:{cars,people,events:this.events.filter(near),cash:p.cash,heat:Math.ceil(p.heat),gate:nextGate(p),stage:p.stage,
          best:this.state.best,elapsed:p.runAt?now-p.runAt:0,
          actors:nearby.map(o=>{
            const vel=Body.getVelocity((o.car||o).body);
            return [o.id,round(o.a),round(o.y),round(o.speed),o.hp,o.car?.id||0,now<o.until?o.act:'idle',
              round(vel.x*60),round(vel.y*60),round(o.vy),fall(o)];
          })}}));
    }
  }
}
