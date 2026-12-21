import {movementSpec} from './motion.js';
// Only the host interprets this file. No JS, SQL or user-selected storage keys.
const key = s => typeof s === 'string' && /^[a-z][a-z0-9_]{0,31}$/.test(s) && !Object.hasOwn(Object.prototype,s);
const int = (v,min,max) => Number.isSafeInteger(v) && v>=min && v<=max;
const object = x => x && typeof x==='object' && !Array.isArray(x);
const fields = (x,names) => object(x) && Object.keys(x).every(k=>names.includes(k));
const bag = x => object(x) && Object.keys(x).length<=16 &&
  Object.entries(x).every(([k,n])=>key(k)&&int(n,1,1000000));
function rule(r, pickup=false){
  return fields(r,pickup?['give','xp','shared']:['cost','give','xp','shared','requiresXp','requiresShared','spendShared','limitShared','near','cooldownMs','once']) &&
    ['cost','give','shared','requiresShared','spendShared','limitShared'].every(k=>r[k]===undefined || bag(r[k])) &&
    (r.xp===undefined || int(r.xp,1,1000000)) &&
    (r.requiresXp===undefined || int(r.requiresXp,0,1e9)) &&
    (r.once===undefined || typeof r.once==='boolean') &&
    (r.cooldownMs===undefined || int(r.cooldownMs,250,86400000)) &&
    (r.near===undefined || (Array.isArray(r.near) && r.near.length===3 &&
      r.near.every(n=>Number.isFinite(n)&&Math.abs(n)<=54) && r.near[2]>0));
}
function zones(rows,door){
  return rows===undefined || (Array.isArray(rows)&&rows.length<=32&&rows.every(row=>
    Array.isArray(row)&&row.length===(door?4:3)&&row.every(Number.isFinite)&&
    Math.abs(row[0])<=47&&Math.abs(row[1])<=47&&
    (door ? Math.abs(row[2])<=7&&row[3]>=.75&&row[3]<=3 : row[2]>=.1&&row[2]<=8)));
}
export function serverSpec(files) {
  if(!Object.hasOwn(files,'server.json')){
    if(Object.hasOwn(files,'server/physics.json'))throw Error('Movement requires server.json');
    return null;
  }
  const def=JSON.parse(files['server.json']);
  const v4=def?.sdk===4;
  const v5=def?.sdk===5;
  if((v4 || (v5 && def.programs!==undefined))&&((v4&&!fields(def,['sdk','actions','programs','race']))||!object(def.programs)||
    !Object.keys(def.programs).length||Object.keys(def.programs).length>8||
    !Object.entries(def.programs).every(([k,hex])=>key(k)&&typeof hex==='string'&&
      hex.length<=8192&&/^0061736d01000000(?:[a-f0-9]{2})+$/.test(hex)&&
      (def.race?k==='finish':Object.hasOwn(def.actions??{},k)))))
    throw Error('Invalid SDK 4 program');
  // Validate the same gameplay contract for SDK 5, including special modes.
  const s=v4?{sdk:3,actions:def.actions,race:def.race}:v5?{...def,sdk:3}:def;
  if(v5)delete s.programs;
  if(!fields(s,['sdk','harvest','actions','automatic','agents','sites','pickupSeconds','mode','race','doors','medkits']) || s.sdk!==3 ||
    (s.race!==undefined && (!fields(s,['sdk','actions','race']) || Object.hasOwn(files,'world.json') ||
      !fields(s.actions,[]) || !fields(s.race,['gates','countdownMs']) ||
      !int(s.race.countdownMs,1000,5000) || !Array.isArray(s.race.gates) ||
      !int(s.race.gates.length,2,24) || !s.race.gates.every((g,i,a)=>Array.isArray(g) &&
        g.length===2 && g.every(v=>Number.isFinite(v)&&Math.abs(v)<=9) &&
        (!i || Math.hypot(g[0]-a[i-1][0],g[1]-a[i-1][1])>=3)))) ||
    ((s.doors!==undefined||s.medkits!==undefined) &&
      (s.mode!=='pulse'||!s.actions?.manual_aim||!zones(s.doors,true)||!zones(s.medkits,false))) ||
    (s.mode!==undefined && !['pulse','relay','orbit'].includes(s.mode)) ||
    (s.pickupSeconds!==undefined && !int(s.pickupSeconds,1,300)) ||
    (s.sites!==undefined && (!Array.isArray(s.sites)||s.sites.length%24!==0||!int(s.sites.length,24,192)||
      !s.sites.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=47)))) ||
    (s.agents!==undefined && typeof s.agents!=='boolean') ||
    (s.harvest!==undefined && !(Array.isArray(s.harvest)
      ? int(s.harvest.length,1,24) && s.harvest.every(entry=>rule(entry,true))
      : rule(s.harvest,true))) ||
    !object(s.actions) || Object.keys(s.actions).length>32 ||
    !Object.entries(s.actions).every(([id,r])=>key(id)&&rule(r)) ||
    (s.automatic!==undefined && (!Array.isArray(s.automatic) || s.automatic.length>32 ||
      new Set(s.automatic).size!==s.automatic.length || !s.automatic.every(name=>{
        const r=s.actions[name];
        return key(name) && Object.hasOwn(s.actions,name) && r.near &&
          (Object.keys(r.cost??{}).length || Object.keys(r.spendShared??{}).length);
      }))))
    throw Error('Invalid server.json. Check SDK 3 rules in SDK.md.');
  const movement=movementSpec(files,def);
  return movement?{...def,movement}:def;
}

const contains=(bag,needs)=>Object.entries(needs??{}).every(([k,n])=>(bag[k]??0)>=n);
function change(bag,delta,sign=1){
  for(const [k,n] of Object.entries(delta??{})){
    bag[k]=(bag[k]??0)+sign*n;
    if(!bag[k])delete bag[k];
  }
  return Object.keys(bag).length<=128 && Object.values(bag).every(n=>n<=1e9);
}

// One instance per world. The storage adapter must commit synchronously or throw.
export class Game {
  constructor(spec,store,core){
    this.core=core;
    this.spec=spec;
    this.store=store;
    this.shared=store.load('shared')??{};
    this.online=new Map();
    this.nextCheck=new Map();
    this.auto=new Set(spec.automatic);
  }
  player(id){
    if(!this.online.has(id))this.online.set(id,this.store.load('player:'+id)??{inventory:{},xp:0,until:{},completed:{}});
    return this.online.get(id);
  }
  snapshot(id){
    const {inventory,xp,completed}=this.player(id);
    return {inventory,xp,completed,shared:this.shared};
  }
  site(slot,elapsed){
    const sites=this.spec.sites;
    if(!sites)return;
    // A slot owns one point per bank. Only its own pickup changes its location.
    const bank=Math.floor(elapsed/(this.spec.pickupSeconds??30))%(sites.length/24);
    return sites[slot+24*bank];
  }
  harvest(id,now,world,slot){
    const rules=this.spec.harvest;
    // Only the simulation supplies the pickup slot, never the incoming action.
    const reward=Array.isArray(rules) ? rules[slot%rules.length] : rules;
    return reward && this.apply(id,reward,null,now,world);
  }
  available(id,name,x,z,now){
    if(!key(name)||this.auto.has(name)||!Object.hasOwn(this.spec.actions,name))return false;
    const r=this.spec.actions[name];
    if(r.near && !(Math.hypot(x-r.near[0],z-r.near[1])<=r.near[2]))return false;
    // Evaluate the same bounded program on a snapshot. Never commit a preview.
    const preview=new Game(this.spec,{load:()=>null,commit(){}},this.core);
    preview.shared=structuredClone(this.shared);
    preview.online.set(id,structuredClone(this.player(id)));
    return !!preview.action(id,name,x,z,now);
  }
  action(id,name,x,z,now){
    if(!key(name)||this.auto.has(name)||!Object.hasOwn(this.spec.actions,name))return false;
    const r=this.spec.actions[name];
    if(r.near && !(Math.hypot(x-r.near[0],z-r.near[1])<=r.near[2]))return false;
    return this.apply(id,r,name,now,undefined,[x,z]);
  }
  // Prefer the first affordable recipe at a station. A failed capped recipe
  // falls through without charging. All bodies of one account share the delay.
  visit(id,x,z,now){
    if((this.nextCheck.get(id)??0)>now)return;
    for(const name of this.auto){
      const r=this.spec.actions[name],[a,b,radius]=r.near;
      if(Math.hypot(x-a,z-b)<=radius && this.apply(id,r,name,now)){
        this.nextCheck.set(id,now+Math.max(500,r.cooldownMs??1000));
        return name;
      }
    }
  }
  destinations(id,now){
    const {inventory,completed,until,xp}=this.player(id);
    const goals=[];
    for(const name of this.auto){
      const r=this.spec.actions[name],[x,z]=r.near;
      if(completed[name]||until[name]>now||xp<(r.requiresXp??0)||!contains(inventory,r.cost)||
        !contains(this.shared,r.requiresShared)||!contains(this.shared,r.spendShared)||
        goals.some(g=>g.x===x && g.z===z))continue;
      if(Object.entries(r.limitShared??{}).some(([k,n])=>
        (this.shared[k]??0)+(r.shared?.[k]??0)-(r.spendShared?.[k]??0)>n))continue;
      goals.push({x,z});
    }
    return goals;
  }
  apply(id,r,name,now,world,position){
    const program=this.spec.programs?.[name??'finish'];
    if(this.core){
      const result=this.core({op:'apply',player:this.player(id),shared:this.shared,rule:r,name,now,program,position});
      if(!result)return false;
      const {player,shared}=result;
      this.store.commit('player:'+id,player,r.shared||r.spendShared||program?shared:null,world);
      this.online.set(id,player);
      this.shared=shared;
      return true;
    }
    if(program)return false;
    const old=this.player(id);
    if((name && (old.completed[name] || old.until[name]>now)) ||
        old.xp<(r.requiresXp??0) || !contains(this.shared,r.requiresShared) ||
        !contains(this.shared,r.spendShared) || !contains(old.inventory,r.cost))return false;
    const next=structuredClone(old), shared={...this.shared};
    change(next.inventory,r.cost,-1);
    change(shared,r.spendShared,-1);
    if(!change(next.inventory,r.give)||!change(shared,r.shared))return false;
    if(Object.entries(r.limitShared??{}).some(([k,max])=>(shared[k]??0)>max))return false;
    next.xp=Math.min(1e9,next.xp+(r.xp??0));
    if(name){
      for(const [k,t] of Object.entries(next.until))if(t<=now)delete next.until[k];
      if(r.once)next.completed[name]=true;
      else next.until[name]=now+(r.cooldownMs??1000);
      if(Object.keys(next.completed).length>128||Object.keys(next.until).length>128)return false;
    }
    this.store.commit('player:'+id,next,r.shared||r.spendShared?shared:null,world);
    this.online.set(id,next);
    this.shared=shared;
    return true;
  }
}
