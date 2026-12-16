// Local-only conversion. The editor never receives host credentials or publishing tools.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {project,fingerprint} from './project.js';

export async function convert(directory,request){
  const root=realpathSync(directory);
  const config={
    command:process.execPath,
    args:[fileURLToPath(new URL('./server.js',import.meta.url)),'http://127.0.0.1',root,'import'],
    enabled_tools:['guide','analyze','compile_rule','inspect'],
    required:true
  };
  const options=Object.entries(config).flatMap(([key,value])=>['-c','mcp_servers.chamber.'+key+'='+JSON.stringify(value)]);
  const prompt=[request,
    'Work only in this isolated game copy. Preserve original files. Read chamber guide first. Use only chamber MCP for the SDK contract, not any existing port. Do not upload or publish.',
    'Write a native scene.js, release.js and server.json. Use compile_rule for SDK 4 scoring. Call analyze and inspect with include ["server.json"] after editing. No external imports, credentials, config changes or installs.',
    'Use a 2D canvas. The acceptance driver needs a visible HTML button #ready for ready and rematch, and these live canvas dataset attributes: phase, cleared (self), wins (self), winner (last label), targets (JSON array of relay centers as [x,y] in canvas CSS pixels). Update them from frames; use pointerdown for movement. Label the winner and points visibly. Keep controls clear of labels and the bottom 80px. Fit mobile and desktop. Use English in-game.'
  ].join('\n');
  const env=Object.fromEntries(['HOME','PATH','LANG','TMPDIR','CODEX_HOME'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  const child=spawn('codex',['exec','--json','--ephemeral','--ignore-user-config','--skip-git-repo-check',
    '--sandbox','workspace-write',...options,'-'],{cwd:root,env,stdio:['pipe','pipe','inherit'],timeout:600000});
  const done=once(child,'close');
  child.stdin.end(prompt);
  const used=new Set();
  let inspected;
  for await(const line of createInterface({input:child.stdout})){
    const {type,item,error}=JSON.parse(line);
    if(error)console.error(error.message);
    if(type!=='item.completed'||item?.type!=='mcp_tool_call'||item.server!=='chamber')continue;
    if(item.status!=='completed'||item.result?.isError)continue;
    console.log('MCP:',item.tool);
    used.add(item.tool);
    if(item.tool==='inspect'){
      const text=item.result?.content?.[0]?.text;
      if(text?.startsWith('{'))inspected=JSON.parse(text).fingerprint;
    }
  }
  if((await done)[0]!==0)throw Error('Codex conversion failed');
  for(const tool of config.enabled_tools)if(!used.has(tool))throw Error('Missing successful tool call: '+tool);
  const files=await project(root,{include:['server.json']});
  if(inspected!==fingerprint(files))throw Error('Final files differ from the Codex inspection');
  return inspected;
}
