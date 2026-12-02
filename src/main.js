import './style.css';
import { TRAVEL_ZOOM, travelStrength } from './travel.js';
import { EARTH_RECORD, WINTER_SOLSTICE, SUMMER_SOLSTICE, earthSeason } from './earth-scene.js';
import { Universe } from './universe.js';
import { cosmicCatalog } from './cosmic-catalog.js';
import { clamp, mix, smooth, distanceText, EARTH_STILL_ZOOM, MIN_ZOOM, MAX_ZOOM, GALAXY_ZOOM, OVERVIEW, PLANETS, SUN, TAU, orbitXYZ, rad, settleZoom } from './model.js';

const $ = id => document.getElementById(id);
const holder = $('universe'), labels = $('labels'), range = $('distance');
const buttons = $('worlds'), citySelect = $('city');
const cosmicIndex = $('cosmic-index'), cosmicQuery = $('cosmic-query'), cosmicResults = $('cosmic-results');
const bodies = [SUN,...PLANETS];
const bodyById = new Map(bodies.map(b=>[b.id,b]));
const fmtNumber = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
const defaultCity = { id:'shanghai', name:'上海', lat:31.237, lon:121.49 };
const state = {
  zoom:OVERVIEW, goal:OVERVIEW, yaw:-.032, pitch:.59,
  selected:'earth', focusFrom:null, focusMix:1, hasChosen:false,
  paused:false, demo:true, place:{...defaultCity}, cityId:defaultCity.id, flight:null,
  earthGuide:null, earthSeek:null, eclipseTime:0, cameraTurn:null,
};
const pointers = new Map();
let lastPinch = null, wasPinched = false, previous = performance.now() / 1000;
let lastHud = -Infinity, now = previous, booted = false, universe;
let cities = [];
let dragDistance = 0, rangePointer = false;
let lastViewInput = -Infinity;
let focusStart = now;
let lastSummary = '';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
state.paused = reducedMotion;

function uiText(id, next) {
  if ($(id).textContent !== next) $(id).textContent = next;
}
function setError(message) {
  $('error').textContent = message;
  $('error').hidden = false;
}

for (const body of bodies) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.body = body.id;
  button.title = `跟随${body.name}`;
  const icon = document.createElement('span');
  icon.className = 'world-dot '+body.id;
  icon.setAttribute('aria-hidden','true');
  icon.style.setProperty('--body-color',body.color);
  const text = document.createElement('span');
  text.textContent = body.name;
  button.append(icon,text);
  button.addEventListener('click',()=>follow(body.id));
  buttons.append(button);
}

function startFlight(destination, waypoint=null, timeScale=1) {
  const shouldArc = waypoint !== null && state.zoom < waypoint;
  const rise = shouldArc ? waypoint-state.zoom : 0;
  const fall = shouldArc ? Math.abs(waypoint-destination) : Math.abs(state.zoom-destination);
  const turn = shouldArc ? clamp(rise/(rise+fall),.42,.78) : 0;
  state.flight = {
    start:now, initial:state.zoom, peak:shouldArc?waypoint:state.zoom, end:destination,
    duration:clamp((.41+(rise+fall)*.245)*timeScale,shouldArc?2.55:.78,5.8),
    shouldArc, turn,
  };
  state.goal = destination;
}

function follow(id) {
  const target = bodyById.get(id);
  if (!target) return;
  state.earthGuide=null;
  state.earthSeek=null;
  state.cameraTurn=null;
  state.hasChosen = id !== 'sun';
  if (id==='sun') {
    beginFocus('sun');
    startFlight(OVERVIEW,state.zoom<7.55?8.87:null);
    return;
  }
  const wasDifferent = id !== state.selected;
  beginFocus(id);
  const multiplier = id==='earth' ? 8.6 : target.moons.length>1 ? 7.0 : target.moons.length===1 ? 6.0 : 4.7;
  startFlight(Math.log10(target.radius*multiplier),wasDifferent && state.zoom<8?8.87:null,id==='earth'?1.8:1);
}

function angleDelta(from,to) {
  return Math.atan2(Math.sin(to-from),Math.cos(to-from));
}
function turnCamera(yaw,pitch) {
  state.cameraTurn={yaw:state.yaw, pitch:state.pitch, delta:angleDelta(state.yaw,yaw), endPitch:pitch, progress:0};
}
function faceEarth(phase,horizon) {
  const [x,,z]=orbitXYZ(phase,1,EARTH_RECORD.ecc,0);
  turnCamera(Math.atan2(-x,-z)+horizon,.36);
}

function setEarthGuide(guide) {
  if (!universe) return;
  state.earthGuide=guide;
  state.earthSeek=null;
  state.eclipseTime=0;
  if (guide==='orbit') {
    state.hasChosen=false;
    beginFocus('sun');
    startFlight(8.94,state.zoom<7.55?8.95:null);
    turnCamera(-.03,.89);
    return;
  }
  const wasDifferent=state.selected!=='earth';
  beginFocus('earth');
  state.hasChosen=true;
  const eventPhase=guide==='winter'?WINTER_SOLSTICE:guide==='summer'?SUMMER_SOLSTICE:null;
  const initial=universe.earthScene.earth.phase;
  if (eventPhase!==null)
    state.earthSeek={initial,delta:angleDelta(initial,eventPhase),progress:0};
  const horizon=['solar','lunar'].includes(guide)?1.02:Math.PI/2-.23;
  if (eventPhase!==null) turnCamera(-.02,.28);
  else if (guide==='solar'||guide==='lunar') faceEarth(initial,horizon);
  else state.cameraTurn=null;
  startFlight(4.57,wasDifferent && state.zoom<7.55?8.87:null,guide==='globe'?1.8:1);
}

function beginFocus(id) {
  if (state.selected===id) return;
  focusStart=now;
  state.focusFrom=state.selected;
  state.selected=id;
  state.focusMix=0;
}

function chooseCity(city) {
  if (!city) return;
  state.earthGuide=null;
  const old = {...state.place};
  state.place = {...city};
  state.cityId = city.id;
  const leavingSurface=state.zoom<3.37 && old.id!==city.id;
  state.geoTransition = { from:old, city, at:leavingSurface?null:now, changedMap:false };
  if (state.selected!=='earth') beginFocus('earth');
  state.hasChosen = true;
  startFlight(1.22,leavingSurface?4.15:null);
}

function setGoal(value) {
  state.flight=null;
  // Rolling in from the heliocentric view defaults to Earth.
  if (state.selected==='sun' && value<9.34) beginFocus('earth');
  state.goal=clamp(value,MIN_ZOOM,MAX_ZOOM);
}

function updateCamera(dt) {
  if (state.cameraTurn) {
    const turn=state.cameraTurn;
    turn.progress=Math.min(1,turn.progress+dt/.96);
    const t=smooth(0,1,turn.progress);
    state.yaw=turn.yaw+turn.delta*t;
    state.pitch=mix(turn.pitch,turn.endPitch,t);
    if (turn.progress===1) state.cameraTurn=null;
  }
  if (state.flight) {
    const f=state.flight;
    const t=clamp((now-f.start)/f.duration,0,1);
    if (f.shouldArc) {
      state.zoom = t<f.turn ? mix(f.initial,f.peak,smooth(0,f.turn,t)) :
        mix(f.peak,f.end,smooth(f.turn,1,t));
    } else {
      state.zoom = mix(f.initial,f.end,smooth(0,1,t));
    }
    if (t===1) state.flight=null;
  } else {
    state.zoom = settleZoom(state.zoom,state.goal,dt);
  }
  if (state.focusFrom) {
    const f=state.flight;
    const shouldArc=f?.shouldArc;
    if (shouldArc) {
      const t=(now-f.start)/f.duration;
      state.focusMix = smooth(.87*f.turn,f.turn+.24*(1-f.turn),t);
    } else {
      state.focusMix = smooth(0,1.18,now-focusStart);
    }
    if (state.focusMix>=1) state.focusFrom=null;
  }
  if (state.geoTransition) {
    const move=state.geoTransition;
    if (move.at===null && (state.zoom >= 3.77 || !state.flight)) move.at=now;
    if (move.at===null) return;
    const t = smooth(0,1.15,now-move.at);
    const city=move.city;
    if (!move.changedMap && now>=move.at) {
      universe.imagery.choose(city);
      move.changedMap=true;
    }
    if (city) {
      const lonDelta=(city.lon-move.from.lon+540)%360-180;
      state.place.lat=mix(move.from.lat,city.lat,t);
      state.place.lon=(move.from.lon+lonDelta*t+540)%360-180;
    }
    if (t>=1) state.geoTransition=null;
  }
}

function rotate(dx,dy) {
  lastViewInput=now;
  state.flight=null;
  state.cameraTurn=null;
  const ground = state.selected==='earth' ? (universe?.groundBlend || 0) : 0;
  const side = 1-ground;
  state.yaw -= dx*.005*side;
  state.pitch = clamp(state.pitch+dy*.005*side,-1.53,1.53);
  if (ground > 0) {
    state.geoTransition=null;
    const degPerPixel= Math.min(.34,(2 * Math.tan(rad(universe.camera.fov*.5)) *
      (universe.drawDistance+6371*(1-ground)) / Math.max(1,universe.height)) / 111.195);
    state.place.lat=clamp(state.place.lat+dy*degPerPixel*ground,-86,86);
    const norm=Math.max(.09,Math.cos(rad(state.place.lat)));
    state.place.lon=(state.place.lon-dx*degPerPixel*ground/norm+540)%360-180;
  }
}

function translatableDelta(event) {
  const multiplier = event.deltaMode===1 ? 16 : event.deltaMode===2 ? 110 : 1;
  const earthApproach=state.selected==='earth' ?
    smooth(3.42,4.22,state.zoom)*(1-smooth(6.0,7.55,state.zoom)) : 0;
  const speed=mix(1,.54,earthApproach);
  return clamp(event.deltaY*multiplier*(event.ctrlKey?.009:.0037),-.92,.92)*speed;
}

holder.addEventListener('wheel',event=>{
  event.preventDefault();
  if (universe) setGoal((state.flight?state.zoom:state.goal)+translatableDelta(event));
},{passive:false});

holder.addEventListener('pointerdown',event=>{
  if (!universe || event.button>0) return;
  holder.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if (pointers.size===1) {
    dragDistance=0;
    wasPinched=false;
  }
  if (pointers.size>1) {
    wasPinched=true;
    lastPinch = pinchDistance();
  }
});

function pinchDistance() {
  const [a,b] = pointers.values();
  return b ? Math.hypot(a.x-b.x,a.y-b.y) : 0;
}

holder.addEventListener('pointermove',event=>{
  const last=pointers.get(event.pointerId);
  if (!last) return;
  const dx=event.clientX-last.x, dy=event.clientY-last.y;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if (pointers.size>1) {
    const d = pinchDistance();
    if (d>1 && lastPinch>1) setGoal((state.flight?state.zoom:state.goal)+Math.log10(lastPinch/d)*3.4);
    lastPinch=d;
    return;
  }
  dragDistance+=Math.hypot(dx,dy);
  if (dragDistance>4) {
    holder.classList.add('is-dragging');
    rotate(dx,dy);
  }
});

function pointerEnd(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  lastViewInput=now;
  if (!pointers.size) {
    holder.classList.remove('is-dragging');
    if (dragDistance<5 && !wasPinched && event.type==='pointerup') {
      const bounds=holder.getBoundingClientRect();
      const id=universe.pick(event.clientX-bounds.left,event.clientY-bounds.top);
      if (id) follow(id);
    }
  }
  lastPinch=pinchDistance();
}
holder.addEventListener('pointerup',pointerEnd);
holder.addEventListener('pointercancel',pointerEnd);
holder.addEventListener('lostpointercapture',pointerEnd);

function togglePause() {
  state.paused=!state.paused;
  updatePlaybackButtons();
}
function updatePlaybackButtons() {
  const paused=String(state.paused);
  $('pause').dataset.paused=paused;
  $('pause').setAttribute('aria-pressed',paused);
  $('pause').lastElementChild.textContent=state.paused?'播放':'暂停';
  $('live').dataset.paused=paused;
  $('live').lastElementChild.textContent=state.paused?'已暂停':'实时演算';
  $('speed').setAttribute('aria-pressed',String(!state.demo));
  $('speed').textContent=state.demo?'快速演示':'1× 真实周期';
}

document.addEventListener('keydown',event=>{
  if (event.ctrlKey || event.metaKey || event.altKey || !universe || $('about').open) return;
  const tag = event.target?.tagName;
  if (['BUTTON','SELECT','INPUT','A','TEXTAREA'].includes(tag)) return;
  const key=event.key;
  if (key===' ' || ['+','=','-','_','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home'].includes(key))
    event.preventDefault();
  if (key===' ') togglePause();
  if (key==='+' || key==='=') setGoal(state.goal-.36);
  if (key==='-' || key==='_') setGoal(state.goal+.36);
  if (key==='ArrowUp') rotate(0,28);
  if (key==='ArrowDown') rotate(0,-28);
  if (key==='ArrowLeft') rotate(-28,0);
  if (key==='ArrowRight') rotate(28,0);
  if (key==='Home') follow('sun');
});

range.addEventListener('pointerdown',()=>{ rangePointer=true; });
window.addEventListener('pointerup',()=>{ rangePointer=false; });
window.addEventListener('pointercancel',()=>{ rangePointer=false; });
range.addEventListener('input',()=>setGoal(Number(range.value)));
citySelect.addEventListener('change',()=>chooseCity(cities.find(c=>c.id===citySelect.value)));
$('travel-open').addEventListener('click',()=>{
  state.earthGuide=null;
  state.earthSeek=null;
  state.cameraTurn=null;
  beginFocus('sun');
  state.hasChosen=false;
  startFlight(TRAVEL_ZOOM,state.zoom<7.55?9.08:null);
});
$('galaxy-open').addEventListener('click',()=>{
  state.earthGuide=null;
  state.earthSeek=null;
  state.cameraTurn=null;
  beginFocus('sun');
  state.hasChosen=false;
  startFlight(GALAXY_ZOOM,state.zoom<7.55?9.08:null);
});
$('cosmic-open').addEventListener('click',()=>{
  startFlight(MAX_ZOOM);
});
function filterCosmicCatalog() {
  const normalize=text=>text.toLowerCase().replace(/\s+/g,'');
  const query=normalize(cosmicQuery.value);
  const matches=cosmicCatalog.flatMap(([name,code,type,detail,aliases=''],i)=>{
    if (!normalize([name,code,type,aliases].join(' ')).includes(query)) return [];
    const button=document.createElement('button');
    button.type='button';
    button.textContent=code===name?name:`${name} · ${code}`;
    button.addEventListener('click',()=>{
      const view=universe.extragalactic;
      view.index[view.selectedIndex]?.label.classList.remove('is-selected');
      view.selectedIndex=i;
      view.index[i].label.classList.add('is-selected');
      const info=$('cosmic-detail');
      info.textContent=`${name}｜${type}。${detail}`;
      info.hidden=false;
      lastViewInput=now;
    });
    return [button];
  });
  cosmicResults.replaceChildren(...(matches.length?matches:[document.createTextNode('没有找到匹配的天体。')]));
}
cosmicQuery.addEventListener('input',filterCosmicCatalog);
filterCosmicCatalog();
$('earth-open').addEventListener('click',()=>setEarthGuide('globe'));
document.querySelectorAll('[data-earth-guide]').forEach(button=>{
  button.addEventListener('click',()=>setEarthGuide(button.dataset.earthGuide));
});
$('about-open').addEventListener('click',()=>$('about').showModal());
$('pause').addEventListener('click',togglePause);
$('speed').addEventListener('click',()=>{
  state.demo=!state.demo;
  updatePlaybackButtons();
});
updatePlaybackButtons();

function updateHud() {
  const z=state.zoom, earth=state.selected==='earth';
  const inGalaxy=z>16.75;
  const nearbyGalaxies=z>=18.78&&z<20.66;
  const deep=z>=20.66;
  $('cosmic-open').hidden=!inGalaxy || z>=MAX_ZOOM-.12;
  cosmicIndex.hidden=z<21.92;
  const inNeighborhood=z>11.95 && !inGalaxy;
  const inHeliosphere=z>9.68 && !inGalaxy && !inNeighborhood;
  const inProfile=state.selected!=='sun' && z<7.25;
  const overCity=inProfile && earth && z<2.75;
  const planet=bodyById.get(state.selected);
  const [distance,units]=distanceText(10**z);
  if (!rangePointer) {
    range.value=z;
  }
  range.style.setProperty('--fill',`${100*(Number(range.value)-MIN_ZOOM)/(MAX_ZOOM-MIN_ZOOM)}%`);
  range.setAttribute('aria-valuetext',distance+' '+units);
  uiText('distance-number',distance);
  uiText('distance-unit',units);
  const city=cities.find(c=>c.id===state.cityId) || defaultCity;
  const cityNearby=Math.abs(city.lat-state.place.lat) < .4 &&
    Math.abs(city.lon-state.place.lon)<.6;
  const cityName=cityNearby?city.name:'地球地表';
  const showCity=inProfile && earth && z<5.52 && cities.length>0;
  $('city-controls').hidden=!showCity;
  $('geo-credits').hidden=!(inProfile && earth && z<3.65);
  const current=inProfile?planet:SUN;
  const showEarth=(state.earthGuide==='orbit'&&z>8.2&&z<9.5) || (earth && z>3.18 && z<6.12);
  $('earth-inline').hidden=!showEarth;
  $('earth-open').setAttribute('aria-pressed',String(showEarth));
  if (showEarth) {
    const observation=universe.earthScene;
    const northern=earthSeason(observation.earth.phase);
    const southern={冬季:'夏季',春季:'秋季',夏季:'冬季',秋季:'春季'}[northern];
    uiText('earth-hemispheres','北半球 '+northern+' · 南半球 '+southern);
    uiText('earth-declination','太阳直射 '+Math.abs(observation.declination).toFixed(1)+'°'+
      (observation.declination>=0?'N':'S')+' · '+observation.distanceAU.toFixed(4)+' AU');
    uiText('earth-eclipse-status',['solar','lunar'].includes(state.earthGuide) ?
      (observation.eclipse || '等待三者对齐') : '');
    for (const button of $('earth-guide-buttons').children)
      button.setAttribute('aria-pressed',String(button.dataset.earthGuide===state.earthGuide));
  }

  let context,title,caption, objectName, objectType, field, value, note;
  if (nearbyGalaxies) {
    context='LOCAL GROUP'; title='本星系群';
    caption='拉远后，银河系和邻近星系进入同一画面。';
    objectName='本星系群'; objectType='星系邻域'; field='仙女座星系';
    value='约 250 万光年'; note='距离是现有观测的近似值，方位和星系分布经过示意。';
  } else if (deep) {
    const far=z>=22.17;
    context=far?'DEEP UNIVERSE':'GALAXY NETWORK'; title=far?'宇宙远景':'星系网络';
    caption=far?'拖动探索密集星海。彩色名称是天体索引，位置为示意。':'许多星系成群聚集，构成更大尺度的网络。';
    objectName='银河系'; objectType='金色定位点'; field='银河系直径';
    value='约 10 万光年'; note='光点示意远方星系。标注取自真实观测，方位为示意。';
  } else if (inGalaxy) {
    context='GALACTOCENTRIC VIEW'; title='银河系';
    caption='恒星、气体和太阳系都绕银心运行。越靠内侧，绕一圈通常越快。';
    objectName='银河系'; objectType='棒旋星系'; field='太阳公转周期';
    value='约 2.3 亿年'; note='金色是太阳系，蓝色是内侧恒星，紫色是外侧气体云。旋臂和轨道为示意。';
  } else if (z>9.28 && travelStrength(z)>.40) {
    context='SOLAR SYSTEM IN MOTION'; title='太阳系随行';
    caption='太阳向前运行，八颗行星同时绕太阳公转。';
    objectName='太阳系'; objectType='随行视角'; field='彩色线';
    value='各行星走过的轨迹'; note='拖动可从侧面看轨迹。继续缩小可以看到银河全景。';
  } else if (inNeighborhood) {
    context='STELLAR NEIGHBORHOOD'; title='太阳邻域';
    caption='恒星之间的距离以光年计。';
    objectName='太阳系'; objectType='本地恒星系统'; field='最近恒星';
    value='比邻星 · 4.25 光年'; note='暖色标记表示太阳系的位置。';
  } else if (inHeliosphere) {
    context='OUTER SOLAR SYSTEM'; title='太阳系外缘';
    caption='继续拉远，行星逐渐融为一个光点。';
    objectName='太阳系'; objectType='本地恒星系统'; field='距离单位';
    value='AU · 天文单位'; note='附近恒星在更远处逐渐进入视野。';
  } else if (state.earthGuide==='orbit' && showEarth) {
    context='EARTH ORBIT'; title='地球公转';
    caption='太阳位于椭圆的一个焦点，地轴保持倾斜。';
    objectName='日地距离'; objectType='公转轨道'; field='远日点 / 近日点';
    value='1.034 : 1'; note='近日点约 1.471 亿 km，远日点约 1.521 亿 km。';
  } else if (overCity) {
    context='EARTH SURFACE'; title=cityName;
    caption='拖动浏览地表，继续滚动可以调整取景。';
    objectName=cityName; objectType='地表卫星影像'; field='经纬度';
    value=`${Math.abs(state.place.lat).toFixed(2)}°${state.place.lat<0?'S':'N'} ${Math.abs(state.place.lon).toFixed(2)}°${state.place.lon<0?'W':'E'}`;
    note='城市近景自动停转，拉远后恢复演算。';
  } else {
    context=inProfile?current.en+' SYSTEM':'HELIOCENTRIC VIEW';
    title=inProfile?current.name:'太阳系';
    caption=inProfile?(current.moons.length?'跟随行星，观察自转和卫星公转。':'跟随行星，观察表面和自转。'):'以太阳为中心，观察行星公转。';
    if (inProfile && earth) {
      if(state.earthGuide==='solar') caption='月球运行到日地之间，月影扫过地球日面。';
      else if(state.earthGuide==='lunar') caption='月球运行到地球背向太阳的一侧并进入地影。';
      else if(state.earthGuide==='winter'||state.earthGuide==='summer') {
        const north=universe.earthScene.declination;
        caption=Math.abs(north)<2?'太阳接近直射赤道，南北半球受光相近。':
          north>0?'北极倾向太阳，北半球受光更多。':'北极背向太阳，南半球受光更多。';
      } else caption=z<=EARTH_STILL_ZOOM ? '拖动查看地球，太阳光影和月球继续变化。' : '亮面朝向太阳，地轴倾斜 23.44°。';
    } else if (inProfile && universe.all.get(current.id).spinScale===0) {
      caption='拖动查看行星表面，拉远后恢复自转。';
    }
    objectName=current.name; objectType=current.type; field='天体直径';
    value=fmtNumber.format(current.radius*2)+' km'; note=current.note;
  }
  uiText('view-context',context);
  uiText('view-name',title);
  uiText('view-caption',caption);
  uiText('object-name',objectName);
  uiText('object-type',objectType);
  uiText('object-field',field);
  uiText('object-value',value);
  uiText('object-detail',note);
  const active=inProfile || state.hasChosen ? state.selected : 'sun';
  if (active!==lastSummary) {
    for(const b of buttons.children) b.setAttribute('aria-pressed',String(b.dataset.body===active));
    lastSummary=active;
  }
}

async function init() {
  try {
    universe=new Universe(holder,labels);
    universe.renderer.domElement.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      setError('图形上下文已中断。请重新加载页面，继续观测。');
    });
    const response=await fetch('/media/cities/index.json');
    if (response.ok) {
      cities=await response.json();
      universe.imagery.choose(cities[0]);
      for(const city of cities) {
        const option=document.createElement('option');
        option.value=city.id;
        option.textContent=city.name;
        citySelect.append(option);
      }
    }
  } catch(error) {
    if (!universe) {
      setError('当前浏览器无法启动 WebGL。请用已启用硬件加速的近期 Chrome、Safari 或 Firefox 打开。');
      console.error(error);
      return;
    }
    console.warn('城市预载影像不可用',error);
  }
  const qa=new URLSearchParams(location.search).has('qa');
  if (qa) window.solarAtlasSnapshot=()=>({
    zoom:state.zoom, goal:state.goal, selected:state.selected, paused:state.paused, demo:state.demo,
    lat:state.place.lat, lon:state.place.lon, yaw:state.yaw, pitch:state.pitch,
    altitude:universe.drawDistance, mapDetail:universe.mapDetail,
    surfaceLayers:universe.imagery.slots.map(slot=>slot.opacity.value), camera:universe.camera.position.toArray(),
    bodyHits:universe.visibleBodies.map(body=>[...body]),
    orbit:universe.worlds.map(b=>b.phase), spin:universe.worlds.map(b=>b.spin),
    moon:universe.worlds[2].moons[0].phase, galaxy:universe.galaxyPhase,
    galacticRotation:{disk:universe.disks[0].layer.rotation.y,tracers:universe.galacticTracers.map(t=>t.phase),
      stars:Array.from(universe.diskParticles[0].position.array.slice(0,3)),
      gas:Array.from(universe.diskParticles[1].position.array.slice(0,3))},
    earthGuide:state.earthGuide, earthSeek:Boolean(state.earthSeek),
    earthApsides:[1-EARTH_RECORD.ecc,1+EARTH_RECORD.ecc],
    earthDeclination:universe.earthScene.declination,
    earthSun:universe.earthScene.sunDirection.toArray(), earthEclipse:universe.earthScene.eclipse,
    earthScreenRadius:universe.earthScreenRadius, moonProjection:universe.moonProjection,
    sunRendered:universe.sun.root.visible, sunProjection:universe.solarProjection,
    extragalactic:universe.extragalactic.frame,
    solarOrbitProjection:universe.solarOrbitProjection, galacticCenterProjection:universe.galacticCenterProjection,
    travelDistance:universe.travel.distance, trails:universe.travel.trails.filter(t=>t.line.visible).length,
    motion:Boolean(state.flight), shown:booted,
  });
  requestAnimationFrame(frame);
}

function frame(ms) {
  now=ms/1000;
  const dt=clamp(now-previous,0,.25);
  previous=now;
  updateCamera(dt);
  if (state.zoom>21.7 && !state.paused && !pointers.size && !rangePointer && !$('about').open &&
      !(cosmicIndex.open && cosmicIndex.contains(document.activeElement))) {
    const depth=smooth(21.7,22.7,state.zoom);
    const idle=smooth(1.6,2.8,now-lastViewInput);
    state.yaw=(state.yaw+dt*.029*depth*idle)%TAU;
  }
  try {
    universe.draw(dt,now,state);
  } catch(error) {
    setError('三维场景绘制遇到错误，请重新加载。');
    console.error(error);
    return;
  }
  booted=true;
  if (now-lastHud>.067) {
    updateHud();
    lastHud=now;
  }
  requestAnimationFrame(frame);
}
init();
