// Run after the client build, on a disposable local PostgreSQL cluster and local D1.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { roomPath, mutationRoutes } from '../packages/protocol/index.js';
import { postgres } from '../packages/storage/postgres.js';

const dir = mkdtempSync(join(tmpdir(), 'studio-test-'));
const keys = {};
const grants = JSON.stringify(['owner','admin','player','viewer','agent','expired','other'].map(name => {
  const key = keys[name] = randomBytes(32).toString('hex');
  return { role: ['expired','other'].includes(name) ? 'owner' : name,
    world: name === 'other' ? 'other' : 'default', expires: name === 'expired' ? 1 : Date.now()+120000,
    hash: createHash('sha256').update(key).digest('hex') };
}));
const pg = join(dir,'pg');
const database = 'postgres://studio@localhost/postgres?host=' + encodeURIComponent(dir);
const wrangler = 'node_modules/.bin/wrangler';
const edge = {cwd:'apps/worker'};
const children = [];
function start(name, args, options) {
  const child = spawn(name, args, { ...options, detached:true, stdio:['ignore','ignore','inherit'] });
  children.push(child);
  return child;
}
async function run(port, child) {
  const base = 'http://127.0.0.1:' + port;
  const ws = base.replace('http:', 'ws:');
  for (let i=0; i<120; i++) {
    assert.equal(child.exitCode,null,'Server exited');
    if (await fetch(base+'/health').then(r=>r.ok,()=>false)) break;
    await sleep(250);
  }
  assert.equal(child.exitCode,null);
  const request = (name, path, body, extras={}) => fetch(base + '/api/' + path, {
    method:body ? 'POST' : 'GET', body,
    headers:{...(name ? {Authorization:'Bearer '+keys[name]} : {}), 'Content-Type':'application/json', ...extras},
  });
  for (const user of [null,'other','expired']) assert.equal((await request(user,'state')).status,401);
  assert.equal((await request('owner','state?world=other')).status,403);
  assert.equal((await request('owner','state',null,{Origin:'https://invalid.example'})).status,403);
  assert.equal((await request('owner','dev-terminal/start','{}')).status,404);
  assert.equal((await request('owner','sync/batch','x'.repeat(1048577))).status,413);
  for (const role of ['admin','viewer','player','agent']) {
    for (const path of [...mutationRoutes.keys()].map(p=>p.slice(5)).concat(['sync/batch','fs/upsert','ai/next-action']))
      assert.equal((await request(role,path,'{"role":"owner"}')).status,403,role+' '+path);
    assert.equal((await request(role,'agents/example/fs')).status,403);
  }
  const env = {...process.env, STUDIO_TEST_KEY:keys.owner, TEST_SERVER:ws};
  execFileSync(process.execPath,['scripts/check-store.mjs',base],{env,stdio:'inherit'});
  const state = await (await request('viewer','state')).json();
  assert.deepEqual(Object.keys(state).sort(),['agents','ok']);
  assert.equal((await request('agent','state')).status,403);
  const admission = (role, world='default') => new Promise((resolve,reject) => {
    const socket = new WebSocket(ws+roomPath(world,'meadow'), role ? ['gnt.studio.v1','key.'+keys[role]] : []);
    const timer = setTimeout(()=>reject(Error('Socket timed out')),5000);
    socket.onopen = () => { clearTimeout(timer); socket.close(); resolve(true); };
    socket.onerror = () => { clearTimeout(timer); resolve(false); };
  });
  for (const role of [null,'other','expired','viewer']) assert.equal(await admission(role),false);
  assert.equal(await admission('owner','other'),false);
  for (const role of ['player','agent','admin']) assert.ok(await admission(role));
  execFileSync(process.execPath,['--test','apps/server/rooms.test.mjs'],{env,stdio:'inherit'});
  if (process.env.PLAYWRIGHT_PATH && port===18790) {
    const {chromium} = await import(process.env.PLAYWRIGHT_PATH);
    const browser = await chromium.launch({channel:'chrome'});
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e=>errors.push(e.message));
      page.on('response', r => { if (!r.ok()) console.log(r.status(), new URL(r.url()).pathname); });
      page.on('console', msg=>{if(msg.type()==='error') console.log(msg.text().slice(0,180));});
      await page.goto(base);
      await page.fill('#access',keys.expired);
      await page.locator('dialog button').click();
      await page.locator('dialog output').filter({hasText:'Access denied'}).waitFor();
      await page.fill('#access',keys.owner);
      const welcome = new Promise(resolve => page.on('websocket', socket =>
        socket.on('framereceived', f => { if (JSON.parse(f.payload).type==='welcome') resolve(true); })));
      await page.locator('dialog button').click();
      await page.locator('dialog').waitFor({state:'detached',timeout:45000});
      assert.ok(await Promise.race([welcome, sleep(20000,false,{ref:false})]));
      assert.deepEqual(errors,[]);
      console.log('Chrome Studio login and socket passed');
    } finally { await browser.close(); }
  }
  if (port===18787) {
    let status;
    for (let i=0;i<181 && status!==429;i++) status=(await request('owner','session')).status;
    assert.equal(status,429);
  }
  console.log('Studio access passed', base);
}
let ready = false;
try {
  execFileSync('initdb',['-D',pg,'-U','studio','-A','trust','--no-locale','-E','UTF8']);
  execFileSync('pg_ctl',['-D',pg,'-l',join(dir,'pg.log'),'-o',"-h '' -k "+dir,'-w','start']);
  ready = true;
  await run(18787,start(process.execPath,['apps/server/index.mjs'],{env:{
    ...process.env, DATABASE_URL:database, CHAMBER_API_PORT:'18787', CHAMBER_API_HOST:'127.0.0.1',
    WORLD_ID:'default', NODE_ENV:'production', CHAMBER_DEV_TERMINAL:'1', CHAMBER_STUDIO_GRANTS:grants,
  }}));
  const foreign = postgres(database,'other');
  try { await assert.rejects(foreign.ensureSchema(),/another Studio world/); } finally { await foreign.close(); }
  execFileSync(wrangler,['d1','migrations','apply','DB','--local','--persist-to',dir],edge);
  await run(18790,start(wrangler,['dev','--local','--ip','127.0.0.1','--port','18790','--persist-to',dir,
    '--var','CHAMBER_STUDIO_GRANTS:'+grants],edge));
} finally {
  for (const child of children) if (child.exitCode===null) process.kill(-child.pid,'SIGTERM');
  if (ready) execFileSync('pg_ctl',['-D',pg,'-m','fast','-w','stop']);
  rmSync(dir,{recursive:true,force:true});
}
