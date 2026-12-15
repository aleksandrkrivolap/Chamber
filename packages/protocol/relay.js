// Host-owned escort mode. Slot order alternates teams, then roles.
// Bots have negative physics IDs and never appear as connected accounts.
const sign=team=>team===0?1:-1;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const cooldown={burst:4000,dash:6000,ward:12000};
const roundLength=120000;

export class RelayMatch {
  constructor(arena){
    this.arena=arena;
    this.sim=arena.sim;
    this.units=new Map();
    this.departed=new Map();
    this.events=[];
    this.serial=0;
    this.score=[0,0];
    this.round=0;
    this.reset(0);
  }
  reset(now){
    this.departed.clear();
    this.x=0;
    this.side=-1;
    this.result=null;
    this.round++;
    this.start=now+3500;
    this.end=this.start+roundLength;
    this.last=now;
    this.events=[];
    this.shrines=[-7,7].map(z=>({x:0,z,owner:-1,progress:0}));
    this.charge=[0,0];
    for(const u of this.units.values()){
      u.kills=0;
      u.cd={};
      u.played=false;
      this.spawn(u,now);
    }
  }
  remove(id){
    const u=this.units.get(id);
    const identity=this.arena.players.get(id)?.identity;
    if(u&&identity){
      this.departed.set(identity,u);
      if(this.departed.size>64)this.departed.delete(this.departed.keys().next().value);
    }
    this.units.delete(id);
    if(!Array.from(this.units.keys()).some(i=>i>0)){
      this.dispose();
      this.score=[0,0];
      this.round=0;
      this.reset(0);
    }
  }
  dispose(){
    if(this.sim===this.arena.sim){
      for(const id of this.units.keys())if(id<0)this.sim.remove(id);
    }
    this.units.clear();
  }
  down(id){return this.units.get(id)?.hp===0}
  ready(id){
    const u=this.units.get(id);
    if(u)u.played=true;
  }
  spawn(u,now){
    if(u.spawned||u.id>0)this.sim.remove(u.id);
    const x=-sign(u.team)*[10,8.5,11.5][u.role],z=[2.6,0,-2.6][u.role];
    this.sim.spawn(u.id,x,z);
    Object.assign(u,{x,z,hp:100,shield:now+1800,back:0,hit:0,next:now+800,think:0,spawned:true});
  }
  fill(now){
    for(const p of this.arena.players.values()){
      if(!p.account||p.kind!=='human'||this.units.has(p.id))continue;
      const slots=new Set(Array.from(this.units.values()).filter(u=>u.id>0).map(u=>u.slot));
      const old=this.departed.get(p.identity);
      this.departed.delete(p.identity);
      let slot=old&&!slots.has(old.slot)?old.slot:0;
      while(slots.has(slot))slot++;
      const bot=-slot-1;
      if(this.units.delete(bot))this.sim.remove(bot);
      this.add(p.id,slot,now);
      if(old){
        const u=this.units.get(p.id);
        Object.assign(u,{cd:old.cd,shield:old.shield,hit:old.hit,back:old.back,hp:old.hp});
        if(!u.hp)this.sim.disable?.(p.id);
        if(old.slot===slot)Object.assign(u,{kills:old.kills,role:old.role,played:old.played});
      }
    }
    if(!this.units.size)return;
    if(!this.last){
      this.start=now+(this.arena.players.size===1?8500:0);
      this.end=this.start+roundLength;
      this.last=now;
    }
    for(let slot=0;slot<6;slot++){
      if(!Array.from(this.units.values()).some(u=>u.slot===slot))this.add(-slot-1,slot,now);
    }
  }
  add(id,slot,now){
    const u={id,slot,role:Math.floor(slot/2)%3,team:slot%2,cd:{},kills:0};
    this.units.set(id,u);
    this.spawn(u,now);
  }
  emit(kind,u,to,now){
    this.events.push([++this.serial,kind,u.team,u.x,u.z,to.x,to.z,u.id,now]);
  }
  damage(u,v,amount,now){
    if(!v.hp||v.shield>now)return;
    v.hp=Math.max(0,v.hp-Math.round(amount*(v.role===1?.8:1)));
    v.hit=now;
    if(!v.hp){
      u.kills++;
      this.emit('down',v,v,now);
      v.back=now+4300;
      this.sim.run(v.id,{x:0,z:0,fast:false,jump:false});
      this.sim.disable?.(v.id);
    }
  }
  cast(id,name,now){
    const u=this.units.get(id);
    if(u&&typeof name==='string'&&/^role_[012]$/.test(name)){
      if(!this.result&&(now<this.start||!u.hp))u.role=Number(name.at(-1));
      return;
    }
    if(!u?.hp||this.result||typeof name!=='string'||!Object.hasOwn(cooldown,name)||u.cd[name]>now)return;
    u.played=true;
    u.cd[name]=now+cooldown[name];
    if(name==='dash'){
      const [,vx,vz]=this.sim.pose(id);
      const d=Math.hypot(vx,vz);
      const dx=d>.3?vx/d:sign(u.team),dz=d>.3?vz/d:0;
      this.sim.dash(id,dx,dz);
      this.emit(name,u,{x:u.x+dx*4,z:u.z+dz*4},now);
      return;
    }
    for(const v of this.units.values()){
      if(!v.hp)continue;
      if(name==='ward'&&v.team===u.team&&distance(u,v)<6){
        v.shield=Math.max(v.shield,now+(u.role===2?2400:1600));
        v.hp=Math.min(100,v.hp+(u.role===2?20:8));
      }
      if(name==='burst'&&v.team!==u.team&&distance(u,v)<5&&this.sim.clear(id,v.id))
        this.damage(u,v,u.role===0?34:26,now);
    }
    this.emit(name,u,u,now);
  }
  bot(u,now){
    if(u.think>now)return;
    u.think=now+235;
    const dir=sign(u.team);
    let x=this.x-dir*(u.role===1?1.36:2.15),z=u.role===2?-2.25:u.role===1?0:2.25;
    const shrine=this.shrines[u.team];
    if(u.role===2&&shrine.owner!==u.team&&Math.abs(this.x)<8){
      x=0;z=shrine.z;
      if(Math.abs(u.x)>5&&Math.abs(u.z)<3)z=0;
    }
    const d=Math.hypot(x-u.x,z-u.z);
    if(d>.52)this.sim.move(u.id,x,z);
    else this.sim.run(u.id,{x:0,z:0,fast:false,jump:false});
    if(u.hp<43||u.role===2&&Array.from(this.units.values()).some(v=>v.hp&&v.team===u.team&&v.hp<46&&distance(u,v)<6))
      this.cast(u.id,'ward',now);
    if(u.hp<80&&u.role!==2&&Array.from(this.units.values()).some(v=>v.team!==u.team&&v.hp&&distance(u,v)<3.7))
      this.cast(u.id,'burst',now);
  }
  strike(u,now){
    if(u.next>now)return;
    u.next=now+155;
    let best,range=u.role===2?6.5:5.4;
    for(const v of this.units.values()){
      if(!v.hp||v.team===u.team||v.shield>now)continue;
      const d=distance(u,v);
      if(d<range&&this.sim.clear(u.id,v.id)){best=v;range=d}
    }
    if(!best)return;
    this.emit('hit',u,best,now);
    this.damage(u,best,(u.id>0?16:9)+this.charge[u.team]*5,now);
    u.next=now+(u.role===0?770:940);
  }
  advance(dt,now){
    const push=[0,0],power=[0,0];
    for(const s of this.shrines){
      const n=[0,0];
      for(const u of this.units.values())if(u.hp&&distance(s,u)<2.6)n[u.team]++;
      const prev=s.owner;
      s.progress=clamp(s.progress+Math.sign(n[1]-n[0])*dt*.53,-1,1);
      if(Math.abs(s.progress)===1)s.owner=s.progress<0?0:1;
      else if(s.owner!==-1&&s.progress*sign(s.owner)>=0)s.owner=-1;
      if(s.owner!==-1){
        power[s.owner]+=.5;
        if(s.owner!==prev)this.emit('capture',{...s,id:0,team:s.owner},s,now);
      }
    }
    this.charge=power;
    for(const u of this.units.values())if(u.hp&&Math.hypot(u.x-this.x,u.z)<3.8)push[u.team]++;
    const lead=Math.sign(push[0]-push[1]);
    this.side=lead===1?0:lead===-1?1:push[0]?2:-1;
    if(lead)this.x=clamp(this.x+lead*dt*(1.25+power[this.side]+.22*Math.abs(push[0]-push[1])),-14,14);
    if(Math.abs(this.x)>=14||now>=this.end)this.finish(now);
  }
  finish(now){
    const winner=Math.abs(this.x)<.001?2:this.x>0?0:1;
    this.result={winner,until:now+5400};
    if(winner!==2){
      this.score[winner]++;
      const pos={x:this.x,z:0,team:winner,id:0};
      this.emit('win',pos,pos,now);
    }
    const paid=new Set();
    for(const u of this.units.values()){
      const key=this.arena.players.get(u.id)?.identity;
      if(!u.played||!key||paid.has(key))continue;
      paid.add(key);
      this.arena.game.apply(key,{xp:(u.team===winner?50:15)+u.kills*3},null,now);
    }
  }
  step(now){
    this.fill(now);
    if(!this.units.size)return;
    this.events=this.events.filter(e=>now-e[8]<360);
    if(this.result){
      if(now>=this.result.until)this.reset(now);
      return;
    }
    const dt=clamp((now-this.last)/1000,0,.1);
    this.last=now;
    for(const u of this.units.values()){
      if(!u.hp&&now>=u.back)this.spawn(u,now);
      u.x=this.sim.coord(u.id,0);
      u.z=this.sim.coord(u.id,1);
      if(u.hp&&u.hp<100&&now-u.hit>3800)u.hp=Math.min(100,u.hp+dt*8);
    }
    if(now<this.start)return;
    for(const u of this.units.values())if(u.hp){
      if(u.id<0)this.bot(u,now);
      this.strike(u,now);
    }
    this.advance(dt,now);
  }
  snapshot(now){
    const units=[];
    for(const u of this.units.values()){
      const [y,vx,vz,,grounded]=this.sim.pose(u.id);
      const left=t=>Math.max(0,(t-now)/1000)||0;
      units.push([u.id,u.team,u.role,+u.x.toFixed(2),+u.z.toFixed(2),+y.toFixed(2),
        +vx.toFixed(1),+vz.toFixed(1),grounded,Math.ceil(u.hp),left(u.shield),left(u.back),u.kills,
        left(u.cd.burst),left(u.cd.dash),left(u.cd.ward)]);
    }
    return {units,events:this.events,x:this.x,side:this.side,shrines:this.shrines,charge:this.charge,
      countdown:Math.max(0,Math.ceil((this.start-now)/1000)),
      score:this.score,round:this.round,seconds:Math.min(120,Math.max(0,Math.ceil((this.end-now)/1000))),win:this.result?.winner??null};
  }
}
