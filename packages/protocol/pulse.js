// SDK 3 opt-in arcade match. Body IDs are transient; only earned XP is durable.
const goal=5;
const spawn=()=>({hp:100,score:0,returnAt:0,shield:0,next:0,kit:0,ammo:0});
// Pickups are contested, transient match state. Older clients keep standard Pulse.
const kits=[
  {range:22,delay:470,damage:25,ammo:0},
  {range:14,delay:155,damage:14,ammo:22},
  {range:24,delay:920,damage:62,ammo:5}
];
// Each panel slides into a wall pocket along the door's local X axis.
export function slidingDoor(R,world,x,z,yaw,width){
  const leaves=[-1,1].map(side=>{
    const panel=world.createCollider(R.ColliderDesc.cuboid(width/2,1.3,.08)
      .setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}));
    return fraction=>{
      const offset=side*width*(.5+fraction);
      panel.setTranslation({x:x+Math.cos(yaw)*offset,y:1.3,z:z-Math.sin(yaw)*offset});
    };
  });
  const move=fraction=>{for(const leaf of leaves)leaf(fraction)};
  move(0);
  return move;
}
const pads=[[1,5,1],[2,-5,-1],[1,-12,8],[2,12,2],[2,1,-15],[1,2,13]];
export class PulseMatch {
  constructor(arena){
    this.arena=arena;
    this.manual=!!arena.game?.spec.actions?.manual_aim;
    this.units=new Map();
    this.waiting=new Set();
    this.doors=(arena.game?.spec.doors??[]).map(([x,z,yaw,width])=>({
      x,z,width,c:Math.cos(yaw),s:Math.sin(yaw),slide:0,hold:0,
      move:arena.sim?.slidingDoor?.(x,z,yaw,width)
    }));
    this.bays=(arena.game?.spec.medkits??[]).map(([x,z,r])=>({x,z,r,next:0}));
    this.events=[];
    this.round=1;
    this.serial=0;
    this.restore=pads.map(()=>0);
  }
  // Keep the socket available for bootstrap frames, not the body for gameplay.
  prepare(p){
    if(!this.manual || !p.account || p.kind!=='human')return;
    this.waiting.add(p.id);
    this.arena.sim.disable(p.id);
    this.units.set(p.id,spawn());
    this.arena.rosterChanged=true;
  }
  get count(){return this.arena.players.size-this.waiting.size}
  remove(id){
    this.waiting.delete(id);
    this.units.delete(id);
    if(!this.units.size || (this.units.size===1 && this.units.has(0))){
      this.units.clear();
      this.restore.fill(0);
      this.result=null;
      this.events=[];
    }
  }
  down(id){return this.units.get(id)?.hp===0}
  expire(now){
    if(!this.manual||now<this.nextSweep)return;
    this.nextSweep=now+1000;
    for(const [id,u] of this.units){
      if(!id)continue;
      if(this.waiting.has(id))u.deadline??=now+60000;
      if(u.deadline!==undefined&&now>=u.deadline)this.arena.players.get(id)?.disconnect?.();
    }
  }
  loaded(id,now,armory=false,heartbeat=false){
    const u=this.units.get(id);
    if(u&&armory)u.armory=true;
    if(!u)return;
    // Older clients send one ready event; only heartbeat-capable clients renew a lease.
    if(heartbeat)u.deadline=now+90000;
    else if(!u.loaded)delete u.deadline;
    if(u.loaded)return;
    u.loaded=true;
    if(this.waiting.delete(id)){
      const sim=this.arena.sim;
      const [x,z]=this.position(id);
      // Recheck spawn occupancy: another tab may have walked through this spot.
      sim.remove(id);
      sim.spawn(id,x,z,.55);
      this.arena.rosterChanged=true;
    }
    if(!u.active)u.shield=now+(this.manual?2000:2100);
  }
  ready(id,now){
    const u=this.units.get(id);
    if(!u || u.active)return;
    u.active=true;
    if(!this.manual)u.shield=now+1600;
    if(this.units.has(0))this.units.get(0).next=now+4000;
  }
  position(id){
    const sim=this.arena.sim;
    return id===0 ? sim.courier() : [sim.coord(id,0),sim.coord(id,1)];
  }
  point(id,now){
    const unit=this.units.get(id);
    if(!unit || this.result || !unit.hp)return;
    if(++unit.score===goal){
      this.result={winner:id,until:now+4200};
      if(id)this.arena.game.apply(this.arena.players.get(id).identity,{xp:50},null,now);
    }
  }
  select(id,requested,now){
    const [x,z]=this.position(id);
    const range=kits[this.units.get(id).kit].range;
    const candidates=[];
    for(const [other,u] of this.units){
      if(other===id || !u.hp || !(u.active || (id && u.loaded)) || u.shield>now ||
        (Number.isFinite(requested)&&requested!==other))continue;
      const [a,b]=this.position(other);
      const d=(x-a)**2+(z-b)**2;
      if(d<range*range)candidates.push({other,d});
    }
    candidates.sort((a,b)=>a.d-b.d);
    let wall;
    for(const {other} of candidates){
      const sim=this.arena.sim;
      if(!sim.obstruction){
        if(sim.clear(id,other))return {target:other};
        continue;
      }
      const point=sim.obstruction(id,other);
      if(point===null)return {target:other};
      if(!wall&&point)wall=point;
    }
    return {wall};
  }
  input(id,name,now){
    if(!this.manual || typeof name!=='string')return false;
    const m=/^(aim|fire)_(\d{1,4})_(\d{1,4})$/.exec(name);
    if(!m)return false;
    const u=this.units.get(id);
    if(!u?.hp || +m[2]>6283 || +m[3]>3142)return true;
    const shoot=m[1]==='fire';
    if(shoot ? u.next>now : now<(u.aimAt??0))return true;
    u.aimAt=now+50;
    u.aim=[+m[2]/1000-Math.PI,+m[3]/1000-Math.PI/2];
    if(shoot)this.fire(id,null,now,u.aim);
    return true;
  }
  // Only the angles come from the client. The host owns the origin, range and first contact.
  trace(id,[yaw,pitch],now){
    const range=kits[this.units.get(id).kit].range;
    const hit=this.arena.sim.trace(id,[
      Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)
    ],range);
    const victim=this.units.get(hit.target);
    if(!victim?.hp || victim.shield>now || !(victim.active||victim.loaded))
      return {wall:hit.point,miss:hit.miss};
    return {target:hit.target,point:hit.point};
  }
  fire(id,requested,now,aim){
    if(id&&this.manual&&(!aim||!this.arena.sim.trace))return;
    this.ready(id,now);
    const unit=this.units.get(id);
    if(!unit?.hp || this.result || unit.next>now)return;
    const {target,wall,point,miss}=aim?this.trace(id,aim,now):this.select(id,requested,now);
    unit.lock=target;
    if(target===undefined&&(!wall||!id))return;
    const kit=unit.kit,stats=kits[kit];
    if(aim)unit.shield=0;
    unit.next=now+(id?stats.delay:2200);
    if(kit&&!--unit.ammo){unit.kit=0;unit.scan=0}
    if(target===undefined){
      this.events.push({seq:++this.serial,from:id,wall,miss,kit,at:now});
      return;
    }
    unit.shield=0;
    const victim=this.units.get(target);
    victim.hp=Math.max(0,victim.hp-(id?stats.damage:10));
    if(!victim.hp){
      victim.returnAt=now+3000;
      if(target)this.arena.sim.run(target,{x:0,z:0,fast:false,jump:false});
      this.point(id,now);
    }
    this.events.push({seq:++this.serial,from:id,to:target,point,hp:victim.hp,kit,at:now});
  }
  supplies(now){
    const sim=this.arena.sim;
    for(const bay of this.bays){
      if(now>=bay.next){
        const angle=Math.random()*Math.PI*2,d=Math.sqrt(Math.random())*bay.r;
        bay.item=[+(bay.x+Math.cos(angle)*d).toFixed(2),+(bay.z+Math.sin(angle)*d).toFixed(2)];
        bay.next=now+50000+Math.floor(20000*Math.random());
      }
    }
    for(const [id,u] of this.units){
      if(!id||this.waiting.has(id))continue;
      const [x,z]=this.position(id),y=sim.pose(id)[0];
      if(y<2.8)for(const door of this.doors){
        const dx=x-door.x,dz=z-door.z;
        if(Math.abs(dx*door.c-dz*door.s)<door.width+.65&&Math.abs(dx*door.s+dz*door.c)<3.2)
          door.hold=now+650;
      }
      if(!u.hp||y>.65||u.hp>=100||this.result)continue;
      for(const bay of this.bays){
        if(!bay.item||(x-bay.item[0])**2+(z-bay.item[1])**2>1.05**2)continue;
        u.hp=Math.min(100,u.hp+40);
        bay.item=null;
        break;
      }
    }
    for(const door of this.doors){
      const next=Math.max(0,Math.min(1,door.slide+(now<door.hold?1/9:-1/14)));
      if(next!==door.slide){
        door.slide=next;
        door.move?.(next);
      }
    }
  }
  step(now){
    const a=this.arena;
    if(!a.sim.clear)return;
    this.events=this.events.filter(e=>e.at>now-350);
    if(this.result && now>=this.result.until){
      this.round++;
      this.restore.fill(0);
      this.result=null;
      for(const u of this.units.values())Object.assign(u,spawn(),{shield:now+(this.manual?2000:2400)});
    }
    for(const p of a.players.values()){
      if(p.account && p.kind==='human' && !this.units.has(p.id))
        this.units.set(p.id,{...spawn(),shield:now+2000});
    }
    // The orbiting courier is a practice rival only while playing solo.
    if(this.count===1 && a.sim.courier()){
      if(!this.units.has(0))this.units.set(0,{...spawn(),active:true,next:now+8000});
    }else this.units.delete(0);
    for(const [id,u] of this.units){
      if(this.waiting.has(id))continue;
      if(u.armory&&u.active&&u.hp&&!this.result&&a.sim.pose(id)[0]<1){
        const [x,z]=this.position(id);
        for(let i=0;i<pads.length;i++){
          const [kit,px,pz]=pads[i];
          if(this.restore[i]>now||(px-x)**2+(pz-z)**2>1.6**2)continue;
          if(u.kit===kit&&u.ammo===kits[kit].ammo)continue;
          this.restore[i]=now+14500;
          u.kit=kit;u.ammo=kits[kit].ammo;u.scan=0;
          break;
        }
      }
      // Stagger cosmetic lock updates. Never reuse this cache to award a hit.
      if(!u.hp||this.result||(id&&this.manual))u.lock=undefined;
      else if(!u.scan || now>=u.scan){
        u.lock=this.select(id,NaN,now).target;
        u.scan=now+125+id%4*13;
      }
      if(!u.hp && now>=u.returnAt){
        Object.assign(u,{hp:100,kit:0,ammo:0,shield:now+(this.manual?2000:2600),next:now+500,returnAt:0});
        if(id){
          a.sim.remove(id);
          const angle=(id+this.serial)*2.4;
          a.sim.spawn(id,Math.sin(angle)*8,5+Math.cos(angle)*6);
        }
      }
    }
    if(this.bays.length||this.doors.length)this.supplies(now);
    if(this.units.has(0))this.fire(0,NaN,now);
  }
  snapshot(players,now){
    const visible=new Set(players.map(p=>p[0]));
    visible.add(0);
    const units={},locks={},aims={};
    for(const [id,u] of this.units){
      if(visible.has(id)&&u.aim)aims[id]=u.aim;
      if(visible.has(id))units[id]=[u.hp,u.score,Math.max(0,u.returnAt-now),Math.max(0,u.shield-now),u.kit,u.ammo];
      if(visible.has(id)&&visible.has(u.lock)&&this.units.get(u.lock)?.hp)locks[id]=u.lock;
    }
    const shots=this.events.filter(e=>visible.has(e.from)&&visible.has(e.to))
      .map(e=>[e.seq,e.from,e.to,e.hp,e.kit,...(e.point??[])]);
    const impacts=this.events.filter(e=>e.wall&&visible.has(e.from)).map(e=>[e.seq,e.from,...e.wall,e.kit,...(e.miss?[true]:[])]);
    const drops=pads.map(([kit,x,z],i)=>[kit,x,z,Math.max(0,this.restore[i]-now)]);
    return {units,...(this.doors.length?{doors:this.doors.map(d=>Math.round(d.slide*100))}:{}),
      ...(this.bays.length?{medkits:this.bays.map(b=>b.item)}:{}),...(this.manual?{aims}:{}),shots,locks,impacts,drops,round:this.round,goal,winner:this.result?.winner};
  }
}
