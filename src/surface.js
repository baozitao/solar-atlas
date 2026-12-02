import * as THREE from 'three';
import { clamp, smooth } from './model.js';

const EMPTY_BOX = new THREE.Vector4(0, 0, 1, 1);
const SATELLITE_URL = 'https://tiles.maps.eox.at/wms';

function inside(layer, lat, lon, padding = 0) {
  if (!layer) return false;
  const [w,s,e,n] = layer.bounds;
  return lon > w+(e-w)*padding && lon < e-(e-w)*padding &&
    lat > s+(n-s)*padding && lat < n-(n-s)*padding;
}

export class SurfaceImagery {
  constructor(manager, fallback) {
    this.loader = new THREE.TextureLoader(manager);
    this.fallback = fallback;
    this.cityLayers = [];
    this.dynamic = null;
    this.previousDynamic = null;
    this.request = null;
    this.armed = 0;
    this.lastRequest = -Infinity;
    this.slots = Array.from({ length: 5 }, () => ({
      map: { value: fallback }, box: { value: EMPTY_BOX.clone() }, opacity: { value: 0 },
    }));
  }

  receive(url, bounds) {
    const layer = { bounds, ready: false, failed: false, alpha: 0 };
    layer.texture = this.loader.load(url, texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      layer.ready = true;
    }, undefined, () => { layer.failed = true; });
    layer.texture.colorSpace = THREE.SRGBColorSpace;
    return layer;
  }

  choose(city) {
    if (!city?.layers || this.cityId === city.id) return;
    for (const layer of this.cityLayers) layer.texture.dispose();
    this.cityId = city.id;
    this.cityLayers = city.layers.map(layer => this.receive(layer.url, layer.bounds));
  }

  install(material) {
    material.onBeforeCompile = shader => {
      let properties = '', blend = '';
      this.slots.forEach((slot, i) => {
        shader.uniforms['atlasMap'+i] = slot.map;
        shader.uniforms['atlasBox'+i] = slot.box;
        shader.uniforms['atlasAlpha'+i] = slot.opacity;
        properties += `uniform sampler2D atlasMap${i}; uniform vec4 atlasBox${i}; uniform float atlasAlpha${i};\n`;
        blend += `
          if (atlasAlpha${i} > 0.001) {
            vec2 p = (lonLat - atlasBox${i}.xy) / (atlasBox${i}.zw - atlasBox${i}.xy);
            vec2 edge = min(p, 1.0-p);
            float mask = smoothstep(0.0, 0.09, min(edge.x, edge.y));
            vec3 pixel = texture2D(atlasMap${i}, clamp(p, 0.0, 1.0)).rgb;
            diffuseColor.rgb = mix(diffuseColor.rgb, pixel, mask * atlasAlpha${i});
          }
        `;
      });
      shader.fragmentShader = properties + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 lonLat = vec2(vMapUv.x * 360.0 - 180.0, vMapUv.y * 180.0 - 90.0);
        ${blend}
      `);
    };
    material.customProgramCacheKey = () => 'earth-progressive-satellite-imagery';
  }

  requestDynamic(lat, lon, zoom, now) {
    const halfLat = clamp(10 ** zoom / 112 + .026, .051, .81);
    const halfLon = halfLat / Math.max(.24, Math.cos(lat * Math.PI / 180));
    const bounds = [lon-halfLon, lat-halfLat, lon+halfLon, lat+halfLat];
    if (bounds[0] < -180 || bounds[2] > 180 || bounds[1] < -89 || bounds[3] > 89) return;
    const url = new URL(SATELLITE_URL);
    url.search = new URLSearchParams({
      service:'WMS', version:'1.1.1', request:'GetMap', layers:'s2cloudless',
      styles:'', srs:'EPSG:4326', bbox:bounds.map(x=>x.toFixed(5)).join(','),
      width:'896', height:'896', format:'image/jpeg',
    });
    this.lastRequest = now;
    this.request = this.receive(url.href, bounds);
  }

  update(dt, now, zoom, place, onEarth) {
    const [region, city, downtown] = this.cityLayers;
    const localDetail = zoom < 1.49 ? downtown : city;
    const cityDetail = inside(localDetail, place.lat, place.lon, .13);
    const needsDynamic = onEarth && zoom < 2.57 && !cityDetail &&
      !inside(this.dynamic,place.lat,place.lon,.23);
    this.armed = needsDynamic ? this.armed + dt : 0;
    if (this.request?.failed) {
      this.request.texture.dispose();
      this.request = null;
    }
    if (this.request?.ready) {
      const layer = this.request;
      if (inside(layer,place.lat,place.lon,.11)) {
        this.previousDynamic?.texture.dispose();
        this.previousDynamic = this.dynamic;
        this.dynamic = layer;
      } else {
        layer.texture.dispose();
      }
      this.request = null;
    }
    if (needsDynamic && this.armed > .42 && !this.request && now - this.lastRequest > 1.4)
      this.requestDynamic(place.lat, place.lon, zoom, now);

    const layers = [region, city, downtown, this.previousDynamic, this.dynamic];
    const dynamicAlpha = onEarth && !cityDetail ? 1-smooth(2.25,2.68,zoom) : 0;
    const desired = [
      onEarth ? 1-smooth(3.04, 3.8, zoom) : 0,
      onEarth ? 1-smooth(2.0, 2.81, zoom) : 0,
      onEarth ? 1-smooth(1.44, 2.18, zoom) : 0,
      dynamicAlpha * (1-smooth(.25,.88,this.dynamic?.alpha ?? 1)),
      dynamicAlpha,
    ];
    layers.forEach((layer,i) => {
      const slot = this.slots[i];
      if (!layer?.ready) {
        slot.map.value = this.fallback;
        slot.opacity.value = 0;
        return;
      }
      layer.alpha += (desired[i] - layer.alpha) * (1-Math.exp(-dt * 5));
      slot.map.value = layer.texture;
      slot.box.value.set(...layer.bounds);
      slot.opacity.value = layer.alpha;
    });
    return Math.max(...this.slots.map(slot => slot.opacity.value));
  }
}
