import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {scenes} from './project.js';
export function createStage(host,onCamera){
 const scene=new T.Scene();scene.background=new T.Color('#c6cbb8');scene.fog=new T.Fog('#c6cbb8',16,36);
 const camera=new T.PerspectiveCamera(45,1,.1,100);const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;host.prepend(renderer.domElement);
 const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,1,0);controls.enablePan=false;controls.minDistance=2;controls.maxDistance=14;controls.minPolarAngle=T.MathUtils.degToRad(20);controls.maxPolarAngle=T.MathUtils.degToRad(85);controls.enabled=false;controls.addEventListener('end',()=>{const v=camera.position.clone().sub(controls.target);onCamera({angle:T.MathUtils.radToDeg(Math.atan2(v.x,v.z)),elevation:T.MathUtils.radToDeg(Math.asin(v.y/v.length())),distance:v.length()});});
 scene.add(new T.HemisphereLight('#f7f4dc','#687663',2));const sun=new T.DirectionalLight('#ffe0a6',3);sun.position.set(-3,8,5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10});sun.shadow.bias=-.001;scene.add(sun);
 const mat=(color,roughness=.8)=>new T.MeshStandardMaterial({color,roughness});const wood=mat('#9d7048'),dark=mat('#374c3f'),cream=mat('#eadfc4'),gold=mat('#b59b5b',.4),leaf=mat('#415e37');const floorMat=mat('#b4a28a'),wallMat=mat('#d4cbb6');
 function mesh(geo,material,x,y,z,parent=scene){const o=new T.Mesh(geo,material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 const box=(w,h,d,m,x,y,z,p)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z,p);
 const cyl=(a,b,h,m,x,y,z,p)=>mesh(new T.CylinderGeometry(a,b,h,40),m,x,y,z,p);
 box(16,.2,14,floorMat,0,-.15,0);box(16,5,.2,wallMat,0,2.3,-4);box(.2,5,10,wallMat,-6,2.3,0);
 for(let x=-5;x<6;x+=2.5){box(.06,4.4,.12,wood,x,2,-3.85);box(1.9,2.7,.08,dark,x+1.15,2.2,-3.83);box(1.65,2.45,.1,mat('#a9c2b4'),x+1.15,2.2,-3.75);box(.06,2.45,.14,cream,x+1.15,2.2,-3.66);box(1.65,.06,.14,cream,x+1.15,2.2,-3.66);}
 for(let x=-7;x<8;x+=.65)box(.018,.005,14,mat('#9f927f'),x,-.044,0);
 function table(x,z,r=.95){cyl(r,r,.13,wood,x,.95,z);cyl(.12,.18,.9,dark,x,.45,z);cyl(.48,.48,.07,dark,x,.02,z);}
 table(0,0);table(-3,-1.6,.75);table(3.3,-1.6,.75);table(3.5,2.8,.75);
 function chair(x,z){box(.8,.12,.8,dark,x,.5,z);box(.8,.85,.13,dark,x,.92,z-.35);for(const dx of[-.3,.3])for(const dz of[-.3,.3])cyl(.035,.035,.5,wood,x+dx,.25,z+dz);}
 chair(0,-1.25);chair(-3,-2.7);chair(3.3,-2.7);chair(3.5,1.7);
 const food=new T.Group();scene.add(food);cyl(.38,.31,.06,cream,0,1.06,0,food);cyl(.26,.23,.045,mat('#d58b43'),0,1.11,0,food);for(let i=0;i<12;i++)mesh(new T.TorusGeometry(.13+i*.005,.015,6,25),mat(i%2?'#e7ba63':'#c89944'),Math.sin(i)*.07,1.145+i*.002,Math.cos(i)*.07,food).rotation.x=Math.PI/2;
 cyl(.095,.07,.22,cream,.55,1.14,.12);cyl(.12,.1,.27,cream,-.5,1.18,-.12);for(let i=0;i<4;i++)mesh(new T.SphereGeometry(.11,10,10),leaf,-.5+Math.sin(i)*.09,1.42+i*.04,-.12+Math.cos(i)*.08);
 function plant(x,z){cyl(.32,.23,.6,cream,x,.3,z);for(let i=0;i<9;i++){const o=mesh(new T.SphereGeometry(.3,12,10),leaf,x+Math.sin(i*2)*.3,1+i*.12,z+Math.cos(i*2)*.3);o.scale.set(.6,1.6,.65);o.rotation.z=Math.sin(i)*.6;}}
 plant(-4.9,-2.6);plant(5,-2.7);plant(-4.9,2.5);
 for(const x of[-3,0,3]){cyl(.013,.013,1,gold,x,4,-.3);cyl(.18,.52,.32,cream,x,3.4,-.3);const light=new T.PointLight('#ffcf7d',5,5);light.position.set(x,3.15,-.3);scene.add(light);}
 const person=new T.Group();scene.add(person);const skin=mat('#c69473'),shirt=mat('#e8d7b9'),pants=mat('#3f4d46');mesh(new T.CapsuleGeometry(.26,.47,8,16),shirt,0,1.12,0,person);mesh(new T.SphereGeometry(.23,24,24),skin,0,1.76,0,person);const hair=mesh(new T.SphereGeometry(.235,24,24,0,Math.PI*2,0,Math.PI*.49),mat('#46372c'),0,1.8,0,person);hair.rotation.x=-.15;
 const limbs=[];for(const x of[-.14,.14]){limbs.push(mesh(new T.CapsuleGeometry(.105,.53,6,12),pants,x,.43,0,person));box(.2,.13,.35,dark,x,.08,.07,person);}const arms=[];for(const x of[-.36,.36])arms.push(mesh(new T.CapsuleGeometry(.075,.5,6,12),shirt,x,1.08,0,person));
 let currentScene='';let advanced=false;let cameraNeedsSync=true;let outputAspect='16:9';
 function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}new ResizeObserver(resize).observe(host);resize();
 function update(p,s,time=0,playing=false){if(currentScene!==p.sceneId){const preset=scenes.find(x=>x.id===p.sceneId);wallMat.color.set(preset.wall);floorMat.color.set(preset.color);currentScene=p.sceneId;}outputAspect=p.aspect;sun.color.set(new T.Color().setRGB(1,.75+s.warmth*.17,1-s.warmth*.48));sun.intensity=s.light*2;person.position.set(s.character.x,0,s.character.z);food.position.set(s.object.x,0,s.object.z);person.rotation.y=.12;arms[1].rotation.z=s.action==='wave'?-.8-Math.sin(time*5)*.45:0;for(let i=0;i<2;i++)limbs[i].rotation.x=s.action==='walk'?Math.sin(time*5+i*Math.PI)*.4:0;
 if(!advanced||playing||cameraNeedsSync){cameraNeedsSync=false;let angle=s.camera.angle+(s.motion==='orbit'?time*2:0);let dist=s.camera.distance-(s.motion==='push'?time*.09:0);dist=Math.max(2,dist);const a=T.MathUtils.degToRad(angle),e=T.MathUtils.degToRad(s.camera.elevation);camera.position.set(Math.sin(a)*Math.cos(e)*dist,1+Math.sin(e)*dist,Math.cos(a)*Math.cos(e)*dist);camera.lookAt(0,1,0);}camera.fov=s.camera.fov;camera.updateProjectionMatrix();renderer.render(scene,camera);}
 return {canvas:renderer.domElement,update,syncCamera(){cameraNeedsSync=true;},setAdvanced(v){advanced=v;controls.enabled=v;cameraNeedsSync=true;},renderExport(canvas){const ctx=canvas.getContext('2d'),src=renderer.domElement,ratio=canvas.width/canvas.height;let sw=src.width,sh=src.height;if(sw/sh>ratio)sw=sh*ratio;else sh=sw/ratio;ctx.drawImage(src,(src.width-sw)/2,(src.height-sh)/2,sw,sh,0,0,canvas.width,canvas.height);ctx.fillStyle='#ffffffb3';ctx.font='14px sans-serif';ctx.fillText('MORSY · 3D PREVIS',20,canvas.height-20);}};
}
