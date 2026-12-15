// Ship dynamics are independent of the grounded avatar driver. Only validated
// controls cross the network; Rapier owns contacts and integrates at 60 Hz.
const planets=[[-26,9,-14,22,2700],[19,8,7,6.2,210],[75,-18,-64,17,1250]];
const dt=1/60, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const vec=(x,y,z)=>({x,y,z});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const round=n=>Math.round(n*100)/100;
const xyz=p=>[round(p.x),round(p.y),round(p.z)];
const direction=(yaw,pitch)=>vec(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
// Local right, up and forward (-Z) axes of Rapier's orientation, even at the poles.
function axes({x,y,z,w}){
  return {
    right:vec(1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)),
    up:vec(2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)),
    forward:vec(-2*(x*z+w*y),-2*(y*z-w*x),2*(x*x+y*y)-1)
  };
}
const precise=n=>Math.round(n*10000)/10000;
const novaDelay=14000;
const prices=[0,8,16];
const maxHP=(type,level)=>[100,115,160][type]+20*(level-1);
const cargo=[
  [0,0,38],[0,0,20],[0,0,2],[0,0,-16],[0,0,-34],
  [6,-2,35],[14,-5,30],[22,-6,23],[32,3,11],[35,7,0],[21,14,-9],
  [-10,2,22],[-29,4,18],[-52,1,6],[-53,8,-25],[-36,8,-43],[-4,6,-47],
  [31,-5,-28],[48,-12,-42],[75,-16,-36],[101,-15,-57],[77,-10,-88],[48,5,-75],[4,-9,-70],
];

export class OrbitMatch {
  constructor(arena){
    this.arena=arena;
    this.R=arena.sim.rapier;
    this.world=arena.sim.space();
    this.world.timestep=dt;
    this.ships=new Map();
    this.relaunch=new Map();
    this.events=[];
    this.serial=0;
    this.cool=cargo.map(()=>0);
    for(const [x,y,z,r] of planets)
      this.world.createCollider(this.R.ColliderDesc.ball(r).setTranslation(x,y,z).setRestitution(.48));
  }
  dispose(){this.world.free()}
  remove(id){
    const s=this.ships.get(id);
    if(s)this.world.removeRigidBody(s.body);
    this.ships.delete(id);
    if(!this.arena.players.size||this.arena.players.size===1&&this.arena.players.has(id)){
      for(const [key,b] of this.ships)if(key<0){
        this.world.removeRigidBody(b.body);
        this.ships.delete(key);
      }
      this.events=[];
    }
  }
  add(id,type,now,key){
    const body=this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true));
    this.world.createCollider(this.R.ColliderDesc.ball(1.32).setRestitution(.4).setFriction(.05),body);
    const s={id,key,type,body,kills:0,level:1,assist:true,next:0,buy:0,last:0,active:id<0};
    this.ships.set(id,s);
    this.spawn(s,now);
    const until=this.relaunch.get(key);
    if(until>now){
      s.hp=0;s.wreck=until;
      s.body.setEnabled(false);
    }
  }
  spawn(s,now){
    const bot=s.id<0;
    let p=bot?[[-1,0,23],[26,-5,-18],[-48,8,19],[-5,-9,-52]][-s.id-1]:[0,0,50];
    for(let i=0;i<40&&Array.from(this.ships.values()).some(o=>o!==s&&distance(o.body.translation(),vec(...p))<4.8);i++)
      p=[(i%7-3)*6,Math.floor(i/7)*4,56+(i%2)*3];
    s.body.setEnabled(true);
    s.body.setTranslation(vec(...p),true);
    s.body.setLinvel(vec(0,0,0),true);
    s.body.setAngvel(vec(0,0,0),true);
    s.body.setRotation({x:0,y:0,z:0,w:1},true);
    Object.assign(s,{strafe:0,lift:0,reverse:false,spin:0,nod:0,novaAt:now+novaDelay,launchUntil:0});
    if(!bot)s.level=1+(this.arena.game.player(s.key).inventory['grade'+s.type]||0);
    s.max=maxHP(s.type,s.level);
    Object.assign(s,{hp:s.max,yaw:bot?Math.PI:0,pitch:0,turn:0,tilt:0,buttons:0,boost:false,
      energy:100,shield:now+(bot?900:4200),wreck:0,hit:now,contact:now,lock:0});
  }
  event(kind,s,now,to=s.body.translation(),target=0){
    this.events.push([++this.serial,kind,s.id,xyz(s.body.translation()),xyz(to),target,now]);
  }
  input(id,name,now){
    const s=this.ships.get(id);
    if(!s?.hp||typeof name!=='string')return;
    const input=/^fly_(\d{1,3})_(\d{1,3})_(\d{1,2})(?:_([0-8])([01]))?$/.exec(name);
    if(input){
      if(+input[1]>200||+input[2]>200||+input[3]>15)return;
      // Legacy pilots retain their original level-horizon steering.
      if(s.free&&!input[4])return;
      if(input[4]){
        s.free=true;
        s.strafe=+input[4]%3-1;
        s.lift=Math.floor(+input[4]/3)-1;
        s.reverse=input[5]==='1';
      }
      s.turn=(+input[1]-100)/100;
      s.tilt=(+input[2]-100)/100;
      s.buttons=+input[3];s.last=now;
      if(s.buttons||s.turn||s.tilt||s.strafe||s.lift||s.reverse)s.active=true;
      return;
    }
    if(name==='assist'){s.assist=!s.assist;return}
    if(name==='nova'){
      if(now>=s.novaAt){s.active=true;s.launchUntil=now+220}
      return;
    }
    if(s.buy>now)return;
    const game=this.arena.game,inv=game.player(s.key).inventory;
    let type=s.type;
    if(name==='upgrade'){
      const grade='grade'+type;
      const level=1+(inv[grade]||0);
      if(level>=3||!game.apply(s.key,{cost:{credits:5*level},give:{[grade]:1}},null,now))return;
    }else if(/^ship_[012]$/.test(name)){
      type=Number(name[5]);
      if(type===s.type)return;
      const owned='ship'+type;
      const cost={},give={};
      if(type&&!inv[owned]){cost.credits=prices[type];give[owned]=1}
      for(const k of ['active1','active2'])if(inv[k])cost[k]=1;
      if(type)give['active'+type]=1;
      if(!game.apply(s.key,{cost,give},null,now))return;
    }else return;
    s.buy=now+500;
    s.type=type;
    s.level=1+(game.player(s.key).inventory['grade'+type]||0);
    const max=maxHP(type,s.level);
    s.hp=Math.max(1,Math.floor(s.hp*max/s.max));s.max=max;
    this.event('build',s,now);
  }
  hurt(s,amount,now,source){
    if(!s.hp||s.shield>now)return;
    s.hp=Math.max(0,s.hp-amount);
    s.hit=now;
    if(s.hp)return;
    this.event('explosion',s,now);
    s.wreck=now+3500;s.body.setEnabled(false);
    if(s.id>0)this.relaunch.set(s.key,s.wreck);
    if(source&&(source.id<0||source.key!==s.key)){
      source.kills++;
      if(source.id>0)
        this.arena.game.apply(source.key,{give:{credits:4},xp:15},null,now);
    }
  }
  steer(s,now){
    if(!s.active)return s.body.linvel();
    const p=s.body.translation(),v=s.body.linvel(),bot=s.id<0;
    if(bot){
      let goal=vec(12*Math.sin(now*.0002+s.id),5*Math.cos(now*.00025),24);
      let near=100;
      for(const u of this.ships.values())if(u.id>0&&u.active&&u.hp){
        const q=u.body.translation(),d=distance(q,p);
        if(d<near){goal=q;near=d}
      }
      const dx=goal.x-p.x,dy=goal.y-p.y,dz=goal.z-p.z;
      const angle=Math.atan2(dx,-dz)-s.yaw;
      s.turn=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*2,-.8,.8);
      s.tilt=clamp((Math.atan2(dy,Math.hypot(dx,dz))-s.pitch)*2,-.6,.6);
      s.buttons=near<43?8:0;
      if(distance(p,goal)>20)s.buttons|=1;
    }else if(now-s.last>(s.free?250:450)){
      s.buttons=s.turn=s.tilt=s.strafe=s.lift=0;
      s.reverse=false;
    }
    let dir,right,up;
    if(s.free){
      ({forward:dir,right,up}=axes(s.body.rotation()));
      const agility=[2.85,3.22,2.38][s.type]*(s.buttons&2?1.24:1);
      const rate=agility/Math.max(1,Math.hypot(s.turn,s.tilt));
      s.spin+=(s.turn*rate-s.spin)*(s.turn ? .35 : .55);
      s.nod+=(s.tilt*rate-s.nod)*(s.tilt ? .35 : .55);
      // Remove bank drift between maneuvers without constraining loops.
      const level=s.assist&&!s.turn&&!s.tilt&&up.y>0?right.y*2.4:0;
      s.body.setAngvel(vec(right.x*s.nod-up.x*s.spin+dir.x*level,
        right.y*s.nod-up.y*s.spin+dir.y*level,right.z*s.nod-up.z*s.spin+dir.z*level),true);
    }else{
      const agility=[1.78,2.12,1.38][s.type];
      s.yaw+=s.turn*agility*dt;
      s.pitch=clamp(s.pitch+s.tilt*agility*dt,-1.49,1.49);
      dir=direction(s.yaw,s.pitch);
    }
    const boost=!!(s.buttons&4)&&!(s.buttons&2)&&s.energy>=1;
    s.energy=clamp(s.energy+dt*(boost?-30:s.buttons&4?0:15),0,100);
    s.boost=boost;
    let power=boost?1.85:s.buttons&1?1:0;
    const speed=(bot?9:[21,26,17][s.type])*(1+.1*(s.level-1));
    let drag=s.buttons&2?4.8:s.assist?power?1.68:1.1:.003;
    if(s.free){
      if(s.buttons&2)power=s.reverse?-.52:0;
      const x=s.strafe*.78,y=s.lift*.78;
      const scale=Math.max(1,Math.hypot(x,y,power)/Math.max(1,power));
      dir=vec((dir.x*power+right.x*x+up.x*y)/scale,(dir.y*power+right.y*x+up.y*y)/scale,
        (dir.z*power+right.z*x+up.z*y)/scale);
      power=1;
      drag=s.buttons&2?8:s.assist?(s.buttons&5||x||y?5.2:3.8):.003;
    }
    const thrust=power*speed*(s.free?(s.assist||s.buttons&2?drag:1.25):s.assist?1.68:.8);
    let ax=dir.x*thrust-v.x*drag,ay=dir.y*thrust-v.y*drag,az=dir.z*thrust-v.z*drag;
    for(const [x,y,z,,mu] of planets){
      const dx=x-p.x,dy=y-p.y,dz=z-p.z,r=Math.hypot(dx,dy,dz);
      const g=mu*(s.assist?.15:1)/Math.max(1,r*r*r);
      ax+=dx*g;ay+=dy*g;az+=dz*g;
    }
    const radius=Math.hypot(p.x,p.y,p.z);
    if(radius>140){
      const pull=(radius-140)*6/radius;
      ax-=p.x*pull;ay-=p.y*pull;az-=p.z*pull;
    }
    const next=vec(v.x+ax*dt,v.y+ay*dt,v.z+az*dt);
    const scale=Math.min(1,55/Math.hypot(next.x,next.y,next.z));
    const velocity=vec(next.x*scale,next.y*scale,next.z*scale);
    s.body.setLinvel(velocity,true);
    return velocity;
  }
  interact(s,now){
    const p=s.body.translation();
    if(s.id>0&&s.active){
      for(let i=0;i<cargo.length;i++){
        if(now<this.cool[i]||distance(p,vec(...cargo[i]))>3.4)continue;
        this.arena.game.apply(s.key,{give:{credits:3},xp:4},null,now);
        this.cool[i]=now+18000;
        const repair=Math.min(s.max-s.hp,Math.ceil(s.max*.35));
        s.hp+=repair;
        this.event('salvage',s,now,vec(...cargo[i]),repair);
      }
      if(distance(p,vec(14,-5,30))<7&&now-s.hit>2000)s.hp=Math.min(s.max,s.hp+1);
    }
    const dir=s.free?axes(s.body.rotation()).forward:direction(s.yaw,s.pitch);
    let target,rank=.93;
    for(const other of this.ships.values()){
      if(other===s||!other.hp||other.shield>now||other.id<0&&s.id<0||other.id>0&&!other.active)continue;
      const pos=other.body.translation(),d=distance(p,pos);
      if(d>65||d<.001)continue;
      const x=(pos.x-p.x)/d,y=(pos.y-p.y)/d,z=(pos.z-p.z)/d;
      const score=x*dir.x+y*dir.y+z*dir.z-d*.0004;
      if(score<=rank)continue;
      if(planets.some(([a,b,c,r])=>{
        const t=clamp((a-p.x)*x+(b-p.y)*y+(c-p.z)*z,0,d);
        return Math.hypot(p.x+x*t-a,p.y+y*t-b,p.z+z*t-c)<r;
      }))continue;
      target=other;rank=score;
    }
    s.lock=target?.id||0;
    const nova=target&&s.id>0&&now<s.launchUntil&&now>=s.novaAt;
    if(!nova&&(!(s.buttons&8)||now<s.next||(!target&&s.id<0)))return;
    if(nova){s.novaAt=now+novaDelay;s.launchUntil=0}
    s.next=now+(s.id<0?2100:310);
    s.shield=0;
    const end=target?.body.translation()||vec(p.x+dir.x*56,p.y+dir.y*56,p.z+dir.z*56);
    this.event(nova?'nova':'pulse',s,now,end,s.lock);
    if(target){
      this.event('impact',s,now,end,s.lock);
      this.hurt(target,s.id<0?4:(18+s.type*2+s.level*2)*(nova?10:1),now,s);
    }
  }
  step(now){
    const players=this.arena.players;
    for(const [key,end] of this.relaunch)if(end<=now)this.relaunch.delete(key);
    for(const p of players.values())if(!this.ships.has(p.id)){
      const game=this.arena.game;
      if(!game.player(p.identity).completed.launch)
        game.apply(p.identity,{give:{credits:5},once:true},'launch',now);
      const inv=game.player(p.identity).inventory;
      this.add(p.id,inv.active2&&inv.ship2?2:inv.active1&&inv.ship1?1:0,now,p.identity);
    }
    for(let i=1;i<=4;i++){
      const u=this.ships.get(-i);
      if(players.size+i>6){
        if(u){this.world.removeRigidBody(u.body);this.ships.delete(-i)}
      }else if(!u)this.add(-i,i%3,now);
    }
    this.events=this.events.filter(e=>now-e[6]<350);
    for(const s of this.ships.values()){
      if(!s.hp&&now>=s.wreck)this.spawn(s,now);
      s.shock=0;
    }
    for(let i=0;i<2;i++){
      // Only impulses applied by contact resolution count, not braking or thrusters.
      for(const s of this.ships.values())if(s.hp)s.before=this.steer(s,now);
      this.world.step();
      for(const s of this.ships.values())if(s.hp)
        s.shock=Math.max(s.shock,distance(s.before,s.body.linvel()));
    }
    for(const s of this.ships.values())if(s.hp){
      if(s.free){
        const f=axes(s.body.rotation()).forward;
        s.yaw=Math.atan2(f.x,-f.z);
        s.pitch=Math.atan2(f.y,Math.hypot(f.x,f.z));
      }
      const shock=s.shock;
      if(shock>9&&s.contact<now){
        this.event('collision',s,now);
        s.contact=now+700;
        this.hurt(s,Math.min(45,Math.floor(shock)),now);
      }
      if(s.hp)this.interact(s,now);
    }
  }
  snapshot(now){
    const ships=[];
    for(const s of this.ships.values()){
      const p=s.body.translation(),v=s.body.linvel();
      const row=[s.id,s.type,s.level,...xyz(p),round(s.yaw),round(s.pitch),s.hp,s.max,
        Math.round(s.energy),s.boost,s.lock,round(Math.max(0,s.wreck-now)/1000),s.assist,round(Math.hypot(v.x,v.y,v.z)),round(s.turn),s.kills];
      if(s.free){
        const q=s.body.rotation();
        row.push(precise(q.x),precise(q.y),precise(q.z),precise(q.w),round(s.spin),round(s.nod),s.strafe);
      }
      ships.push(row);
    }
    const loot=[];
    cargo.forEach((p,i)=>{if(this.cool[i]<=now)loot.push([i,...p])});
    const charge={};
    for(const s of this.ships.values())if(s.id>0)
      charge[s.id]=s.hp?clamp(Math.floor(100*(1-(s.novaAt-now)/novaDelay)),0,100):0;
    return {ships,loot,charge,events:this.events};
  }
  broadcast(now){
    const a=this.arena;
    const roster=a.rosterChanged||a.frame%150===0?Array.from(a.players.values(),({id,label,kind})=>({id,label,kind})):undefined;
    a.rosterChanged=false;
    const base=JSON.stringify({type:'frame',release:a.release,frame:a.frame,seconds:(now-a.state.epoch)/1000,
      roster,count:a.players.size,players:[],harvested:0,deliveries:0,gems:[],orbit:this.snapshot(now)});
    for(const {socket,identity} of a.players.values()){
      if(socket.readyState!==1||socket.bufferedAmount>65536)continue;
      const progress=JSON.stringify(a.game.snapshot(identity));
      try{socket.send(base.slice(0,-1)+',"progress":'+progress+'}')}catch{}
    }
  }
}
