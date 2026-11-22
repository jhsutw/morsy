import https from 'node:https';
import http from 'node:http';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AppError } from './store.js';

export function privateAddress(ip) {
  if (ip.includes(':')) {
    const s = ip.toLowerCase();
    // Only global-unicast IPv6 is accepted; mapped IPv4 is checked separately.
    if (s.startsWith('::ffff:')) return privateAddress(s.slice(7));
    return !/^[23][0-9a-f]{3}:/.test(s);
  }
  const n = ip.split('.').map(Number);
  return n.length !== 4 || n.some(x => !Number.isInteger(x) || x < 0 || x > 255) || n[0] === 0 || n[0] === 10 || n[0] === 127 || n[0] >= 224 || (n[0] === 169 && n[1] === 254) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31) || (n[0] === 192 && (n[1] === 168 || n[1] === 0)) || (n[0] === 100 && n[1] >= 64 && n[1] <= 127) || (n[0] === 198 && (n[1] === 18 || n[1] === 19));
}

export async function safeTarget(value, { allowLocal = false, allowedHosts } = {}) {
  let url;
  try { url = new URL(value); } catch { throw new AppError(502, 'invalid_provider_url', 'Provider URL is invalid.'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(allowLocal && loopback && url.protocol === 'http:'))) throw new AppError(502, 'unsafe_provider_url', 'Provider URLs must use HTTPS without embedded credentials.');
  if (allowedHosts && !allowedHosts.includes(url.hostname.toLowerCase())) throw new AppError(502, 'output_host_blocked', 'Provider output host is not listed in VIDEO_OUTPUT_HOSTS.');
  const records = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await lookup(hostname, { all: true });
  if (!records.length || records.some(r => privateAddress(r.address)) && !(allowLocal && loopback)) throw new AppError(502, 'private_provider_url', 'Private-network provider URLs are blocked.');
  return { url, address: records[0].address, family: records[0].family };
}

// Resolve and pin the address for each request; never follow provider redirects.
export async function requestJson(url, { method = 'GET', body, headers = {}, allowLocal = false, signal, timeout = 60000, maxBytes = 2 * 1024 * 1024 } = {}) {
  const target = await safeTarget(url, { allowLocal });
  if (signal?.aborted) throw new AppError(499, 'cancelled', 'Request cancelled.');
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const transport = target.url.protocol === 'https:' ? https : http;
    const req = transport.request(target.url, {
      method, signal,
      headers: { Accept: 'application/json', ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}), ...headers },
      lookup: (_host, options, callback) => options?.all ? callback(null, [{ address: target.address, family: target.family }]) : callback(null, target.address, target.family),
    }, res => {
      const buffers = []; let size = 0;
      res.on('data', chunk => { size += chunk.length; if (size > maxBytes) { req.destroy(new Error('Provider response too large')); } else buffers.push(chunk); });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) { reject(new AppError(502, 'provider_http_error', `Provider returned HTTP ${res.statusCode}. Check server configuration and provider account.`)); return; }
        try { resolve(JSON.parse(Buffer.concat(buffers).toString('utf8'))); } catch { reject(new AppError(502, 'provider_invalid_json', 'Provider returned invalid JSON.')); }
      });
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('Provider timed out')));
    req.on('error', error => reject(error instanceof AppError ? error : new AppError(502, 'provider_unavailable', signal?.aborted ? 'Request cancelled.' : 'Provider connection failed or timed out. Check its endpoint and availability.')));
    if (payload) req.write(payload); req.end();
  });
}
