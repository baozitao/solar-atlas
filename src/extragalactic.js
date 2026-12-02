import * as THREE from 'three';
import { LIGHT_YEAR, TAU, smooth } from './model.js';

const layers = [
  { range:[.72e6,18e6], fade:[18.42,19.43,20.15,21.23], count:150 },
  { range:[13e6,230e6], fade:[19.75,20.79,21.65,22.54], count:1500 },
  { range:[160e6,2.8e9], fade:[20.85,21.84,22.65,23.45], count:5400 },
  { range:[1.9e9,13e9], fade:[21.93,22.88,24,25], count:12200 },
];

const vertex = `
  attribute float brilliance;
  attribute float extent;
  varying vec3 hue;
  varying float light;
  uniform float lensPixels, density;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vec4 view = modelViewMatrix*vec4(position,1.0);
    float depth=-view.z;
    gl_Position=projectionMatrix*view;
    #include <logdepthbuf_vertex>
    float angular=lensPixels*extent*length(modelMatrix[0].xyz)/max(depth,0.025);
    float sampling=1.40+brilliance*4.15;
    gl_PointSize=clamp(max(sampling,angular),1.20,13.0);
    hue=color;
    light=brilliance*density;
  }
`;
const fragment = `
  varying vec3 hue;
  varying float light;
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    vec2 p=2.0*gl_PointCoord-1.0;
    float r=dot(p,p);
    float core=exp(-r*9.2)*0.89+exp(-r*2.4)*0.19;
    gl_FragColor=vec4(hue,light*core*(1.0-smoothstep(.67,1.0,r)));
    #include <colorspace_fragment>
  }
`;

function random(seed) {
  return () => ((seed=(1664525*seed+1013904223)>>>0)/4294967296);
}
function direction(next) {
  const longitude=next()*TAU, y=next()*2-1, r=Math.sqrt(1-y*y);
  return new THREE.Vector3(r*Math.cos(longitude),y,r*Math.sin(longitude));
}
function distributed(next,minimum,maximum) {
  return direction(next).multiplyScalar(minimum*(maximum/minimum)**(next()**.74));
}

function makeField(config,index) {
  const next=random(917371+index*8213);
  const [inner,outer]=config.range;
  const points=[], colors=[], intensity=[], extent=[];
  const palette=['#b4c8ef','#d5e3ff','#f1ded4','#dfaf91','#a5adf4','#7e9ac7','#fff4df']
    .map(hex=>new THREE.Color(hex));
  // Use clustered filaments mixed with a sparser population in the space between them.
  const knots=Array.from({length:18+index*14},()=>distributed(next,inner/outer,1.0));
  for(let i=0;i<config.count;i++) {
    const p=distributed(next,inner/outer,1);
    if (i%4!==0 && index>0) {
      const a=knots[i%knots.length], b=knots[(i*11+7)%knots.length];
      p.multiplyScalar((.025+next()*.2)**1.2).add(a.clone().lerp(b,next()));
    }
    points.push(p.x,p.y,p.z);
    const tint=palette[Math.floor(next()*palette.length)];
    colors.push(tint.r,tint.g,tint.b);
    intensity.push(.14+.86*next()**3.7);
    extent.push((23_000+next()**2*109_000)/outer);
  }
  const geometry=new THREE.BufferGeometry();
  for (const [key,value,itemSize] of [
    ['position',points,3],['color',colors,3],['brilliance',intensity,1],['extent',extent,1],
  ]) geometry.setAttribute(key,new THREE.Float32BufferAttribute(value,itemSize));
  const material=new THREE.ShaderMaterial({
    uniforms:{lensPixels:{value:600},density:{value:0}},
    vertexShader:vertex,fragmentShader:fragment,
    vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
  });
  const cloud=new THREE.Points(geometry,material);
  cloud.frustumCulled=false;
  cloud.renderOrder=-3;
  return { cloud, material, config };
}

function marker(universe,color, texture=universe.radial) {
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({
    map:texture,color,blending:THREE.AdditiveBlending,transparent:true,
    depthWrite:false,depthTest:false,toneMapped:false,
  }));
  sprite.renderOrder=6;
  universe.scene.add(sprite);
  return sprite;
}

export class ExtragalacticSpace {
  constructor(universe) {
    this.universe=universe;
    this.fields=layers.map(makeField);
    for(const {cloud} of this.fields) universe.scene.add(cloud);
    this.milkyWay=marker(universe,'#ffd691');
    this.milkyWayLabel=universe.label('银河系 · 我们在这里','star solar-pin');
    this.andromeda=marker(universe,'#c8d8ff',universe.texture('galaxy'));
    this.andromedaPoint=marker(universe,'#d3e0ff');
    // Direction is schematic. The catalog distance is the scale reference.
    this.andromedaPosition=new THREE.Vector3(.89,.15,-.32).normalize().multiplyScalar(2.5e6*LIGHT_YEAR);
    this.andromedaLabel=universe.label('仙女座星系','star');
    this.target=new THREE.Vector3();
    this.frame={point:0,layers:0,diameter:0};
  }

  draw(z,d) {
    const u=this.universe;
    const height=u.height*u.renderer.getPixelRatio();
    const focal=height/(2*Math.tan(THREE.MathUtils.degToRad(u.camera.fov*.5)));
    let active=0;
    for(const {cloud,material,config} of this.fields) {
      const [enter,full,hold,exit]=config.fade;
      const amount=smooth(enter,full,z)*(1-smooth(hold,exit,z));
      cloud.visible=amount>.004;
      if (!cloud.visible) continue;
      active++;
      cloud.scale.setScalar(config.range[1]*LIGHT_YEAR/d);
      u.setPosition(cloud,u.galacticCenter,d);
      material.uniforms.lensPixels.value=focal;
      material.uniforms.density.value=amount*.90;
    }

    u.setPosition(this.milkyWay,u.galacticCenter,d);
    const point=smooth(19.42,20.57,z);
    this.milkyWay.visible=point>.003;
    this.milkyWay.material.opacity=point;
    const viewingDistance=this.milkyWay.position.distanceTo(u.camera.position);
    this.milkyWay.scale.setScalar(.016*viewingDistance);
    u.labelAt(this.milkyWayLabel,this.milkyWay.position,point,13);

    this.target.copy(u.galacticCenter).add(this.andromedaPosition);
    u.setPosition(this.andromeda,this.target,d);
    this.andromedaPoint.position.copy(this.andromeda.position);
    const appear=smooth(18.70,19.42,z);
    const fade=1-smooth(19.95,20.95,z);
    const neighbor=1-smooth(20.25,21.65,z);
    this.andromeda.visible=appear*fade>.004;
    this.andromeda.material.opacity=appear*fade*.83;
    const ang=152_000*LIGHT_YEAR/d;
    this.andromeda.scale.set(ang,ang*.45,1);
    this.andromeda.material.rotation=.41;
    this.andromedaPoint.visible=appear*(1-fade)*neighbor>.004;
    this.andromedaPoint.material.opacity=appear*(1-fade)*neighbor;
    this.andromedaPoint.scale.setScalar(.012*this.andromeda.position.distanceTo(u.camera.position));
    u.labelAt(this.andromedaLabel,this.andromeda.position,appear*neighbor,13);
    this.frame={point,layers:active,diameter:102_000*LIGHT_YEAR/d};
  }
}
