import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocket} from 'ws';
import {defaults} from '../../packages/protocol/manifest.js';
import {motor} from './motor.mjs';

const jetpack={thrust:20,maxRiseSpeed:7,fuelSeconds:15,rechargeSeconds:30,maxHeight:24};
const idle={x:0,z:0,fast:false,jump:false};
test('jetpack needs takeoff, caps height, runs out and recharges on release',t=>{
  const sim=motor({movement:{jetpack}});
  t.after(()=>sim.dispose());
  sim.spawn(1,0,0);
  sim.run(1,{...idle,thrust:true});
  sim.tick(false);
  assert.deepEqual(sim.jetpack(1),{fuel:1,active:false});
  for(let i=0;i<460;i++){
    if(i%10===0)sim.run(1,{...idle,jump:i===0,thrust:true});
    sim.tick(false);
    if(i===448){
      assert.ok(Math.abs(sim.pose(1)[0]-24)<.001);
      assert.ok(sim.jetpack(1).active);
    }
  }
  assert.deepEqual(sim.jetpack(1),{fuel:0,active:false});
  assert.ok(sim.pose(1)[3]<0);
  sim.run(1,idle);
  for(let i=0;i<450;i++)sim.tick(false);
  assert.ok(Math.abs(sim.jetpack(1).fuel-.5)<1e-9);
  const {fuel}=sim.jetpack(1);
  sim.remove(1);
  sim.spawn(1,0,0);
  assert.equal(sim.jetpack(1).fuel,fuel);
  sim.remove(1);
  sim.tick(false);
  sim.spawn(1,0,0);
  assert.equal(sim.jetpack(1).fuel,1);
});

test('air steering and program registers are per actor, with bounded acceleration',t=>{
  const sim=motor({movement:{airAcceleration:0,program:{r0:['max','jump','r0'],ax:['mul','r0',1000]}}});
  t.after(()=>sim.dispose());
  sim.spawn(1,0,0);
  sim.spawn(2,0,4);
  sim.run(1,{...idle,jump:true,z:1});
  sim.tick(false);
  const [,vx,vz]=sim.pose(1);
  assert.ok(Math.abs(vx-80/60)<1e-6);
  assert.ok(Math.abs(vz-32/60)<1e-6);
  assert.equal(sim.pose(2)[1],0);
  assert.equal(sim.jetpack(1),undefined);
});

// Exercise both backends when a local host build is available. Never invoke cargo.
const root=fileURLToPath(new URL('.',import.meta.url));
const host=join(root,'../../target/release/chamber-host');
for(const native of [true,false])test(native?'native rejects SDK 5':'compat serves only public modules and simulates SDK 5',{
  skip:!existsSync(host)||(!native&&!existsSync(join(root,'../client/dist-live/index.html'))),
  timeout:15000
},async t=>{
  const data=mkdtempSync(join(tmpdir(),'chamber-sdk5-'));
  const child=spawn(host,[],{cwd:data,env:{PATH:process.env.PATH,CHAMBER_DATA:data,CHAMBER_SERVER_DIR:root,
    CHAMBER_BIND:'127.0.0.1:0',CHAMBER_COMPAT:native?'0':'1'},stdio:['ignore','pipe','inherit']});
  t.after(async()=>{
    if(child.exitCode===null&&child.kill())await once(child,'exit');
    rmSync(data,{recursive:true,force:true});
  });
  const [line]=await once(child.stdout,'data',{signal:t.signal});
  const origin=line.toString().trim().split(' ').at(-1);
  const health=await (await fetch(origin+'/health')).json();
  assert.deepEqual(health.sdk,native?[3,4]:[3,4,5]);
  const {key}=JSON.parse(readFileSync(join(data,'owner.json')));
  const post=async(route,body,auth='sdk5-test',cookie='',status=200)=>{
    const res=await fetch(origin+'/v1/'+route,{method:'POST',body:JSON.stringify(body),
      headers:{origin,cookie,authorization:'Bearer '+auth,'content-type':'application/json'},signal:t.signal});
    assert.equal(res.status,status,route);
    return res.json();
  };
  await post('creator/local-login',{scope:'owned',digest:createHash('sha256').update('sdk5-test').digest('hex')},key);
  const {id:world}=await post('creator/mcp-create',{name:'Test'});
  const {job}=await post('creator/start',{world,base:0,prompt:'Test movement'});
  const project={'scene.js':'export function render(){}','release.js':'export const version=1','server.json':'{"sdk":5,"actions":{}}'};
  const draft={world,job,manifest:defaults,project};
  if(native){
    await post('creator/submit',draft,key,'',400);
    project['server.json']='{"sdk":3,"actions":{}}';
    await post('creator/submit',draft,key);
    return;
  }
  project['world.json']='{"sdk":2,"rules":{},"assets":"none","colliders":[]}';
  project['server/physics.json']=JSON.stringify({jetpack});
  project['client/ui.js']='export const ui=1';
  await post('creator/submit',draft,key);
  await post('creator/release',{world,job});
  const cookie=(await fetch(origin+'/v1/session')).headers.get('set-cookie').split(';')[0];
  const {ticket}=await post('creator/mcp-invite',{world});
  await post('join',{ticket},'',cookie);
  const {files}=await post('environment',{world,version:1},'',cookie);
  assert.deepEqual(Object.keys(files).sort(),['client/ui.js','release.js','scene.js','world.json']);
  const ws=new WebSocket(origin.replace('http','ws')+'/v1/live/'+world,{origin,headers:{cookie}});
  t.after(()=>ws.terminate());
  await once(ws,'open',{signal:t.signal});
  ws.send(JSON.stringify({...idle,type:'run',seq:1,jump:true,thrust:true}));
  for(;;){
    const [raw]=await once(ws,'message',{signal:t.signal});
    const frame=JSON.parse(raw);
    if(!frame.player?.jetpack?.active)continue;
    assert.ok(frame.player.jetpack.fuel<1);
    assert.equal(frame.release.manifest.project,undefined);
    break;
  }
});
