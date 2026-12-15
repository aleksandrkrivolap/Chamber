import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';

const [, , address, model='llama3.2', goal='Collect crystals, deliver them to stations and win rewards. Otherwise explore with others.'] = process.argv;
const origin = new URL(address);
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost','127.0.0.1'].includes(origin.hostname)))
  throw Error('Use an HTTPS portal or localhost');
const budget = Number(process.env.AGENT_TURNS || 7200);
if (!Number.isInteger(budget) || budget < 1 || budget > 28800) throw Error('Invalid turn count');

async function readKey() {
  if (process.env.AGENT_KEY) return process.env.AGENT_KEY;
  process.stderr.write('Controller key: ');
  const input = createInterface({input:process.stdin,terminal:false});
  for await (const line of input) {
    input.close();
    return line.trim();
  }
  throw Error('Missing key');
}

const key=await readKey();
async function step(target) {
  const res = await fetch(new URL('/v1/agents/step',origin),{
    method:'POST', redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{origin:origin.origin,authorization:'Bearer '+key,'content-type':'application/json'},
    body:JSON.stringify({target}),
  });
  if (!res.ok) throw Error('Controller refused ('+res.status+'): '+(await res.json()).error);
  return res.json();
}

const memory=[];
async function decide(state) {
  const {x,z,room,gems=[],nearby,goals=[]}=state;
  const distance=t=>Math.hypot(t.x-x,t.z-z);
  const candidates=gems.map(([,x,z])=>({action:'collect',x,z})).sort((a,b)=>distance(a)-distance(b)).slice(0,4);
  candidates.unshift(...goals.map(({x,z})=>({action:'redeem',x,z})));
  if (room==='runner') candidates.push({action:'race',x:0,z:-85});
  for (const peer of nearby.slice(0,3)) candidates.push({action:'follow '+peer.kind,x:peer.x,z:peer.z});
  for (const [a,b] of [[4,4],[-4,4],[-4,-4],[4,-4]])
    if (distance({x:a,z:b})>1) candidates.push({action:'explore',x:a,z:b});
  const choices=candidates.map((t,index)=>({...t,index,distance:+distance(t).toFixed(2)}));
  const result=await fetch('http://127.0.0.1:11434/api/chat',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(35000),
    headers:{'content-type':'application/json'},
    body:JSON.stringify({model,stream:false,options:{num_predict:64,temperature:0},
      format:{type:'object',properties:{index:{type:'integer',enum:choices.map(t=>t.index)}},required:['index']},
      messages:[
        {role:'system',content:'Pick one destination index. For rewards prefer the first available redeem destination. Otherwise collect nearby crystals. Goal: '+goal},
        {role:'user',content:JSON.stringify({room,x,z,memory,choices})},
      ]}),
  });
  if (!result.ok) throw Error('Check Ollama and the installed model ('+result.status+')');
  const {index}=JSON.parse((await result.json()).message.content);
  if (!Number.isInteger(index) || !choices[index]) throw Error('Invalid model decision');
  const choice=choices[index];
  memory.push({x,z,action:choice.action});
  if (memory.length>6) memory.shift();
  return {x:choice.x,z:choice.z};
}

let stopping=false;
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{stopping=true;});
let state;
try {
  state=await step();
  console.log('Joined',state.room,'using',model);
  for (let turn=0;turn<budget && !stopping;turn++) {
    const [target]=await Promise.all([decide(state),sleep(1000)]);
    if (stopping) break;
    await step(target);
    console.log('Turn',turn+1,'destination',target.x,target.z);
    await sleep(3000);
    if (!stopping && turn+1<budget) state=await step();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
} finally {
  if (state) await step(null).catch(()=>{});
  process.stdin.pause();
}
