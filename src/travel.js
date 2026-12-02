import * as THREE from 'three';
import { DEMO_RATE, angularStep, orbitXYZ, smooth } from './model.js';

export const TRAVEL_ZOOM = 9.46;
export const FLIGHT_VECTOR = new THREE.Vector3(.59,.76,.26).normalize();
export const travelStrength = z => smooth(9.20,TRAVEL_ZOOM,z)*(1-smooth(9.71,10.34,z));
const sampleCount = 145;
const demoSpeed = 3.3e7 * DEMO_RATE;
const realSpeed = 240;
const fieldLength = 9.3e9;

const vertex = `
  attribute float freshness;
  attribute float edge;
  attribute vec3 tangent;
  uniform vec2 viewport;
  varying float fade, across;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    fade = freshness;
    across = edge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    vec4 ahead = projectionMatrix * modelViewMatrix * vec4(position+tangent,1.0);
    vec2 motion=(ahead.xy/ahead.w - gl_Position.xy/gl_Position.w)*viewport;
    vec2 perpendicular=normalize(vec2(-motion.y,motion.x)+vec2(.000001));
    gl_Position.xy += perpendicular * edge * (1.45+freshness*1.35) / viewport * gl_Position.w;
    #include <logdepthbuf_vertex>
  }
`;
const fragment = `
  uniform vec3 tint;
  uniform float strength;
  varying float fade, across;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  void main() {
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(tint, strength*fade*(1.0-smoothstep(.20,1.0,abs(across))));
    #include <colorspace_fragment>
  }
`;

export class SolarTravel {
  constructor(scene, sun, planets) {
    this.scene = scene;
    this.distance = 0;
    this.trails = [sun,...planets].map(body=>this.makeTrail(body));
    const sideways = new THREE.Vector3(-FLIGHT_VECTOR.z,0,FLIGHT_VECTOR.x).normalize();
    const vertical = new THREE.Vector3().crossVectors(sideways,FLIGHT_VECTOR).normalize();
    let seed = 19343;
    const random = () => ((seed=(1664525*seed+1013904223)>>>0)/4294967296);
    this.dust = Array.from({length:520},()=>({
      lateral:sideways.clone().multiplyScalar((random()-.5)*fieldLength)
        .addScaledVector(vertical,(random()-.5)*fieldLength),
      along:random()*fieldLength,
    }));
    const geo = new THREE.BufferGeometry();
    this.dustBuffer = new THREE.BufferAttribute(new Float32Array(this.dust.length*3),3);
    geo.setAttribute('position',this.dustBuffer);
    this.dustPoints = new THREE.Points(geo,new THREE.PointsMaterial({
      color:'#a4c6f0', size:1.35, sizeAttenuation:false, transparent:true,
      depthWrite:false, opacity:0, toneMapped:false,
    }));
    this.dustPoints.frustumCulled=false;
    this.scene.add(this.dustPoints);
  }

  makeTrail(body) {
    const geo = new THREE.BufferGeometry();
    const positions=new THREE.BufferAttribute(new Float32Array(sampleCount*6),3);
    const tangent=new THREE.BufferAttribute(new Float32Array(sampleCount*6),3);
    geo.setAttribute('tangent',tangent);
    geo.setAttribute('position',positions);
    geo.setAttribute('freshness',new THREE.Float32BufferAttribute(
      Array.from({length:sampleCount*2},(_,i)=>(1-Math.floor(i/2)/(sampleCount-1))**1.4),1));
    geo.setAttribute('edge',new THREE.Float32BufferAttribute(
      Array.from({length:sampleCount*2},(_,i)=>i%2===0?-1:1),1));
    geo.setIndex(Array.from({length:sampleCount-1},(_,i)=>{
      const a=i*2;
      return [a,a+1,a+2,a+1,a+3,a+2];
    }).flat());
    const material = new THREE.ShaderMaterial({
      uniforms:{tint:{value:new THREE.Color(body.record.color)},strength:{value:0},viewport:{value:new THREE.Vector2(1,1)}},
      vertexShader:vertex, fragmentShader:fragment, transparent:true,
      depthWrite:false, blending:THREE.AdditiveBlending, side:THREE.DoubleSide,
    });
    const line = new THREE.Mesh(geo,material);
    line.frustumCulled=false;
    this.scene.add(line);
    return {body,line,positions,tangent};
  }

  draw(dt,state,d,focus,width,height) {
    const strength=travelStrength(state.zoom);
    const speed=state.demo?demoSpeed:realSpeed;
    if (!state.paused) this.distance+=dt*speed;
    this.dustPoints.visible=strength>.008;
    this.dustPoints.material.opacity=strength*.56;
    for (const {body,line,positions,tangent} of this.trails) {
      line.visible=strength>.008;
      if (!line.visible) continue;
      line.material.uniforms.strength.value = strength*(body.orbitAxis?.96:.83);
      line.material.uniforms.viewport.value.set(width,height);
      for (let i=0;i<sampleCount;i++) {
        const age=i/(sampleCount-1)*2.5e9/speed;
        const past = body.orbitAxis ? orbitXYZ(angularStep(body.phase,-age,body.record.orbitSeconds,
          body.record.demoOrbit,state.demo),body.orbitAxis,body.record.ecc,body.record.inclination) : [0,0,0];
        const travel = age*speed;
        for (const index of [i*2,i*2+1]) {
          positions.setXYZ(index,(past[0]-FLIGHT_VECTOR.x*travel-focus.x)/d,
            (past[1]-FLIGHT_VECTOR.y*travel-focus.y)/d,(past[2]-FLIGHT_VECTOR.z*travel-focus.z)/d);
        }
      }
      for (let i=0;i<sampleCount;i++) {
        const a=Math.max(0,i-1)*2, b=Math.min(sampleCount-1,i+1)*2;
        for (const index of [i*2,i*2+1]) {
          tangent.setXYZ(index,positions.getX(b)-positions.getX(a),
            positions.getY(b)-positions.getY(a),positions.getZ(b)-positions.getZ(a));
        }
      }
      tangent.needsUpdate=true;
      positions.needsUpdate=true;
    }
    if (!this.dustPoints.visible) return;
    const offset = this.distance%fieldLength;
    this.dust.forEach(({lateral,along},i)=>{
      const r=(along-offset+fieldLength)%fieldLength-fieldLength*.52;
      this.dustBuffer.setXYZ(i,(lateral.x+FLIGHT_VECTOR.x*r-focus.x)/d,
        (lateral.y+FLIGHT_VECTOR.y*r-focus.y)/d,(lateral.z+FLIGHT_VECTOR.z*r-focus.z)/d);
    });
    this.dustBuffer.needsUpdate=true;
  }
}
