import test from 'node:test';
import assert from 'node:assert/strict';
import Matter from 'matter-js';
import {Coast} from './runtime.js';
import {keys,controls,lots,nameplate,separate} from './shared.js';

function run(n=1){
  const c=new Coast(),events=[],frames=[];
  let time=Date.now();
  for(let j=0;j<n;j++){
    c.join({readyState:1,send(data){
      const m=JSON.parse(data);
      if(m.type==='frame'){frames[j]=m;events.push(...m.coast.events)}
      else assert.equal(m.type,'welcome');
    }});
  }
  const tick=(count=1)=>{
    for(let i=0;i<count;i++)c.step(time+=1000/30);
  };
  const input=(id,buttons=0,x=0,z=0,yaw=0)=>{
    c.input(id,JSON.stringify({type:'run',seq:c.players.get(id).seq+1,x,z,yaw,buttons}),time);
  };
  tick(2);
  return {c,events,frames,tick,input,p:c.players.get(1)};
}
test('presence counts distinct identities without exposing them or counting traffic',()=>{
  const {c,frames,tick}=run(0);
  const socket={readyState:1,send:data=>frames.push(JSON.parse(data))};
  const human={identity:'private-key',label:'Sunny'};
  c.join(socket,true,human);c.join(socket,true,human);
  c.join(socket,false,{identity:'private-agent',kind:'agent',label:'Max by @Sunny'});
  tick(10); // First streaming pass after joining an empty runtime.
  const frame=frames.at(-1);
  assert.deepEqual(frame.presence,{humans:1,agents:1,players:3});
  assert.ok(frame.coast.people.length>0);
  assert.equal(JSON.stringify(frame).includes('private-'),false);
  assert.equal(nameplate('Sunny','human',true).text,'@Sunny · Human');
  assert.equal(nameplate('Sunny','human',true,true).text,'You · Human');
  assert.equal(nameplate('Max by @Sunny','agent',false).role,'Agent');
  assert.equal(nameplate('Driver','npc').role,'NPC');
  assert.equal(nameplate('Rider','human',false).role,'Guest');
});
test('broadcast roster only on membership changes and periodic refresh',()=>{
  const {c,frames,tick}=run(2);
  assert.equal(frames[0].roster.length,2);
  tick(2);
  assert.equal(frames[0].roster,undefined);
  c.leave(2);tick(2);
  assert.equal(frames[0].roster.length,1);
  tick(54);
  assert.equal(frames[0].roster.length,1);
});
test('Chamber rejects stale and malformed city commands',()=>{
  const good={type:'run',seq:7,x:0,z:1,yaw:0,buttons:1};
  assert.ok(controls(JSON.stringify(good),6));
  assert.equal(controls(JSON.stringify(good),7),undefined);
  for(const changed of [{x:90},{yaw:null},{buttons:-1},{type:'state'},{seq:1.3}]){
    assert.equal(controls(JSON.stringify({...good,...changed}),0),undefined);
  }
});
test('two seats requested simultaneously: single driver, transfers on exit',()=>{
  const {c,p,frames,tick,input}=run(2);
  p.chaseAt=Infinity; // Keep the same vehicle nearest both players.
  input(1,keys.enter);input(2,keys.enter);tick(2);
  assert.ok(p.car);assert.equal(c.players.get(2).car,null);
  assert.deepEqual(frames[0].coast.actors,frames[1].coast.actors);
  assert.ok(frames[1].coast.cars.some(car=>car[11]?.[0]==='enter'));
  assert.equal(p.car.door.mode,'enter');
  const original=p.car;
  input(1);input(2);tick(35);input(1,keys.enter);input(2,keys.enter);tick();
  assert.equal(p.car.door.mode,'exit');
  assert.notEqual(c.players.get(2).car,p.car);
  input(2);tick(35);input(2,keys.enter);tick();
  assert.equal(c.players.get(2).car?.id,original.id);assert.equal(p.car,null);
  c.leave(2);c.leave(1);assert.equal(c.cars.size,0);
  assert.equal(Matter.Composite.allBodies(c.engine.world).length,0);
});
for(const npc of [false,true])test(`vehicle contact: ${npc?'pedestrian':'player'} falls once, clears the chassis and recovers`,()=>{
  const {c,p,tick,input,frames,events}=run(2);
  input(1,keys.enter);tick(36);
  const person=npc?c.people[0]:c.players.get(2);
  if(npc)Object.assign(person,{lane:5.55,base:-2,age:49});
  Matter.Body.setPosition(person.body,{x:5.55,y:-2});
  for(let i=0;i<60&&!person.fall;i++){input(1,0,0,1);tick()}
  assert.ok(person.fall);
  const sample=f=>npc?f.coast.people.find(o=>o[0]===person.id)[4]:f.coast.actors[1][10];
  tick(3);
  assert.ok(sample(frames[0])[3]>5.5);
  assert.deepEqual(sample(frames[0]),sample(frames[1]));
  input(1,keys.enter);tick(3);
  assert.ok(events.some(e=>e.type==='slow'));
  for(let i=0;i<48;i++){
    tick();
    assert.ok(!separate(person.x,person.z,p.car,1.08));
  }
  assert.equal(events.filter(e=>e.type==='tumble'&&e[npc?'npc':'id']===person.id).length,2);
  tick(22);assert.equal(person.fall,null);
});
test('patrol opens its door, dismounts and pursues on foot without adding a player',()=>{
  const {c,tick,input,frames}=run();
  input(1,keys.enter);tick(40);input(1);tick();input(1,keys.enter);
  let opened=false;
  for(let i=0;i<120&&!c.extras.size;i++){
    tick();
    if(frames[0].coast.cars.some(v=>v[11]?.[0]==='patrol'))opened=true;
  }
  assert.ok(opened);tick(5);
  assert.ok(frames[0].coast.people.some(o=>o[5]&&o[6]>0));
  assert.equal(c.presence().players,1);
  c.leave(1);
  assert.equal(c.extras.size,0);
});
test('traffic driver steps out before the seat changes hands',()=>{
  const {c,tick,input,p}=run();
  const car=[...c.cars.values()].find(v=>v.x===5.94);
  car.traffic=true;
  input(1,keys.enter);tick();
  assert.equal(car.door.mode,'driver');assert.equal(p.car,null);
  tick(34);assert.equal(car.door.mode,'enter');assert.equal(p.car,car);
  const walker=c.people.find(o=>o.outfit===car.id);
  assert.ok(walker&&!car.traffic);assert.equal(c.presence().players,1);
});
test('jump returns to surface; sprint stops after input timeout',()=>{
  const {p,tick,input}=run();
  input(1,keys.jump|keys.sprint,0,1);tick(9);
  assert.ok(p.y>1);assert.ok(p.speed>7);
  tick(22);assert.equal(p.y,0);assert.equal(p.speed,0);
});
test('car pops once, ejects driver, observers see same explosion',()=>{
  const {c,tick,input,p,events}=run(2);
  input(1,keys.enter);tick(2);const v=p.car;
  for(let i=0;i<4;i++){input(2,keys.fire,0,0,1.06);tick(8)}
  assert.equal(v.hp,0);assert.equal(p.hp,35);assert.equal(p.car,null);
  assert.equal(events.filter(e=>e.type==='boom').length,2);
  input(2);tick(310);assert.equal(v.hp,100);assert.equal(c.players.size,2);
});
test('knockout and respawn, reward cannot be replayed',()=>{
  const {c,tick,input,p}=run(2);
  for(let i=0;i<3;i++){input(2,keys.punch,0,0,1.57);tick(13)}
  input(2);assert.equal(p.hp,0);assert.equal(c.players.get(2).cash,100);
  tick(97);assert.equal(p.hp,100);
});
test('drive a gate then complete route, world record survives restart',()=>{
  const {c,p,tick,input,frames}=run();
  input(1,keys.enter);tick(36);
  for(let j=0;j<10;j++){input(1,0,0,1);tick(9)}
  assert.equal(p.stage,1);assert.equal(p.cash,100);
  for(let j=0;j<2;j++){
    input(1);tick(2);
    const [x,y]=frames[0].coast.gate;
    Matter.Body.setPosition(p.car.body,{x,y});p.car.speed=0;tick(2);
  }
  assert.equal(p.stage,0);assert.equal(p.cash,700);assert.equal(c.state.deliveries,1);
  assert.equal(new Coast(structuredClone(c.state)).state.record,700);
});
test('streaming across zero evicts distant blocks and retains a stable layout',()=>{
  const {c,p,tick}=run();
  const start=lots(-1,-2);
  for(let i=-20;i<20;i++){
    Matter.Body.setPosition(p.body,{x:i*80+3,y:i*80+10});tick(10);
    assert.equal(c.chunks.size,9);assert.ok(c.cars.size<60);
  }
  assert.deepEqual(start,lots(-1,-2));
});
test('sprint ramps up, preserves airborne momentum and brakes after landing',()=>{
  const {p,tick,input}=run();
  input(1,keys.sprint,0,1);tick();
  assert.ok(p.speed>0&&p.speed<2);
  tick(7);assert.ok(p.speed>8);
  input(1,keys.jump|keys.sprint,0,1);tick();
  input(1,0,0,-1);tick(4);
  assert.ok(p.y>0&&p.body.velocity.y<0);
  input(1);tick(26);
  assert.equal(p.y,0);assert.equal(p.speed,0);
});
test('steering centres gradually, handbrake stops the car without reversing',()=>{
  const {p,tick,input}=run();
  input(1,keys.enter);tick(36);
  input(1,0,0,1);tick(9);
  input(1,0,1,1);tick(2);
  const {car}=p;
  assert.ok(car.steer>0&&car.steer<1);
  const speed=car.speed;
  input(1,keys.jump);tick(3);
  assert.equal(car.steer,0);assert.ok(car.speed<speed);
  input(1,keys.jump);tick(10);
  assert.ok(Math.abs(car.speed)<.02);
});
test('solid facades stop a pulse and protect a player behind the block',()=>{
  const {c,tick,input,p,events}=run(2);
  const other=c.players.get(2);
  for(const [o,x,z] of [[p,12,30],[other,41,30]]){
    Matter.Body.setPosition(o.body,{x,y:z});o.x=x;o.z=z;
  }
  c.stream();c.chunks.forEach(chunk=>chunk.people=[]);
  input(1,keys.fire,0,0,Math.PI/2);tick(2);
  const hit=events.find(e=>e.type==='fire');
  assert.ok(hit.blocked&&!hit.hit);
  assert.equal(hit.tx,15);assert.equal(other.hp,100);
});
test('the first occupied footprint absorbs the hit even with a target behind it',()=>{
  const {c,tick,input,p,events}=run(3);
  for(const [i,o] of [...c.players.values()].entries()){
    o.x=p.x;o.z=12-i*5;Matter.Body.setPosition(o.body,{x:o.x,y:o.z});
  }
  input(1,keys.fire);tick(2);
  assert.equal(c.players.get(2).hp,75);
  assert.equal(c.players.get(3).hp,100);
  assert.equal(events.find(e=>e.type==='fire').victim,2);
});
