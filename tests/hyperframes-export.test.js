import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject} from '../src/project.js';
import {exportMetadata} from '../integrations/export-hyperframes.mjs';
test('HyperFrames export strips private references and retains timing',()=>{const p=newProject();p.references=[{name:'private.jpg',data:'data:image/jpeg;base64,YQ=='}];p.location={id:'private-place',name:'Private place'};const result=exportMetadata(p);assert.equal(result.duration,24);assert.equal(result.project.references.length,0);assert.equal(result.project.location,undefined);assert.equal(p.references.length,1);});
test('HyperFrames export chooses portrait dimensions and validates inputs',()=>{const p=newProject();p.aspect='9:16';const r=exportMetadata(p);assert.deepEqual([r.width,r.height],[1080,1920]);p.shots[0].duration=-1;assert.throws(()=>exportMetadata(p));});
