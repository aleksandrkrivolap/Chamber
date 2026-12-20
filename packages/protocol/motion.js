// SDK 5 movement programs are finite expression trees, never host JavaScript.
// Expressions read only this actor's input and previous tick's eight registers.
const inputs = new Set(['grounded','fast','jump','thrust','fuel','vx','vy','vz','y','dt']);
const register = /^r[0-7]$/;
const ops = {
  add:(a,b)=>a+b, sub:(a,b)=>a-b, mul:(a,b)=>a*b,
  min:(a,b)=>Math.min(a,b), max:(a,b)=>Math.max(a,b),
  gt:(a,b)=>Number(a>b), lt:(a,b)=>Number(a<b),
  abs:a=>Math.abs(a), if:(condition,yes,no)=>condition ? yes : no
};
const bounded=(x,limit)=>Math.min(limit,Math.max(-limit,x));
const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;

function validProgram(program){
  let remaining=96;
  function check(expr,depth){
    if(--remaining<0 || depth>10)return false;
    if(typeof expr==='string')return inputs.has(expr)||register.test(expr);
    if(!Array.isArray(expr))return range(expr,-1000,1000);
    const [op,...args]=expr;
    return typeof op==='string' && Object.hasOwn(ops,op) && args.length===ops[op].length &&
      args.every(arg=>check(arg,depth+1));
  }
  return record(program) && Object.keys(program).length>0 &&
    Object.entries(program).every(([k,v])=>(['ax','ay','az'].includes(k)||register.test(k))&&check(v,0));
}

export function movementSpec(files,server){
  if(!Object.hasOwn(files,'server/physics.json'))return;
  if(server?.sdk!==5 || !Object.hasOwn(files,'world.json') || server.race || server.mode==='orbit')
    throw Error('Movement requires SDK 5 and a character world with world.json');
  const source=files['server/physics.json'];
  if(typeof source!=='string'||source.length>16384)throw Error('Invalid movement source');
  const m=JSON.parse(source);
  if(!record(m)||!Object.keys(m).length||Object.keys(m).some(k=>!['airAcceleration','jetpack','program'].includes(k))||
      (m.airAcceleration!==undefined&&!range(m.airAcceleration,0,80))||
      (m.program!==undefined&&!validProgram(m.program)))
    throw Error('Invalid server/physics.json');
  const j=m.jetpack;
  if(j!==undefined && (!record(j)||Object.keys(j).length!==5||!range(j.thrust,1,80)||
     !range(j.maxRiseSpeed,1,20)||!range(j.maxHeight,1,80)||
     !range(j.fuelSeconds,.1,120)||!range(j.rechargeSeconds,.1,300)))
    throw Error('Invalid jetpack settings');
  return m;
}

// Called only on validated programs, after the host has resolved the input.
export function motionStep({program},input,state){
  function evaluate(expr){
    if(typeof expr==='number')return expr;
    if(typeof expr==='string'){
      if(expr==='dt')return 1/60;
      const n=Number((register.test(expr)?state:input)[expr]);
      return Number.isFinite(n)?n:0;
    }
    const [op,a,b,c]=expr;
    if(op==='if')return evaluate(a)?evaluate(b):evaluate(c);
    return bounded(ops[op](evaluate(a),b===undefined?0:evaluate(b)),10000);
  }
  const out={ax:0,ay:0,az:0};
  const next=Object.create(null);
  for(const k of Object.keys(program)){
    if(register.test(k))next[k]=bounded(evaluate(program[k]),10000);
    else out[k]=bounded(evaluate(program[k]),80);
  }
  Object.assign(state,next);
  return out;
}
