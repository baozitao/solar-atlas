import test from 'node:test';
import assert from 'node:assert/strict';
import { angularStep, closeViewSpinScale, earthDisplayRadius, orbitXYZ, settleZoom, OVERVIEW, MIN_ZOOM, MAX_ZOOM, PLANETS, TAU } from '../src/model.js';

test('continuous zoom keeps intervening distances in either direction', () => {
  for (const [start, end] of [[MIN_ZOOM, MAX_ZOOM], [MAX_ZOOM, MIN_ZOOM]]) {
    const values = [start];
    for (let i=0; i<400; i++) values.push(settleZoom(values.at(-1), end, 1/60));
    assert.equal(values.at(-1), end);
    assert(values.some(z=>z>4.2 && z<4.3));
    assert(values.some(z=>z>13.5 && z<13.6));
    assert(values.every((z,i)=>!i || Math.abs(z-values[i-1])<.083));
  }
});

test('travel damping retains fractional wheel and pinch inputs', () => {
  const a = settleZoom(7.333, 7.338, 1/60);
  assert(a>7.333 && a<7.338);
  assert.equal(settleZoom(7.333,7.333,1/60),7.333);
});

test('apparent size eases spin to a stop at two thirds of the short viewport edge', () => {
  const focal=240, edge=480;
  const rate=(radius,diameter)=>closeViewSpinScale(radius,radius*Math.hypot(1,1/diameter),focal,edge);
  assert.equal(rate(1,.50),1);
  assert(rate(1,.60)>0 && rate(1,.60)<1);
  assert.equal(rate(1,2/3),0);
  assert.equal(rate(7,2/3),0);
  assert.equal(closeViewSpinScale(1,.8,focal,edge),0);
});

test('physical and demonstration periods preserve orbit and spin directions', () => {
  const venus=PLANETS.find(p=>p.id==='venus');
  assert.equal(angularStep(0,1,venus.rotateSeconds,venus.demoSpin,false),TAU/venus.rotateSeconds);
  assert.equal(angularStep(0,1,venus.rotateSeconds,venus.demoSpin,true),-TAU * 4 / venus.demoSpin);
  assert.equal(angularStep(0,1,venus.orbitSeconds,venus.demoOrbit,true),TAU * 4 / venus.demoOrbit);
  assert.equal(angularStep(1.5,0,venus.rotateSeconds,venus.demoSpin,true),1.5);
});

test('elliptic orbit distances are continuous through the end of a full turn', () => {
  const p=PLANETS[3];
  const start=orbitXYZ(0,p.semimajor,p.ecc,p.inclination);
  const end=orbitXYZ(TAU,p.semimajor,p.ecc,p.inclination);
  assert.equal(start[0],p.semimajor*(1-p.ecc));
  assert(Math.hypot(...end.map((v,i)=>v-start[i]))<1e-5);
});

test('Earth’s modeled near and far orbital distances match NASA’s values at any display scale', () => {
  const earth=PLANETS.find(p=>p.id==='earth');
  const peri=Math.hypot(...orbitXYZ(0,earth.semimajor,earth.ecc,earth.inclination));
  const aph=Math.hypot(...orbitXYZ(Math.PI,earth.semimajor,earth.ecc,earth.inclination));
  assert(Math.abs(peri-147095000)<4000);
  assert(Math.abs(aph-152100000)<4000);
  const displayPeri=Math.hypot(...orbitXYZ(0,earth.displayOrbit,earth.ecc,earth.inclination));
  const displayAph=Math.hypot(...orbitXYZ(Math.PI,earth.displayOrbit,earth.ecc,earth.inclination));
  assert(Math.abs(aph/peri-displayAph/displayPeri)<1e-12);
});


test('Earth grows through the entire approach while converging to the surface radius', () => {
  const earth=PLANETS.find(p=>p.id==='earth');
  const sample=z=>earthDisplayRadius(z,earth.radius,earth.overviewRadius)/10**z;
  let previous=sample(OVERVIEW);
  for(let z=OVERVIEW-.025;z>=4.40;z-=.025) {
    const current=sample(z);
    assert(current>previous && current/previous<1.07, 'angular radius must grow without gaps');
    previous=current;
  }
  assert(Math.abs(earthDisplayRadius(3,earth.radius,earth.overviewRadius)-earth.radius)<.01);
});
