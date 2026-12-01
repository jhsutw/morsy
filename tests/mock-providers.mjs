// Local stand-ins for the two external contracts Morsy talks to, so the whole
// workflow can be exercised without credentials or charges:
//   POST /v1/chat/completions          OpenAI-compatible director
//   POST /video/jobs, GET /video/jobs/:id   morsy-video-gateway-v1
// Behaviour is steered by keywords in the prompt (see below). Nothing here proves
// that a commercial provider is compatible or produces good video.
//
// Run standalone:  node tests/mock-providers.mjs [port]
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export async function startMockProviders({ port = 0, stepsToFinish = 2 } = {}) {
  const received = { director: [], video: [], polls: 0, headers: [] };
  const jobs = new Map();
  const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  const read = async req => { const chunks = []; for await (const c of req) chunks.push(c); return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
        const body = await read(req); received.director.push(body); received.headers.push(req.headers);
        const user = JSON.parse(body.messages.at(-1).content);
        const prompt = String(user.request);
        let content;
        if (prompt.includes('NOTJSON')) content = 'Sure! I moved the camera for you.';
        else if (prompt.includes('OUTOFRANGE')) content = JSON.stringify({ message: 'x', shot: { duration: 999 } });
        else if (prompt.includes('REDIRECT')) { res.writeHead(302, { Location: 'http://127.0.0.1:1/elsewhere' }); return res.end(); }
        else if (user.mode === 'plan') content = '```json\n' + JSON.stringify({ message: 'A three-beat storyboard.', shots: [
          { title: 'Arrive', duration: 4, camera: { angle: 40, elevation: 20, distance: 9, fov: 40 }, motion: 'push', action: 'walk' },
          { title: 'Settle in', duration: 6, camera: { angle: -20, elevation: 25, distance: 6, fov: 45 }, motion: 'orbit', action: 'idle' },
          { title: 'Say hello', duration: 5, camera: { angle: 10, elevation: 18, distance: 5, fov: 50 }, motion: 'static', action: 'wave' } ] }) + '\n```';
        else content = JSON.stringify({ message: 'Warmer light and a closer camera.', shot: { warmth: 0.9, camera: { angle: 60, elevation: 22, distance: 5, fov: 45 }, id: 'attacker-chosen-id', references: ['should be ignored'] } });
        return json(res, 200, { choices: [{ message: { role: 'assistant', content } }] });
      }
      if (req.method === 'POST' && url.pathname === '/video/jobs') {
        const body = await read(req); received.video.push(body); received.headers.push(req.headers);
        if (String(body.prompt).includes('REJECT')) return json(res, 500, { error: 'provider exploded' });
        const id = `mock_${jobs.size + 1}`;
        jobs.set(id, { polls: 0, prompt: String(body.prompt) });
        return json(res, 200, { id: String(body.prompt).includes('BADID') ? '../../etc' : id, status: 'queued' });
      }
      const m = url.pathname.match(/^\/video\/jobs\/([^/]+)$/);
      if (req.method === 'GET' && m) {
        const job = jobs.get(m[1]); if (!job) return json(res, 404, { error: 'unknown job' });
        job.polls++; received.polls++;
        const base = `http://127.0.0.1:${server.address().port}`;
        if (job.prompt.includes('FAIL')) return json(res, 200, { id: m[1], status: 'failed' });
        if (job.prompt.includes('SLOW')) return json(res, 200, { id: m[1], status: 'running', progress: 10 });
        if (job.prompt.includes('WEIRD')) return json(res, 200, { id: m[1], status: 'exploded' });
        if (job.polls < stepsToFinish) return json(res, 200, { id: m[1], status: 'running', progress: Math.round(100 * job.polls / stepsToFinish) });
        return json(res, 200, { id: m[1], status: 'succeeded', outputUrl: job.prompt.includes('BADHOST') ? 'https://unlisted.example.com/out.mp4' : `${base}/video/out/${m[1]}.mp4` });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/video/out/')) { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('mock video output - not a real video\n'); }
      json(res, 404, { error: 'not found' });
    } catch (error) { json(res, 400, { error: error.message }); }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, directorUrl: `${base}/v1`, videoUrl: `${base}/video`, received, close: () => new Promise(done => { server.closeAllConnections(); server.close(done); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mock = await startMockProviders({ port: Number(process.argv[2]) || 4399, stepsToFinish: 4 });
  console.log(`Mock providers at ${mock.base}\n\nAdd to .env, then restart Morsy:\n  MORSY_ALLOW_LOCAL_PROVIDERS=true\n  DIRECTOR_BASE_URL=${mock.directorUrl}\n  DIRECTOR_MODEL=mock-director\n  VIDEO_BASE_URL=${mock.videoUrl}\n  VIDEO_PROVIDER_NAME=Mock video gateway\n\nPrompt keywords: NOTJSON, OUTOFRANGE (director); FAIL, SLOW, BADHOST, REJECT (video).`);
}
