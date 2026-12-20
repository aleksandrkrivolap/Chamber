import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {homedir} from 'node:os';
import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {mediaName,maxMediaBytes} from '../../packages/protocol/media.js';
import {worldLimits} from '../../packages/protocol/limits.js';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {project,fingerprint,hash,analyze} from './project.js';
import {sdkInfo,sdkInstructions} from '../../packages/protocol/sdk-discovery.js';
import {validProjectPath} from '../../packages/protocol/project.js';
import {guide as sdkGuide,projectCapabilities} from '../../scripts/sdk-guide.mjs';
import {checkProjectChanges,removedFiles} from '../../scripts/project-changes.mjs';

const [origin,root,scope='new']=process.argv.slice(2);
if(!root||!['new','owned','import'].includes(scope)||new URL(origin).origin!==origin||
   !/^https:\/\//.test(origin)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  throw Error('Usage: node server.js HTTPS_ORIGIN GAME_DIRECTORY [import|new|owned]');
// Never send credentials, source or the local path when discovering a host.
let detected;
async function discover(files){
  let versions;
  try{
    const r=await fetch(origin+'/health',{redirect:'error',signal:AbortSignal.timeout(2500),cache:'no-store'});
    const health=r.ok?await r.json():null;
    if(health?.protocol==='gnt/1'&&health.ok!==false)versions=health.sdk;
  }catch{ /* Local inspection remains available offline. */ }
  detected=sdkInfo(versions);
  return projectCapabilities(detected.supported,files);
}
async function verifyTarget(files,isNew){
  const sdk=await discover(files);
  if(Object.keys(files??{}).some(name=>name.includes('/'))&&!sdk.compatible.includes(5))
    throw Error('Cannot verify SDK 5 support for nested project paths on this host.');
  if(sdk.current!=null&&!sdk.compatible.includes(sdk.current))
    throw Error('Cannot verify SDK '+sdk.current+' support on this host. '+sdk.guidance+' '+sdk.docs);
  if(isNew&&(sdk.updateRequired||!sdk.compatible.length))throw Error(sdk.guidance+' '+sdk.docs);
}
const initial=await discover();
const server=new McpServer({name:'gnt-world',version:'0.1.0'},{instructions:sdkInstructions(initial)});
const localFile=scope==='import'?undefined:process.env.CHAMBER_OWNER_FILE;
function localKey(){
  const owner=JSON.parse(readFileSync(localFile,'utf8'));
  if(owner.origin!==origin||!/^\w{64}$/.test(owner.key))throw Error('Owner file must match the configured host');
  return owner.key;
}
let token;
async function call(action,data={}){
  if(!token)throw Error('Run login and approve in the portal first');
  const headers={'content-type':'application/json',origin,authorization:'Bearer '+token};
  if(scope==='new'){
    try{headers['x-gnt-creator']=localFile?localKey():readFileSync(join(homedir(),'.chamber-creator',hash(origin)),'utf8')}
    catch{throw Error('Pair Creator on this computer first')}
  }
  const upload=action==='upload_asset';
  const url=new URL('/v1/creator/'+action,origin);
  if(upload){
    headers['content-type']='application/octet-stream';
    url.search=new URLSearchParams({world:data.world,name:data.name});
  }
  const r=await fetch(url,{method:'POST',headers,body:upload?data.bytes:JSON.stringify(data),
    signal:AbortSignal.timeout(upload?120000:25000),redirect:'error'});
  const result=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(result.error||'Portal error '+r.status);
  return result;
}
function tool(name,description,inputSchema,handler){
  // Only the offline preflight tools read local files without contacting a host.
  const annotations=['guide','analyze','inspect','compile_rule'].includes(name)
    ?{readOnlyHint:true,openWorldHint:name==='guide',idempotentHint:true}:undefined;
  server.registerTool(name,{description,inputSchema,annotations},async args=>{
    try{return {content:[{type:'text',text:JSON.stringify(await handler(args))}]}}
    catch(e){return {isError:true,content:[{type:'text',text:e.message}]} }
  });
}
const world=z.string().regex(/^[a-z0-9-]{1,64}$/),job=z.string().uuid(),base=z.number().int().nonnegative();
const file=z.string().refine(validProjectPath,'Invalid project path');
const source={entry:z.string().default('scene.js'),width:z.number().positive().default(20),length:z.number().positive().default(30),
  include:z.array(file).max(worldLimits.sourceFiles).default([]),
  files:z.record(file,z.string().max(worldLimits.sourceBytes)).optional().describe('Complete replacement sources over the local directory, in memory only.'),
  remove:z.array(file).max(worldLimits.sourceFiles).default([])};
const status=world=>call('status',{world});
async function reviewTarget(world,draft){
  const s=await status(world);
  const manifest=(draft?s.draft:s.live)?.manifest;
  if(!manifest)throw Error('No completed draft.');
  const {project,...settings}=manifest;
  const sdk=await discover(project);
  if(s.room==='silver-lake'||(s.room&&s.room!=='arena'&&!project)){
    return {s,settings,files:project??{},sdk:{...detected,room:s.room,compatible:[],recommended:null,
      guidance:s.room==='silver-lake'?'Edit existing Lake JS modules and speed only. Host controls physics and scores.':'Host-managed room. No project imports.'}};
  }
  return {s,settings,files:project??{},sdk:{...sdk,room:s.room}};
}
tool('list_assets','List private world media previously uploaded.',{world},args=>call('list_assets',args));
tool('upload_asset','Upload a single approved media file in the project root to this world. Write its returned name:hash into assets.json and include that file in inspect and stage.',
  {world,name:z.string().regex(mediaName),confirm:z.literal(true)},async({world,name})=>{
    const path=join(realpathSync(root),name),stat=lstatSync(path);
    if(!stat.isFile()||stat.nlink!==1||stat.size>maxMediaBytes||realpathSync(path)!==path)
      throw Error('Expected a regular media file up to '+maxMediaBytes/1048576+' MiB in the project root');
    return call('upload_asset',{world,name,bytes:readFileSync(path)});
  });
if(localFile)tool('request_edit','Create an owner job for the local Creator CLI. Does not run Codex or publish.',{
  world,base,prompt:z.string().min(1).max(4000)
},args=>call('start',args));
tool('login','Return a browser approval URL. User must verify the code. Scope is fixed at server start.',{},async()=>{
  token??=(scope==='import'?'mcp_import_':'mcp_')+randomBytes(32).toString('hex');
  const digest=hash(token);
  if(localFile){
    const r=await fetch(origin+'/v1/creator/local-login',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{origin,authorization:'Bearer '+localKey(),'content-type':'application/json'},body:JSON.stringify({scope,digest})});
    if(!r.ok)throw Error('Local owner login rejected');
    return r.json();
  }
  return {url:origin+'/mcp#digest='+digest+'&scope='+scope,code:digest.slice(0,10).toUpperCase(),scope};
});
tool('logout','Revoke this session.',{},async()=>{const result=await call('mcp-logout');token=null;return result});
tool('worlds','Check login and list only worlds in this owner grant.',{},()=>call('mcp-list'));
tool('create','Create an unlisted import destination. Call guide first. Does not publish.',{name:z.string().min(1).max(100)},async args=>{
  const sdk=await discover();
  return {...await call('mcp-create',args),sdk};
});
tool('compile_rule','Compile pure SDK 4/5 scoring WebAssembly text locally and return program hex. No upload or file writes.',
  {wat:z.string().min(1).max(32768)},async ({wat})=>{
    const bin=fileURLToPath(new URL('../../target/release/compile-rule',import.meta.url));
    const r=spawnSync(bin,[],{input:wat,encoding:'utf8',timeout:3000,env:{}});
    if(r.status!==0)throw Error(r.stderr?.slice(0,512)||'Build cargo build --release --locked -p chamber-core');
    return {program:r.stdout.trim()};
  });
tool('guide','Read first: host SDK versions and local import contract. After login pass world to check live or draft capabilities.',
  {world:world.optional(),draft:z.boolean().optional()},async({world,draft})=>{
  const sdk=world?(await reviewTarget(world,draft)).sdk:await discover();
  if(world&&!sdk.compatible.length)return {scope,root,sdk,sdkGuide:sdk.guidance};
  return {
  scope, root, sdk, sdkGuide,
  instructions:readFileSync(new URL('SKILL.md',import.meta.url),'utf8'),
  browser:'Entry exports mount(canvas, network). No external requests. Optional network.sync(x,y) once per render returns nearby {id,x,y,label,kind,account} peers. Set width to max absolute x and length to positive course length. This maps positions, not scoring.',
  native:'scene.js exports render(move,{canvas,control,action,watching}) returning (frame,self)=>void. Supply release.js; explicitly include server.json, world.json, server/physics.json, assets.json and unreferenced modules when present. Native engines need a browser port.',
  sprint:'For an ordered gate duel use server.json from the following supported example: '+(detected.compatible.includes(4)?readFileSync(new URL('../../examples/gate-rush/server.json',import.meta.url),'utf8'):'{"sdk":3,"actions":{},"race":{"gates":[[-7,5],[0,-7],[7,5]],"countdownMs":2000}}')+'. Supply your own 2-24 gates [x,z], each coordinate -9..9, consecutive centers >=3 apart, countdown 1000..5000. No world.json. Two distinct signed-in players each send action("ready") on click, same to rematch. Server resets positions near origin, allows move(x,z) targets while racing only, verifies gates in order within radius 1.25, awards 1 win and 100 XP to first finisher. No client scoring.',
  frames:'Ignore non-frame messages. frame.players rows [id,x,z,account,kind,label], self is numeric id. frame.race={phase:"waiting"|"countdown"|"racing"|"finished",round,remainingMs,gates,racers:[[id,numberCleared],...],winnerId, last:{round,label,elapsedMs}|null}. winnerId is null after restart. A disconnect cancels an unfinished duel. frame.progress?.inventory?.wins and frame.progress?.xp are private lifetime totals. Studio previews may lack race and progress, draw a fallback. Never act while watching. Use release.js exporting const version=1;',
  pipeline:'analyze -> inspect -> login -> worlds -> create or review -> stage(base, fingerprint) -> review(draft:true) -> explicit approval -> release(base, job, confirm:true) -> invite. Pass identical include, files and remove to inspect and stage. files overlays local sources, not live files. Stage the full inspected project. Name every intentional deletion in remove. Never discard a pending draft without user approval.'
  };
});
tool('analyze','Check compatibility locally before login. No execution, upload or approval. See guide for porting steps.',
  source,async args=>{
    const report=await analyze(root,args);
    return {...report,sdk:sdkInfo(detected.supported,report.serverRules?.sdk)};
  });
tool('inspect','Validate a local JS module graph without executing or uploading it. Review the exact file list.',source,async args=>{
  const files=await project(root,args);
  return {files:Object.keys(files),bytes:Buffer.byteLength(JSON.stringify(files)),fingerprint:fingerprint(files),sdk:projectCapabilities(detected.supported,files)};
});
tool('review','Get live history and pending draft, optionally read one source file.',{
  world,file:file.optional(),draft:z.boolean().default(false)
},async ({world,file,draft})=>{
  const {s,files,settings,sdk}=await reviewTarget(world,draft);
  if(file&&!Object.hasOwn(files,file))throw Error('Not in project');
  return {version:s.live.version,history:s.history,job:s.draft?.job,base:s.live.version,settings,
    files:Object.keys(files),removed:draft?removedFiles(s.live.manifest.project,files):undefined,
    fingerprint:fingerprint(files),source:file?files[file]:undefined,sdk};
});
tool('stage','Upload the full inspected project as a private draft. For a rename, inspect the new path and updated imports and list the old path in remove. Never replaces a pending draft.',{
  ...source,world,base,fingerprint:z.string().length(64),note:z.string().min(1).max(2000)
},async args=>{
  const {world,base,note}=args;
  const files=await project(root,args);
  if(fingerprint(files)!==args.fingerprint)throw Error('Local project changed. Inspect again.');
  const s=await status(world);
  if(s.live.version!==base||s.draft)throw Error('Stale version or pending draft. Review first.');
  const {project:previous,...manifest}=s.live.manifest;
  await verifyTarget(files,!previous);
  const removed=checkProjectChanges(previous,files,args.remove,s.room);
  const missing=removedFiles(previous,files).filter(k=>!removed.has(k));
  if(missing.length)throw Error('Refusing to remove existing files. Include or explicitly remove: '+missing.join(', '));
  if(previous&&fingerprint(previous)===args.fingerprint)throw Error('No changes');
  const {job}=await call('start',{world,base,prompt:note});
  try{await call('submit',{world,job,manifest,project:files})}
  catch(e){throw Error(e.message+'; review job '+job)}
  return {world,job,base,files:Object.keys(files),removed:args.remove};
});
tool('restore','Prepare a private draft from an earlier version.',{world,base,version:base},args=>call('restore',args));
tool('discard','Discard only a specified draft with explicit confirmation.',{world,job,confirm:z.literal(true)},args=>call('discard',args));
tool('release','Publish the specified reviewed draft to all connected players.',{world,base,job,confirm:z.literal(true)},async args=>{
  const {world,base,job}=args,s=await status(world);
  if(!s.draft?.manifest||s.draft.job!==job||s.live.version!==base||s.draft.base!==base)throw Error('Review the current draft first');
  await verifyTarget(s.draft.manifest.project,!s.live.manifest.project);
  const result=await call('release',{world,job});
  return {...result,url:origin+'/play?world='+world};
});
if(scope!=='import')tool('directory','List or unlist a personal world. Entry still requires an invitation.',{world,listed:z.boolean()},args=>call('mcp-directory',args));
tool('invite','Issue a one-use invitation link for a player.',{world},async args=>({url:origin+'/#invite='+(await call('mcp-invite',args)).ticket}));
await server.connect(new StdioServerTransport());
