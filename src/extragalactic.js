import * as THREE from 'three';
import { LIGHT_YEAR, MAX_ZOOM, TAU, smooth } from './model.js';
import { cosmicCatalog, cosmicTypes } from './cosmic-catalog.js';

const layers = [
  { range:[.72e6,18e6], fade:[18.42,19.43,20.15,21.23], count:4600, exposure:.44 },
  { range:[13e6,230e6], fade:[19.60,20.69,21.65,22.54], count:32400, exposure:.31 },
  { range:[160e6,2.8e9], fade:[20.67,21.68,22.00,23.40], count:84000, exposure:.20 },
  { range:[1.9e9,13e9], fade:[21.45,22.64,24,25], count:296000, exposure:.43 },
];
const featuredIndexPositions=[[-.40,.16],[.25,.29],[-.30,-.19],[.29,.07]];

// Distances are approximate, with light-travel distances for remote objects.
// Directions are composed for this teaching view rather than taken from a sky catalog.
const landmarks = [
  { name:'M87 星系', note:'首张黑洞照片 · 约 5,500 万光年', ly:55e6, direction:[-.78,.58,-.25], zoom:[19.78,20.55,22.13,22.58], color:'#ffc38e' },
  { name:'M51 涡状星系', note:'旋臂中的恒星诞生地 · 约 3,100 万光年', ly:31e6, direction:[.86,.27,-.46], zoom:[19.62,20.38,21.35,21.98], color:'#a1d8ff' },
  { name:'斯蒂芬五重星系', note:'四个远方星系相互作用 · 约 2.9 亿光年', ly:290e6, direction:[.48,-.63,-.52], zoom:[20.46,21.20,22.32,22.90], color:'#f4b6a4' },
  { name:'3C 273 类星体', note:'首个获确认的类星体 · 约 25 亿光年', ly:2.5e9, direction:[-.98,-.16,.19], zoom:[21.55,22.30], color:'#ffd3a2' },
  { name:'子弹星系团', note:'暗物质的观测证据 · 约 38 亿光年', ly:3.8e9, direction:[.68,-.70,.09], zoom:[21.78,22.51], color:'#c6b8ff' },
  { name:'韦布首张深场', note:'SMACS 0723 · 引力透镜', ly:4.6e9, direction:[-.49,.66,-.57], zoom:[21.90,22.65], color:'#b9dfff' },
  { name:'El Gordo 星系团', note:'韦布观测 · 引力透镜弧', ly:7.6e9, direction:[.62,-.12,-.775], zoom:[22.18,22.89], color:'#ffc5a3' },
];

const vertex = `
  attribute float brilliance;
  varying vec3 hue;
  varying float light;
  uniform float density;
  #ifndef SKY_BACKDROP
  attribute float extent;
  varying float shape;
  varying vec2 axis;
  uniform float lensPixels, wide;
  #endif
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vec4 view = modelViewMatrix*vec4(position,1.0);
    gl_Position=projectionMatrix*view;
    #include <logdepthbuf_vertex>
    hue=color;
    light=brilliance*density;
    #ifdef SKY_BACKDROP
    gl_PointSize=2.35+brilliance*2.1;
    #else
    float angular=lensPixels*extent*length(modelMatrix[0].xyz)/max(-view.z,0.025);
    float sampling=1.15+brilliance*mix(4.45,3.2,wide);
    float detail=smoothstep(.72+wide*.13,.98,brilliance);
    gl_PointSize=clamp(max(sampling+detail*4.5,angular),1.12,14.0);
    float angle=position.x*83.0+position.y*27.0;
    axis=vec2(cos(angle),sin(angle));
    shape=detail;
    #endif
  }
`;
const fragment = `
  varying vec3 hue;
  varying float light;
  #ifndef SKY_BACKDROP
  varying float shape;
  varying vec2 axis;
  #endif
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    vec2 p=2.0*gl_PointCoord-1.0;
    float r=dot(p,p);
    #ifdef SKY_BACKDROP
    float falloff=max(0.0,1.0-r);
    gl_FragColor=vec4(hue,light*falloff*falloff*falloff);
    #else
    float along=dot(p,axis);
    float ellipse=r+along*along*shape*2.8;
    float core=exp(-r*10.5)*0.82+exp(-ellipse*3.3)*(0.20+shape*0.32);
    gl_FragColor=vec4(hue,light*core*(1.0-smoothstep(.67,1.0,r)));
    #endif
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
function distributed(next,minimum,wide) {
  const unit=direction(next);
  const t=next();
  return unit.multiplyScalar(wide ? minimum+(1-minimum)*t**.58 : minimum**(1-t**.74));
}

function makeField(config,index) {
  const next=random(917371+index*8213);
  const [inner,outer]=config.range;
  const points=new Float32Array(config.count*3), colors=new Float32Array(points.length);
  const intensity=new Float32Array(config.count);
  const extent=config.background?null:new Float32Array(config.count);
  const palette=['#98c8f5','#deeaff','#ffd7af','#e8ac85','#aab6f5','#6688c2','#fff4df','#d9ace2']
    .map(hex=>new THREE.Color(hex));
  // Use clustered filaments mixed with a sparser population in the space between them.
  const wide=outer>3e9;
  const knots=Array.from({length:18+index*14},()=>distributed(next,inner/outer,wide));
  const strand=new THREE.Vector3();
  for(let i=0;i<config.count;i++) {
    const p=distributed(next,inner/outer,wide);
    if (i%5 < (wide?2:3) && index>0 && !config.background) {
      const a=knots[i%knots.length], b=knots[(i*11+7)%knots.length];
      p.multiplyScalar((.016+next()*.23)**1.18).add(strand.copy(a).lerp(b,next()));
    }
    p.toArray(points,i*3);
    const tint=palette[Math.floor(next()*palette.length)];
    tint.toArray(colors,i*3);
    intensity[i]=config.background ? .42+.58*next()**3.2 : .12+.88*next()**4.1;
    if (extent) extent[i]=(23_000+next()**2*109_000)/outer;
  }
  const geometry=new THREE.BufferGeometry();
  for (const [key,value,itemSize] of [
    ['position',points,3],['color',colors,3],['brilliance',intensity,1],
  ]) geometry.setAttribute(key,new THREE.BufferAttribute(value,itemSize));
  if (extent) geometry.setAttribute('extent',new THREE.BufferAttribute(extent,1));
  const material=new THREE.ShaderMaterial({
    defines:config.background?{SKY_BACKDROP:1}:{},
    uniforms:{lensPixels:{value:600},density:{value:0},wide:{value:wide?1:0}},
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
    this.backdrop=makeField({range:[8e9,13e9],count:520000,background:true},4);
    this.backdrop.cloud.scale.setScalar(28);
    universe.scene.add(this.backdrop.cloud);
    this.milkyWay=marker(universe,'#ffd691');
    this.milkyWayLabel=universe.label('银河系 · 我们在这里','star solar-pin');
    this.andromeda=marker(universe,'#c8d8ff',universe.texture('galaxy'));
    this.andromedaPoint=marker(universe,'#d3e0ff');
    // Direction is schematic. The catalog distance is the scale reference.
    this.andromedaPosition=new THREE.Vector3(.89,.15,-.32).normalize().multiplyScalar(2.5e6*LIGHT_YEAR);
    this.andromedaLabel=universe.label('仙女座星系','star');
    this.landmarks=landmarks.map(entry=>{
      const label=universe.label(entry.name,'cosmic-landmark');
      label.style.setProperty('--landmark-color',entry.color);
      const detail=document.createElement('small');
      detail.textContent=entry.note;
      label.append(detail);
      return {...entry,label,light:marker(universe,entry.color),
        position:new THREE.Vector3(...entry.direction).normalize().multiplyScalar(entry.ly*LIGHT_YEAR)};
    });
    this.index=cosmicCatalog.map(([name,,type],i)=>{
      const label=universe.label(name,'cosmic-index');
      const dot=document.createElement('i');
      label.prepend(dot);
      label.style.setProperty('--landmark-color',cosmicTypes[type]);
      const [x,y]=featuredIndexPositions[i] ?? [(((i*5)%9)-4)*.139,(2-Math.floor(i/9))*.135];
      const depth=[-.14,.12,.03,-.23,.17][i%5];
      const position=new THREE.Vector3(x,y*.575+depth*.818,-y*.818+depth*.575).multiplyScalar(10**MAX_ZOOM);
      return {label,name,position};
    });
    this.selectedIndex=-1;
    this.hudElements=document.querySelectorAll('.topbar,.view-title,.object-card,.console');
    this.hudBounds=[];
    this.nextLayout=0;
    this.target=new THREE.Vector3();
    this.frame={point:0,layers:0,diameter:0};
  }

  drawLandmarks(z,d,point,now) {
    const u=this.universe;
    if (z>19.6 && now>=this.nextLayout) {
      this.hudBounds=Array.from(this.hudElements,element=>element.getBoundingClientRect());
      this.nextLayout=now+.25;
    }
    const occupied=[...this.hudBounds];
    if (point>.025) {
      const p=u.project(this.milkyWay.position);
      const x=(p.x*.5+.5)*u.width, y=(.5-p.y*.5)*u.height;
      occupied.push({left:x-66,right:x+66,top:y-8,bottom:y+27});
    }
    let marked=0;
    const labeledNames=new Set();
    for (const entry of this.landmarks) {
      const {label,light,position,zoom}=entry;
      const [enter,full,hold=24,exit=25]=zoom;
      const alpha=smooth(enter,full,z)*(1-smooth(hold,exit,z));
      if (alpha<.025) {
        label.hidden=true;
        light.visible=false;
        continue;
      }
      this.target.copy(u.galacticCenter).add(position);
      u.setPosition(light,this.target,d);
      light.scale.setScalar(.013*light.position.distanceTo(u.camera.position));
      light.material.opacity=alpha*.91;
      light.visible=true;
      const anchor=u.labelAt(label,light.position,alpha,12,true);
      if (!anchor) continue;
      entry.width ??= label.offsetWidth;
      entry.height ??= label.offsetHeight;
      const [x,y]=anchor;
      const left=x-entry.width*.5-5, right=x+entry.width*.5+5;
      const top=y+9, bottom=top+entry.height+7;
      label.hidden=left<9 || right>u.width-9 || bottom>u.height-9 || occupied.some(box=>
        left<box.right && right>box.left && top<box.bottom && bottom>box.top);
      if (!label.hidden) {
        occupied.push({left,right,top,bottom});
        labeledNames.add(entry.name);
        marked++;
      }
    }
    const indexAlpha=smooth(21.92,22.63,z);
    const selected=this.selectedIndex;
    for (let slot=-1;slot<this.index.length;slot++) {
      if (slot===selected && slot>=0) continue;
      const i=slot<0?selected:slot;
      if (i<0) continue;
      const entry=this.index[i];
      const {label,position}=entry;
      if (indexAlpha<.025 || (i!==selected && labeledNames.has(entry.name))) { label.hidden=true; continue; }
      this.target.copy(position).multiplyScalar(1/d);
      const anchor=u.labelAt(label,this.target,indexAlpha*(i===selected?1:.85),0,true);
      if (!anchor) continue;
      entry.width ??= label.offsetWidth;
      const [x,y]=anchor;
      const left=x-entry.width*.5-4, right=x+entry.width*.5+4, top=y-3, bottom=y+19;
      label.hidden=left<7 || right>u.width-7 || bottom>u.height-7 || occupied.some(box=>
        left<box.right && right>box.left && top<box.bottom && bottom>box.top);
      if (!label.hidden) { occupied.push({left,right,top,bottom}); marked++; }
    }
    return marked;
  }

  draw(z,d,now) {
    const u=this.universe;
    const height=u.height*u.renderer.getPixelRatio();
    const focal=height/(2*Math.tan(THREE.MathUtils.degToRad(u.camera.fov*.5)));
    const deepBrightness=.70+.30*smooth(.52,1.2,u.camera.aspect);
    const backgroundExposure=.33+.37*smooth(8.65,16,z)-.09*smooth(21.85,22.9,z);
    const backgroundAlpha=smooth(3.35,4.43,z)*backgroundExposure*deepBrightness;
    this.backdrop.cloud.visible=backgroundAlpha>.004;
    this.backdrop.material.uniforms.density.value=backgroundAlpha;
    let active=0, points=0;
    for(const {cloud,material,config} of this.fields) {
      const [enter,full,hold,exit]=config.fade;
      const amount=smooth(enter,full,z)*(1-smooth(hold,exit,z));
      cloud.visible=amount>.004;
      if (!cloud.visible) continue;
      active++;
      points+=config.count;
      cloud.scale.setScalar(config.range[1]*LIGHT_YEAR/d);
      u.setPosition(cloud,u.galacticCenter,d);
      material.uniforms.lensPixels.value=focal;
      material.uniforms.density.value=amount*config.exposure*deepBrightness;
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
    u.labelAt(this.andromedaLabel,this.andromeda.position,appear*neighbor,z>20.3?-17:13);
    const marked=this.drawLandmarks(z,d,point,now);
    this.frame={point,layers:active,points,backdrop:this.backdrop.cloud.visible?this.backdrop.config.count:0,marked,diameter:102_000*LIGHT_YEAR/d};
  }
}
