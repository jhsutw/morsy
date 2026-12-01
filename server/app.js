import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readConfig, capabilities, createProviderHealth } from './config.js';
import { createExporter } from './exports.js';
import { openStore, AppError, fail } from './store.js';
import { checkedProject, directorDraft, searchPlaces, createJobRunner } from './providers.js';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const mime = { '.md': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function json(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); }
async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'json_required', 'Use Content-Type: application/json.');
  const max = 20 * 1024 * 1024;
  if (Number(req.headers['content-length']) > max) fail(413, 'payload_too_large', 'Request is too large.');
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) fail(413, 'payload_too_large', 'Request is too large.'); chunks.push(chunk); }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Object required');
    return parsed;
  } catch { fail(400, 'invalid_json', 'Request body must be a JSON object.'); }
}
function guard(req, config) {
  const host = req.headers.host || '';
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) fail(403, 'host_rejected', 'Only localhost access is allowed.');
  const origin = req.headers.origin;
  const ownOrigin = `http://${host}`;
  if (origin && origin !== ownOrigin && !config.frontendOrigins.includes(origin)) fail(403, 'origin_rejected', 'This origin is not allowed.');
  if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'origin_rejected', 'Cross-site requests are not allowed.');
  if (!['GET', 'HEAD'].includes(req.method) && req.method !== 'DELETE' && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'json_required', 'Use Content-Type: application/json.');
}
function summary(record) { return { id: record.id, title: record.project.title, revision: record.revision, updatedAt: record.updatedAt, createdAt: record.createdAt, shotCount: record.project.shots.length, deletedAt: record.deletedAt || null }; }
function findProject(db, id, includeDeleted = false) { const r = db.projects.find(p => p.id === id && (includeDeleted || !p.deletedAt)); if (!r) fail(404, 'project_missing', 'Project not found.'); return r; }
function requireRevision(record, incoming) { if (!Number.isInteger(incoming) || incoming !== record.revision) fail(409, 'revision_conflict', 'A newer project revision exists. Reload it or save a separate copy.'); }

export async function createApp({ config = readConfig(), staticDir = resolve(projectRoot, 'dist') } = {}) {
  const store = await openStore(config.dataDir);
  const health = createProviderHealth();
  const jobs = createJobRunner(store, config, health.report);
  const exporter = createExporter(config);
  // Record what a real provider request told us, then let the error continue to the client.
  const observed = async (name, work) => {
    try { const result = await work(); health.report(name, true); return result; }
    catch (error) { if (error instanceof AppError && error.status >= 502) health.report(name, false, error.message); throw error; }
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    try {
      guard(req, config);
      const url = new URL(req.url, 'http://localhost'), path = url.pathname;
      if (path === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true, app: 'morsy', version: '0.2.0' });
      if (path === '/api/capabilities' && req.method === 'GET') return json(res, 200, capabilities(config, health));
      if (path === '/api/projects' && req.method === 'GET') {
        const deleted = url.searchParams.get('deleted') === 'true' || url.searchParams.get('archived') === 'true';
        const projects = store.read().projects.filter(p => deleted ? !!p.deletedAt : !p.deletedAt).map(summary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return json(res, 200, { projects });
      }
      if (path === '/api/projects' && req.method === 'POST') {
        const data = await body(req), project = checkedProject(data.project);
        const now = new Date().toISOString(), record = { id: randomUUID(), revision: 1, project, createdAt: now, updatedAt: now, deletedAt: null };
        await store.update(db => { if (db.projects.length >= 100) fail(409, 'project_limit', 'This local workspace supports up to 100 projects. Export projects before moving to a new workspace.'); db.projects.push(record); });
        return json(res, 201, record);
      }
      const projectMatch = path.match(/^\/api\/projects\/([^/]+)(?:\/(restore|exports))?$/);
      if (projectMatch) {
        const [, id, action] = projectMatch; if (!ID.test(id)) fail(400, 'invalid_id', 'Invalid project ID.');
        if (action === 'restore' && req.method === 'POST') {
          await body(req);
          const record = await store.update(db => { const r = findProject(db, id, true); if (!r.deletedAt) fail(409, 'not_archived', 'Project is already active.'); r.deletedAt = null; r.updatedAt = new Date().toISOString(); r.revision++; return r; });
          return json(res, 200, record);
        }
        if (action === 'exports' && req.method === 'GET') { findProject(store.read(), id); return json(res, 200, { exports: await exporter.list(id) }); }
        if (action === 'exports' && req.method === 'POST') {
          // Export a saved revision, so the composition always corresponds to something the user can reopen.
          const data = await body(req), record = findProject(store.read(), id); requireRevision(record, data.revision);
          return json(res, 201, { export: await exporter.create(record) });
        }
        if (!action && req.method === 'GET') return json(res, 200, findProject(store.read(), id));
        if (!action && req.method === 'PUT') {
          const data = await body(req), project = checkedProject(data.project);
          const record = await store.update(db => { const r = findProject(db, id); requireRevision(r, data.revision); r.project = project; r.revision++; r.updatedAt = new Date().toISOString(); return r; });
          return json(res, 200, record);
        }
        if (!action && req.method === 'DELETE') {
          // Soft-delete only. Archived projects retain assets and can be restored.
          const record = await store.update(db => { const r = findProject(db, id); r.deletedAt = new Date().toISOString(); r.updatedAt = r.deletedAt; r.revision++; return summary(r); });
          return json(res, 200, { project: record });
        }
      }
      const exportFile = path.match(/^\/api\/exports\/([^/]+)\/([^/]+)\/(.+)$/);
      if (exportFile && ['GET', 'HEAD'].includes(req.method)) {
        const target = await exporter.file(exportFile[1], exportFile[2], exportFile[3]);
        const data = await readFile(target);
        // The composition is a self-contained page: allow only its own scripts and inline styles.
        res.writeHead(200, { 'Content-Type': mime[extname(target)] || 'application/octet-stream', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'" });
        return res.end(req.method === 'HEAD' ? undefined : data);
      }
      if (path === '/api/director' && req.method === 'POST') {
        const data = await body(req);
        const usesProvider = !!(config.director.baseUrl && config.director.model) && data.allowExternal === true;
        return json(res, 200, usesProvider ? await observed('director', () => directorDraft(config, data)) : await directorDraft(config, data));
      }
      if (path === '/api/places' && req.method === 'GET') {
        const sends = !!config.placesKey && url.searchParams.get('allowExternal') === 'true' && !!url.searchParams.get('q')?.trim();
        const search = () => searchPlaces(config, url.searchParams.get('q'), url.searchParams.get('allowExternal'));
        return json(res, 200, sends ? await observed('places', search) : await search());
      }
      if (path === '/api/jobs' && req.method === 'POST') return json(res, 202, { job: await jobs.create(await body(req)) });
      if (path === '/api/jobs' && req.method === 'GET') {
        const projectId = url.searchParams.get('projectId');
        return json(res, 200, { jobs: store.read().jobs.filter(j => !projectId || j.projectId === projectId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
      }
      const jobMatch = path.match(/^\/api\/jobs\/([^/]+)(?:\/(cancel))?$/);
      if (jobMatch) {
        const [, id, action] = jobMatch; if (!ID.test(id)) fail(400, 'invalid_id', 'Invalid job ID.');
        if (action === 'cancel' && req.method === 'POST') { await body(req); return json(res, 200, { job: await jobs.cancel(id) }); }
        if (!action && req.method === 'GET') { const job = store.read().jobs.find(j => j.id === id); if (!job) fail(404, 'job_missing', 'Job not found.'); return json(res, 200, { job }); }
      }
      if (path.startsWith('/api/')) fail(404, 'not_found', 'API endpoint not found.');
      if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'method_not_allowed', 'Method not allowed.');
      const decoded = decodeURIComponent(path);
      if (decoded.split('/').some(part => part.startsWith('.'))) fail(404, 'not_found', 'File not found.');
      const root = resolve(staticDir), file = resolve(root, `.${decoded}`);
      if (!file.startsWith(root + sep) && file !== root) fail(404, 'not_found', 'File not found.');
      let target = decoded === '/' ? resolve(root, 'index.html') : file;
      try { if (!(await stat(target)).isFile()) fail(404, 'not_found', 'File not found.'); }
      catch (e) { if (e instanceof AppError) throw e; fail(404, 'not_found', 'Build the frontend with npm run build, or use npm run dev.'); }
      const data = await readFile(target);
      res.writeHead(200, { 'Content-Type': mime[extname(target)] || 'application/octet-stream' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const status = error instanceof AppError ? error.status : 500;
      json(res, status, { error: error instanceof AppError ? error.code : 'internal_error', message: error instanceof AppError ? error.message : 'The server could not complete the request. Existing project data was preserved.' });
    }
  });
  server.requestTimeout = 90000; server.headersTimeout = 10000;
  let closed = false;
  return {
    server, config, store,
    async listen(port = config.port) { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); }); }); return server.address(); },
    async close() { if (closed) return; closed = true; await jobs.close(); if (server.listening) { server.closeIdleConnections(); await new Promise(resolve => server.close(resolve)); } await store.close(); },
  };
}
