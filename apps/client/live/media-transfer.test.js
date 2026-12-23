import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {transferMedia} from './media-transfer.js';

const hash=value=>createHash('sha256').update(value).digest('hex');
const project={'assets.json':JSON.stringify({'a.png':hash('test'),'b.png':hash('test')})};
test('public cache is scoped, current, deduplicated and verified',async t=>{
  const saved=new Map(),store={
    match:async url=>saved.get(url)?.clone(),
    put:async (url,r)=>saved.set(url,r),keys:async()=>[...saved.keys()],delete:async key=>saved.delete(key)
  };
  const old={fetch:globalThis.fetch,location:globalThis.location,caches:globalThis.caches};
  t.after(()=>Object.assign(globalThis,old));
  let requests=0,openPlay=true,broken=false;
  Object.assign(globalThis,{location:{origin:'https://example.org'},caches:{open:async()=>store},
    fetch:async(url,options)=>{
      if(url==='/v1/directory')return Response.json({worlds:['one','two'].map(id=>({id,openPlay}))});
      assert.equal(url,'/v1/world-media');
      assert.equal(JSON.parse(options.body).hash,hash('test'));
      requests++;
      return new Response(broken?'bad':'test');
    }});
  const events=[],opts={live:true,progress:p=>events.push(p)};
  const result=await transferMedia(project,'one',opts);
  assert.equal(result['a.png'],result['b.png']);
  assert.deepEqual(events.at(-1),{done:1,count:1,received:4,cached:0});
  await transferMedia(project,'one',opts);
  assert.equal(requests,1);
  assert.deepEqual(events.at(-1),{done:1,count:1,received:0,cached:1});
  saved.set([...saved.keys()][0],new Response('corrupt'));
  await transferMedia(project,'one',opts);
  assert.equal(requests,2);
  await transferMedia(project,'two',opts);
  assert.equal(requests,3);
  openPlay=false;
  await transferMedia(project,'one',opts);
  openPlay=true;
  await transferMedia(project,'one');
  assert.equal(requests,5);
  globalThis.caches.open=async()=>{throw Error('disabled')};
  await transferMedia(project,'one',opts);
  assert.equal(requests,6);
  broken=true;
  await assert.rejects(transferMedia(project,'one',opts),/Invalid media/);
});
