// Only loopback tests: never load-test a shared production room.
import WebSocket from 'ws';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
const [port='8800',world='lobby',n='64',duration='6',layout='cluster']=process.argv.slice(2);
assert(Number.isInteger(+duration)&&+duration>=6&&+duration<=1800&&['cluster','spread'].includes(layout));
assert(/^[0-9]{1,5}$/.test(port)&&['lobby','coast'].includes(world)&&Number.isInteger(+n)&&+n>0&&+n<=128);
const origin='http://127.0.0.1:'+port;
const clients=[],gaps=[];
let bytes=0,seq=0,timer;
try{
 for(let i=0;i<+n;i++){
   const ws=new WebSocket(origin.replace('http','ws')+'/v1/live/'+world,{origin});
   const c={ws,count:0,last:0,frames:0};
   clients.push(c);
   ws.on('message',data=>{
     const now=performance.now();
     if(!seq)return;
     bytes+=data.length;
     if(c.last)gaps.push(now-c.last);
     c.last=now;c.frames++;
     if(i===0)c.count=JSON.parse(data).count;
   });
   await once(ws,'open');
 }
 await sleep(500);
 const start=performance.now();
 timer=setInterval(()=>{
   seq++;
   clients.forEach(({ws},i)=>{
     const a=seq/55+i*.5;
     const radius=layout==='spread'?22+(i%5)*6:14;
     ws.send(JSON.stringify(world==='coast'?{type:'run',seq,x:0,z:0.8,yaw:a%3,buttons:0}:{type:'move',seq,x:Math.sin(a)*radius,z:Math.cos(a)*radius}));
   });
 },50);
 await sleep(Number(duration)*1000);
 const seconds=(performance.now()-start)/1000;
 gaps.sort((a,b)=>a-b);
 const min=Math.min(...clients.map(c=>c.frames));
 console.log(JSON.stringify({world,layout,duration:+duration,online:clients[0].count,minHz:+(min/seconds).toFixed(1),p95ms:Math.round(gaps[Math.floor(.95*gaps.length)]),p99ms:Math.round(gaps[Math.floor(.99*gaps.length)]),MBs:+(bytes/seconds/1e6).toFixed(2)}));
 assert.equal(clients[0].count,+n);
 assert(min>0&&clients.every(c=>c.ws.readyState===1));
}finally{
 clearInterval(timer);
 for(const {ws} of clients)ws.terminate();
}
