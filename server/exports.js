// HyperFrames composition exports, created from a saved project revision and kept in
// the private data directory. The browser can list them and open the composition; only
// the known composition files are ever served, never arbitrary paths.
import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fail } from './store.js';

const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const SERVED = /^(?:index\.html|scene\.js|project\.json|README\.md|vendor\/[a-zA-Z0-9_.-]{1,100}\.js)$/;

export function createExporter(config) {
  const root = resolve(config.dataDir, 'exports');
  let running = false;
  const view = meta => ({ ...meta, previewUrl: `/api/exports/${meta.projectId}/${meta.id}/index.html`, directory: join(root, meta.projectId, meta.id) });

  return {
    async create(record) {
      if (!config.exportsEnabled) fail(503, 'export_unavailable', 'Composition export is disabled on this server.');
      if (running) fail(429, 'export_busy', 'Another export is still being built. Try again in a moment.');
      running = true;
      try {
        let exportHyperframes;
        // The exporter bundles the real scene renderer with Vite, a development dependency.
        try { ({ exportHyperframes } = await import('../integrations/export-hyperframes.mjs')); }
        catch { fail(503, 'export_unavailable', 'Composition export needs the development dependencies. Run npm install, then restart Morsy.'); }
        const id = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}-${randomUUID().slice(0, 8)}`;
        const parent = join(root, record.id); await mkdir(parent, { recursive: true, mode: 0o700 });
        const directory = join(parent, id);
        let result;
        try { result = await exportHyperframes(record.project, directory); }
        catch { fail(500, 'export_failed', 'The composition could not be built. The project was not changed.'); }
        const meta = { id, projectId: record.id, revision: record.revision, title: record.project.title, createdAt: new Date().toISOString(), width: result.width, height: result.height, duration: result.duration, fps: result.fps, kind: result.kind, referencesIncluded: false };
        await writeFile(join(directory, 'export.json'), JSON.stringify(meta, null, 2), { mode: 0o600 });
        return view(meta);
      } finally { running = false; }
    },
    async list(projectId) {
      let names;
      try { names = await readdir(join(root, projectId)); } catch { return []; }
      const found = [];
      for (const name of names.filter(n => ID.test(n))) {
        try { const meta = JSON.parse(await readFile(join(root, projectId, name, 'export.json'), 'utf8')); if (meta.id === name && meta.projectId === projectId) found.push(view(meta)); } catch { /* unfinished or foreign directory */ }
      }
      return found.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
    },
    /** Resolve one servable composition file, or throw 404. */
    async file(projectId, exportId, relative) {
      if (!ID.test(projectId) || !ID.test(exportId) || !SERVED.test(relative)) fail(404, 'not_found', 'File not found.');
      const base = join(root, projectId, exportId), target = resolve(base, relative);
      if (!target.startsWith(base + sep)) fail(404, 'not_found', 'File not found.');
      try { if (!(await stat(target)).isFile()) throw Error('not a file'); await stat(join(base, 'export.json')); } catch { fail(404, 'not_found', 'File not found.'); }
      return target;
    },
  };
}
