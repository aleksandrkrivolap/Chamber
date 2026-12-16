import assert from 'node:assert/strict';

// Run explicitly against an isolated test instance. Generates history and a temporary agent.
const base = new URL(process.argv[2]);
if (!['127.0.0.1','localhost'].includes(base.hostname)) throw new Error('Use a local test server');
const id = crypto.randomUUID();
const agent = { id, name:id, callsign:id, role:'Player', status:'Idle', selectedTool:'move',
  health:100, energy:80, position:{x:1,y:0,z:5} };
async function api(path, body) {
  const res = await fetch(new URL(path, base), { method: body ? 'POST' : 'GET', body:JSON.stringify(body), redirect:'error',
    headers:{Authorization:'Bearer '+process.env.STUDIO_TEST_KEY, 'Content-Type':'application/json'} });
  const text = await res.text();
  assert.ok(res.ok, path + ' ' + text.slice(0, 200));
  return JSON.parse(text);
}
await api('/health');
try {
  const mutations = [
    ['agents/upsert', {agent}], ['events',{agent,type:'test'}],
    ['calls',{agent,toolName:'move'}], ['snapshots',{agent}],
    ['chats',{agent,channel:'global', sender:'You', body:id}],
    ['cards',{agent,title:id,body:'Test'}],
  ].map(([path, body]) => ({path:'/api/'+path,body}));
  await api('/api/sync/batch?room=moon',{mutations});
  const fs = '/api/agents/'+id+'/fs';
  assert.ok((await api(fs)).nodes.some(n => n.path === '/soul.md'));
  await api('/api/fs/upsert',{agentId:id,path:'/test',name:'test',nodeType:'file',content:'saved'});
  assert.ok((await api(fs)).nodes.some(n => n.content === 'saved'));
  const moon = await api('/api/state?room=moon');
  assert.ok(moon.agents.some(a=>a.id===id && a.position_z===5));
  for (const key of ['messages','events','calls','cards']) {
    assert.ok(moon[key].some(r=>r.agent_id===id),key);
    assert.ok(!(await api('/api/state?room=meadow'))[key].some(r=>r.agent_id===id),key);
  }
  console.log('Store contract passed for', base.origin);
} finally {
  await api('/api/agents/delete',{agentId:id});
}
