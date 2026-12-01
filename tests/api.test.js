// Backend acceptance: storage, guards, director, video jobs. Runs the real server
// against temporary data directories and local mock providers - no network, no charges.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { readConfig, capabilities } from '../server/config.js';
import { privateAddress, safeTarget } from '../server/network.js';
import { newProject } from '../src/project.js';
import { startMockProviders } from './mock-providers.mjs';

let mock; const cleanup = [];
before(async () => { mock = await startMockProviders(); });
after(async () => { for (const fn of cleanup.reverse()) await fn().catch(() => {}); await mock.close(); });

async function boot(env = {}, dir) {
  const dataDir = dir || await mkdtemp(join(tmpdir(), 'morsy-test-'));
  const config = readConfig({ MORSY_DATA_DIR: dataDir, VIDEO_POLL_INTERVAL_MS: '20', ...env });
  const app = await createApp({ config, staticDir: join(dataDir, 'no-dist') });
  const { port } = await app.listen(0);
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
  const close = async () => { await app.close(); };
  cleanup.push(close, () => dir ? Promise.resolve() : rm(dataDir, { recursive: true, force: true }));
  return { app, base, port, call, close, dataDir, config };
}
const withProviders = () => ({ MORSY_ALLOW_LOCAL_PROVIDERS: 'true', DIRECTOR_BASE_URL: mock.directorUrl, DIRECTOR_MODEL: 'mock-director', DIRECTOR_API_KEY: 'director-secret-key', VIDEO_BASE_URL: mock.videoUrl, VIDEO_API_KEY: 'video-secret-key', VIDEO_PROVIDER_NAME: 'Mock video gateway' });
async function until(fn, what, ms = 4000) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) assert.fail(`timed out waiting for ${what}`); await new Promise(r => setTimeout(r, 25)); } }
const rawRequest = (port, options, body) => new Promise((resolve, reject) => { const req = http.request({ host: '127.0.0.1', port, ...options }, res => { let data = ''; res.on('data', c => data += c); res.on('end', () => resolve({ status: res.statusCode, body: data })); }); req.on('error', reject); if (body) req.write(body); req.end(); });

// ---- projects and storage ---------------------------------------------------------
test('projects: create, read, save with revision, conflict, archive, restore', async () => {
  const s = await boot();
  assert.deepEqual((await s.call('GET', '/api/health')).body, { ok: true, app: 'morsy', version: '0.2.0' });
  const created = await s.call('POST', '/api/projects', { project: newProject() });
  assert.equal(created.status, 201); assert.equal(created.body.revision, 1);
  const id = created.body.id;
  const edited = structuredClone(created.body.project); edited.title = 'Edited title';
  const saved = await s.call('PUT', `/api/projects/${id}`, { project: edited, revision: 1 });
  assert.equal(saved.body.revision, 2); assert.equal(saved.body.project.title, 'Edited title');

  // a second tab still holding revision 1 must not overwrite revision 2
  const stale = structuredClone(edited); stale.title = 'Stale tab';
  const conflict = await s.call('PUT', `/api/projects/${id}`, { project: stale, revision: 1 });
  assert.equal(conflict.status, 409); assert.equal(conflict.body.error, 'revision_conflict');
  assert.equal((await s.call('GET', `/api/projects/${id}`)).body.project.title, 'Edited title');
  assert.equal((await s.call('PUT', `/api/projects/${id}`, { project: stale })).status, 409, 'a missing revision is a conflict, not a blind write');

  assert.equal((await s.call('DELETE', `/api/projects/${id}`)).status, 200);
  assert.equal((await s.call('GET', `/api/projects/${id}`)).status, 404);
  assert.equal((await s.call('GET', '/api/projects')).body.projects.length, 0);
  assert.equal((await s.call('GET', '/api/projects?deleted=true')).body.projects[0].id, id);
  assert.equal((await s.call('POST', `/api/projects/${id}/restore`, {})).status, 200);
  assert.equal((await s.call('POST', `/api/projects/${id}/restore`, {})).status, 409);
  assert.equal((await s.call('GET', `/api/projects/${id}`)).body.project.title, 'Edited title');
});

test('projects: invalid data is rejected and nothing is stored', async () => {
  const s = await boot();
  const bad = newProject(); bad.shots[0].camera.distance = 9999;
  assert.equal((await s.call('POST', '/api/projects', { project: bad })).body.error, 'invalid_project');
  const script = newProject(); script.references = [{ name: 'x', data: 'javascript:alert(1)' }];
  assert.equal((await s.call('POST', '/api/projects', { project: script })).status, 400);
  assert.equal((await s.call('POST', '/api/projects', {})).status, 400);
  assert.equal((await s.call('GET', '/api/projects/..%2F..%2Fetc')).status, 400);
  assert.equal((await s.call('GET', '/api/projects')).body.projects.length, 0);
});

test('storage: projects survive a restart; a second server cannot share the directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'morsy-test-')); cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const first = await boot({}, dir);
  const { body } = await first.call('POST', '/api/projects', { project: newProject() });
  await assert.rejects(createApp({ config: readConfig({ MORSY_DATA_DIR: dir }) }), /another Morsy server/i);
  await first.close();
  const second = await boot({}, dir);
  const again = await second.call('GET', `/api/projects/${body.id}`);
  assert.equal(again.status, 200); assert.deepEqual(again.body.project, body.project);
  assert.deepEqual((await readdir(dir)).filter(f => f.endsWith('.tmp')), [], 'no temp files left behind');
  assert.equal(JSON.parse(await readFile(join(dir, 'database.json'), 'utf8')).version, 1);
});

test('storage: a corrupt database is refused, not overwritten', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'morsy-test-')); cleanup.push(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'database.json'), '{"version":1,"projects":[{"half');
  await assert.rejects(createApp({ config: readConfig({ MORSY_DATA_DIR: dir }) }), /existing data was not changed/);
  assert.equal(await readFile(join(dir, 'database.json'), 'utf8'), '{"version":1,"projects":[{"half');
  assert.ok(!(await readdir(dir)).includes('server.lock'), 'the lock is released after a failed start');
});

// ---- request guards -----------------------------------------------------------------
test('guards: foreign hosts and origins are refused; JSON is required', async () => {
  const s = await boot();
  assert.equal((await rawRequest(s.port, { path: '/api/health', headers: { Host: 'evil.example' } })).status, 403);            // DNS rebinding
  assert.equal((await s.call('GET', '/api/projects', undefined, { Origin: 'https://evil.example' })).body.error, 'origin_rejected');
  assert.equal((await s.call('GET', '/api/projects', undefined, { Origin: 'http://127.0.0.1:5174' })).status, 200);
  assert.equal((await s.call('GET', '/api/projects', undefined, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  const form = await fetch(s.base + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ project: newProject() }) });
  assert.equal(form.status, 415, 'a cross-site form post cannot create projects');
  assert.equal((await rawRequest(s.port, { path: '/api/projects', method: 'POST', headers: { 'Content-Type': 'application/json' } }, '{not json')).status, 400);
  assert.equal((await s.call('GET', '/api/nope')).status, 404);
  assert.equal((await s.call('GET', '/.env')).status, 404);
  assert.equal((await s.call('GET', '/%2e%2e/%2e%2e/package.json')).status, 404);
  const head = (await s.call('GET', '/api/health')).headers;
  assert.equal(head.get('x-content-type-options'), 'nosniff'); assert.equal(head.get('x-frame-options'), 'DENY');
});

test('capabilities never disclose credentials', async () => {
  const s = await boot(withProviders());
  const { body } = await s.call('GET', '/api/capabilities');
  assert.equal(body.director.configured, true); assert.equal(body.video.configured, true); assert.equal(body.places.configured, false);
  assert.ok(!JSON.stringify(body).includes('secret-key'));
  const bare = capabilities(readConfig({}));
  assert.equal(bare.director.configured, false); assert.equal(bare.video.configured, false);
});

test('network: private and metadata addresses are blocked for providers', async () => {
  for (const ip of ['10.0.0.5', '127.0.0.1', '169.254.169.254', '192.168.1.1', '172.16.0.1', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1']) assert.equal(privateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(privateAddress(ip), false, ip);
  await assert.rejects(safeTarget('http://example.com/x'), /HTTPS/);
  await assert.rejects(safeTarget('https://user:pass@example.com/x'), /credentials/);
  await assert.rejects(safeTarget('https://169.254.169.254/latest/meta-data'), /Private-network/);
  await assert.rejects(safeTarget('http://127.0.0.1:9/x'), /HTTPS/, 'loopback needs the explicit opt-in');
  await assert.rejects(safeTarget('http://192.168.1.10/x', { allowLocal: true }), /HTTPS/, 'the opt-in covers loopback only, not the LAN');
  assert.equal((await safeTarget('http://127.0.0.1:9/x', { allowLocal: true })).address, '127.0.0.1');
});

// ---- director ------------------------------------------------------------------------
test('director offline: commands edit one shot and never need consent', async () => {
  const s = await boot(); const project = newProject();
  const r = await s.call('POST', '/api/director', { project, selectedShotId: project.shots[1].id, prompt: '鏡頭向左 30 度，暖光' });
  assert.equal(r.status, 200); assert.equal(r.body.provider, 'offline'); assert.equal(r.body.requiresReview, true);
  assert.equal(r.body.project.shots[1].warmth, 0.9); assert.deepEqual(r.body.project.shots[0], project.shots[0]);
  assert.equal((await s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: 'plan it', mode: 'plan' })).body.error, 'director_not_configured');
  assert.equal((await s.call('POST', '/api/director', { project, selectedShotId: 'nope', prompt: 'x' })).body.error, 'shot_missing');
  assert.equal((await s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: '' })).body.error, 'invalid_prompt');
});

test('director configured: needs consent, returns a validated proposal, sends no photos', async () => {
  const s = await boot(withProviders()); const project = newProject();
  project.references = [{ name: 'me.jpg', data: 'data:image/jpeg;base64,UFJJVkFURQ==' }];
  const ask = (extra) => s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: 'make it warmer', ...extra });
  const before = mock.received.director.length;
  assert.equal((await ask({})).body.error, 'consent_required');
  assert.equal(mock.received.director.length, before, 'nothing leaves the machine without consent');

  const edit = await ask({ allowExternal: true });
  assert.equal(edit.status, 200); assert.equal(edit.body.provider, 'configured'); assert.equal(edit.body.requiresReview, true);
  const shot = edit.body.project.shots[0];
  assert.equal(shot.warmth, 0.9); assert.equal(shot.camera.angle, 60);
  assert.equal(shot.id, project.shots[0].id, 'the provider cannot rename shots');
  assert.equal(shot.references, undefined, 'unknown keys from the provider are dropped');
  assert.deepEqual(edit.body.project.shots.slice(1), project.shots.slice(1), 'other shots are untouched');
  const sent = JSON.stringify(mock.received.director.at(-1));
  assert.ok(!sent.includes('UFJJVkFURQ=='), 'reference photos are not sent to the director');
  assert.equal(mock.received.headers.at(-1).authorization, 'Bearer director-secret-key');

  const plan = await ask({ allowExternal: true, mode: 'plan' });
  assert.deepEqual(plan.body.project.shots.map(x => x.title), ['Arrive', 'Settle in', 'Say hello']);
  assert.equal(plan.body.project.references.length, 1, 'a plan keeps the user\'s references');
});

test('director configured: bad provider output changes nothing', async () => {
  const s = await boot(withProviders()); const project = newProject();
  const ask = prompt => s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt, allowExternal: true });
  for (const [prompt, code] of [['NOTJSON please', 'invalid_director_result'], ['OUTOFRANGE please', 'invalid_director_result'], ['REDIRECT please', 'provider_http_error']]) {
    const r = await ask(prompt); assert.equal(r.status, 502, prompt); assert.equal(r.body.error, code, prompt); assert.equal(r.body.project, undefined);
  }
});

// ---- video jobs ----------------------------------------------------------------------
async function savedProject(s, mutate) { const project = newProject(); mutate?.(project); return (await s.call('POST', '/api/projects', { project })).body; }
const submit = (s, record, extra = {}) => s.call('POST', '/api/jobs', { projectId: record.id, revision: record.revision, shotId: record.project.shots[0].id, prompt: 'a calm morning', allowExternal: true, ...extra });
const jobState = async (s, id) => (await s.call('GET', `/api/jobs/${id}`)).body.job;

test('jobs: refused without a provider, without consent, or for a stale revision', async () => {
  const bare = await boot(); const r0 = await savedProject(bare);
  assert.equal((await submit(bare, r0)).body.error, 'video_not_configured');
  const s = await boot(withProviders()); const record = await savedProject(s); const sent = mock.received.video.length;
  assert.equal((await submit(s, record, { allowExternal: false })).body.error, 'consent_required');
  assert.equal((await submit(s, record, { revision: 99 })).body.error, 'revision_conflict');
  assert.equal((await submit(s, record, { shotId: 'nope' })).body.error, 'shot_missing');
  assert.equal((await submit(s, record, { prompt: ' ' })).body.error, 'invalid_prompt');
  assert.equal((await submit(s, { ...record, id: 'missing' })).body.error, 'project_missing');
  assert.equal(mock.received.video.length, sent, 'no refused request reached the provider');
});

test('jobs: success records real progress and a validated output link', async () => {
  const s = await boot(withProviders());
  const record = await savedProject(s, p => { p.references = [{ name: 'me.jpg', data: 'data:image/jpeg;base64,UFJJVkFURQ==' }]; });
  const { status, body } = await submit(s, record);
  assert.equal(status, 202); assert.equal(body.job.status, 'queued'); assert.equal(body.job.revision, 1);
  const done = await until(async () => { const j = await jobState(s, body.job.id); return j.status === 'succeeded' && j; }, 'job success');
  assert.equal(done.progress, 100); assert.match(done.outputUrl, /^http:\/\/127\.0\.0\.1:\d+\/video\/out\/mock_\d+\.mp4$/); assert.equal(done.error, null);
  const payload = mock.received.video.at(-1);
  assert.equal(payload.contract, 'morsy-video-gateway-v1'); assert.equal(payload.idempotencyKey, body.job.id);
  assert.deepEqual(payload.references, [], 'photos are sent only on a separate opt-in');
  assert.equal(mock.received.headers.at(-1).authorization, 'Bearer video-secret-key');
  assert.equal((await s.call('GET', `/api/jobs?projectId=${record.id}`)).body.jobs.length, 1);

  const withPhotos = await submit(s, record, { includeReferences: true });
  await until(async () => (await jobState(s, withPhotos.body.job.id)).status === 'succeeded', 'second job');
  assert.equal(mock.received.video.at(-1).references[0].data, 'data:image/jpeg;base64,UFJJVkFURQ==');
});

test('jobs: provider failures are reported as failures, never as results', async () => {
  const s = await boot(withProviders()); const record = await savedProject(s);
  for (const [prompt, pattern] of [['FAIL now', /reported generation failure/], ['REJECT now', /HTTP 500/], ['BADHOST now', /VIDEO_OUTPUT_HOSTS/], ['WEIRD now', /unsupported job status/], ['BADID now', /valid job ID/]]) {
    const { body } = await submit(s, record, { prompt });
    const j = await until(async () => { const x = await jobState(s, body.job.id); return x.status !== 'queued' && x.status !== 'running' && x; }, prompt);
    assert.equal(j.status, 'failed', prompt); assert.match(j.error, pattern, prompt); assert.equal(j.outputUrl, null, prompt);
  }
});

test('jobs: cancel stops tracking; at most three run at once', async () => {
  const s = await boot(withProviders()); const record = await savedProject(s);
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await submit(s, record, { prompt: 'SLOW one' })).body.job.id);
  assert.equal((await submit(s, record, { prompt: 'SLOW four' })).body.error, 'job_limit');
  await until(async () => (await jobState(s, ids[0])).status === 'running', 'running');
  const cancelled = await s.call('POST', `/api/jobs/${ids[0]}/cancel`, {});
  assert.equal(cancelled.body.job.status, 'cancelled'); assert.match(cancelled.body.job.error, /provider may continue/);
  assert.equal((await s.call('POST', `/api/jobs/${ids[0]}/cancel`, {})).body.error, 'job_finished');
  const polls = mock.received.polls; await new Promise(r => setTimeout(r, 120));
  assert.equal((await jobState(s, ids[0])).status, 'cancelled', 'a late provider reply cannot revive a cancelled job');
  assert.ok(mock.received.polls - polls <= 14, 'the cancelled job is no longer polled');
  assert.equal((await submit(s, record, { prompt: 'after cancel' })).status, 202, 'a slot is free again');
  assert.equal((await s.call('POST', '/api/jobs/unknown/cancel', {})).status, 404);
});

test('jobs: a restart marks unfinished jobs as failed instead of inventing a result', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'morsy-test-')); cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const first = await boot(withProviders(), dir); const record = await savedProject(first);
  const { body } = await submit(first, record, { prompt: 'SLOW forever' });
  await until(async () => (await jobState(first, body.job.id)).status === 'running', 'running');
  await first.close();
  const second = await boot(withProviders(), dir);
  const j = await jobState(second, body.job.id);
  assert.equal(j.status, 'failed'); assert.match(j.error, /restarted before completion/); assert.equal(j.outputUrl, null);
});

// ---- places -------------------------------------------------------------------------
test('places: needs a key and explicit consent before any request', async () => {
  const bare = await boot();
  assert.equal((await bare.call('GET', '/api/places?q=cafe&allowExternal=true')).body.error, 'places_not_configured');
  const s = await boot({ GOOGLE_PLACES_API_KEY: 'places-secret-key' });
  assert.equal((await s.call('GET', '/api/places?q=cafe')).body.error, 'consent_required');
  assert.equal((await s.call('GET', '/api/places?q=&allowExternal=true')).body.error, 'invalid_query');
});

test('places: results are mapped with attribution; only the documented fields are requested', async () => {
  const { searchPlaces } = await import('../server/providers.js');
  let seen;
  const fake = async (url, options) => { seen = { url, options }; return { places: [{ id: 'abc', displayName: { text: 'Café de Flore' }, formattedAddress: '172 Bd Saint-Germain, Paris', location: { latitude: 48.854, longitude: 2.332 }, googleMapsUri: 'https://maps.google.com/?cid=1', attributions: [{ provider: 'Example' }], photos: ['must not be passed on'] }] }; };
  const out = await searchPlaces(readConfig({ GOOGLE_PLACES_API_KEY: 'places-secret-key' }), 'cafe de flore', 'true', fake);
  assert.equal(seen.url, 'https://places.googleapis.com/v1/places:searchText');
  assert.equal(seen.options.headers['X-Goog-Api-Key'], 'places-secret-key');
  assert.ok(!seen.options.headers['X-Goog-FieldMask'].includes('photos'), 'photos are never requested');
  assert.deepEqual(out.places[0], { id: 'abc', name: 'Café de Flore', address: '172 Bd Saint-Germain, Paris', googleMapsUri: 'https://maps.google.com/?cid=1', lat: 48.854, lng: 2.332, attributions: [{ provider: 'Example' }], source: 'Google Places' });
  assert.equal(out.provider, 'Google Maps'); assert.ok(!JSON.stringify(out).includes('secret-key'));
});

// ---- provider status ---------------------------------------------------------------------
test('provider status: configured is not verified until a real request succeeds', async () => {
  const s = await boot(withProviders()); const project = newProject();
  const status = async () => { const { body } = await s.call('GET', '/api/capabilities'); return [body.director.status, body.video.status, body.places.status]; };
  assert.deepEqual(await status(), ['untested', 'untested', 'not_configured']);
  await s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: 'warmer' });                       // refused locally: no consent
  assert.deepEqual(await status(), ['untested', 'untested', 'not_configured'], 'a request that never left does not count');
  await s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: 'NOTJSON', allowExternal: true });
  assert.equal((await status())[0], 'failing');
  await s.call('POST', '/api/director', { project, selectedShotId: project.shots[0].id, prompt: 'warmer', allowExternal: true });
  assert.equal((await status())[0], 'verified');
  const record = await savedProject(s);
  const failed = await submit(s, record, { prompt: 'FAIL now' });
  await until(async () => (await jobState(s, failed.body.job.id)).status === 'failed', 'failure');
  assert.equal((await status())[1], 'failing');
  const ok = await submit(s, record);
  await until(async () => (await jobState(s, ok.body.job.id)).status === 'succeeded', 'success');
  const { body } = await s.call('GET', '/api/capabilities');
  assert.equal(body.video.status, 'verified'); assert.ok(body.video.checkedAt);
});

// ---- HyperFrames export ---------------------------------------------------------------
test('export: builds a composition from a saved revision, without private data, and serves only its files', async () => {
  const s = await boot();
  const record = await savedProject(s, p => { p.aspect = '9:16'; p.references = [{ name: 'me.jpg', data: 'data:image/jpeg;base64,UFJJVkFURQ==' }]; p.location = { id: 'place-1', name: 'Private place' }; });
  assert.equal((await s.call('POST', `/api/projects/${record.id}/exports`, { revision: 7 })).body.error, 'revision_conflict');
  assert.equal((await s.call('POST', '/api/projects/missing/exports', { revision: 1 })).status, 404);

  const made = await s.call('POST', `/api/projects/${record.id}/exports`, { revision: 1 });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const e = made.body.export;
  assert.deepEqual([e.width, e.height, e.duration, e.fps, e.revision, e.referencesIncluded], [1080, 1920, 24, 30, 1, false]);
  assert.ok(e.directory.startsWith(s.dataDir), 'exports stay inside the private data directory');

  const page = await fetch(s.base + e.previewUrl);
  assert.equal(page.status, 200); assert.match(page.headers.get('content-type'), /text\/html/); assert.match(page.headers.get('content-security-policy'), /connect-src 'none'/);
  const html = await page.text();
  assert.match(html, /data-composition-id="morsy"/); assert.match(html, /data-duration="24"/); assert.match(html, /data-width="1080" data-height="1920"/);
  const base = `/api/exports/${record.id}/${e.id}`;
  const scene = await fetch(s.base + `${base}/scene.js`); assert.equal(scene.status, 200); assert.match(scene.headers.get('content-type'), /javascript/);
  const exported = await (await fetch(s.base + `${base}/project.json`)).text();
  assert.ok(!exported.includes('UFJJVkFURQ==') && !exported.includes('Private place'), 'no reference photos or location metadata in the export');
  assert.equal(JSON.parse(exported).shots.length, 4);

  for (const path of [`${base}/export.json`, `${base}/../../../database.json`, `${base}/%2e%2e/%2e%2e/%2e%2e/database.json`, `${base}/vendor/..%2F..%2Fexport.json`, `/api/exports/${record.id}/nope/index.html`, `/api/exports/${record.id}/${e.id}/secret.txt`])
    assert.equal((await fetch(s.base + path)).status, 404, path);

  const second = await s.call('POST', `/api/projects/${record.id}/exports`, { revision: 1 });
  assert.notEqual(second.body.export.id, e.id, 'each export gets its own directory; nothing is overwritten');
  const listed = (await s.call('GET', `/api/projects/${record.id}/exports`)).body.exports;
  assert.deepEqual(listed.map(x => x.id).sort(), [e.id, second.body.export.id].sort());
  const off = await boot({ MORSY_DISABLE_EXPORTS: 'true' }); const r2 = await savedProject(off);
  assert.equal((await off.call('POST', `/api/projects/${r2.id}/exports`, { revision: 1 })).body.error, 'export_unavailable');
});
