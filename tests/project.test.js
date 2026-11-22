import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,direct,validateProject,shotAt,totalDuration} from '../src/project.js';
test('director edits one shot without mutating source',()=>{const p=newProject();const before=structuredClone(p);const result=direct(p,1,'鏡頭向左 30 度，暖光');assert.equal(result.project.shots[1].camera.angle,-55);assert.equal(result.project.shots[1].warmth,.9);assert.deepEqual(p,before);assert.deepEqual(result.project.shots[0],p.shots[0]);assert.deepEqual(result.project.shots[2],p.shots[2]);});
test('unknown commands do not pretend to change scene',()=>{const p=newProject();assert.equal(direct(p,0,'生成真人影片').changed,false);});
test('timeline boundaries select correct shot',()=>{const p=newProject();assert.equal(shotAt(p,6).index,1);assert.equal(shotAt(p,totalDuration(p)).index,3);});
test('import rejects invalid references and bad camera values',()=>{const p=newProject();p.references=[{name:'x',data:'javascript:alert(1)'}];assert.throws(()=>validateProject(p));const q=newProject();q.shots[0].camera.distance=NaN;assert.throws(()=>validateProject(q));});
test('project round trip preserves scene and limits durations',()=>{const p=newProject();assert.deepEqual(validateProject(JSON.parse(JSON.stringify(p))),p);assert.equal(direct(p,0,'延長 999 秒').project.shots[0].duration,30);});
