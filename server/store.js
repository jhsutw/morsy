import { mkdir, readFile, writeFile, rename, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export class AppError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const fail = (status, code, message) => { throw new AppError(status, code, message); };

// Node fs promises + atomic same-directory rename: https://nodejs.org/api/fs.html
export async function openStore(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const lockPath = join(dir, 'server.lock');
  async function lock() {
    try {
      const handle = await open(lockPath, 'wx', 0o600);
      await handle.writeFile(String(process.pid)); await handle.close();
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let pid;
      try { pid = Number(await readFile(lockPath, 'utf8')); } catch { fail(503, 'storage_locked', 'Storage is locked by another process.'); }
      if (!Number.isInteger(pid) || pid <= 0) fail(503, 'storage_locked', 'Storage lock is invalid. Check server.lock before restarting.');
      try { process.kill(pid, 0); fail(503, 'storage_locked', 'Another Morsy server is using this storage directory.'); }
      catch (e) { if (e.code !== 'ESRCH') throw e; }
      await unlink(lockPath); return lock();
    }
  }
  await lock();
  const path = join(dir, 'database.json');
  let db;
  try {
    db = JSON.parse(await readFile(path, 'utf8'));
    if (db.version !== 1 || !Array.isArray(db.projects) || !Array.isArray(db.jobs)) throw Error('Unsupported storage format');
  } catch (e) {
    if (e.code === 'ENOENT') db = { version: 1, projects: [], jobs: [] };
    else { await unlink(lockPath); throw new Error('Cannot read Morsy storage; existing data was not changed.', { cause: e }); }
  }
  let chain = Promise.resolve();
  const update = fn => {
    const task = chain.then(async () => {
      const next = structuredClone(db), result = await fn(next);
      const temporary = join(dir, `.database-${randomUUID()}.tmp`);
      await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
      await rename(temporary, path); db = next; return structuredClone(result);
    });
    chain = task.catch(() => {}); return task;
  };
  await update(next => {
    for (const job of next.jobs) if (job.status === 'queued' || job.status === 'running') {
      job.status = 'failed'; job.error = 'Server restarted before completion. Check the provider before retrying to avoid duplicate charges.'; job.updatedAt = new Date().toISOString();
    }
  });
  return {
    read: () => structuredClone(db), update,
    async close() { await chain; await unlink(lockPath).catch(() => {}); },
  };
}
