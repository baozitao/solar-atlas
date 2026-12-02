import * as THREE from 'three';
import {
  AU, EARTH_STILL_ZOOM, LIGHT_YEAR, PLANETS, SUN, TAU, angularStep, clamp, closeViewSpinScale, earthDisplayRadius, mix, orbitXYZ, rad, smooth,
} from './model.js';
import { SurfaceImagery } from './surface.js';
import { SolarTravel, FLIGHT_VECTOR, travelStrength } from './travel.js';
import { EarthScene } from './earth-scene.js';
import { ExtragalacticSpace } from './extragalactic.js';

const GALACTIC_RADIUS = 27_000 * LIGHT_YEAR;
const DISK = 51_000 * LIGHT_YEAR;
const GALACTIC_PERIOD = 230e6 * 365.256 * 86400;
const SOLAR_ORBIT_RATIO = GALACTIC_RADIUS / DISK;
const GALACTIC_CORE = .16;
const FAR = 25000;
const UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const C = new THREE.Color();
const bodyGeometry = new THREE.SphereGeometry(1, 112, 72);
const earthGeometry = new THREE.SphereGeometry(1, 256, 176);
const moonGeometry = new THREE.SphereGeometry(1, 28, 20);

export function geoDirection(lat, lon, result = new THREE.Vector3()) {
  const a = rad(lat), b = rad(lon);
  return result.set(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b));
}

function dampDirection(a, b, t, out) {
  return out.copy(a).applyQuaternion(Q.identity().slerp(
    new THREE.Quaternion().setFromUnitVectors(a, b), t)).normalize();
}

function lineOrbit(ecc, inclination, color, baseOpacity, segments = 240) {
  const points = Array.from({length:segments},(_,i) =>
    new THREE.Vector3(...orbitXYZ(i/segments*TAU, 1, ecc, inclination)));
  const material = new THREE.LineBasicMaterial({
    color, transparent:true, opacity:baseOpacity, depthWrite:false, toneMapped:false,
  });
  const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material);
  line.renderOrder = 1;
  return line;
}

function radialTexture(inner = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,1)');
  g.addColorStop(.09,'rgba(255,255,255,.88)');
  g.addColorStop(.22,`rgba(255,255,255,${.46*inner})`);
  g.addColorStop(.45,`rgba(255,255,255,${.14*inner})`);
  g.addColorStop(.71,`rgba(255,255,255,${.031*inner})`);
  g.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(canvas);
}

function ring(radiusA, radiusB, texture, opacity, tint = '#e1d2aa') {
  const geometry = new THREE.RingGeometry(radiusA,radiusB,224,12);
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  for (let i=0;i<position.count;i++) {
    uv.setXY(i,(Math.hypot(position.getX(i),position.getY(i))-radiusA)/(radiusB-radiusA),.5);
  }
  geometry.rotateX(-Math.PI/2);
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: texture, color:tint, roughness:1, metalness:0, transparent:true,
    side:THREE.DoubleSide, depthWrite:false, opacity, alphaTest:.015,
  }));
}

function atmosphere(color, strength) {
  const material = new THREE.ShaderMaterial({
    uniforms:{ glow:{value:new THREE.Color(color)}, strength:{value:strength} },
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 eyeNormal;
      varying vec3 eyePosition;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.0);
        eyeNormal = normalize(normalMatrix * normal);
        eyePosition = -p.xyz;
        gl_Position = projectionMatrix * p;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader:`
      uniform vec3 glow;
      uniform float strength;
      varying vec3 eyeNormal;
      varying vec3 eyePosition;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        float limb = pow(1.0 - clamp(dot(normalize(eyeNormal),normalize(eyePosition)),0.0,1.0),4.7);
        gl_FragColor = vec4(glow, limb * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(bodyGeometry,material);
}

function randomGenerator(seed) {
  let value = seed;
  return () => {
    value = (1664525 * value + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function starPoints(count, point, colors, size) {
  const positions = [], tint = [];
  const next = randomGenerator(87101);
  for (let i=0;i<count;i++) {
    positions.push(...point(next,i));
    const col = C.set(colors[Math.floor(next()*colors.length)]);
    tint.push(col.r,col.g,col.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  return new THREE.Points(geometry,new THREE.PointsMaterial({
    vertexColors:true, size, sizeAttenuation:false, depthWrite:false,
    transparent:true, opacity:.65, toneMapped:false,
  }));
}

// A softened circular-speed model illustrates how the inner disk gains angle faster.
function galacticAngularRate(radius) {
  return Math.hypot(SOLAR_ORBIT_RATIO,GALACTIC_CORE)/Math.hypot(radius,GALACTIC_CORE);
}

function orbitingPoints(points) {
  const position=points.geometry.getAttribute('position');
  position.setUsage(THREE.DynamicDrawUsage);
  const paths=Array.from({length:position.count},(_,i)=>{
    const x=position.getX(i), z=position.getZ(i);
    const radius=Math.hypot(x,z);
    return {radius,phase:Math.atan2(z,x),rate:galacticAngularRate(radius)};
  });
  return {points,position,paths};
}

export class Universe {
  constructor(holder, labelLayer) {
    this.holder = holder;
    this.labelLayer = labelLayer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(43,1,.000002,FAR);
    this.renderer = new THREE.WebGLRenderer({
      antialias:true, logarithmicDepthBuffer:true, alpha:false, powerPreference:'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.setClearColor('#030710');
    this.renderer.domElement.setAttribute('aria-hidden','true');
    holder.appendChild(this.renderer.domElement);
    this.loader = new THREE.TextureLoader();
    this.maxAnisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(),8);
    this.radial = radialTexture();
    this.focus = new THREE.Vector3();
    this.ground = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.directionFree = new THREE.Vector3();
    this.north = new THREE.Vector3();
    this.lightVector = new THREE.Vector3();
    this.screenVector = new THREE.Vector3();
    this.visibleBodies = [];
    this.moonSightline = new THREE.Vector3();
    this.moonPrimaryOffset = new THREE.Vector3();
    this.all = new Map();
    this.sky = this.texture('stars',undefined,tex => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.background = tex;
      this.scene.backgroundRotation.set(.14,.75,-.22);
    });
    this.scene.backgroundIntensity = .62;
    this.light = new THREE.DirectionalLight('#fff0d9',2.12);
    this.light.position.set(-.4,.7,.83);
    this.fill = new THREE.DirectionalLight('#8dc0ff',.25);
    this.fill.position.set(.3,-.3,1);
    this.ambient = new THREE.HemisphereLight('#afcfff','#787e9b',.66);
    this.scene.add(this.light,this.fill,this.ambient);
    this.createGalaxy();
    this.extragalactic = new ExtragalacticSpace(this);
    this.sun = this.makeSun();
    this.worlds = PLANETS.map(record=>this.makePlanet(record));
    this.earthScene = new EarthScene(this,this.all.get('earth'));
    this.travel = new SolarTravel(this.scene,this.sun,this.worlds);
    this.createLocalEnvironment();
    this.galaxyPhase = -.42;
    this.galacticTravel = 0;
    this.resize = new ResizeObserver(()=>this.fit());
    this.resize.observe(holder);
    this.fit();
  }

  texture(id, ext='webp', done) {
    const texture = this.loader.load('/media/'+id+'.'+ext,done);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.maxAnisotropy;
    return texture;
  }

  fit() {
    this.width=this.holder.clientWidth;
    this.height=this.holder.clientHeight;
    this.camera.aspect = Math.max(.4,this.width/Math.max(1,this.height));
    this.frameOffset=null;
    this.camera.fov = this.width < 740 ? 53 : 43;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width,this.height,false);
  }

  label(text, klass='') {
    const el = document.createElement('span');
    el.className = `celestial-label ${klass}`;
    el.textContent = text;
    el.hidden = true;
    this.labelLayer.appendChild(el);
    return el;
  }

  makeSun() {
    const surf = new THREE.Mesh(bodyGeometry,new THREE.MeshBasicMaterial({
      map:this.texture('sun'), color:'#fff2d9', toneMapped:false,
    }));
    const corona = atmosphere('#ff7e28',.95);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map:this.radial, color:'#ff8b2a', depthWrite:false, transparent:true,
      blending:THREE.AdditiveBlending, opacity:.61, toneMapped:false,
    }));
    halo.renderOrder = 2;
    const root = new THREE.Group();
    root.add(surf,corona,halo);
    this.scene.add(root);
    const sun = { record:SUN, position:new THREE.Vector3(), root, surf, corona, halo, spin:0,
      label:this.label('太阳') };
    this.all.set('sun',sun);
    return sun;
  }

  makePlanet(record) {
    const map = this.texture(record.id);
    const surface = new THREE.Mesh(record.id==='earth'?earthGeometry:bodyGeometry,new THREE.MeshStandardMaterial({
      map, roughness:record.id==='earth'?.76:.98, metalness:0,
    }));
    const root = new THREE.Group(), obliquity = new THREE.Group();
    root.add(obliquity);
    obliquity.rotation.z = record.axialTilt;
    obliquity.add(surface);
    let air = null, clouds = null;
    if (['earth','venus','mars','jupiter','uranus','neptune'].includes(record.id)) {
      air = atmosphere(record.id==='earth'?'#268dff':record.color, record.id==='earth'?1.54:.39);
      air.scale.setScalar(record.id==='earth'?1.026:1.018);
      air.renderOrder=3;
      obliquity.add(air);
    }
    if (record.id==='earth') {
      this.imagery = new SurfaceImagery(undefined,map);
      this.imagery.install(surface.material);
      clouds = new THREE.Mesh(bodyGeometry,new THREE.MeshStandardMaterial({
        map:this.texture('clouds'), transparent:true, depthWrite:false, roughness:.98, alphaTest:.007,
      }));
      clouds.scale.setScalar(1.008);
      clouds.renderOrder = 2;
      obliquity.add(clouds);
    }
    if (record.id==='saturn')
      obliquity.add(ring(1.19,2.40,this.texture('ring','png'),.91));
    if (record.id==='uranus')
      obliquity.add(ring(1.51,1.99,this.texture('ring','png'),.23,'#b6cbdc'));

    const orbit = lineOrbit(record.ecc,record.inclination,
      record.id==='earth'?'#6abfda':'#527da6',record.id==='earth'?.72:.45);
    this.scene.add(root,orbit);
    const moons = record.moons.map((sat,i) => {
      const texture = sat.id === 'moon' ? this.texture('moon') : null;
      const mesh = new THREE.Mesh(moonGeometry,new THREE.MeshStandardMaterial({
        color: texture?'#ffffff':sat.color, map:texture, roughness:1,
      }));
      const orbit = lineOrbit(0,rad(5+3*i),'#6fb7cf',.49,108);
      this.scene.add(mesh,orbit);
      return { record:sat, mesh, orbit, phase:sat.phase, position:new THREE.Vector3(), label:this.label(sat.name) };
    });
    const planet = { record, root, obliquity, surface, air, clouds, moons, orbit,
      position:new THREE.Vector3(), phase:record.phase, spin:record.id==='earth'?1.35:.40,
      label:this.label(record.name) };
    this.all.set(record.id,planet);
    return planet;
  }

  createGalaxy() {
    this.galaxy = new THREE.Group();
    const galaxyTexture = this.texture('galaxy');
    const geo = new THREE.PlaneGeometry(2,2);
    geo.rotateX(-Math.PI/2);
    this.disks = [[-.028,1.08,.20],[-.01,1,.98],[.012,.97,.18],[.04,.85,.075]].map(([height,scale,opacity])=>{
      const layer = new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
        map:galaxyTexture, side:THREE.DoubleSide, depthWrite:false, transparent:true,
        opacity, color:'#e1ebff', toneMapped:false,
      }));
      layer.position.y = height;
      layer.scale.setScalar(scale);
      layer.renderOrder = -5;
      this.galaxy.add(layer);
      return { layer, opacity };
    });
    const stars = starPoints(3200,(next,i)=>{
      const radius = .025+.85*Math.pow(next(),1.6);
      const phase = (i%4)*Math.PI/2 - 2.7*Math.log(.15+radius) + (next()-.5)*.32;
      return [radius*Math.cos(phase),(next()-.5)*(.035+.08*(1-radius)),radius*Math.sin(phase)];
    }, ['#7fa8ef','#b2c9f0','#ebcbb4','#fff1d8'],1.3);
    const gas = starPoints(460,(next,i)=>{
      const radius=.26+.69*next();
      const phase=(i%2)*Math.PI-2.7*Math.log(.15+radius)+.29+(next()-.5)*.36;
      return [radius*Math.cos(phase),(next()-.5)*.019,radius*Math.sin(phase)];
    },['#b2d7f7','#a97ecd','#dbadcd'],2.3);
    gas.material.map=this.radial;
    this.diskParticles=[orbitingPoints(stars),orbitingPoints(gas)];
    for(const {points} of this.diskParticles) {
      points.renderOrder=-4;
      this.galaxy.add(points);
    }
    this.galacticOrbit = lineOrbit(0,0,'#e5a86b',.52,512);
    this.galacticOrbit.scale.setScalar(SOLAR_ORBIT_RATIO);
    this.galacticCenter = new THREE.Vector3();
    this.galacticRadiusGuide = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(), new THREE.Vector3(SOLAR_ORBIT_RATIO,0,0),
    ]), new THREE.LineBasicMaterial({
      color:'#73accf', transparent:true, depthWrite:false, depthTest:false, toneMapped:false,
    }));
    this.galacticRadiusGuide.renderOrder=3;
    const arcPoints=[], arcColors=[];
    for (let i=0;i<65;i++) {
      const t=i/64, angle=(t-1)*.84;
      arcPoints.push(new THREE.Vector3(Math.cos(angle)*SOLAR_ORBIT_RATIO,0,Math.sin(angle)*SOLAR_ORBIT_RATIO));
      arcColors.push(t,t,t);
    }
    const arcGeometry = new THREE.BufferGeometry().setFromPoints(arcPoints);
    arcGeometry.setAttribute('color',new THREE.Float32BufferAttribute(arcColors,3));
    this.galacticTrail = new THREE.Line(arcGeometry, new THREE.LineBasicMaterial({
      color:'#ffce85', vertexColors:true, blending:THREE.AdditiveBlending, transparent:true, toneMapped:false,
      depthWrite:false, depthTest:false,
    }));
    this.galacticTrail.renderOrder=4;
    this.galacticMarker = new THREE.Sprite(new THREE.SpriteMaterial({
      map:this.radial, color:'#ffbb67', transparent:true, blending:THREE.AdditiveBlending,
      depthWrite:false, depthTest:false, toneMapped:false,
    }));
    this.galacticMarker.renderOrder=5;
    this.galaxy.add(this.galacticOrbit,this.galacticRadiusGuide,this.galacticTrail,this.galacticMarker);
    this.galacticTracers = [
      {name:'内侧恒星',radius:.29,start:2.31,color:'#8edfff',offset:-17},
      {name:'外侧气体云',radius:.76,start:-.92,color:'#d5acfa',offset:12},
    ].map(tracer=>{
      const {name,radius,color}=tracer;
      const ring=lineOrbit(0,0,color,0,256);
      ring.scale.setScalar(radius);
      const trail=this.galacticTrail.clone();
      trail.material=this.galacticTrail.material.clone();
      trail.material.color.set(color);
      trail.scale.setScalar(radius/SOLAR_ORBIT_RATIO);
      const marker=new THREE.Sprite(this.galacticMarker.material.clone());
      marker.material.color.set(color);
      marker.renderOrder=5;
      const label=this.label(name,'galactic-tracer');
      label.style.color=color;
      this.galaxy.add(ring,trail,marker);
      return {...tracer,ring,trail,marker,label,rate:galacticAngularRate(radius),phase:tracer.start};
    });
    this.galaxy.quaternion.setFromAxisAngle(X,.13);
    this.scene.add(this.galaxy);
    this.sunPin = this.label('太阳系','star solar-pin');
    this.centerPin = this.label('银河系中心','star');
    this.stars = [
      ['比邻星',4.246,[-.81,.24,.36]],
      ['天狼星',8.6,[.55,-.12,-.38]],
      ['南河三',11.46,[.29,.59,-.59]],
      ['织女星',25.05,[.60,.47,.16]],
      ['大角星',36.7,[-.44,.35,-.58]],
      ['北极星',447.6,[.49,.72,-.31]],
    ].map(([name,ly,dir])=>({
      label:this.label(name,'star'),
      position:new THREE.Vector3(...dir).normalize().multiplyScalar(ly*LIGHT_YEAR), ly,
    }));
    this.sparseSky = starPoints(1050,(next)=>{
      const y = 2*next()-1, spin = TAU*next(), r = Math.sqrt(1-y*y)*18;
      return [r*Math.cos(spin),y*18,r*Math.sin(spin)];
    },['#526481','#7d91af','#becde3','#dabbaa'],1.12);
    this.sparseSky.renderOrder = -6;
    this.scene.add(this.sparseSky);
  }

  createLocalEnvironment() {
    this.asteroids = starPoints(1280,(next)=>{
      const a=next()*TAU, radius=.365+next()*.063;
      return [radius*Math.cos(a),(next()-.5)*.009,radius*Math.sin(a)];
    },['#7c7b70','#9c967e','#626d7f'],1.05);
    this.heliosphere = new THREE.Group();
    for (const angle of [0,.76,-.76]) {
      const guide = lineOrbit(.21,angle,'#82a7c9',.24,130);
      guide.rotation.y = angle*.77;
      this.heliosphere.add(guide);
    }
    this.heliopause=this.label('日球层外缘','star');
    this.oort = starPoints(980,(next)=>{
      const a=next()*TAU, y=next()*2-1, r=.13+.82*Math.pow(next(),1.1);
      return [r*Math.sqrt(1-y*y)*Math.cos(a),r*y,r*Math.sqrt(1-y*y)*Math.sin(a)];
    },['#596878','#6c7d91','#a5abc0'],1.05);
    this.locals = starPoints(1000,(next)=>{
      const a=next()*TAU, y=next()*2-1, r=10**(-2.1+2.4*next());
      return [r*Math.sqrt(1-y*y)*Math.cos(a),r*y,r*Math.sqrt(1-y*y)*Math.sin(a)];
    },['#536a8b','#7890ad','#a6bfde','#c6b1aa'],1.25);
    this.locals.frustumCulled=false;
    this.scene.add(this.asteroids,this.heliosphere,this.oort,this.locals);
  }

  drawLocalEnvironment(z,d) {
    const overview = smooth(8.5,8.87,z)*(1-smooth(9.43,10.09,z));
    this.asteroids.visible=overview>.003;
    this.asteroids.material.opacity=overview*.37;
    this.setPosition(this.asteroids,this.sun.position,d);
    this.asteroids.scale.setScalar(1e9/d);
    const halo = smooth(9.86,10.33,z)*(1-smooth(11.15,11.7,z));
    this.heliosphere.visible=halo>.003;
    this.setPosition(this.heliosphere,this.sun.position,d);
    this.heliosphere.scale.setScalar(128*AU/d);
    this.heliosphere.children.forEach(orbit=>{orbit.material.opacity=halo*.23;});
    V.set(98*AU,0,-34*AU).sub(this.focus).multiplyScalar(1/d);
    this.labelAt(this.heliopause,V,halo*.77,-5);

    const distantDust=smooth(11.5,12.22,z)*(1-smooth(13.12,13.81,z));
    this.oort.visible=distantDust>.003;
    this.oort.material.opacity=distantDust*.54;
    this.setPosition(this.oort,this.sun.position,d);
    this.oort.scale.setScalar(52_000*AU/d);

    const stars = smooth(12.65,13.67,z)*(1-smooth(15.87,17.12,z));
    this.locals.visible=stars>.003;
    this.locals.material.opacity=stars*.61;
    this.setPosition(this.locals,this.sun.position,d);
    this.locals.scale.setScalar(470*LIGHT_YEAR/d);
  }

  updateOrbits(dt, state) {
    const step = state.paused ? 0 : dt;
    const demo = state.demo;
    const galacticStep=angularStep(0,step,GALACTIC_PERIOD,205,demo);
    this.galacticTravel+=galacticStep;
    this.galaxyPhase=(this.galaxyPhase+galacticStep)%TAU;
    // The heliocentric frame stays near zero, even at city altitude.
    this.galacticCenter.set(-GALACTIC_RADIUS*Math.cos(this.galaxyPhase),0,-GALACTIC_RADIUS*Math.sin(this.galaxyPhase))
      .applyQuaternion(this.galaxy.quaternion);
    const layout = smooth(7.15,8.78,state.zoom) * (1-smooth(10.0,13.5,state.zoom));
    for (const body of this.worlds) {
      const { record:b } = body;
      body.phase = angularStep(body.phase,step,b.orbitSeconds,b.demoOrbit,demo);
      if (b.id==='earth' && state.earthSeek) {
        const seek=state.earthSeek;
        seek.progress=Math.min(1,seek.progress+dt/1.10);
        const blend=smooth(0,1,seek.progress);
        body.phase=seek.initial+seek.delta*blend;
        if (seek.progress>=1) state.earthSeek=null;
      }
      const axis = mix(b.semimajor,b.displayOrbit,layout);
      body.orbitAxis = axis;
      const moonPrimaryRadius=b.id==='earth'?earthDisplayRadius(state.zoom,b.radius,b.overviewRadius):b.radius;
      body.moonPrimaryRadius=moonPrimaryRadius;
      body.position.set(...orbitXYZ(body.phase,axis,b.ecc,b.inclination));
      for (let i=0;i<body.moons.length;i++) {
        const moon = body.moons[i], m=moon.record;
        moon.phase = angularStep(moon.phase,step,m.orbitSeconds,m.demo,demo);
        moon.orbitAxis = b.id==='earth' ? moonPrimaryRadius*m.ratio :
          Math.min(m.semimajor,b.radius*m.ratio);
        moon.position.set(...orbitXYZ(moon.phase,moon.orbitAxis,0,rad(5+3*i))).add(body.position);
      }
    }
  }

  trackingWeight(id,zoom) {
    if (id==='sun') return 0;
    return id==='earth' ? 1-smooth(8.42,9.34,zoom) : 1-smooth(7.28,9.34,zoom);
  }

  calcCamera(state) {
    const target = this.all.get(state.selected);
    const weight = this.trackingWeight(state.selected,state.zoom);
    this.focus.copy(target.position).multiplyScalar(weight);
    if (state.focusFrom && state.focusMix < 1) {
      const prior = this.all.get(state.focusFrom);
      this.focus.lerp(V.copy(prior.position).multiplyScalar(this.trackingWeight(state.focusFrom,state.zoom)),1-state.focusMix);
    }
    const d = 10**state.zoom;
    const galaxyFraming=smooth(16.54,17.94,state.zoom);
    this.focus.addScaledVector(this.galacticCenter,galaxyFraming);
    const angle=state.yaw;
    const elevation=state.pitch+.39*galaxyFraming*(1-(Math.abs(state.pitch)/1.53)**3);
    this.directionFree.set(Math.cos(elevation)*Math.sin(angle),Math.sin(elevation),Math.cos(elevation)*Math.cos(angle));
    this.direction.copy(this.directionFree);
    let up = UP, nearSurface = 0, surfaceOffset = 0, eyeDistance = 1;
    this.frameSubject = state.focusFrom && state.focusMix<.5 ? state.focusFrom : state.selected;
    if (this.frameSubject !== 'sun') {
      const subject = this.all.get(this.frameSubject);
      const depth = Math.log10(subject.record.radius);
      nearSurface = this.frameSubject==='earth' ? 1-smooth(depth-.25,depth+.64,state.zoom) :
        1-smooth(depth+.55,depth+1.26,state.zoom);
      if (this.frameSubject==='earth' && nearSurface>0) {
        const orient = subject.obliquity.quaternion;
        Q.setFromAxisAngle(UP,subject.spin);
        this.ground.copy(geoDirection(state.place.lat,state.place.lon,V)).applyQuaternion(Q).applyQuaternion(orient);
        this.north.copy(UP).applyQuaternion(orient);
        dampDirection(this.directionFree,this.ground,nearSurface,this.direction);
        up = V.copy(UP).lerp(this.north,nearSurface).normalize();
      }
      surfaceOffset = subject.record.radius*nearSurface;
      // As the view approaches the surface, shift the anchor out from the center at the same rate.
      this.focus.addScaledVector(this.direction,surfaceOffset);
      eyeDistance += Math.max(0,subject.record.radius-surfaceOffset)/d * (1-smooth(depth+1.1,depth+2.1,state.zoom));
    }
    if (state.earthGuide==='solar'||state.earthGuide==='lunar') {
      const eclipseFrame=smooth(3.8,4.26,state.zoom)*(1-smooth(5.0,5.9,state.zoom));
      this.focus.addScaledVector(V.copy(this.earthScene.moon.position).sub(this.earthScene.earth.position),
        eclipseFrame*.13);
    }
    this.focus.addScaledVector(FLIGHT_VECTOR,-d*.26*travelStrength(state.zoom));
    const frameWidth=mix(1.52,.94,galaxyFraming);
    const fitWide=Math.max(1,frameWidth/this.camera.aspect);
    const overviewFit=1+(fitWide-1)*smooth(7.6,8.84,state.zoom);
    if (this.frameSubject==='earth') {
      const earthFit=1+.76*(Math.max(1,1.26/this.camera.aspect)-1)*smooth(3.70,4.43,state.zoom);
      const roomForMoon=.18*smooth(3.87,4.42,state.zoom)*(1-smooth(5.42,6.25,state.zoom));
      const approach=1-smooth(8.0,9.18,state.zoom);
      eyeDistance *= mix(overviewFit,earthFit*(1+roomForMoon),approach);
    } else {
      eyeDistance *= overviewFit;
    }
    eyeDistance *= 1+.24*smooth(17.12,18.03,state.zoom);
    const verticalRoom=this.frameSubject==='earth'?
      (1-smooth(.58,1.12,this.camera.aspect))*smooth(3.5,4.38,state.zoom)*(1-smooth(5.65,7.28,state.zoom)):0;
    const offset=.125*verticalRoom;
    if (this.frameOffset===null || Math.abs(offset-this.frameOffset)>.00015) {
      this.frameOffset=offset;
      if (offset>0)
        this.camera.setViewOffset(this.width,this.height,0,this.height*offset,this.width,this.height);
      else if (this.camera.view?.enabled)
        this.camera.clearViewOffset();
    }
    this.camera.up.copy(up);
    this.camera.position.copy(this.direction).multiplyScalar(eyeDistance);
    this.camera.lookAt(0,0,0);
    this.camera.updateMatrixWorld(true);
    this.groundBlend = nearSurface;
    return d;
  }

  setPosition(object,position,d) {
    return object.position.copy(position).sub(this.focus).multiplyScalar(1/d);
  }

  project(position) {
    return this.screenVector.copy(position).project(this.camera);
  }

  labelAt(el, pos, alpha, offset=10, allowClick=false) {
    if (alpha < .025) { el.hidden = true; return; }
    const p = this.project(pos);
    if (p.z < -1 || p.z>1 || Math.abs(p.x)>1.06 || Math.abs(p.y)>1.03) {
      el.hidden = true;
      return;
    }
    const x = (p.x*.5+.5)*this.width, y = (.5-p.y*.5)*this.height;
    el.hidden = false;
    el.style.opacity = alpha.toFixed(3);
    el.style.transform = `translate3d(${x.toFixed(1)}px,${(y+offset).toFixed(1)}px,0) translateX(-50%)`;
    if (allowClick) return [x,y];
  }

  drawSolar(state,d,dt) {
    const z = state.zoom;
    const spinTime=state.paused ? 0 : dt;
    const focalPixels=this.height*.5/Math.tan(rad(this.camera.fov*.5));
    const shortEdge=Math.max(1,Math.min(this.width,this.height));
    const schematic = smooth(7.25,8.7,z) * (1-smooth(9.48,11.1,z));
    const travel=travelStrength(z);
    const orbitAlpha = smooth(6.8,8.09,z)*(1-smooth(9.43,10.25,z))*(1-.86*travel);
    const bodyAlpha = 1-smooth(9.57,10.22,z);
    this.visibleBodies.length=0;
    let sunRadius = mix(SUN.radius,SUN.overviewRadius,schematic)*(1+.27*travel)/d;
    this.setPosition(this.sun.root,this.sun.position,d);
    const sightline=V.copy(this.sun.root.position).sub(this.camera.position);
    const solarView=sightline.length();
    const solarSpinTime=spinTime*closeViewSpinScale(sunRadius,solarView,focalPixels,shortEdge);
    this.sun.spin=angularStep(this.sun.spin,solarSpinTime,SUN.rotateSeconds,SUN.demoSpin,state.demo);
    this.sun.root.visible = bodyAlpha>.006 && solarView>sunRadius*.65;
    // A distant Sun keeps its direction and angular size inside the render frustum.
    const solarDepth=Math.min(1,FAR*.68/Math.max(1,solarView));
    if (solarDepth<1) {
      this.sun.root.position.copy(this.camera.position).addScaledVector(sightline,solarDepth);
      sunRadius*=solarDepth;
    }
    if (this.sun.root.visible) {
      this.sun.surf.scale.setScalar(sunRadius);
      this.sun.surf.rotation.y = this.sun.spin;
      this.sun.corona.scale.setScalar(sunRadius*1.068);
      this.sun.halo.scale.set(sunRadius*5.0,sunRadius*5.0,1);
      this.sun.halo.material.opacity = bodyAlpha*.73;
    }
    const solarScreen=this.project(this.sun.root.position);
    this.solarProjection={x:solarScreen.x,y:solarScreen.y,z:solarScreen.z};
    this.labelAt(this.sun.label,this.sun.root.position,travel*.95,22);
    const nearCamera = this.camera.position;
    for (const body of this.worlds) {
      const b=body.record;
      const chosen=b.id===state.selected ? state.focusMix : b.id===state.focusFrom ? 1-state.focusMix : 0;
      const earth=b.id==='earth';
      const bodyRadius=earth?body.moonPrimaryRadius:mix(b.radius,b.overviewRadius,schematic);
      const r=bodyRadius*(1+.23*travel)/d;
      const loc=this.setPosition(body.root,body.position,d);
      const distance=loc.distanceTo(nearCamera);
      body.root.visible = bodyAlpha>.005 && distance<FAR*.46 && r>distance*.00032;
      body.root.scale.setScalar(r);
      const earthInspection=earth && state.selected==='earth' ? smooth(EARTH_STILL_ZOOM,5.75,z) : 1;
      body.spinScale=Math.min(earthInspection,closeViewSpinScale(r,distance,focalPixels,shortEdge));
      body.spin=angularStep(body.spin,spinTime*body.spinScale,b.rotateSeconds,b.demoSpin,state.demo);
      body.surface.rotation.y=body.spin;
      const pixelR = focalPixels*r/Math.max(.02,distance);
      const labels = body.root.visible ? smooth(.6,4.3,pixelR)*(1-smooth(49,190,pixelR)) : 0;
      const p=this.labelAt(body.label,loc,labels,Math.min(pixelR+7,46),true);
      if (p && pixelR>1) this.visibleBodies.push([b.id,...p,clamp(pixelR+13,20,62)]);
      if (body.clouds) {
        body.clouds.rotation.y = body.spin + .13;
        body.clouds.material.opacity=.91*smooth(2.45,3.25,z);
        body.clouds.visible = body.clouds.material.opacity>.007;
        body.air.material.uniforms.strength.value = 1.45*smooth(2.22,3.51,z);
      }
      body.orbit.visible=orbitAlpha>.007;
      body.orbit.material.opacity=orbitAlpha*(b.id==='earth'?.86:state.earthGuide==='orbit'?.19:.50);
      this.setPosition(body.orbit,this.sun.position,d);
      body.orbit.scale.setScalar(body.orbitAxis/d);
      const orbitVisible=chosen*(1-smooth(5.9,6.84,z))*smooth(2.6,3.75,z);
      if (earth) this.earthScreenRadius=pixelR;
      for (const moon of body.moons) {
        const m=moon.record;
        const p=this.setPosition(moon.mesh,moon.position,d);
        const relDistance=p.distanceTo(nearCamera);
        const minRadius=Math.min(b.radius*.084,d*.008);
        const moonR=(earth?m.radius*(r*d/b.radius):mix(m.radius,Math.max(minRadius,m.radius),orbitVisible))/d;
        moon.mesh.scale.setScalar(moonR);
        moon.mesh.rotation.y = moon.phase;
        moon.mesh.visible = bodyAlpha>.005 && relDistance < FAR*.46 && moonR > relDistance*.00056;
        moon.orbit.visible = orbitVisible>.005;
        moon.orbit.material.opacity=orbitVisible*.38;
        this.setPosition(moon.orbit,body.position,d);
        moon.orbit.scale.setScalar(moon.orbitAxis/d);
        const pixel=this.height*.5 / Math.tan(rad(this.camera.fov*.5)) * moonR/Math.max(.01,relDistance);
        let labelAlpha=orbitVisible*smooth(.5,3,pixel);
        if (earth) {
          const direct=this.moonSightline.copy(p).sub(nearCamera).normalize();
          const toEarth=this.moonPrimaryOffset.copy(loc).sub(nearCamera);
          const depth=toEarth.dot(direct);
          const hiddenByEarth=depth>0 && depth<relDistance &&
            toEarth.addScaledVector(direct,-depth).lengthSq()<r*r;
          labelAlpha=hiddenByEarth ? 0 : smooth(1.7,4.3,pixel);
          const screen=this.project(p);
          this.moonProjection={x:screen.x,y:screen.y,inFrustum:Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&screen.z>-1&&screen.z<1,
            occluded:hiddenByEarth,visible:moon.mesh.visible,pixelRadius:pixel};
        }
        this.labelAt(moon.label,p,moon.mesh.visible?labelAlpha:0,Math.min(pixel+7,45));
      }
    }

    const target=this.all.get(this.frameSubject);
    this.lightVector.set(-.40,.62,.80).normalize();
    if (this.frameSubject!=='sun') {
      V.copy(target.position).negate().normalize();
      this.lightVector.lerp(V,.59*(1-smooth(6,8.0,z)));
    }
    if (this.frameSubject==='earth' && this.groundBlend>.25)
      this.lightVector.lerp(this.direction,.75*(1-smooth(2.65,4.67,z)));
    this.light.position.copy(this.lightVector);
    this.fill.position.copy(this.direction).multiplyScalar(.7).add(V.set(.34,-.24,.41));
  }

  drawGalaxy(state,d) {
    const z=state.zoom;
    const gal=smooth(16.15,17.54,z)*(1-smooth(19.32,20.66,z));
    const rings=gal*(1-smooth(18.22,19.11,z));
    this.galaxy.visible=gal>.003;
    this.setPosition(this.galaxy,this.galacticCenter,d);
    this.galaxy.scale.setScalar(DISK/d);
    this.disks.forEach(({layer,opacity})=>{
      layer.material.opacity=opacity*gal;
      layer.rotation.y=-this.galacticTravel*.76;
    });
    const particleAlpha=gal*(1-smooth(19.22,20.12,z));
    if (particleAlpha>.003 && this.lastDiskTravel!==this.galacticTravel) {
      for (const {paths,position} of this.diskParticles) {
        paths.forEach(({radius,phase,rate},i)=>{
          const angle=phase+this.galacticTravel*rate;
          position.setX(i,radius*Math.cos(angle));
          position.setZ(i,radius*Math.sin(angle));
        });
        position.needsUpdate=true;
      }
      this.lastDiskTravel=this.galacticTravel;
    }
    this.diskParticles[0].points.material.opacity=particleAlpha*.74;
    this.diskParticles[1].points.material.opacity=particleAlpha*.69;
    this.galacticOrbit.material.opacity=rings*.68;
    this.galacticRadiusGuide.rotation.y=-this.galaxyPhase;
    this.galacticRadiusGuide.material.opacity=rings*.43;
    this.galacticTrail.rotation.y=-this.galaxyPhase;
    this.galacticTrail.material.opacity=rings*.97;
    this.galacticMarker.position.set(SOLAR_ORBIT_RATIO*Math.cos(this.galaxyPhase),0,
      SOLAR_ORBIT_RATIO*Math.sin(this.galaxyPhase));
    this.galacticMarker.scale.setScalar(.046*this.camera.position.length()/this.galaxy.scale.x);
    this.galacticMarker.material.opacity=rings;
    const tracerAlpha=rings*smooth(17.27,17.82,z);
    for (const tracer of this.galacticTracers) {
      const {start,rate,radius,ring,trail,marker,label,offset}=tracer;
      tracer.phase=start+rate*this.galacticTravel;
      ring.material.opacity=tracerAlpha*.28;
      trail.rotation.y=-tracer.phase;
      trail.material.opacity=tracerAlpha*.82;
      marker.position.set(radius*Math.cos(tracer.phase),0,radius*Math.sin(tracer.phase));
      marker.scale.setScalar(.036*this.camera.position.length()/this.galaxy.scale.x);
      marker.material.opacity=tracerAlpha;
      const world=marker.getWorldPosition(V);
      const placeAbove=this.project(world).y<-.46;
      this.labelAt(label,world,tracerAlpha,placeAbove?-18:offset);
    }
    const distanceFade=smooth(18.29,20.63,z);
    this.scene.backgroundIntensity=mix(.58,.29,smooth(16.15,17.54,z))*(1-distanceFade*.93);
    this.sparseSky.material.opacity=.65*(1-distanceFade*.97);
    const pin = smooth(9.87,10.30,z)*(1-smooth(18.27,19.07,z));
    V.copy(this.sun.position).sub(this.focus).multiplyScalar(1/d);
    const sunScreen=this.project(V);
    this.solarOrbitProjection=[sunScreen.x,sunScreen.y];
    this.labelAt(this.sunPin,V,pin,13);
    const centerScreen=this.project(this.galaxy.position);
    this.galacticCenterProjection=[centerScreen.x,centerScreen.y];
    this.labelAt(this.centerPin,this.galaxy.position,rings,20);
    const nearStars=smooth(12.0,13.25,z)*(1-smooth(16.4,17.16,z));
    for(const star of this.stars) {
      const apparent=smooth(.08,.72,d/(star.ly*LIGHT_YEAR));
      V.copy(star.position).sub(this.focus).multiplyScalar(1/d);
      this.labelAt(star.label,V,nearStars*apparent,0);
    }
  }

  draw(dt, now, state) {
    // Ease the simulation to a standstill over Earth's surface, including its lighting.
    const orbitTime=state.selected==='earth' ? dt*smooth(2.75,3.45,state.zoom) : dt;
    this.updateOrbits(orbitTime,state);
    this.earthScene.calculate(state,orbitTime);
    this.drawDistance=this.calcCamera(state);
    this.mapDetail=this.imagery.update(dt,now,state.zoom,state.place,this.frameSubject==='earth');
    this.drawSolar(state,this.drawDistance,orbitTime);
    this.earthScene.updateLighting(state);
    this.earthScene.drawGuides(state,this.drawDistance);
    this.drawGalaxy(state,this.drawDistance);
    this.extragalactic.draw(state.zoom,this.drawDistance,now);
    this.travel.draw(orbitTime,state,this.drawDistance,this.focus,this.width,this.height);
    this.drawLocalEnvironment(state.zoom,this.drawDistance);
    this.renderer.render(this.scene,this.camera);
  }

  pick(x,y) {
    let match = null, smallest = Infinity;
    for (const [id,px,py,hit] of this.visibleBodies) {
      const d = Math.hypot(x-px,y-py)/hit;
      if (d<1 && d<smallest) { match = id; smallest=d; }
    }
    return match;
  }
}
