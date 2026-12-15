import * as T from 'three';

// Horizon-coloured atmospheric perspective, lit broken cloud bands and a low sun.
export function sky(scene,renderer){
  scene.fog=new T.FogExp2(0xffbfad,.0104);
  const hemi=new T.HemisphereLight(0xffedef,0xf2b5d1,1.76);
  const sun=new T.DirectionalLight(0xffddaa,2.15);
  scene.add(hemi,sun,sun.target);
  sun.castShadow=true;
  const size=innerWidth<730?1024:2048;
  sun.shadow.mapSize.set(size,size);
  Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30,near:.5,far:150});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00026;sun.shadow.normalBias=.018;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const sky=new T.Mesh(new T.SphereGeometry(350,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      float hash(vec2 p){return fract(sin(dot(p,vec2(147.7,73.3)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p), u=fract(p);u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),
          mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
      }
      float cloud(vec2 p){
        return noise(p)*.48+noise(p*2.2)*.25+noise(p*4.6)*.16+noise(p*9.5)*.08+noise(p*21.)*.05;
      }
      void main(){
        vec3 d=normalize(ray);
        float y=max(.0,d.y);
        vec3 c=mix(vec3(1.,.735,.56),vec3(1.,.32,.36),smoothstep(0.,.22,y));
        c=mix(c,vec3(.29,.21,.57),smoothstep(.14,.46,y));
        c=mix(c,vec3(.015,.14,.42),smoothstep(.34,.78,y));
        vec2 p=vec2(d.x,d.z)*3./(y+.07);
        float v=cloud(p*vec2(.63,1.2));
        vec3 bank=mix(vec3(1.,.66,.44),vec3(.44,.19,.38),smoothstep(.53,.82,v));
        c=mix(c,bank,smoothstep(.5,.76,v)*.8*smoothstep(.035,.13,y));
        float r=length(d-normalize(vec3(.046,.151,-1.)));
        c+=vec3(1.,.44,.14)*(.78*exp(-r*5.)+1.3*exp(-r*18.));
        c=mix(c,vec3(1.,1.,.81),1.-smoothstep(.038,.040,r));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder=-100;
  scene.add(sky);
  return camera=>{
    sky.position.copy(camera.position);
    const x=Math.round(camera.position.x),z=Math.round(camera.position.z);
    sun.position.set(x-30,34,z-49);sun.target.position.set(x,0,z);
  };
}
