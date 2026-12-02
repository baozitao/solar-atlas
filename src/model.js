export const TAU = Math.PI * 2;
export const AU = 149_597_870.7;
export const LIGHT_YEAR = 9.46073047258e12;
export const MIN_ZOOM = Math.log10(2.5);
export const EARTH_STILL_ZOOM = 4.82;
export const GALAXY_ZOOM = 18.03;
export const MAX_ZOOM = 23.05;
export const OVERVIEW = 9.18;
export const DEMO_RATE = 4;
const DAY = 86400;

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const rad = deg => deg * Math.PI / 180;
export function smooth(min, max, value) {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

export function closeViewSpinScale(radius, distance, focalPixels, shortEdge) {
  if (distance<=radius) return 0;
  const silhouette = 2*focalPixels*radius/Math.sqrt((distance-radius)*(distance+radius));
  return 1-smooth(.52,2/3,silhouette/shortEdge);
}

// Damping handles small wheel deltas; a speed limit preserves intermediate scales on a long seek.
// Taper the overview exaggeration in distance space while apparent size grows.
// Near the globe the physical radius takes over continuously.
export function earthDisplayRadius(zoom, physicalRadius, overviewRadius) {
  const overviewFade = 1-smooth(9.48,11.1,zoom);
  const illustration = overviewRadius*overviewFade *
    (1+10**((OVERVIEW-zoom)*7.4))**(-.1);
  return Math.hypot(physicalRadius**4,illustration**4)**.25;
}

export function settleZoom(value, goal, seconds) {
  const gap = goal-value;
  if (Math.abs(gap)<.00008) return goal;
  return value+Math.sign(gap)*Math.min(Math.abs(gap)*(1-Math.exp(-seconds*12.5)),seconds*4.9);
}

const moon = (id, name, radius, semimajor, days, demo, ratio, phase, color) =>
  ({ id, name, radius, semimajor, orbitSeconds: days * DAY, demo, ratio, phase, color });

export const SUN = {
  id: 'sun', name: '太阳', en: 'SOL', type: 'G2V 主序星', radius: 695700,
  overviewRadius: 49e6, rotateSeconds: 25.38 * DAY, demoSpin: 48, color: '#ffae55',
  note: '太阳系的中心恒星，与整个太阳系一起绕银心运行。',
};

const planet = (id, name, en, type, radius, display, a, displayA, ecc, inclination, phase,
  orbitDays, rotationDays, axialTilt, demoOrbit, demoSpin, color, note, moons = []) => ({
    id, name, en, type, radius, overviewRadius: display * 1e6, semimajor: a * AU,
    displayOrbit: displayA * 1e6, ecc, inclination: rad(inclination), phase,
    orbitSeconds: DAY * orbitDays, rotateSeconds: DAY * rotationDays, axialTilt: rad(axialTilt),
    demoOrbit, demoSpin, color, note, moons,
  });

export const PLANETS = [
  planet('mercury','水星','MERCURY','类地行星',2439.7,7.5,.387,110,.2056,7.0,3.68,87.969,58.646,0.034,29,27,'#a2a8ad','密集陨石坑覆盖岩石表面。没有天然卫星。'),
  planet('venus','金星','VENUS','类地行星',6051.8,11.7,.723,174,.0068,3.39,.94,224.701,-243.025,2.64,63,47,'#e6bd80','浓厚云层遮蔽表面。金星逆向自转，没有天然卫星。'),
  planet('earth','地球','EARTH','类地行星',6371,13.8,1,247,.01671022,0,2.39,365.256,.99727,23.44,96,42,'#76b8f9','从大气层外继续靠近，可以查看真实地表卫星影像。',[
    moon('moon','月球',1737.4,384400,27.322,30,3.18,2.66,'#a8aaa9'),
  ]),
  planet('mars','火星','MARS','类地行星',3389.5,9.7,1.524,326,.0934,1.85,-.36,686.980,1.02596,25.19,134,38,'#da7654','富含氧化铁的表面有显著的红色。',[
    moon('phobos','火卫一',11.1,9376,.319,12,2.75,.25,'#9f8872'),
    moon('deimos','火卫二',6.2,23463,1.263,19,4.25,2.62,'#b7a08a'),
  ]),
  planet('jupiter','木星','JUPITER','气态巨行星',69911,30.5,5.203,457,.0484,1.30,3.96,4332.59,.41354,3.13,210,25,'#e5b493','太阳系中最大的行星。特写可观察四颗伽利略卫星。',[
    moon('io','木卫一',1821.6,421700,1.769,17,2.35,2.49,'#deb467'),
    moon('europa','木卫二',1560.8,671100,3.551,21,3.15,.10,'#c8b89e'),
    moon('ganymede','木卫三',2634.1,1070400,7.155,27,3.95,1.17,'#b59d87'),
    moon('callisto','木卫四',2410.3,1882700,16.689,34,4.75,4.44,'#8f7d6d'),
  ]),
  planet('saturn','土星','SATURN','气态巨行星',58232,26.6,9.537,604,.0542,2.49,5.5,10759.22,.444,26.73,278,28,'#e8ce98','冰粒和岩屑构成宽阔的环带。',[
    moon('enceladus','土卫二',252.1,238000,1.370,20,2.85,3.32,'#e2e8e9'),
    moon('rhea','土卫五',763.8,527100,4.518,27,3.87,1.07,'#aaa8a4'),
    moon('titan','土卫六',2574.7,1221870,15.945,37,4.85,5.21,'#d99758'),
  ]),
  planet('uranus','天王星','URANUS','冰巨行星',25362,19.0,19.19,733,.0472,.77,.14,30688.5,-.71833,82.23,345,43,'#91dadd','显著倾斜的自转轴让天王星近似横躺公转。',[
    moon('ariel','天卫一',578.9,191020,2.520,22,2.45,2.24,'#b4aeaa'),
    moon('titania','天卫三',788.9,435910,8.706,28,3.35,.37,'#bcaca0'),
    moon('oberon','天卫四',761.4,583520,13.463,37,4.19,4.61,'#a4978a'),
  ]),
  planet('neptune','海王星','NEPTUNE','冰巨行星',24622,18.5,30.07,860,.0086,1.77,3.48,60182,.67125,28.32,438,39,'#577cee','深蓝色的大气下有太阳系中极强的风。',[
    moon('triton','海卫一',1353.4,354760,-5.877,34,3.8,.39,'#c0b3a8'),
  ]),
];

export function angularStep(phase, seconds, physicalPeriod, demonstrationPeriod, demo) {
  const period = demo ? Math.sign(physicalPeriod) * demonstrationPeriod / DEMO_RATE : physicalPeriod;
  return (phase + TAU * seconds / period) % TAU;
}

export function orbitXYZ(mean, radius, eccentricity, inclination, apsis = 0) {
  let anomaly = mean;
  for (let i = 0; i < 5; i++) {
    anomaly -= (anomaly - eccentricity * Math.sin(anomaly) - mean) /
      (1 - eccentricity * Math.cos(anomaly));
  }
  const x = radius * (Math.cos(anomaly) - eccentricity);
  const z = radius * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(anomaly);
  return [
    Math.cos(apsis) * x - Math.sin(apsis) * z,
    Math.sin(inclination) * z,
    Math.sin(apsis) * x + Math.cos(apsis) * z * Math.cos(inclination),
  ];
}

export function distanceText(km) {
  const number = (value, maximumFractionDigits) =>
    new Intl.NumberFormat('zh-CN', { maximumFractionDigits }).format(value);
  if (km >= LIGHT_YEAR * 1e8) return [number(km / LIGHT_YEAR / 1e8, 1), '亿光年'];
  if (km >= LIGHT_YEAR * 1e6) return [number(km / LIGHT_YEAR / 1e4, 1), '万光年'];
  if (km >= LIGHT_YEAR * .075) return [number(km / LIGHT_YEAR, km > LIGHT_YEAR * 100 ? 0 : 2), '光年'];
  if (km >= AU * .3) return [number(km / AU, km > AU * 1000 ? 0 : 2), 'AU'];
  return [number(km, km < 100 ? 1 : 0), 'km'];
}
