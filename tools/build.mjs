// Сборка с подписью обновлений.
// Закрытый ключ лежит ВНЕ проекта: %USERPROFILE%\.tauri\helper-updater.key (в репозиторий не попадает).
// Нет ключа — собираем как раньше, просто без файлов автообновления.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const KEY = process.env.HELPER_UPDATER_KEY || path.join(os.homedir(), '.tauri', 'helper-updater.key');

export function build() {
  const env = { ...process.env };
  let cmd = 'npx tauri build';
  if (fs.existsSync(KEY)) {
    env.TAURI_SIGNING_PRIVATE_KEY = fs.readFileSync(KEY, 'utf8').trim();
    env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ??= '';
  } else {
    console.warn(`[build] ключа подписи нет (${KEY}) — собираю без автообновления`);
    const over = path.join(os.tmpdir(), 'helper-no-updater.json');
    fs.writeFileSync(over, JSON.stringify({ bundle: { createUpdaterArtifacts: false } }));
    cmd += ` --config "${over}"`;
  }
  // одной строкой: npx на Windows — .cmd, его запускают только через оболочку
  const r = spawnSync(cmd, { stdio: 'inherit', env, shell: true });
  if (r.status !== 0) process.exit(r.status || 1);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) build();
