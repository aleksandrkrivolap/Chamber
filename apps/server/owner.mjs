import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {minify} from 'terser';
import {moduleName,validProject} from '../../packages/protocol/project.js';
import {validManifest,defaults} from '../../packages/protocol/manifest.js';
import {worldSpec} from '../../packages/protocol/world.js';
import {serverSpec} from '../../packages/protocol/game.js';
import {core} from '../../packages/protocol/node-core.js';
import {rooms} from '../../packages/protocol/index.js';
import {arenaStarter} from '../../scripts/arena-starter.mjs';
const sha=str=>createHash('sha256').update(str).digest('hex');
const random=()=>randomBytes(32).toString('hex');
const bad=(status=403,error='Access denied')=>({status,body:{error}});
const ok=body=>({body});
const hour=3600000;
const publicFile=name=>name==='world.json'||moduleName.test(name);
const basic=[{id:'lobby',name:'Emerald Basin'},{id:'coast',name:'Sundown Drive',mode:'coast'}];
for(const id of rooms)basic.push({id,name:id[0].toUpperCase()+id.slice(1),mode:id,studio:true});

export function owners(data,origin,update){
 const file=join(data,'owner.json');
 if(!existsSync(file))writeFileSync(file,JSON.stringify({origin,key:random()}),{flag:'wx',mode:0o600});
 const owner=JSON.parse(readFileSync(file,'utf8'));
 if(owner.origin!==origin||!/^\w{64}$/.test(owner.key))throw Error('Check owner.json origin and key');
 const credential=sha(owner.key);
 const starter=arenaStarter();
 const db=new DatabaseSync(join(data,'catalog.sqlite'));
 db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS worlds(id TEXT PRIMARY KEY,name TEXT,version INTEGER,listed INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS versions(world TEXT,v INTEGER,manifest TEXT,files TEXT,PRIMARY KEY(world,v));
 CREATE TABLE IF NOT EXISTS drafts(world TEXT PRIMARY KEY,job TEXT,base INTEGER,prompt TEXT,manifest TEXT);
 CREATE TABLE IF NOT EXISTS access(world TEXT,session TEXT,PRIMARY KEY(world,session));
 CREATE TABLE IF NOT EXISTS tickets(token TEXT PRIMARY KEY,world TEXT,expires INTEGER);`);
 const get=(q,...args)=>db.prepare(q).get(...args);
 const run=(q,...args)=>db.prepare(q).run(...args);
 const grants=new Map();
 const byId=id=>get('SELECT * FROM worlds WHERE id=?',id);
 const live=(id,v)=>v?{version:v,manifest:JSON.parse(get('SELECT manifest FROM versions WHERE world=? AND v=?',id,v).manifest)}:{version:0,manifest:defaults};
 const admit=(id,session)=>!!session&&!!get('SELECT 1 FROM access WHERE world=? AND session=?',id,session);
 const listed=()=>basic.concat(db.prepare('SELECT id,name FROM worlds WHERE listed=1 ORDER BY id').all());
 async function handle({path,body:b={},auth,session,world,device}){
   const now=Date.now();
   if(path==='admit')return ok(rooms.includes(world)||admit(world,session));
   if(path==='/v1/session')return ok({account:false,selfHosted:true,worlds:basic.concat(session?db.prepare('SELECT id,name FROM worlds JOIN access ON id=world WHERE session=?').all(session):[])});
   if(path==='/.well-known/gnt')return ok({protocol:'gnt/1',origin,resolve:'/v1/resolve/{world}',worlds:listed().map(w=>w.id)});
   if(path.startsWith('/v1/resolve/')){
     const entry=listed().find(w=>w.id===path.split('/').pop());
     if(!entry)return bad(404);
     return ok({...entry,origin,protocol:'gnt/1',rooms:[entry.mode??'arena'],access:basic.includes(entry)?'guest':'invite',ttl:60,endpoint:origin.replace(/^http/,'ws')+'/v1/live/'+entry.id});
   }
   if(!b||typeof b!=='object')return bad(400);
   if(path==='/v1/join'){
     if(!session||typeof b.ticket!=='string')return bad();
     const ticket=get('DELETE FROM tickets WHERE token=? AND expires>? RETURNING world',sha(b.ticket),now);
     if(!ticket)return bad();
     run('INSERT OR IGNORE INTO access VALUES(?,?)',ticket.world,session);
     return ok(ticket);
   }
   if(path==='/v1/environment'){
     if(!admit(b.world,session))return bad();
     const version=get('SELECT files FROM versions WHERE world=? AND v=?',b.world,b.version);
     if(!version)return bad(404);
     const files=JSON.parse(version.files);
     for(const name of Object.keys(files))if(!publicFile(name))delete files[name];
     return ok({files});
   }
   const action=path.slice('/v1/creator/'.length);
   if(action==='local-login'){
     if(auth!==credential||!['new','owned'].includes(b.scope)||typeof b.digest!=='string'||!/^[a-f0-9]{64}$/.test(b.digest))return bad();
     for(const [k,g] of grants)if(g.expires<=now)grants.delete(k);
     if(grants.size>=256||grants.has(b.digest))return bad(409);
     grants.set(b.digest,{scope:b.scope,expires:now+hour,id:b.scope==='new'?randomUUID():null});
     return ok({scope:b.scope,profile:'local-owner',authenticated:true});
   }
   const grant=grants.get(auth);
   const companion=auth===credential&&['read','submit'].includes(action);
   if(!companion&&(!grant||grant.expires<=now||grant.scope==='new'&&device!==credential))return bad();
   if(action==='mcp-logout'){grants.delete(auth);return ok({ok:true})}
   if(action==='mcp-list')return ok({profile:'local-owner',scope:grant.scope,worlds:db.prepare('SELECT * FROM worlds WHERE ? IS NULL OR id=?').all(grant.id,grant.id)});
   if(action==='mcp-create'){
     const id=grant.id??randomUUID();
     if(typeof b.name!=='string'||!b.name.trim()||b.name.length>100||byId(id))return bad(409);
     run('INSERT INTO worlds(id,name,version) VALUES(?,?,0)',id,b.name);
     return ok({id});
   }
   const id=b.world;
   if(typeof id!=='string'||(grant?.id&&id!==grant.id))return bad();
   const row=byId(id);
   if(!row)return bad();
   const v=row.version;
   const draft=get('SELECT * FROM drafts WHERE world=?',id);
   if(action==='mcp-directory'&&typeof b.listed==='boolean'){
     run('UPDATE worlds SET listed=? WHERE id=?',Number(b.listed),id);
     return ok({listed:b.listed});
   }
   if(action==='mcp-invite'){
     const ticket=random();
     run('DELETE FROM tickets WHERE expires<=?',now);
     run('INSERT INTO tickets VALUES(?,?,?)',sha(ticket),id,now+24*hour);
     return ok({ticket});
   }
   if(action==='status')return ok({live:live(id,v),draft:draft&&{...draft,manifest:JSON.parse(draft.manifest)},history:db.prepare('SELECT v AS version FROM versions WHERE world=? ORDER BY v DESC').all(id)});
   if(action==='start'||action==='restore'){
     if(draft||b.base!==v)return bad(409,'Review version or existing draft');
     const job=randomUUID();
     const previous=action==='restore'&&Number.isSafeInteger(b.version)&&b.version>0&&b.version<=v?live(id,b.version):null;
     if(action==='restore'&&!previous||action==='start'&&(typeof b.prompt!=='string'||!b.prompt.trim()||b.prompt.length>4000))return bad(400);
     run('INSERT INTO drafts VALUES(?,?,?,?,?)',id,job,v,b.prompt??'Restore',previous?JSON.stringify(previous.manifest):null);
     return ok({job,base:v});
   }
   if(!draft||draft.job!==b.job||draft.base!==v)return bad(409,'Stale job');
   if(action==='read'&&!draft.manifest){
     const current=live(id,v);
     if(!current.manifest.project)current.manifest={...defaults,project:starter};
     return ok({room:'arena',live:current,prompt:draft.prompt});
   }
   if(action==='discard'){
     run('DELETE FROM drafts WHERE world=? AND job=?',id,b.job);return ok({ok:true});
   }
   if(action==='submit'&&!draft.manifest){
     if(!validManifest(b.manifest)||!validProject(b.project))return bad(400,'Invalid SDK project');
     if(Object.values(serverSpec(b.project)?.programs??{}).some(program=>!core({op:'check',program})))return bad(400,'Invalid SDK 4 code');
     const spec=worldSpec(b.project);
     if(b.project?.['assets.json'])return bad(400,'This host does not provide uploaded media');
     if(spec&&spec.assets!=='none'||serverSpec(b.project)?.mode&&!spec)return bad(400,'Use assets:none and include world.json for match modes');
     run('UPDATE drafts SET manifest=? WHERE world=?',JSON.stringify({...b.manifest,project:b.project}),id);
     return ok({ok:true});
   }
   if(action==='release'&&draft.manifest){
     const manifest=JSON.parse(draft.manifest),files={};
     for(const [name,source] of Object.entries(manifest.project)){
       if(!publicFile(name))continue;
       files[name]=name==='world.json'?source:(await minify(source,{module:true,compress:false,format:{comments:false}})).code||'export {};';
     }
     db.exec('BEGIN IMMEDIATE');
     try{
       run('INSERT INTO versions VALUES(?,?,?,?)',id,v+1,draft.manifest,JSON.stringify(files));
       run('UPDATE worlds SET version=? WHERE id=?',v+1,id);
       run('DELETE FROM drafts WHERE world=?',id);
       update(id,{version:v+1,manifest});
       db.exec('COMMIT');
     }catch(err){db.exec('ROLLBACK');throw err}
     return ok({version:v+1,synced:true});
   }
   return bad(400);
 }
 return {handle,admit,read:id=>live(id,byId(id).version)};
}
