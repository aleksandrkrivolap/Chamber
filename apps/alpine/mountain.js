import * as T from 'three';

const {sin,cos,abs,max}=Math;
export const course=d=>5.6*sin(d*.061)+2*sin(d*.138);
export const height=(x,d)=>-d*.242+sin(d*.094)*.42+sin(d*.038+x*.11)*.3
  +max(0,abs(x-course(d))-11)**1.27*(.23+.091*sin(d*.28+x*.072));
export function mountain(scene){
  let seed=572;
  const random=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  scene.background=new T.Color(0xb7d9ef);
  scene.fog=new T.FogExp2(0xc2def5,.0042);
  const sky=new T.Mesh(new T.SphereGeometry(1600,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:`varying vec3 v;
    void main(){
      vec3 n=normalize(v);
      float sun=max(0.,dot(n,normalize(vec3(-.51,.24,-1.))));
      vec3 c=mix(vec3(.86,.925,.99),vec3(.025,.205,.55),smoothstep(-.09,.48,n.y));
      gl_FragColor=vec4(c+vec3(1.,.8,.58)*(.44*pow(sun,14.)+1.1*pow(sun,220.)+4.*pow(sun,5300.)),1.);
      #include <colorspace_fragment>
    }`
  }));
  scene.add(sky);
  const sun=new T.DirectionalLight(0xffedcf,2.32);
  sun.position.set(-56,58,-52);scene.add(sun,new T.HemisphereLight(0xd6e9ff,0x9daecc,1.88));
  // Folded, snow-covered rock faces across the valley.
  for(let layer=0;layer<3;layer++){
    const g=new T.PlaneGeometry(1900,1,400,68);
    const pos=g.attributes.position, colors=[];
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),v=pos.getY(i)+.5;
      const a=x+layer*748+v*16;
      let ridge=0;
      for(let k=1;k<80;k*=2)ridge+=abs(sin(.012*k*a+sin(a*.018)+v*k*.45))*64/k;
      const h=54+layer*41+sin(a*.011)*49-ridge;
      const z=-720-layer*230+(1-v)*160+sin(x*.047+v*2)*24+sin(a*.25)*5;
      pos.setXYZ(i,x,v*h-(1-v)*183+random()*3,z);
    }
    g.computeVertexNormals();
    for(let i=0;i<pos.count;i++){
      const snow=g.attributes.normal.getY(i)+random()*.32>.37;
      const color=new T.Color(snow?0xeef7ff:0x485c78).lerp(new T.Color(0xb8d3f3),.26+layer*.22);
      colors.push(...color.toArray());
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const peak=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,fog:false,side:T.DoubleSide}));
    scene.add(peak);
  }
  const ground=new T.PlaneGeometry(174,480,165,340);
  const points=ground.attributes.position;
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),d=points.getY(i)+210;
    points.setXYZ(i,x,height(x,d),-d);
  }
  ground.computeVertexNormals();
  const powder=new T.MeshLambertMaterial({color:0xe0efff});
  powder.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 snowPos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsnowPos=position;');
    s.fragmentShader='varying vec3 snowPos;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 q=snowPos.xz;
      float x=q.x+5.6*sin(q.y*.061)+2.*sin(q.y*.138);
      float band=smoothstep(7.,16.,abs(x));
      float lines=sin(58.*x+sin(q.y*.45));
      float grain=fract(sin(dot(floor(q*77.),vec2(15.44,53.12)))*451.46);
      float marks=abs(fract(x*.248+sin(q.y*.15)*.3)-.5);
      outgoingLight *= .92 + .105*grain + (.023*lines-.11*step(.472,marks))*(1.-band)*exp(-.042*length(vViewPosition));
      outgoingLight=mix(outgoingLight,outgoingLight*vec3(.51,.68,.92),band*.62);
      #include <opaque_fragment>`);
  };
  scene.add(new T.Mesh(ground,powder));
  const spruce=new T.ConeGeometry(1,1,32,3,true);
  const needles=spruce.attributes.position;
  for(let i=0;i<needles.count;i++){
    const factor=(i%2?.63:1.07)*(.82+random()*.36);
    needles.setXYZ(i,needles.getX(i)*factor,needles.getY(i)-.23*random()*(.5-needles.getY(i)),needles.getZ(i)*factor);
  }
  spruce.computeVertexNormals();
  const forest=new T.InstancedMesh(spruce,new T.MeshLambertMaterial(),17000);
  const dummy=new T.Object3D();
  let count=0;
  function layer(x,y,z,w,h,color){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,w);dummy.rotation.y=random()*6;
    dummy.updateMatrix();forest.setMatrixAt(count,dummy.matrix);forest.setColorAt(count++,new T.Color(color));
  }
  for(let i=0;i<1190;i++){
    const d=random()*446-18,side=i%2?1:-1;
    const x=course(d)+side*(13+random()**1.4*51),h=3+random()*9,y=height(x,d)-.55;
    layer(x,y+h*.25,-d,h*.027,h*.71,0x443737);
    for(let j=0;j<6;j++){
      const r=h*(.20-j*.022),cy=y+h*(.31+j*.117);
      layer(x,cy,-d,r,h*.345,0x123b49);
      layer(x,cy+h*.042,-d,r*1.06,h*.349,0xe3f2ff);
    }
  }
  forest.count=count;scene.add(forest);
  const box=new T.BoxGeometry();
  const block=(x,d,y,w,h,l,color)=>{
    const obj=new T.Mesh(box,new T.MeshLambertMaterial({color}));
    obj.position.set(x,height(x,d)+y,-d);obj.scale.set(w,h,l);scene.add(obj);return obj;
  };
  for(let i=0;i<86;i++){
    const d=i*5-8;
    for(const side of [-1,1]){
      const x=course(d)+side*10.5;
      block(x,d,.54,.062,1.36,.062,0x2364ad);
      block(x,d,1.13,.12,.33,.12,0xff4922);
    }
  }
  const gates=[];
  for(let i=0;i<16;i++){
    const d=19+i*24,x=course(d),color=i%2?0x006ada:0xf42826;
    const panels=[];
    for(const side of [-1,1]){
      for(const off of [0,1.08])block(x+side*(3.5+off),d,1.16,.078,2.52,.078,color);
      panels.push(block(x+side*4.04,d,1.69,1.13,.76,.06,color));
      block(x+side*4.04,d,1.64,.78,.083,.068,0xffffff);
    }
    if(i%3===2){
      for(const side of [-1,1]){
        block(x+side*3.55,d,2.76,.18,.45,.18,0xffba00);
        block(x+side*3.55,d,3.05,.32,.16,.32,0xffed72);
      }
    }
    gates.push({x,d,panels,color});
  }
  const d=404;
  for(const s of [-1,1])block(course(d)+s*8,d,3,.58,6.1,.58,0xff3919);
  for(let i=0;i<32;i++)block(course(d)-7.75+i*.5,d,6,.5,.85,.45,i%2?0x112742:0xffffff);
  return {gates,sky};
}
