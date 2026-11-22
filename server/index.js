import { existsSync } from 'node:fs';
import { createApp } from './app.js';
// Node's native dotenv parser; secrets stay in the backend process.
if (existsSync('.env')) process.loadEnvFile('.env');
const app = await createApp();
try {
  const address = await app.listen();
  console.log(`Morsy API ready at http://127.0.0.1:${address.port}`);
} catch (e) {
  await app.close(); console.error(`Morsy could not start: ${e.code === 'EADDRINUSE' ? 'port already in use' : e.message}`); process.exitCode = 1;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await app.close(); process.exit(0); });
