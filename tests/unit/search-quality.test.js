// Качество поиска на реальной базе: запускает tools/search-test.mjs (свои наборы запросов, код 1 при провале).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('tools/search-test.mjs', () => {
  it('все проверки поиска на своих местах (код возврата 0)', () => {
    const r = spawnSync(process.execPath, ['tools/search-test.mjs'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    if (r.status !== 0) console.error(r.stdout + '\n' + r.stderr);
    expect(r.error).toBeUndefined();
    expect(r.status).toBe(0);
  }, 130_000);
});
