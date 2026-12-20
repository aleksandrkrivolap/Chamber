import {readFileSync,lstatSync,realpathSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {init,parse} from 'es-module-lexer';
import {validProject,validProjectPath,resolveProjectImport,maxModules,maxProjectBytes} from '../../packages/protocol/project.js';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {core} from '../../packages/protocol/node-core.js';
import {serverSpec} from '../../packages/protocol/game.js';
export const hash=text=>createHash('sha256').update(text).digest('hex');
export const fingerprint=files=>hash(JSON.stringify(Object.entries(files).sort(([a],[b])=>a.localeCompare(b))));

export async function analyze(root,options={}){
  try{
    const files=await project(root,options);
    const browser=options.entry!==undefined && options.entry!=='scene.js';
    const rules=files['server.json']?JSON.parse(files['server.json']):null;
    return {
      compatible:true, protocol:'gnt/1', entry:options.entry??'scene.js',
      adapter:browser?'browser-positions':'sdk', files:Object.keys(files),
      serverRules:rules?{sdk:rules.sdk,mode:rules.race?'race':rules.mode??null,actions:Object.keys(rules.actions??{}),programs:Object.keys(rules.programs??{})}:null,
      playtested:false,
      next:browser?'Check network.sync usage. Peer positions do not validate scores or race results. Port authoritative actions to the SDK before claiming shared rules.'
        :'Check server actions, private progress and shared events on two independent clients before release.'
    };
  }catch(error){
    return {compatible:false,reason:error.message,playtested:false,
      next:'Read guide, adapt a dedicated copy and analyze again. Do not upload.'};
  }
}

function adapter(entry,width,length){
  return `import {mount} from './${entry}';
export function render(move,{canvas,watching}){
  let peers=[],last=-Infinity;
  const sx=19/${width},sy=30/${length};
  mount(canvas,{watching,sync(x,y){
    const now=performance.now();
    const bound=n=>Math.max(-46,Math.min(n,46));
    if(move&&now-last>=75&&Number.isFinite(x)&&Number.isFinite(y)){
      move(bound(x*sx),bound(y*sy-15));last=now;
    }
    return peers;
  }});
  return (frame,self)=>{
    if(frame.type==='frame')peers=frame.players.filter(([id])=>id!==self)
      .map(([id,x,z,account,kind,label])=>({id,x:x/sx,y:(z+15)/sy,account,kind,label}));
  };
}`;
}

// Parse the dependency graph as data. Never load project modules in the MCP process.
export async function project(root,{entry='scene.js',width=20,length=30,include=[],files:patch={},remove=[]}={}){
  await init;
  const files=Object.create(null),queue=[entry,...include,...Object.keys(patch)],native=entry==='scene.js';
  const excluded=new Set(remove);
  if(excluded.size!==remove.length||remove.some(name=>!validProjectPath(name)||name==='scene.js'||name==='release.js'))
    throw Error('Invalid or duplicate removal');
  if(native){
    queue.push('release.js');
    for(const name of ['server.json','server/physics.json']){
      if(!queue.includes(name)&&!excluded.has(name)&&existsSync(join(root,name)))
        throw Error('Explicitly include '+name+' to preserve existing rules. Review the file before upload.');
    }
  }
  else if(!validProjectPath(entry)||!entry.endsWith('.js')||entry==='release.js')throw Error('Use a game module exporting mount(canvas, network)');
  const base=realpathSync(root);
  let bytes=0;
  for(const name of queue){
    if(Object.hasOwn(files,name))continue;
    if(!validProjectPath(name))throw Error('Unsupported filename: '+name);
    if(excluded.has(name))throw Error('Cannot remove a supplied or imported file: '+name);
    if(Object.keys(files).length>=maxModules)throw Error('Too many project files');
    if(Object.hasOwn(patch,name)){
      bytes+=Buffer.byteLength(patch[name]);
      if(bytes>maxProjectBytes)throw Error('Project exceeds SDK limits');
      files[name]=patch[name];
    }else{
      const path=join(base,name),stat=lstatSync(path);
      bytes+=stat.size;
      if(!stat.isFile()||stat.nlink!==1||realpathSync(path)!==path||bytes>maxProjectBytes)
        throw Error('Not a regular project file or exceeds SDK limits: '+name);
      files[name]=readFileSync(path,'utf8');
    }
    const src=files[name];
    if(!name.endsWith('.js'))continue;
    const checked=spawnSync(process.execPath,['--check','--input-type=module'],{input:src,timeout:4000});
    if(checked.status!==0)throw Error('Syntax error in '+name);
    const [imports,exports]=parse(src);
    if(name===entry&&!exports.some(e=>e.n===(native?'render':'mount')))throw Error('Entry must export '+(native?'render':'mount'));
    for(const {n,d} of imports){
      if(d===-1&&n==='three')continue;
      const dependency=d===-1&&resolveProjectImport(name,n);
      if(!dependency)throw Error('Bundle unsupported import in '+name+': '+(n||'dynamic')+'. Only three and relative project JS imports are supported.');
      queue.push(dependency);
    }
  }
  if(!native){
    if(files['scene.js']||files['release.js'])throw Error('Reserved scene.js or release.js');
    files['scene.js']=adapter(entry,width,length);
    files['release.js']='export const version=1;';
    files['world.json']??=JSON.stringify({sdk:2,assets:'none',rules:{walk:12,acceleration:80,braking:90},colliders:[]});
  }
  if(!validProject(files))throw Error(`Invalid SDK project: check JSON rules, ${maxModules} files and ${maxProjectBytes/1048576} MiB maximum.`);
  for(const program of Object.values(serverSpec(files)?.programs??{}))
    if(!core({op:'check',program}))throw Error('Invalid scoring program, trap or budget exceeded');
  return files;
}
