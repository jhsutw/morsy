import { resolve, join } from 'node:path';
import { homedir } from 'node:os';

export function readConfig(env = process.env) {
  return {
    port: Number(env.MORSY_PORT || 4317),
    dataDir: resolve(env.MORSY_DATA_DIR || join(homedir(), 'Library', 'Application Support', 'Morsy')),
    exportsEnabled: env.MORSY_DISABLE_EXPORTS !== 'true',
    frontendOrigins: (env.MORSY_FRONTEND_ORIGINS || 'http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5173,http://localhost:5173').split(',').map(s => s.trim()),
    director: { baseUrl: env.DIRECTOR_BASE_URL || '', apiKey: env.DIRECTOR_API_KEY || '', model: env.DIRECTOR_MODEL || '' },
    video: { baseUrl: env.VIDEO_BASE_URL || '', apiKey: env.VIDEO_API_KEY || '', provider: env.VIDEO_PROVIDER_NAME || 'Custom video gateway', outputHosts: (env.VIDEO_OUTPUT_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean) },
    placesKey: env.GOOGLE_PLACES_API_KEY || '',
    allowLocalProviders: env.MORSY_ALLOW_LOCAL_PROVIDERS === 'true',
    pollMs: Number(env.VIDEO_POLL_INTERVAL_MS || 4000),
    jobTimeoutMs: Number(env.VIDEO_JOB_TIMEOUT_MS || 1800000),
  };
}

// What we actually know about each provider. "configured" only means settings exist;
// a provider is "verified" after a real request succeeded in this server session and
// "failing" after one failed. Nothing is probed in the background - probing can cost money.
export function createProviderHealth() {
  const state = {};
  return {
    report(name, ok, message = null) { state[name] = { ok, message: ok ? null : String(message || 'Request failed').slice(0, 300), checkedAt: new Date().toISOString() }; },
    status(name, configured) {
      if (!configured) return { status: 'not_configured', checkedAt: null, detail: null };
      const seen = state[name];
      if (!seen) return { status: 'untested', checkedAt: null, detail: 'Settings exist. No request has been made in this session.' };
      return { status: seen.ok ? 'verified' : 'failing', checkedAt: seen.checkedAt, detail: seen.ok ? 'The last real request succeeded.' : seen.message };
    },
  };
}

export function capabilities(config, health = createProviderHealth()) {
  const host = value => { try { return new URL(value).host; } catch { return ''; } };
  return {
    director: { ...health.status('director', !!(config.director.baseUrl && config.director.model)), configured: !!(config.director.baseUrl && config.director.model), provider: host(config.director.baseUrl) || 'Offline rules', host: host(config.director.baseUrl), model: config.director.model || null },
    video: { ...health.status('video', !!config.video.baseUrl), configured: !!config.video.baseUrl, provider: config.video.provider, host: host(config.video.baseUrl), contract: 'morsy-video-gateway-v1' },
    places: { ...health.status('places', !!config.placesKey), configured: !!config.placesKey, provider: 'Google Places' },
    storage: 'local',
    disclosure: 'Local previsualization works without credentials. Configured means credentials/settings exist, not that the provider has passed an end-to-end test.',
  };
}
