// Disposable acceptance host for an inspected SDK 4 duel. No production URL or owner key is accepted.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {core} from '../../packages/protocol/node-core.js';
import {project} from '../world-mcp/project.js';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright');
const bin=fileURLToPath(new URL('../../target/release/chamber-host',import.meta.url));
const mcp=fileURLToPath(new URL('../world-mcp/server.js',import.meta.url));
const include=['server.json'];

async function waitUntil(test,label){
  for(let i=0;i<200;i++){
    if(test())return;
    await sleep(50);
  }
  throw Error('Timeout: '+label);
}

export async function match(root,inspected){
  const files=await project(root,{include});
  const spec=JSON.parse(files['server.json']);
  assert.equal(spec.sdk,4);
  assert.equal(spec.race.gates.length,5);
  const score=core({op:'apply',rule:{},player:{inventory:{score:34}},shared:{score:6},
    position:spec.race.gates.at(-1),program:spec.programs.finish,now:1000});
  assert.equal(score.player.inventory.score,51);
  assert.equal(score.shared.score,7);

  const storage=mkdtempSync(join(tmpdir(),'chamber-db-'));
  const shots=mkdtempSync(join(tmpdir(),'chamber-shots-'));
  const client=new Client({name:'solo-acceptance',version:'1'});
  const errors=[];
  let child,origin,browser;
  console.log('Screenshots:',shots);
  async function start(){
    child=spawn(bin,[],{cwd:storage,env:{PATH:'',CHAMBER_DATA:storage,CHAMBER_BIND:origin?new URL(origin).host:'127.0.0.1:0'},
      stdio:['ignore','pipe','inherit']});
    const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(10000)});
    origin=line.toString().trim().split(' ').at(-1);
    assert.equal(new URL(origin).hostname,'127.0.0.1');
    assert.equal((await (await fetch(origin+'/health')).json()).runtime,'rust');
  }
  async function stop(){
    if(child?.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit')}
  }
  async function call(name,args={}){
    const r=await client.callTool({name,arguments:args});
    if(r.isError)throw Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  }
  try{
    await start();
    await client.connect(new StdioClientTransport({command:process.execPath,args:[mcp,origin,root,'new'],
      env:{CHAMBER_OWNER_FILE:join(storage,'owner.json')}}));
    assert.equal((await call('login')).scope,'new');
    assert.deepEqual((await call('worlds')).worlds,[]);
    const {id:world}=await call('create',{name:'Switchlight'});
    assert.equal((await call('inspect',{include})).fingerprint,inspected);
    const {job}=await call('stage',{include,world,base:0,fingerprint:inspected,note:'Disposable solo conversion'});
    const draft=await call('review',{world,draft:true});
    assert.equal(draft.fingerprint,inspected);
    assert.equal(draft.job,job);
    assert.equal(draft.base,0);
    const live=await call('release',{world,job,base:0,confirm:true});
    assert.equal(live.synced,true);
    assert.equal(live.version,1);
    assert.equal((await call('review',{world})).fingerprint,inspected);
    browser=await chromium.launch();
    const users=[];
    for(const width of [1320,390]){
      const touch=width===390;
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:touch});
      page.setDefaultTimeout(16000);
      page.on('pageerror',e=>errors.push(e.message));
      const game=page.frameLocator('.game-live.active');
      const canvas=game.locator('canvas');
      const user={page,canvas,touch,ready:game.locator('#ready')};
      const track=ws=>ws.on('framereceived',({payload})=>{
        const frame=JSON.parse(payload);
        if(frame.type==='welcome')user.id=frame.id;
        if(frame.type==='frame')user.frame=frame;
        if(payload.includes('0061736d')||payload.includes('server.json'))errors.push('Private rule in frame');
      });
      page.once('websocket',track);
      user.track=track;
      const {url}=await call('invite',{world});
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForURL(origin+'/?world='+world);
      await canvas.waitFor();
      const ticket=new URLSearchParams(new URL(url).hash.slice(1)).get('invite');
      assert.equal((await page.request.post(origin+'/v1/join',{headers:{origin},data:{ticket}})).status(),403);
      users.push(user);
    }
    await call('logout');
    const [desktop,mobile]=users;
    assert.notEqual(desktop.id,mobile.id);
    // A third tab of the same account cannot declare itself the winner.
    await desktop.page.evaluate(async world=>{
      const ws=new WebSocket(location.origin.replace('http','ws')+'/v1/live/'+world);
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{ws.close();reject(Error('Missing extra tab frame'))},8000);
        let observed=0;
        ws.onerror=()=>reject(Error('Extra tab failed'));
        ws.onmessage=({data})=>{
          const f=JSON.parse(data);
          if(f.type==='welcome'){
            ws.send(JSON.stringify({type:'action',version:1,seq:1,name:'win',score:999}));
          }else if(f.type==='frame'&&f.count===3&&++observed>=3){
            clearTimeout(timeout);
            ws.close();
            if(f.race.phase!=='waiting'||f.progress.inventory.wins||f.progress.inventory.score||f.progress.shared.score)reject(Error('Untrusted award'));
            else resolve();
          }
        };
      });
    },world);
    await waitUntil(()=>users.every(u=>u.frame.count===2),'extra tab left');
    const trigger=(user,locator,options)=>user.touch?locator.tap(options):locator.click(options);
    const phase=(name)=>waitUntil(()=>users.every(u=>u.frame?.race?.phase===name),name);
    async function target(user,index){
      const targets=JSON.parse(await user.canvas.getAttribute('data-targets'));
      assert.equal(targets.length,5);
      const [x,y]=targets[index];
      await trigger(user,user.canvas,{position:{x,y}});
    }
    for(const [i,winner] of [mobile,desktop].entries()){
      const other=users.find(u=>u!==winner);
      await trigger(other,other.ready);
      await phase('waiting');
      await trigger(winner,winner.ready);
      await phase('countdown');
      await phase('racing');
      const cleared=(u,id)=>u.frame.race.racers.find(r=>r[0]===id)?.[1];
      // Click the end first. The authority must see movement but not a finish.
      await target(other,4);
      const [x,z]=other.frame.race.gates[4];
      await waitUntil(()=>winner.frame.players.some(([id,a,b])=>id===other.id&&Math.hypot(a-x,b-z)<1.3),'peer movement');
      assert.equal(cleared(winner,other.id),0);
      await target(other,0);
      await waitUntil(()=>cleared(winner,other.id)===1,'first relay');
      for(let gate=0;gate<5;gate++){
        await target(winner,gate);
        await waitUntil(()=>users.every(u=>cleared(u,winner.id)===gate+1),'relay '+gate);
        if(gate===1&&i===0)for(const u of users){
          const colors=await u.canvas.evaluate(c=>new Set(new Uint32Array(c.getContext('2d').getImageData(0,0,c.width,c.height).data.buffer)).size);
          assert.ok(colors>15,'blank circuit');
          await u.page.screenshot({path:join(shots,u.touch?'mobile.png':'desktop.png')});
        }
      }
      await phase('finished');
      for(const u of users){
        const f=u.frame;
        assert.equal(f.race.winnerId,winner.id);
        assert.equal(f.race.last.round,i+1);
        assert.equal(f.progress.shared.score,i+1);
        const won=i===1||u===winner;
        assert.equal(f.progress.inventory.score??0,won?17:0);
        assert.equal(f.progress.inventory.wins??0,won?1:0);
        assert.deepEqual(f.race.last,winner.frame.race.last);
        await u.page.frameLocator('.game-live.active').locator('canvas[data-phase="finished"]').waitFor();
        assert.equal(await u.canvas.getAttribute('data-winner'),f.race.last.label);
      }
      console.log('Round',i+1,winner.touch?'touch':'desktop','winner; both clients agree');
    }
    const last=desktop.frame.race.last;
    for(const u of users){await u.page.goto('about:blank');u.frame=null}
    await stop();
    await start();
    for(const u of users){
      u.page.once('websocket',u.track);
      await u.page.goto(origin+'/?world='+world);
      await u.canvas.waitFor();
      await waitUntil(()=>u.frame?.race?.phase==='finished','restored result');
      assert.deepEqual(u.frame.race.last,last);
      assert.equal(u.frame.race.winnerId,null);
      assert.equal(u.frame.progress.inventory.score,17);
      assert.equal(u.frame.progress.inventory.wins,1);
      assert.equal(u.frame.progress.shared.score,2);
      assert.equal(await u.canvas.getAttribute('data-wins'),'1');
    }
    assert.deepEqual(errors,[]);
    console.log('Restored both players, round 2, 17 points each and shared 2 from SQLite');
  }finally{
    await browser?.close();
    await client.close();
    await stop();
    rmSync(storage,{force:true,recursive:true});
  }
}
