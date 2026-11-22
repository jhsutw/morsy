export const scenes = [
 {id:'cafe',name:'The Sunday Café',type:'暖色咖啡館',color:'#c4a884',wall:'#ddd2bc',license:'Morsy 原創程序化場景'},
 {id:'terrace',name:'Mediterranean Terrace',type:'海岸露台',color:'#c4b59d',wall:'#afccd0',license:'Morsy 原創程序化場景'},
 {id:'studio',name:'The Green Room',type:'森林綠餐廳',color:'#a78364',wall:'#647b70',license:'Morsy 原創程序化場景'}
];
export function newShot(title='New moment',duration=6,angle=25){return {id:crypto.randomUUID(),title,duration,camera:{angle,elevation:22,distance:7,fov:45},character:{x:0,z:-0.9},object:{x:0,z:0},light:1.3,warmth:0.65,motion:'orbit',action:'idle',notes:''};}
export function newProject(){return {version:1,title:'A little taste of Sunday',sceneId:'cafe',aspect:'16:9',references:[],shots:[newShot('A place to slow down',6,35),newShot('Something delicious',5,-25),newShot('The first taste',7,15),newShot('A moment worth sharing',6,-45)],messages:[]};}
export const totalDuration=p=>p.shots.reduce((s,x)=>s+x.duration,0);
export function shotAt(p,time){let start=0;for(let i=0;i<p.shots.length;i++){const s=p.shots[i];if(time<start+s.duration||i===p.shots.length-1)return {shot:s,index:i,local:Math.max(0,Math.min(s.duration,time-start))};start+=s.duration;}}
// Preserve forward-compatible JSON metadata while rejecting unsafe or unbounded values.
function validateJson(value, depth = 0, count = {nodes: 0}) {
  if (++count.nodes > 100000 || depth > 20) throw Error('Project metadata is too complex');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw Error('Invalid numeric value'); return; }
  if (typeof value === 'string') { if (value.length > 1500000) throw Error('Project text is too large'); return; }
  if (typeof value !== 'object') throw Error('Project must contain JSON data only');
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw Error('Invalid project object');
  for (const [key, child] of Object.entries(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) throw Error('Unsafe project field');
    validateJson(child, depth + 1, count);
  }
}

export function validateProject(p) {
  validateJson(p);
  if (!p || p.version !== 1 || typeof p.title !== 'string' || p.title.length > 200 || !scenes.some(s => s.id === p.sceneId) || !['16:9','9:16','1:1'].includes(p.aspect) || !Array.isArray(p.shots) || !p.shots.length || p.shots.length > 50) throw Error('Unsupported project format');
  const ids = new Set();
  for (const shot of p.shots) {
    if (!shot || typeof shot.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(shot.id) || ids.has(shot.id) || typeof shot.title !== 'string' || shot.title.length > 200 || !Number.isFinite(shot.duration) || shot.duration < 1 || shot.duration > 30) throw Error('Invalid shot data');
    ids.add(shot.id);
    const groups = [
      [shot.camera, {angle:[-180,180], elevation:[5,70], distance:[2,14], fov:[20,80]}],
      [shot.character, {x:[-3,3], z:[-3,3]}],
      [shot.object, {x:[-2,2], z:[-2,2]}],
      [shot, {light:[0.2,3], warmth:[0,1]}],
    ];
    for (const [object, limits] of groups) {
      for (const [key, [min,max]] of Object.entries(limits)) {
        if (!Number.isFinite(object?.[key]) || object[key] < min || object[key] > max) throw Error('Invalid scene parameter');
      }
    }
    if (!['orbit','static','push'].includes(shot.motion) || !['idle','wave','walk'].includes(shot.action)) throw Error('Invalid motion');
    if (shot.notes !== undefined && (typeof shot.notes !== 'string' || shot.notes.length > 4000)) throw Error('Invalid shot notes');
  }
  if (!Array.isArray(p.references) || p.references.length > 12 || p.references.some(reference => !reference || typeof reference.name !== 'string' || reference.name.length > 300 || typeof reference.data !== 'string' || reference.data.length > 1500000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(reference.data))) throw Error('Invalid reference image data');
  if (p.messages !== undefined && (!Array.isArray(p.messages) || p.messages.length > 200)) throw Error('Invalid message history');
  if (p.location !== undefined && p.location !== null) {
    if (typeof p.location !== 'object' || Array.isArray(p.location)) throw Error('Invalid location');
    for (const key of ['id','name','address','googleMapsUri','source']) {
      if (p.location[key] !== undefined && (typeof p.location[key] !== 'string' || p.location[key].length > 2000)) throw Error('Invalid location metadata');
    }
    for (const key of ['lat','lng']) if (p.location[key] !== undefined && !Number.isFinite(p.location[key])) throw Error('Invalid coordinates');
  }
  return p;
}

export function direct(project,index,text){const p=structuredClone(project),s=p.shots[index],changes=[];const t=text.toLowerCase();const num=Number(t.match(/\d+(?:\.\d+)?/)?.[0]||15);const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 if(/左|left/.test(t)){s.camera.angle=clamp(s.camera.angle-num,-180,180);changes.push('鏡頭向左旋轉');}
 if(/右|right/.test(t)){s.camera.angle=clamp(s.camera.angle+num,-180,180);changes.push('鏡頭向右旋轉');}
 if(/暖|warm|cinematic|電影/.test(t)){s.warmth=.9;s.light=1.6;changes.push('套用暖色電影燈光');}
 if(/冷|cool/.test(t)){s.warmth=.1;changes.push('套用冷色光');}
 if(/拉近|close|zoom in|特寫/.test(t)){s.camera.distance=3.7;s.camera.fov=35;changes.push('改為近景');}
 if(/拉遠|wide|zoom out/.test(t)){s.camera.distance=9;s.camera.fov=55;changes.push('改為廣角');}
 if(/延長|extend/.test(t)){s.duration=clamp(s.duration+Number(t.match(/\d+/)?.[0]||2),1,30);changes.push('延長分鏡');}
 if(/揮手|wave/.test(t)){s.action='wave';changes.push('人物揮手');}
 if(/走路|walk/.test(t)){s.action='walk';changes.push('人物步行');}
 if(/環繞|orbit/.test(t)){s.motion='orbit';changes.push('環繞運鏡');}
 if(/固定|static/.test(t)){s.motion='static';changes.push('固定運鏡');}
 if(/推進|push/.test(t)){s.motion='push';changes.push('鏡頭推進');}
 return {project:p,changed:changes.length>0,message:changes.length?`已更新「${s.title}」：${changes.join('、')}。其他分鏡保持不變。`:'離線導演目前支援：鏡頭左／右轉 30 度、拉近、拉遠、暖光、冷光、延長 2 秒、揮手、走路、環繞、固定、推進。自由對話與寫實影片模型尚未接入。'};
}
