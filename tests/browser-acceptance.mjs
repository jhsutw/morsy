// Browser acceptance for the connected studio. Self-contained: it builds the frontend
// into a temporary folder, starts the real server on a temporary data directory with
// local mock providers, and drives installed Chrome through the whole workflow.
//   node tests/browser-acceptance.mjs      (or: npm run test:browser)
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { newProject } from '../src/project.js';
import { startMockProviders } from './mock-providers.mjs';

const work = await mkdtemp(join(tmpdir(), 'morsy-browser-'));
const dist = join(work, 'dist'), dataDir = join(work, 'data');
await build({ logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
const mock = await startMockProviders({ stepsToFinish: 3 });
const app = await createApp({ staticDir: dist, config: readConfig({ MORSY_DATA_DIR: dataDir, MORSY_ALLOW_LOCAL_PROVIDERS: 'true', DIRECTOR_BASE_URL: mock.directorUrl, DIRECTOR_MODEL: 'mock-director', VIDEO_BASE_URL: mock.videoUrl, VIDEO_PROVIDER_NAME: 'Mock video gateway', VIDEO_POLL_INTERVAL_MS: '150' }) });
const { port } = await app.listen(0); const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const passed = []; const step = async (name, fn) => { await fn(); passed.push(name); console.log(`  ok  ${name}`); };
let failed = null;
try {
  const context = await browser.newContext({ viewport: { width: 1512, height: 1050 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const toast = () => page.locator('#toast').innerText();
  const status = () => page.locator('#save-status').innerText();
  const expectToast = async pattern => { await page.waitForFunction(p => new RegExp(p, 'i').test(document.querySelector('#toast')?.innerText || ''), pattern.source, { timeout: 8000 }); };
  const warmth = () => page.locator('[data-path="warmth"]').inputValue();
  const setTitle = async text => { await page.locator('#title').fill(text); await page.locator('#title').dispatchEvent('change'); await page.locator('#title').blur(); };

  await step('studio loads and renders WebGL', async () => {
    await page.goto(base); await page.locator('canvas').first().waitFor();
    assert.equal(await page.locator('.shot').count(), 4); assert.match(await status(), /Browser draft/);
  });
  await step('offline director command, undo and redo', async () => {
    await page.locator('[data-command="暖光"]').click(); assert.equal(await warmth(), '0.9');
    await page.locator('#undo').click(); assert.equal(await warmth(), '0.65');
    await page.locator('#redo').click(); assert.equal(await warmth(), '0.9');
  });
  await step('save to the local library; reload keeps the saved state', async () => {
    await setTitle('Acceptance reel'); await page.locator('#save-server').click();
    await page.waitForFunction(() => /Saved · r1/.test(document.querySelector('#save-status').innerText));
    await page.reload(); await page.locator('canvas').first().waitFor();
    await page.waitForFunction(() => /Saved · r1/.test(document.querySelector('#save-status').innerText));
    assert.equal(await page.locator('#title').inputValue(), 'Acceptance reel'); assert.equal(await warmth(), '0.9');
  });
  await step('editing marks the project unsaved; saving bumps the revision', async () => {
    await page.locator('#add').click(); assert.equal(await page.locator('.shot').count(), 5); assert.match(await status(), /Unsaved changes · r1/);
    await page.locator('#save-server').click(); await page.waitForFunction(() => /Saved · r2/.test(document.querySelector('#save-status').innerText));
  });
  await step('a second tab cannot overwrite a newer revision', async () => {
    const other = await context.newPage(); await other.goto(base); await other.locator('canvas').first().waitFor();
    await other.waitForFunction(() => /Saved · r2/.test(document.querySelector('#save-status').innerText));
    await other.locator('#title').fill('Edited in tab two'); await other.locator('#title').dispatchEvent('change'); await other.locator('#save-server').click();
    await other.waitForFunction(() => /Saved · r3/.test(document.querySelector('#save-status').innerText)); await other.close();
    await setTitle('Stale edit in tab one'); await page.locator('#save-server').click(); await expectToast(/changed elsewhere/);
    assert.match(await status(), /Unsaved changes · r2/, 'the stale tab keeps its edits and does not pretend to be saved');
    const record = (await (await fetch(`${base}/api/projects`)).json()).projects[0]; assert.equal(record.title, 'Edited in tab two'); assert.equal(record.revision, 3);
  });
  await step('unsaved edits are protected when switching projects', async () => {
    await page.locator('#projects').click(); await page.locator('[data-load]').first().waitFor();
    await page.locator('[data-load]').first().click(); await page.locator('#confirm-modal[open]').waitFor();
    await page.locator('#confirm-no').click();
    assert.equal(await page.locator('#title').inputValue(), 'Stale edit in tab one', 'cancel keeps the draft');
    await page.locator('[data-load]').first().click(); await page.locator('#confirm-yes').click();
    await page.waitForFunction(() => /Saved · r3/.test(document.querySelector('#save-status').innerText));
    assert.equal(await page.locator('#title').inputValue(), 'Edited in tab two');
  });
  await step('save as new, move to trash, restore', async () => {
    await page.locator('#projects').click(); await page.locator('#save-copy').click();
    await page.waitForFunction(() => document.querySelectorAll('#project-list .project-row').length === 2);
    await page.locator('[data-trash]').first().click(); await page.locator('#confirm-yes').click();
    await page.waitForFunction(() => document.querySelectorAll('#project-list .project-row').length === 1);
    await page.locator('#archived-projects').click(); await page.locator('[data-restore]').first().click(); await expectToast(/restored/);
    await page.locator('#active-projects').click(); await page.waitForFunction(() => document.querySelectorAll('#project-list .project-row').length === 2);
    // the open project was the one moved to trash, so the editor now holds an unsaved draft
    assert.match(await status(), /Browser draft/);
    await page.locator('[data-load]').first().click(); await page.locator('#confirm-modal[open]').waitFor(); await page.locator('#confirm-yes').click();
    await page.waitForFunction(() => !document.querySelector('#library-modal').open && /Saved/.test(document.querySelector('#save-status').innerText));
  });
  await step('AI director: consent, reviewed proposal, apply', async () => {
    await page.locator('#director-mode').selectOption('edit');
    await page.locator('#command').fill('make it warmer and closer'); await page.locator('#command').press('Enter'); await expectToast(/Authorize sending/);
    assert.equal(mock.received.director.length, 0, 'nothing was sent before consent');
    await page.locator('#director-consent').check(); await page.locator('#command').fill('closer please'); await page.locator('#command').press('Enter');
    await page.locator('#director-modal[open]').waitFor();
    assert.match(await page.locator('#proposal-summary').innerText(), /Changed/); assert.equal(await page.locator('.proposal-shot .badge', { hasText: /^Changed$/ }).count(), 1, 'only the selected shot changes');
    await page.locator('#apply-proposal').click(); await expectToast(/proposal applied/);
    assert.equal(await page.locator('[data-path="camera.angle"]').inputValue(), '60'); assert.match(await status(), /Unsaved changes/);
  });
  await step('AI director: a proposal for an older draft is refused', async () => {
    await page.locator('#command').fill('again'); await page.locator('#command').press('Enter'); await page.locator('#director-modal[open]').waitFor();
    await page.evaluate(() => { const t = document.querySelector('#title'); t.value = 'Changed while reviewing'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.locator('#apply-proposal').click(); await expectToast(/stale/);
    await page.locator('#director-modal [data-close]').first().click();
    assert.equal(await page.locator('#title').inputValue(), 'Changed while reviewing');
  });
  await step('AI director: bad provider output changes nothing; storyboard planning works', async () => {
    const before = await page.evaluate(() => localStorage.getItem('morsy-project'));
    await page.locator('#command').fill('NOTJSON'); await page.locator('#command').press('Enter'); await expectToast(/valid JSON editing proposal/);
    assert.equal(await page.locator('#director-modal[open]').count(), 0); assert.equal(await page.evaluate(() => localStorage.getItem('morsy-project')), before);
    await page.locator('#director-mode').selectOption('plan'); await page.locator('#director-consent').check();
    await page.locator('#command').fill('plan a short visit'); await page.locator('#command').press('Enter'); await page.locator('#director-modal[open]').waitFor();
    assert.equal(await page.locator('.proposal-shot').count(), 3); await page.locator('#apply-proposal').click();
    await page.waitForFunction(() => document.querySelectorAll('.shot').length === 3);
    await page.locator('#undo').click(); await page.waitForFunction(() => document.querySelectorAll('.shot').length > 3);   // a plan is one undoable step
    await page.locator('#redo').click(); await page.locator('#director-mode').selectOption('offline');
  });
  await step('generation: consent, real progress, result link', async () => {
    await page.locator('#generate-shot').click(); await page.locator('#generation-modal[open]').waitFor();
    await page.locator('#generation-prompt').fill('a calm arrival'); await page.locator('#submit-generation').click(); await expectToast(/authorize the provider request/);
    assert.equal(mock.received.video.length, 0);
    await page.locator('#generation-consent').check(); await page.locator('#submit-generation').click();
    await page.locator('#jobs .job-card').first().waitFor();
    await page.waitForFunction(() => /succeeded/.test(document.querySelector('#jobs .job-card')?.innerText || ''), null, { timeout: 10000 });
    assert.match(await page.locator('#jobs a').first().getAttribute('href'), /\/video\/out\/mock_1\.mp4$/);
    assert.deepEqual(mock.received.video[0].references, []); assert.match(await status(), /Saved/, 'generating saves the revision it was made from');
  });
  await step('generation: failure is shown as failure; cancel and retry', async () => {
    const run = async prompt => { await page.locator('#generate-shot').click(); await page.locator('#generation-prompt').fill(prompt); await page.locator('#generation-consent').check(); await page.locator('#submit-generation').click(); await page.waitForFunction(() => !document.querySelector('#generation-modal').open); };
    await run('FAIL this one'); await page.waitForFunction(() => /failed/.test(document.querySelector('#jobs .job-card')?.innerText || ''), null, { timeout: 10000 });
    assert.match(await page.locator('#jobs .job-card').first().innerText(), /reported generation failure/); assert.equal(await page.locator('#jobs .job-card').first().locator('a').count(), 0);
    await run('SLOW one'); await page.locator('[data-cancel-job]').first().waitFor(); await page.locator('[data-cancel-job]').first().click();
    await page.waitForFunction(() => /cancelled/.test(document.querySelector('#jobs .job-card')?.innerText || ''));
    await page.locator('[data-retry-job]').first().click(); await page.locator('#generation-modal[open]').waitFor();
    assert.equal(await page.locator('#generation-prompt').inputValue(), 'SLOW one'); assert.equal(await page.locator('#generation-consent').isChecked(), false, 'consent is asked again on retry');
    await page.locator('#generation-modal [data-close]').first().click();
  });
  await step('connections show what was actually verified', async () => {
    await page.locator('#connections').click(); await page.waitForFunction(() => document.querySelectorAll('#connection-status .connection-row').length === 4);
    const rows = await page.locator('#connection-status .connection-row').allInnerTexts();
    assert.match(rows[0], /AI Director[\s\S]*Working/); assert.match(rows[1], /Video generation[\s\S]*(Working|Failing)/); assert.match(rows[2], /Google Places[\s\S]*Not configured/);
    assert.ok(!rows.join(' ').includes('secret')); await page.locator('#settings-modal [data-close]').first().click();
    assert.equal(await page.locator('#choose-place').isDisabled(), true, 'place search is disabled without a key');
  });
  await step('export a composition; it renders and seeks deterministically', async () => {
    await page.locator('#export-composition').click(); await page.locator('#exports .job-card a').first().waitFor({ timeout: 60000 });
    const href = await page.locator('#exports .job-card a').first().getAttribute('href');
    const comp = await context.newPage(); const compErrors = []; comp.on('pageerror', e => compErrors.push(e.message));
    await comp.goto(base + href); await comp.locator('canvas').waitFor(); await comp.waitForFunction(() => typeof window.__morsyRenderAt === 'function' && !!window.__timelines?.morsy);
    const frames = await comp.evaluate(() => { const c = document.querySelector('canvas'); const at = t => { window.__morsyRenderAt(t); return c.toDataURL('image/png'); }; const a = at(2), b = at(9), a2 = at(2), b2 = at(9); return { same: a === a2 && b === b2, differ: a !== b, big: a.length > 20000 }; });
    assert.deepEqual(frames, { same: true, differ: true, big: true }); assert.deepEqual(compErrors, []);
    assert.equal(await comp.locator('#morsy').getAttribute('data-composition-id'), 'morsy'); await comp.close();
  });
  await step('JSON import replaces the draft only after confirmation', async () => {
    await setTitle('About to be replaced');
    const file = join(work, 'import.json'); const incoming = newProject(); incoming.title = 'Imported project'; await writeFile(file, JSON.stringify(incoming));
    await page.locator('#import').setInputFiles(file); await page.locator('#confirm-modal[open]').waitFor(); await page.locator('#confirm-no').click();
    assert.equal(await page.locator('#title').inputValue(), 'About to be replaced');
    await page.locator('#import').setInputFiles(file);
    try { await page.locator('#confirm-modal[open]').waitFor({ timeout: 5000 }); } catch { throw Error(`no confirmation on second import; toast=${await toast()} status=${await status()} title=${await page.locator('#title').inputValue()} files=${await page.evaluate(() => document.querySelector('#import').files.length)}`); }
    await page.locator('#confirm-yes').click();
    await page.waitForFunction(() => document.querySelector('#title').value === 'Imported project'); assert.match(await status(), /Browser draft/);
  });
  await step('phone width has no horizontal overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(overflow <= 1, `page overflows by ${overflow}px`);
    await page.setViewportSize({ width: 1512, height: 1050 });
  });
  await step('no runtime errors', async () => { assert.deepEqual(errors, []); });
  await mkdir('test-results', { recursive: true }); await page.screenshot({ path: 'test-results/acceptance.png', fullPage: true });
} catch (error) { failed = error; }
await browser.close(); await app.close(); await mock.close(); await rm(work, { recursive: true, force: true });
if (failed) { console.error(`\nFAILED after ${passed.length} steps:\n`, failed.message.split('\n').slice(0, 12).join('\n')); process.exit(1); }
console.log(`\nPASS: ${passed.length} browser acceptance steps`);
