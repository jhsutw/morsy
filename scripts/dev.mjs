import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');
const args = process.argv.slice(2);
const frontendPort = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : Number(process.env.MORSY_FRONTEND_PORT || 5174);
if (!Number.isInteger(frontendPort) || frontendPort < 1024 || frontendPort > 65535) throw Error('Invalid frontend port');
process.env.MORSY_FRONTEND_ORIGINS = process.env.MORSY_FRONTEND_ORIGINS || `http://127.0.0.1:${frontendPort},http://localhost:${frontendPort}`;
const children = []; let stopping = false;
function stop(code = 0) { if (stopping) return; stopping = true; for (const child of children) child.kill('SIGTERM'); setTimeout(() => process.exit(code), 500).unref(); }
function start(file, extra = []) {
  const child = spawn(process.execPath, [file, ...extra], { stdio: 'inherit', env: process.env }); children.push(child);
  child.on('error', () => stop(1)); child.on('exit', code => { if (!stopping) stop(code || 0); }); return child;
}
start(resolve('server/index.js'));
start(resolve('node_modules/vite/bin/vite.js'), ['--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort']);
process.on('SIGINT', () => stop()); process.on('SIGTERM', () => stop());
