import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {project,fingerprint} from './project.js';

test('adapter includes only reachable files and rejects unsafe imports',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'world-import-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=(n,src)=>writeFileSync(join(dir,n),src);
  file('game.js',"import './other.js';export function mount(){}");
  file('other.js','throw Error("must not execute")');
  file('private.js','not for export');
  const options={entry:'game.js',width:20,length:404};
  const files=await project(dir,options);
  assert.ok(files['scene.js']&&files['other.js']&&!files['private.js']);
  assert.equal(fingerprint(files),fingerprint(await project(dir,options)));
  symlinkSync(join(dir,'private.js'),join(dir,'linked.js'));
  for(const target of ['linked.js','../private.js','missing.js']){
    file('game.js',"import './"+target+"';export function mount(){}");
    await assert.rejects(project(dir,options));
  }
  file('game.js',"export function mount(){import('https://example.com')}");
  await assert.rejects(project(dir,options),/Unsupported|unsupported/);
});
