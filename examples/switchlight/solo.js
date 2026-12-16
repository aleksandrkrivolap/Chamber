// Switchlight: light every relay in circuit order before the clock runs out.
const relays=[[18,28],[52,15],[82,41],[68,81],[24,73]];
const canvas=document.querySelector('canvas'), pen=canvas.getContext('2d');
let bike,goal,lit,start,last,scale,cx,cy,win;
function reset(){
  bike=goal=[50,50];lit=0;start=0;last=0;win=false;
}
function dot([x,y],r,color){
  pen.fillStyle=color;pen.beginPath();pen.arc(x,y,r,0,2*Math.PI);pen.fill();
}
function draw(t){
  const dt=Math.min(.05,(t-last)/1000);last=t;
  const left=start?Math.max(0,25-(t-start)/1000):25;
  if(!win&&left){
    const dx=goal[0]-bike[0],dy=goal[1]-bike[1];
    const f=Math.min(1,dt*39/(Math.hypot(dx,dy)||1));
    bike=[bike[0]+dx*f,bike[1]+dy*f];
    if(Math.hypot(bike[0]-relays[lit][0],bike[1]-relays[lit][1])<5)win=++lit===relays.length;
  }
  canvas.width=innerWidth;canvas.height=innerHeight;
  scale=Math.min(innerWidth,innerHeight-90)/100;
  cx=(innerWidth-scale*100)/2;cy=(innerHeight-scale*100)/2+18;
  pen.fillStyle='#151420';pen.fillRect(0,0,innerWidth,innerHeight);
  pen.fillStyle='#fff';pen.font='bold 18px system-ui';pen.textAlign='center';
  pen.fillText('SWITCHLIGHT    '+lit+' / 5    '+(win?'+17':Math.ceil(left)+'s'),innerWidth/2,37);
  pen.translate(cx,cy);pen.scale(scale,scale);
  pen.strokeStyle='#4b4861';pen.lineWidth=1;pen.beginPath();
  for(const p of relays)pen.lineTo(...p);
  pen.stroke();
  relays.forEach((p,i)=>{
    const color=i<lit?'#65ffd1':i===lit?'#ffaf46':'#918ba5';
    dot(p,5,color);dot(p,4,'#151420');
    pen.fillStyle=color;pen.font='bold 4px monospace';pen.fillText(i+1,p[0],p[1]+1.4);
  });
  dot(bike,2.75,'#65ffd1');dot(bike,1.25,'white');
  if(!left||win){
    pen.font='bold 5px system-ui';pen.fillStyle='white';
    pen.fillText(win?'CIRCUIT LIT':'TIME OUT',50,62);
  }
  requestAnimationFrame(draw);
}
canvas.onpointerdown=e=>{
  const now=performance.now();
  if(win||start&&now-start>=25000)reset();
  start||=now;
  goal=[(e.clientX-cx)/scale,(e.clientY-cy)/scale];
};
reset();requestAnimationFrame(draw);
