import * as THREE from 'three';
import { PLANETS, TAU, clamp, orbitXYZ, rad, smooth } from './model.js';

export const EARTH_RECORD = PLANETS.find(planet=>planet.id==='earth');
export const EARTH_TILT = EARTH_RECORD.axialTilt;
// The model uses the perihelion direction as longitude zero. December solstice
// occurs about 13 days before perihelion, so the two points are deliberately distinct.
export const WINTER_SOLSTICE = -rad(13);
export const SUMMER_SOLSTICE = Math.PI+WINTER_SOLSTICE;
const UP = new THREE.Vector3(0,1,0);
export const EARTH_POLE = new THREE.Vector3(
  Math.sin(EARTH_TILT)*Math.cos(WINTER_SOLSTICE),
  Math.cos(EARTH_TILT),
  Math.sin(EARTH_TILT)*Math.sin(WINTER_SOLSTICE),
);

function litMaterial(material, light, kind) {
  const existing = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  const uniforms = {
    geoSun:{value:light},
    geoBlocker:{value:new THREE.Vector3()},
    geoShadow:{value:0},
    mapLight:{value:0},
  };
  material.customProgramCacheKey=()=>cacheKey+'-sunlit-'+kind;
  material.onBeforeCompile=function(shader,renderer) {
    existing.call(this,shader,renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=`
      uniform vec3 geoSun;
      uniform vec3 geoBlocker;
      uniform float geoShadow, mapLight;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float incidence = dot(normalize(normal),geoSun);
      float daylight = smoothstep(-0.022,0.065,incidence);
      float ramp = max(incidence,0.0);
      vec3 night = diffuseColor.rgb * ${kind==='cloud'?'0.055':'0.032'};
      vec3 lit = diffuseColor.rgb * (0.69+1.16*ramp);
      vec3 surfaceLight = mix(night,lit,daylight);
      vec3 ray = (-vViewPosition) - geoBlocker;
      float behind = dot(ray,-geoSun);
      float sideways = length(ray+behind*geoSun);
      if (geoShadow > 0.0 && behind>0.0) {
        float shade = 1.0-smoothstep(geoShadow*0.49,geoShadow*1.19,sideways);
        vec3 eclipsed = ${kind==='moon'
          ? 'surfaceLight*vec3(0.23,0.058,0.026)+vec3(0.061,0.006,0.002)'
          : 'surfaceLight*0.10'};
        surfaceLight = mix(surfaceLight,eclipsed,shade*daylight);
      }
      outgoingLight = mix(surfaceLight,outgoingLight,mapLight);
      #include <opaque_fragment>
    `);
  };
  return uniforms;
}

function segment(scene,color) {
  const positions=new THREE.BufferAttribute(new Float32Array(6),3);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',positions);
  const line=new THREE.Line(geo,new THREE.LineBasicMaterial({
    color,transparent:true,depthWrite:false,toneMapped:false,
  }));
  line.frustumCulled=false;
  line.renderOrder=4;
  scene.add(line);
  return line;
}
function drawSegment(line,a,b,opacity) {
  line.visible=opacity>.01;
  if (!line.visible) return;
  const array=line.geometry.attributes.position;
  array.setXYZ(0,a.x,a.y,a.z);
  array.setXYZ(1,b.x,b.y,b.z);
  array.needsUpdate=true;
  line.material.opacity=opacity;
}

export function earthSeason(phase) {
  const angle=((phase-WINTER_SOLSTICE)%TAU+TAU)%TAU;
  const quarter=Math.floor((angle+1e-9)/(Math.PI/2))%4;
  return ['冬季','春季','夏季','秋季'][quarter];
}

export class EarthScene {
  constructor(universe,earth) {
    this.universe=universe;
    this.earth=earth;
    this.moon=earth.moons[0];
    this.sunDirection=new THREE.Vector3();
    this.viewSun=new THREE.Vector3();
    this.tip=new THREE.Vector3();
    this.tail=new THREE.Vector3();
    this.at=new THREE.Vector3();
    this.moonTarget=new THREE.Vector3();
    earth.obliquity.quaternion.setFromUnitVectors(UP,EARTH_POLE);
    this.surfaces=[
      litMaterial(earth.surface.material,this.viewSun,'earth'),
      litMaterial(earth.clouds.material,this.viewSun,'cloud'),
    ];
    this.lunar=litMaterial(this.moon.mesh.material,this.viewSun,'moon');
    this.axis=segment(universe.scene,'#d5edff');
    this.vertical=segment(universe.scene,'#708ca4');
    this.lightLine=segment(universe.scene,'#ffc679');
    this.apsisLine=segment(universe.scene,'#c9996a');
    this.shadowLine=segment(universe.scene,'#819aec');
    this.apsisPins=Array.from({length:2},()=>{
      const pin=new THREE.Sprite(new THREE.SpriteMaterial({
        map:universe.radial,color:'#ffcb84',transparent:true,depthWrite:false,
        blending:THREE.AdditiveBlending,toneMapped:false,
      }));
      universe.scene.add(pin);
      return pin;
    });
    this.labels={
      north:universe.label('北极','earth-mark axis-mark'),
      south:universe.label('南极','earth-mark axis-mark'),
      axis:universe.label('地轴 23.44°','earth-mark'),
      sun:universe.label('太阳光','earth-mark light-mark'),
      shadow:universe.label('影子方向','earth-mark'),
      footprint:universe.label('月影','earth-mark'),
      peri:universe.label('近日点 · 0.9833 AU','earth-mark apsis-mark'),
      aph:universe.label('远日点 · 1.0167 AU','earth-mark apsis-mark'),
    };
    this.declination=0;
    this.distanceAU=1;
    this.eclipse='';
  }

  calculate(state,dt) {
    this.sunDirection.copy(this.earth.position).negate().normalize();
    this.declination=Math.asin(clamp(EARTH_POLE.dot(this.sunDirection),-1,1))/rad(1);
    this.distanceAU=Math.hypot(...orbitXYZ(this.earth.phase,1,EARTH_RECORD.ecc,0));
    const guide=state.earthGuide;
    const isEclipse=guide==='solar'||guide==='lunar';
    const active=isEclipse && state.zoom<6.23;
    if (active && !state.paused && !state.flight) state.eclipseTime+=dt;
    if (active) {
      // Drive the test transit across the Earth–Sun axis in the real scene.
      const axial=guide==='solar'?1:-1;
      const passage=Math.sin((state.eclipseTime*.34)-.43);
      const arc=passage*(guide==='solar'?.55:.61);
      this.at.crossVectors(UP,this.sunDirection).normalize().multiplyScalar(.34).add(UP).normalize();
      this.moonTarget.copy(this.earth.position)
        .addScaledVector(this.sunDirection,this.moon.orbitAxis*axial*Math.cos(arc))
        .addScaledVector(this.at,this.moon.orbitAxis*Math.sin(arc));
      const focus=1-smooth(5.85,6.23,state.zoom);
      this.moon.position.lerp(this.moonTarget,focus);
    }
    this.at.copy(this.moon.position).sub(this.earth.position);
    const along=this.at.dot(this.sunDirection);
    const offset=this.at.addScaledVector(this.sunDirection,-along).length();
    const eclipseOffset=active?offset:offset*this.moon.record.semimajor/this.moon.orbitAxis;
    this.solarShadow=along>0?(active?1:1-smooth(EARTH_RECORD.radius*.87,EARTH_RECORD.radius*1.18,eclipseOffset)):0;
    this.lunarShadow=along<0?(active?1:1-smooth(EARTH_RECORD.radius*.87,EARTH_RECORD.radius*1.18,eclipseOffset)):0;
    this.eclipse=along>0 && eclipseOffset < EARTH_RECORD.radius*.50 ? '月影经过地球' :
      along<0 && eclipseOffset < EARTH_RECORD.radius*.92 ? '月球进入地影' : '';
  }

  updateLighting(state) {
    const {earth,moon,universe} = this;
    const view=universe.camera.matrixWorldInverse;
    this.viewSun.copy(this.sunDirection).transformDirection(view);
    const earthRadius=earth.root.scale.x, moonRadius=moon.mesh.scale.x;
    const guideMap=1-smooth(2.46,3.18,state.zoom);
    const eclipseStrength=(1-smooth(5.45,6.40,state.zoom));
    for (const surface of this.surfaces) {
      surface.mapLight.value=guideMap;
      surface.geoBlocker.value.copy(moon.mesh.position).applyMatrix4(view);
      surface.geoShadow.value=moonRadius*1.04*eclipseStrength*this.solarShadow;
    }
    this.lunar.geoBlocker.value.copy(earth.root.position).applyMatrix4(view);
    this.lunar.geoShadow.value=earthRadius*.90*eclipseStrength*this.lunarShadow;
  }

  drawGuides(state,d) {
    const {universe:u,earth} = this;
    const z=state.zoom, radius=earth.root.scale.x;
    const close=smooth(3.25,4.05,z)*(1-smooth(5.12,6.4,z));
    const orbit=smooth(8.27,8.74,z)*(1-smooth(9.22,9.63,z));
    const visible=earth.root.visible?Math.max(close,state.earthGuide==='orbit'?orbit:0):0;
    const center=earth.root.position;
    this.tip.copy(center).addScaledVector(EARTH_POLE,1.58*radius);
    this.tail.copy(center).addScaledVector(EARTH_POLE,-1.54*radius);
    drawSegment(this.axis,this.tail,this.tip,visible*.88);
    u.labelAt(this.labels.north,this.tip,visible, -18);
    u.labelAt(this.labels.south,this.tail,visible, 8);
    this.at.copy(center).addScaledVector(EARTH_POLE,2.02*radius);
    u.labelAt(this.labels.axis,this.at,close*visible,-13);
    this.tip.copy(center).addScaledVector(UP,1.45*radius);
    this.tail.copy(center).addScaledVector(UP,-1.45*radius);
    drawSegment(this.vertical,this.tail,this.tip,visible*close*.35);
    this.tip.copy(center).addScaledVector(this.sunDirection,1.09*radius);
    this.tail.copy(center).addScaledVector(this.sunDirection,2.51*radius);
    drawSegment(this.lightLine,this.tail,this.tip,visible*close*.73);
    u.labelAt(this.labels.sun,this.tail,visible*close,19);

    const solar=state.earthGuide==='solar';
    const eclipse=close && (solar||state.earthGuide==='lunar');
    const caster=solar?this.moon.mesh.position:center;
    this.tip.copy(caster).addScaledVector(this.sunDirection,-radius*3.9);
    let showFootprint=false;
    if(eclipse && solar && this.eclipse==='月影经过地球') {
      this.at.copy(caster).sub(center);
      const along=this.at.dot(this.sunDirection);
      this.at.addScaledVector(this.sunDirection,-along);
      const rise=Math.sqrt(Math.max(0,radius*radius-this.at.lengthSq()));
      this.tip.copy(center).add(this.at).addScaledVector(this.sunDirection,rise);
      this.tail.copy(u.camera.position).sub(this.tip);
      showFootprint=this.at.addScaledVector(this.sunDirection,rise).dot(this.tail)>0;
    }
    drawSegment(this.shadowLine,caster,this.tip,eclipse?close*.65:0);
    u.labelAt(this.labels.footprint,this.tip,showFootprint?close:0,-21);
    u.labelAt(this.labels.shadow,this.tip,eclipse&&!showFootprint?close:0,-13);

    const axis=earth.orbitAxis;
    this.tip.set(axis*(1-EARTH_RECORD.ecc),0,0).sub(u.focus).multiplyScalar(1/d);
    this.tail.set(-axis*(1+EARTH_RECORD.ecc),0,0).sub(u.focus).multiplyScalar(1/d);
    for (let i=0;i<this.apsisPins.length;i++) {
      const pin=this.apsisPins[i];
      pin.visible=orbit>.025;
      pin.material.opacity=orbit*.9;
      pin.position.copy(i===0?this.tip:this.tail);
      pin.scale.setScalar(.015*u.camera.position.length());
    }
    drawSegment(this.apsisLine,this.tip,this.tail, state.earthGuide==='orbit' ? orbit*.37 : 0);
    u.labelAt(this.labels.peri,this.tip,orbit,13);
    u.labelAt(this.labels.aph,this.tail,orbit,13);
  }
}
