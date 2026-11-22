#!/usr/bin/env node
import { mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import { validateProject, totalDuration } from '../src/project.js';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function exportMetadata(input) {
  const project = validateProject(structuredClone(input));
  // References and location metadata are not needed by the procedural renderer.
  // Export only the controls actually rendered, never private reference photos.
  const safe = { version: 1, title: project.title, sceneId: project.sceneId, aspect: project.aspect, shots: project.shots.map(s => Object.fromEntries(['id','title','duration','camera','character','object','light','warmth','motion','action'].map(k => [k, s[k]]))), references: [], messages: [] };
  const [width,height] = project.aspect === '9:16' ? [1080,1920] : project.aspect === '1:1' ? [1080,1080] : [1920,1080];
  return { project:safe, width, height, duration:totalDuration(project), fps:30 };
}
export async function exportHyperframes(input, destination) {
  const meta = exportMetadata(input), out = resolve(destination);
  // Refuse overwrite so an existing editable composition cannot be lost.
  try { await access(out); throw Error('Output directory already exists. Choose a new directory.'); } catch(e) { if(e.code !== 'ENOENT') throw e; }
  await mkdir(out,{recursive:true});
  const virtualId = '\0morsy-hyperframes-entry';
  const source = `import { gsap } from 'gsap';
import { createStage } from ${JSON.stringify(join(root,'src/stage.js'))};
import { shotAt } from ${JSON.stringify(join(root,'src/project.js'))};
const project = ${JSON.stringify(meta.project)};
const stage = createStage(document.getElementById('stage'),()=>{});
stage.canvas.setAttribute('data-layout-allow-overflow','');
function renderAt(t) { const time=Math.max(0,Math.min(${meta.duration},Number.isFinite(t)?t:0)); const at=shotAt(project,time); stage.update(project,at.shot,at.local,true); }
const clock={time:0};
const timeline=gsap.timeline({paused:true});
timeline.to(clock,{time:${meta.duration},duration:${meta.duration},ease:'none',onUpdate:()=>renderAt(clock.time)});
window.__timelines=window.__timelines||{};
window.__timelines['morsy']=timeline;
window.addEventListener('hf-seek',event=>renderAt(event.detail.time));
window.__morsyRenderAt=renderAt;
renderAt(0);
`;
  try {
    await build({configFile:false,root,logLevel:'warn',plugins:[{name:'morsy-export',resolveId(id){if(id==='morsy-hyperframes-entry')return virtualId;},load(id){if(id===virtualId)return source;}}],build:{outDir:out,emptyOutDir:false,minify:true,rollupOptions:{input:'morsy-hyperframes-entry',output:{format:'es',entryFileNames:'scene.js',chunkFileNames:'vendor/[name].js',manualChunks(id){if(id.includes('node_modules'))return 'runtime';}}}}});
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Morsy previsualization</title>
<style>html,body{margin:0;background:#171d18;width:100%;height:100%;overflow:hidden}#morsy{position:relative;width:${meta.width}px;height:${meta.height}px;overflow:hidden}#stage{position:absolute;inset:0}canvas{display:block;width:100%;height:100%}#disclosure{position:absolute;left:5%;bottom:5%;color:white;background:#152017;padding:10px 16px;font:28px system-ui;border-radius:6px}</style></head>
<body><main id="morsy" data-composition-id="morsy" data-width="${meta.width}" data-height="${meta.height}" data-fps="30" data-duration="${meta.duration}"><div id="stage" class="clip" data-start="0" data-duration="${meta.duration}" data-track-index="0" data-track-kind="graphics" data-layout-allow-overlap></div><div id="disclosure" class="clip" data-start="0" data-duration="${meta.duration}" data-track-index="1" data-track-kind="graphics" data-layout-allow-overlap>MORSY · 3D PREVIS</div></main><script type="module" src="scene.js"></script></body></html>`;
    await writeFile(join(out,'index.html'),html);
    await writeFile(join(out,'project.json'),JSON.stringify(meta.project,null,2));
    await writeFile(join(out,'README.md'),`# Morsy HyperFrames composition\n\nDeterministic 3D previsualization, not photorealistic generation. Private photo references and location metadata are omitted. Edit the source Morsy project and re-export to a new directory to change its 3D scene controls. The generated scene.js is a bundled renderer; overlays in index.html remain editable.\n\nDuration: ${meta.duration}s. Resolution: ${meta.width} × ${meta.height}. FPS: 30.\n\nWith the installed HyperFrames skill, run from this directory:\n\n\`\`\`sh\nnode ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 check --json\nnode ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 preview\nnode ~/.codex/skills/hyperframes/scripts/plugin-cli.mjs --cli-version 0.9.78 render --quality draft -o preview.mp4\n\`\`\`\n\nRendering requires Chrome, FFmpeg, and FFprobe. This export does not run external generation or upload media.\n`);
    return {directory:out,width:meta.width,height:meta.height,duration:meta.duration,fps:30,kind:'3d-previsualization',referencesIncluded:false};
  } catch(error) { await rm(out,{recursive:true,force:true}); throw error; }
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [, ,input, output] = process.argv;
 if(!input||!output){console.error('Usage: node integrations/export-hyperframes.mjs project.json NEW_OUTPUT_DIRECTORY');process.exitCode=1;}
 else try{const data=JSON.parse(await readFile(resolve(input),'utf8'));console.log(JSON.stringify(await exportHyperframes(data.project||data,output),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
