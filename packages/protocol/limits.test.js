import {test} from 'node:test';
import assert from 'node:assert/strict';
import {worldLimits,uploadAsset,mediaMap} from './index.js';
import {validProject,projectBytes} from './project.js';

test('serialized source limits include filenames, escaped text and multibyte characters',()=>{
  const files={'scene.js':'//\n"\u2603"','release.js':'//'};
  for(let i=2;i<worldLimits.sourceFiles;i++)files['m'+i+'.js']='//';
  assert.ok(validProject(files));
  assert.equal(validProject({...files,'extra.js':'//'}),false);
  files['release.js']+='a'.repeat(worldLimits.sourceBytes-projectBytes(files));
  assert.ok(validProject(files));
  files['release.js']+='a';
  assert.equal(validProject(files),false);
});

test('asset names are limited independently of distinct hashes',()=>{
  const names=Object.fromEntries(Array.from({length:worldLimits.assetNames},(_,i)=>[i+'.wav','e'.repeat(64)]));
  const read=()=>mediaMap({'assets.json':JSON.stringify(names)});
  assert.deepEqual(read(),names);
  names['extra.wav']='e'.repeat(64);
  assert.throws(read,/Invalid assets/);
});

test('SDK sends the original file directly and rejects oversized uploads before fetch',async t=>{
  const file=new Blob([new Uint8Array(worldLimits.assetBytes)]);
  const request=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'/v1/creator/upload_asset?world=test&name=a.wav');
    assert.equal(options.headers['Content-Type'],'application/octet-stream');
    assert.equal(options.body,file);
    return Response.json({hash:'a'.repeat(64)});
  });
  await uploadAsset('test','a.wav',file);
  await assert.rejects(uploadAsset('test','a.wav',new Blob([file,'x'])),/16 MiB/);
  assert.equal(request.mock.calls.length,1);
});
