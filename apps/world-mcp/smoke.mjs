// Interactive release smoke test: run in an isolated test account with a fresh grant.
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import assert from 'node:assert/strict';

const [origin,profile]=process.argv.slice(2);
const client=new Client({name:'world-e2e',version:'1'});
const path=s=>fileURLToPath(new URL(s,import.meta.url));
const input=createInterface({input:process.stdin,output:process.stdout});
await client.connect(new StdioClientTransport({command:process.execPath,args:[path('server.js'),origin,path('../alpine'),'new']}));
async function run(name,args={}){
  const r=await client.callTool({name,arguments:args});
  if(r.isError)throw Error(r.content[0].text);
  const value=JSON.parse(r.content[0].text);
  console.log(name,JSON.stringify(value));return value;
}
const source={entry:'race.js',width:20,length:404};
try{
  const inspect=await run('inspect',source);
  await run('login');
  if(await input.question('Approve in browser, then type create: ')!=='create')throw Error('Stopped');
  const account=await run('worlds');
  assert.equal(account.profile,profile);assert.equal(account.scope,'new');assert.equal(account.worlds.length,0);
  const {id:world}=await run('create',{name:'Frostline'});
  for(const base of [0,1]){
    const {fingerprint}=base?await run('inspect',source):inspect;
    const {job}=await run('stage',{world,base,...source,fingerprint,note:base?'Course update':'Initial slalom'});
    const review=await run('review',{world,draft:true});
    assert.equal(review.fingerprint,fingerprint);
    const result=await run('release',{world,base,job,confirm:true});
    assert.equal(result.version,base+1);assert.equal(result.synced,true);
    assert.equal((await run('review',{world})).fingerprint,fingerprint);
    if(!base&&await input.question('Change race project. Type update: ')!=='update')throw Error('Stopped');
  }
  await run('directory',{world,listed:true});
  const accountAfter=await run('worlds');
  assert.equal(accountAfter.worlds.length,1);
  assert.equal(accountAfter.worlds[0].version,2);
  await run('logout');
}finally{input.close();await client.close()}
