import {newProject, validateProject} from './project.js';

const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const signature = project => JSON.stringify(project);

// Fetch response.ok and native dialog.showModal/close follow MDN's documented APIs.
// https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch
export function mountWorkspace(editor) {
  let current = null;
  let savedSignature = '';
  let capabilities = null;
  let busy = false;
  let preview = null;
  let lastJobs = [];
  let sessionNumber = 0;
  let polling = false;
  let changedSinceSaved = true;
  let providerPending = false;
  let showingTrash = false;
  let lastExports = [];
  let exporting = false;
  const host = document.createElement('div');
  host.innerHTML = `
    <dialog id="library-modal" class="studio-dialog"><div class="dialog-title"><h2>Your projects</h2><button data-close="library-modal" aria-label="Close">×</button></div><p>Private projects saved on this computer. Browser drafts remain separate until you save.</p><div class="dialog-actions"><button id="new-project" class="primary">＋ New project</button><button id="save-copy">Save as new project</button><button id="refresh-projects">Refresh</button></div><div class="library-tabs"><button id="active-projects" class="active">Projects</button><button id="archived-projects">Trash</button></div><div id="project-list" class="project-list"></div><p class="note">Delete moves a project to Trash; you can restore it here. Download a JSON copy before removing important work.</p></dialog>
    <dialog id="settings-modal" class="studio-dialog"><div class="dialog-title"><h2>Connections & privacy</h2><button data-close="settings-modal" aria-label="Close">×</button></div><div id="connection-status"></div><p>Configure providers in the server's <code>.env</code> file using <code>.env.example</code>, then restart Morsy. API keys never belong in browser settings or a project export.</p><p>AI Director sends your prompt and scene structure only. Video generation may also send reference images, only when you explicitly choose to include them. Provider usage may incur charges.</p><button id="refresh-connections">Check connections</button><p class="note">A configured connection is not proof of service availability. Credentials and generation quality are verified only when a real request is made.</p></dialog>
    <dialog id="director-modal" class="studio-dialog"><div class="dialog-title"><h2>Review director proposal</h2><button data-close="director-modal" aria-label="Close">×</button></div><p id="proposal-message"></p><div id="proposal-summary" class="proposal-summary"></div><div class="dialog-actions"><button id="apply-proposal" class="primary">Apply proposal</button><button data-close="director-modal">Keep current version</button></div><p class="note">The proposal can only be applied to the unchanged project from which it was requested.</p></dialog>
    <dialog id="generation-modal" class="studio-dialog"><div class="dialog-title"><h2>Generate selected shot</h2><button data-close="generation-modal" aria-label="Close">×</button></div><p id="generation-target"></p><label class="field"><span>Describe the result</span><textarea id="generation-prompt" rows="4" maxlength="4000" placeholder="Describe the action, style, and details for this shot."></textarea></label><label class="check-row"><input type="checkbox" id="include-references"> Include my reference photos</label><label class="check-row"><input type="checkbox" id="generation-consent"> I authorize sending this prompt, selected scene data, and any selected reference photos to the configured video provider. I have permission to use the included likenesses and media, and understand provider charges may apply.</label><div class="dialog-actions"><button id="submit-generation" class="primary">Submit generation</button><button data-close="generation-modal">Cancel</button></div><p class="note">This generates a new video result. It does not automatically reconstruct an editable 3D scene or guarantee identity consistency.</p></dialog>
    <dialog id="places-modal" class="studio-dialog"><div class="dialog-title"><h2>Choose a real place</h2><button data-close="places-modal" aria-label="Close">×</button></div><p>Search sends your query to Google Places. Selecting a place saves its details; it does not reconstruct the environment or license its photos.</p><form id="place-search" class="prompt"><input id="place-query" maxlength="200" placeholder="Restaurant, café, or destination" aria-label="Place search"><button class="primary">Search Google Places</button></form><div id="place-results" class="project-list"></div><p class="note">Powered by Google</p></dialog>
    <dialog id="confirm-modal" class="studio-dialog"><h2 id="confirm-title"></h2><p id="confirm-message"></p><div class="dialog-actions"><button id="confirm-yes" class="primary">Continue</button><button id="confirm-no">Cancel</button></div></dialog>`;
  document.body.append(host);
  const actions = $('header .actions');
  actions.insertAdjacentHTML('afterbegin', '<button id="projects">Projects</button><button id="connections" title="Provider configuration">Connections</button><button id="save-server" class="primary">Save project</button>');
  $('#save').textContent = 'JSON ↓';
  $('#save').title = 'Download a portable project backup';
  const director = $('.director-head small');
  director.outerHTML = '<select id="director-mode" aria-label="Director mode"><option value="offline">Offline commands</option><option value="edit">AI · edit this shot</option><option value="plan">AI · plan storyboard</option></select>';
  $('.director').insertAdjacentHTML('beforeend', '<label id="director-consent-row" class="check-row hidden"><input type="checkbox" id="director-consent"> Send my prompt and scene structure (no photos) to the configured AI provider.</label><p id="director-provider-note" class="note"></p>');
  $('.main').insertAdjacentHTML('beforeend', '<section class="production-panel"><div class="timeline-head"><div><div class="eyebrow">PRODUCTION</div><h2>Render & generation jobs</h2></div><button id="generate-shot" class="primary">Generate shot ↗</button></div><p id="generation-status" class="note">Checking local server…</p><div id="jobs" class="jobs"></div><div class="timeline-head export-head"><div><div class="eyebrow">EDITABLE EXPORT</div><h2>HyperFrames compositions</h2></div><button id="export-composition">Export composition</button></div><p class="note">Builds a deterministic HTML composition of this 3D previs from the saved revision. Reference photos and location details are left out. Rendering it to MP4 needs the HyperFrames CLI, Chrome and FFmpeg.</p><div id="exports" class="jobs"></div></section>');
  $('.scene-list').insertAdjacentHTML('afterend', '<button id="choose-place" class="full-width">⌖ Choose real location</button><div id="selected-place" class="note"></div>');
  const productionNote = $('aside .section:last-child .note');
  if (productionNote) productionNote.textContent = '3D previs is available locally. Configure AI and video providers in Connections to enable external workflows.';
  const about = $('#about-modal');
  about.querySelector('h2').textContent = 'Morsy · Local production studio';
  about.querySelectorAll('p')[1].textContent = 'AI planning, location search, and video generation require configured providers. Personal digital-human reconstruction, automatic environment reconstruction, and guaranteed identity consistency remain outside this release. The 3D viewport shows previsualization.';

  function notice(text) { editor.toast(text); }
  function recordLocalContext() {
    try { localStorage.setItem('morsy-server-context', JSON.stringify({id: current?.id ?? null, revision: current?.revision ?? null, savedSignature})); } catch {}
  }
  try {
    const previous = JSON.parse(localStorage.getItem('morsy-server-context') || 'null');
    if (previous?.id && typeof previous.savedSignature === 'string') {
      current = {id: previous.id, revision: previous.revision};
      savedSignature = previous.savedSignature;
    }
  } catch {}

  async function api(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      headers: {'Content-Type':'application/json', ...options.headers},
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal ?? AbortSignal.timeout(120000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function refreshStatus() {
    changedSinceSaved = !current || signature(editor.getProject()) !== savedSignature;
    $('#save-status').textContent = current ? `${changedSinceSaved ? '● Unsaved changes' : '✓ Saved'} · r${current.revision}` : '● Browser draft';
    $('#save-server').disabled = busy || editor.isRecording();
    $('#generate-shot').disabled = !capabilities?.video?.configured || busy || editor.isRecording();
    $('#export-composition').disabled = !capabilities || busy || exporting || editor.isRecording();
    $('#export-composition').textContent = exporting ? 'Building…' : 'Export composition';
    $('#choose-place').disabled = !capabilities?.places?.configured || editor.isRecording();
    $('#director-mode option[value="edit"]').disabled = !capabilities?.director?.configured;
    $('#director-mode option[value="plan"]').disabled = !capabilities?.director?.configured;
    const location = editor.getProject().location;
    $('#selected-place').textContent = location ? `Selected: ${location.name || location.id} · location metadata only` : '';
    $('#generation-status').textContent = capabilities ? (capabilities.video?.configured ? 'Provider configured. Save a revision, then generate one shot. Results remain separate from the editable scene.' : 'Video provider not configured. Local 3D WebM export works now; add a video service in .env to enable generation.') : 'Local server unavailable. Browser editing and JSON/WebM export still work.';
  }
  const STATUS = { not_configured: ['Not configured', 'unconfigured'], untested: ['Configured · untested', 'untested'], verified: ['Working', 'verified'], failing: ['Failing', 'failing'] };
  function connectionsMarkup() {
    if (!capabilities) return '<p class="error-text">Local API unavailable. Start Morsy with <code>npm run dev</code>.</p>';
    return [['AI Director', capabilities.director, 'DIRECTOR_BASE_URL · DIRECTOR_API_KEY · DIRECTOR_MODEL'], ['Video generation', capabilities.video, 'VIDEO_BASE_URL · VIDEO_API_KEY'], ['Google Places', capabilities.places, 'GOOGLE_PLACES_API_KEY']].map(([name, value, variables]) => {
      const [label, tone] = STATUS[value?.status] || STATUS[value?.configured ? 'untested' : 'not_configured'];
      const where = value?.configured ? [value.provider, value.model, value.host].filter(Boolean).join(' · ') : `Set ${variables}`;
      const when = value?.checkedAt ? ` · ${new Date(value.checkedAt).toLocaleTimeString()}` : '';
      return `<div class="connection-row"><div><strong>${name}</strong><small>${escape(where)}</small>${value?.detail ? `<small class="${tone === 'failing' ? 'error-text' : ''}">${escape(value.detail)}${escape(when)}</small>` : ''}</div><span class="badge ${tone}">${label}</span></div>`;
    }).join('') + '<div class="connection-row"><div><strong>Project storage</strong><small>Private folder on this computer</small></div><span class="badge verified">Local disk</span></div>';
  }
  async function checkConnections() {
    try { capabilities = await api('/capabilities'); } catch { capabilities = null; }
    $('#connection-status').innerHTML = connectionsMarkup();
    $('#director-provider-note').textContent = capabilities?.director?.configured ? `AI connection: ${capabilities.director.provider || 'Configured provider'}. Review every proposal before applying.` : 'AI is not configured. Offline commands remain available.';
    refreshStatus();
  }
  function confirmAction(title, message) {
    return new Promise(resolve => {
      const dialog = $('#confirm-modal');
      $('#confirm-title').textContent = title;
      $('#confirm-message').textContent = message;
      let answer = false;
      // A close event from the previous confirmation can still be queued when this one opens; ignore it.
      const finish = () => { if (dialog.open) return; dialog.removeEventListener('close', finish); resolve(answer); };
      dialog.addEventListener('close', finish);
      $('#confirm-yes').onclick = () => { answer = true; dialog.close(); };
      $('#confirm-no').onclick = () => dialog.close();
      dialog.showModal();
    });
  }
  async function leaveDraft() {
    return !changedSinceSaved || await confirmAction('Replace the current draft?', 'Your current edits have not been saved to the project library. Save or download a JSON backup first if you want to keep them.');
  }
  async function saveProject(asNew = false) {
    if (busy || editor.isRecording()) return null;
    busy = true; refreshStatus();
    const snapshot = structuredClone(editor.getProject());
    const base = current;
    const session = sessionNumber;
    try {
      const result = await api(asNew || !base ? '/projects' : `/projects/${encodeURIComponent(base.id)}`, {
        method: asNew || !base ? 'POST' : 'PUT',
        body: asNew || !base ? {project:snapshot} : {project:snapshot, revision:base.revision},
      });
      if (session !== sessionNumber) return null;
      current = result;
      savedSignature = signature(snapshot);
      recordLocalContext();
      notice('Project saved to local disk.');
      if (!base || asNew) { lastJobs = []; renderJobs(); refreshExports(); } else renderExports();
      return result;
    } catch (error) {
      if (error.status === 404 && base && !asNew) { current = null; savedSignature = ''; recordLocalContext(); notice('That project is no longer in the library. Press Save again to store this draft as a new project.'); }
      else notice(error.status === 409 ? 'This project changed elsewhere. Reload it from Projects, or use Save as new project to keep your edits.' : error.message);
      return null;
    } finally { busy = false; refreshStatus(); }
  }
  async function library() {
    $('#library-modal').showModal();
    await listProjects();
  }
  async function listProjects() {
    $('#project-list').textContent = 'Loading projects…';
    try {
      const result = await api(showingTrash ? '/projects?deleted=true' : '/projects');
      $('#project-list').innerHTML = result.projects.length ? result.projects.map(item => `<div class="project-row"><div><strong>${escape(item.title)}</strong><small>${item.shotCount} shots · revision ${item.revision} · ${escape(new Date(item.updatedAt).toLocaleString())}</small></div><div class="row-actions">${showingTrash ? `<button data-restore="${escape(item.id)}">Restore</button>` : `<button data-load="${escape(item.id)}">Open</button><button data-trash="${escape(item.id)}" aria-label="Delete ${escape(item.title)}">Delete</button>`}</div></div>`).join('') : (showingTrash ? '<p>Trash is empty.</p>' : '<p>No saved projects yet. Save your current draft to start your library.</p>');
    } catch (error) { $('#project-list').textContent = error.message; }
  }
  async function openProject(id) {
    if (busy || !await leaveDraft()) return;
    try {
      const result = await api(`/projects/${encodeURIComponent(id)}`);
      const next = validateProject(result.project);
      sessionNumber++;
      current = result;
      editor.replaceProject(next, {resetHistory:true});
      savedSignature = signature(editor.getProject());
      recordLocalContext();
      preview = null;
      $('#library-modal').close();
      refreshStatus();
      await refreshJobs(); await refreshExports();
    } catch (error) { notice(error.message); }
  }
  async function newDraft() {
    if (busy || !await leaveDraft()) return;
    sessionNumber++; current = null; savedSignature = ''; preview = null;
    editor.replaceProject(newProject(), {resetHistory:true});
    recordLocalContext(); refreshStatus(); lastJobs = []; renderJobs(); lastExports = []; renderExports();
    $('#library-modal').close();
  }
  function renderJobs() {
    const project = editor.getProject();
    $('#jobs').innerHTML = lastJobs.length ? lastJobs.map(job => {
      const stale = job.revision !== current?.revision || changedSinceSaved;
      const output = job.outputUrl || job.resultUrl || job.output?.url;
      // The server already validated this URL against the provider and VIDEO_OUTPUT_HOSTS; loopback http is a local test gateway.
      const safeUrl = typeof output === 'string' && (/^https:\/\//i.test(output) || /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(output) || /^\/api\//.test(output)) ? output : null;
      const active = ['queued','running','submitted','processing'].includes(job.status);
      return `<article class="job-card"><div class="job-heading"><strong>${escape(project.shots.find(s => s.id === job.shotId)?.title || 'Shot result')}</strong><span class="badge">${escape(job.status)}</span></div><small>Revision ${escape(job.revision)}${stale ? ' · Older than current edits' : ''}</small>${Number.isFinite(job.progress) ? `<progress max="100" value="${Math.max(0,Math.min(100,job.progress))}"></progress>` : ''}${job.error ? `<p class="error-text">${escape(typeof job.error === 'string' ? job.error : job.error.message)}</p>` : ''}${safeUrl ? `<p><a href="${escape(safeUrl)}" target="_blank" rel="noopener noreferrer">Open generated video ↗</a></p>` : ''}<div class="row-actions">${active ? `<button data-cancel-job="${escape(job.id)}">Cancel tracking</button>` : ''}${['failed','cancelled','interrupted'].includes(job.status) ? `<button data-retry-job="${escape(job.id)}">Retry with current revision</button>` : ''}</div></article>`;
    }).join('') : '<p class="note">No generation jobs for this project.</p>';
  }
  async function refreshJobs() {
    if (polling || !current || !capabilities) return;
    polling = true;
    const id = current.id;
    try {
      const result = await api(`/jobs?projectId=${encodeURIComponent(id)}`);
      if (current?.id === id) {
        const settled = result.jobs.filter(j => !['queued','running'].includes(j.status)).length !== lastJobs.filter(j => !['queued','running'].includes(j.status)).length;
        lastJobs = result.jobs; renderJobs(); if (settled) checkConnections();
      }
    } catch { /* Retain last known jobs; connection status is refreshed separately. */ }
    finally { polling = false; }
  }
  function renderExports() {
    $('#exports').innerHTML = !current ? '<p class="note">Save the project to export a composition.</p>' : lastExports.length ? lastExports.map(item => `<article class="job-card"><div class="job-heading"><strong>${escape(item.title)}</strong><span class="badge">${item.width}×${item.height}</span></div><small>Revision ${escape(item.revision)}${item.revision !== current?.revision || changedSinceSaved ? ' · Older than current edits' : ''} · ${escape(item.duration)}s · ${escape(item.fps)} fps · ${escape(new Date(item.createdAt).toLocaleString())}</small><p><a href="${escape(item.previewUrl)}" target="_blank" rel="noopener noreferrer">Open composition ↗</a></p><small>Folder for the HyperFrames CLI:</small><code class="path">${escape(item.directory)}</code></article>`).join('') : '<p class="note">No compositions exported for this project yet.</p>';
  }
  async function refreshExports() {
    if (!current || !capabilities) { lastExports = []; return renderExports(); }
    const id = current.id;
    try { const result = await api(`/projects/${encodeURIComponent(id)}/exports`); if (current?.id === id) { lastExports = result.exports; renderExports(); } } catch { /* keep the last known list */ }
  }
  async function exportComposition() {
    if (exporting || busy || editor.isRecording()) return;
    exporting = true; refreshStatus();
    try {
      if (changedSinceSaved || !current) { exporting = false; const saved = await saveProject(); exporting = true; if (!saved) return; }
      const id = current.id;
      await api(`/projects/${encodeURIComponent(id)}/exports`, {method:'POST', body:{revision:current.revision}});
      notice('Composition exported. Open it below, or render it with the HyperFrames CLI.');
      if (current?.id === id) await refreshExports();
    } catch (error) { notice(error.message); }
    finally { exporting = false; refreshStatus(); }
  }
  function generationDialog(job = null) {
    if (!capabilities?.video?.configured) { $('#settings-modal').showModal(); return; }
    if (editor.isRecording()) return;
    if (job?.shotId) editor.selectShot(job.shotId);
    const shot = editor.getProject().shots[editor.getSelected()];
    $('#generation-target').textContent = `“${shot.title}” · ${shot.duration}s · ${[capabilities.video.provider,capabilities.video.host].filter(Boolean).join(' · ') || 'Configured video provider'}`;
    $('#generation-prompt').value = job?.prompt || shot.notes || '';
    $('#include-references').checked = false;
    $('#generation-consent').checked = false;
    $('#generation-modal').showModal();
  }
  async function submitGeneration() {
    if (!$('#generation-consent').checked) return notice('Please authorize the provider request before submitting.');
    const prompt = $('#generation-prompt').value.trim();
    if (!prompt) return notice('Describe the video you want to generate.');
    const button = $('#submit-generation'); button.disabled = true;
    try {
      if (changedSinceSaved || !current) {
        const saved = await saveProject();
        if (!saved) return;
      }
      const project = editor.getProject();
      const shot = project.shots[editor.getSelected()];
      await api('/jobs', {method:'POST', body:{projectId:current.id,revision:current.revision,shotId:shot.id,prompt,allowExternal:true,includeReferences:$('#include-references').checked}});
      $('#generation-modal').close();
      notice('Generation submitted. Follow its actual status below.');
      await refreshJobs();
    } catch (error) { notice(error.message); }
    finally { button.disabled = false; }
  }
  async function directorRequest(text) {
    const mode = $('#director-mode').value;
    if (mode === 'offline') return false;
    if (providerPending) { notice('Wait for the current director request.'); return true; }
    if (!capabilities?.director?.configured) { notice('Configure AI Director in Connections first.'); return true; }
    if (!$('#director-consent').checked) { notice('Authorize sending your prompt and scene structure to the AI provider.'); return true; }
    const snapshot = structuredClone(editor.getProject());
    const baseSignature = signature(snapshot);
    const session = sessionNumber;
    providerPending = true;
    const send = $('#prompt button'); send.disabled = true; send.textContent = '…';
    try {
      const result = await api('/director', {method:'POST', body:{project:snapshot,selectedShotId:snapshot.shots[editor.getSelected()].id,prompt:text,mode,allowExternal:true}});
      const next = validateProject(result.project);
      if (session !== sessionNumber || signature(editor.getProject()) !== baseSignature) throw Error('Your project changed while the director was working. Request a new proposal from the current version.');
      preview = {project:next,baseSignature,session};
      $('#proposal-message').textContent = result.message || 'Review the proposed scene changes.';
      $('#proposal-summary').innerHTML = next.shots.map((shot, index) => {
        const previous = snapshot.shots.find(s => s.id === shot.id);
        return `<div class="proposal-shot"><strong>${index+1}. ${escape(shot.title)}</strong><small>${shot.duration}s · camera ${shot.camera.angle}° · ${escape(shot.motion)} · ${escape(shot.action)}</small><span class="badge">${!previous ? 'New shot' : signature(shot) !== signature(previous) ? 'Changed' : 'Unchanged'}</span></div>`;
      }).join('');
      $('#director-modal').showModal();
    } catch (error) { notice(error.message); }
    finally { providerPending = false; send.disabled = false; send.textContent = '↗'; checkConnections(); }
    return true;
  }
  document.querySelectorAll('[data-close]').forEach(button => button.onclick = () => $(`#${button.dataset.close}`).close());
  $('#projects').onclick = library;
  $('#connections').onclick = async () => { $('#settings-modal').showModal(); await checkConnections(); };
  $('#refresh-connections').onclick = checkConnections;
  $('#save-server').onclick = () => saveProject();
  $('#save-copy').onclick = async () => { if (await saveProject(true)) { await listProjects(); } };
  $('#refresh-projects').onclick = listProjects;
  $('#active-projects').onclick = () => { showingTrash = false; $('#active-projects').classList.add('active'); $('#archived-projects').classList.remove('active'); listProjects(); };
  $('#archived-projects').onclick = () => { showingTrash = true; $('#active-projects').classList.remove('active'); $('#archived-projects').classList.add('active'); listProjects(); };
  $('#new-project').onclick = newDraft;
  $('#project-list').onclick = async event => {
    const restore = event.target.closest('[data-restore]');
    if (restore) { try { await api(`/projects/${encodeURIComponent(restore.dataset.restore)}/restore`, {method:'POST',body:{}}); await listProjects(); notice('Project restored.'); } catch(error) { notice(error.message); } return; }
    const load = event.target.closest('[data-load]');
    if (load) return openProject(load.dataset.load);
    const trash = event.target.closest('[data-trash]');
    if (trash && await confirmAction('Move project to trash?', 'This removes the project from your library. The server retains a local trash copy.')) {
      try {
        await api(`/projects/${encodeURIComponent(trash.dataset.trash)}`, {method:'DELETE'});
        if (current?.id === trash.dataset.trash) { current = null; savedSignature = ''; recordLocalContext(); refreshStatus(); }
        await listProjects();
      } catch (error) { notice(error.message); }
    }
  };
  $('#director-mode').onchange = () => { $('#director-consent-row').classList.toggle('hidden', $('#director-mode').value === 'offline'); $('#director-consent').checked = false; };
  $('#apply-proposal').onclick = () => {
    if (!preview || preview.session !== sessionNumber || signature(editor.getProject()) !== preview.baseSignature) return notice('This proposal is stale. Ask the director again before applying.');
    editor.replaceProject(preview.project); preview = null; $('#director-modal').close(); refreshStatus(); notice('Director proposal applied. Save the project to keep this revision.');
  };
  $('#generate-shot').onclick = () => generationDialog();
  $('#export-composition').onclick = exportComposition;
  $('#submit-generation').onclick = submitGeneration;
  $('#jobs').onclick = async event => {
    const cancel = event.target.closest('[data-cancel-job]');
    if (cancel) {
      try { await api(`/jobs/${encodeURIComponent(cancel.dataset.cancelJob)}/cancel`, {method:'POST',body:{}}); await refreshJobs(); notice('Tracking cancelled. The provider may still complete and charge for its request.'); } catch (error) { notice(error.message); }
    }
    const retry = event.target.closest('[data-retry-job]');
    if (retry) generationDialog(lastJobs.find(j => j.id === retry.dataset.retryJob));
  };
  $('#choose-place').onclick = () => $('#places-modal').showModal();
  $('#place-search').onsubmit = async event => {
    event.preventDefault();
    const query = $('#place-query').value.trim();
    if (!query) return;
    $('#place-results').textContent = 'Searching Google Places…';
    try {
      const result = await api(`/places?q=${encodeURIComponent(query)}&allowExternal=true`);
      $('#place-results').replaceChildren();
      for (const place of result.places) {
        const button = document.createElement('button'); button.className = 'place-result';
        const name = place.name || place.displayName?.text || place.id;
        button.textContent = `${name} — ${place.address || place.formattedAddress || ''}`;
        button.onclick = () => { editor.updateProject(project => { project.location = {id:place.id,name,address:place.address || place.formattedAddress || '',googleMapsUri:place.googleMapsUri || ''}; }); $('#places-modal').close(); refreshStatus(); };
        $('#place-results').append(button);
      }
      if (!result.places.length) $('#place-results').textContent = 'No matching places found.';
    } catch (error) { $('#place-results').textContent = error.message; }
  };
  addEventListener('beforeunload', event => { if (changedSinceSaved && current) { event.preventDefault(); event.returnValue = ''; } });
  // The browser remembers which saved project a draft belongs to. If that project is gone
  // (deleted elsewhere, or a different data folder), keep the edits as an unsaved draft.
  async function reconcile() {
    if (!current || !capabilities) return;
    const id = current.id;
    try {
      const record = await api(`/projects/${encodeURIComponent(id)}`);
      if (current?.id === id && record.revision !== current.revision) { savedSignature = ''; notice('This project has a newer saved revision. Open it from Projects, or use Save as new project to keep this draft.'); }
    } catch (error) {
      if (error.status === 404 && current?.id === id) { current = null; savedSignature = ''; recordLocalContext(); notice('The saved project for this draft was not found. Your edits are kept as a browser draft.'); }
    }
    refreshStatus();
  }
  checkConnections().then(reconcile).then(refreshJobs).then(refreshExports);
  setInterval(refreshJobs, 4000);
  return {
    changed() { refreshStatus(); if (lastJobs.length) renderJobs(); renderExports(); },
    imported() { sessionNumber++; current = null; savedSignature = ''; preview = null; recordLocalContext(); refreshStatus(); lastJobs = []; renderJobs(); lastExports = []; renderExports(); },
    directorRequest,
    confirmReplace: leaveDraft,
  };
}
