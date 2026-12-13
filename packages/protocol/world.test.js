import test from 'node:test';
import assert from 'node:assert/strict';
import {validProject,runtimeRelease} from './project.js';
const spec={sdk:2,assets:'nature',colliders:[['cylinder',5,4,-3,1,4]],rules:{gravity:24}};
const project=overrides=>({'scene.js':'export function render(){}','release.js':'export {}',
  'world.json':JSON.stringify({...spec,...overrides})});
test('world contracts are bounded data and only a profile travels on frames',()=>{
  assert.ok(validProject(project()));
  assert.deepEqual(runtimeRelease({version:3,manifest:{project:project()}}),
    {version:3,manifest:{},environment:'sdk2'});
  for(const change of [
    {sdk:1},{assets:'https://example.org'},{colliders:Array(769).fill(spec.colliders[0])},
    {colliders:[['box',4,0,1,2,-1,3,0]]},{colliders:[['cylinder',0,1,2,null,4]]},
    {rules:{gravity:'9'}},{rules:{custom:'code'}},{server:'code'}
  ])assert.equal(validProject(project(change)),false);
});
