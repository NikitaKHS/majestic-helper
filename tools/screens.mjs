// Скриншоты для README: npm run preview (порт 5179) → node tools/screens.mjs
// Открывает интерфейс в Chrome без окна, кладёт чистые демо-данные (FIB, Orlando) и снимает сцены в docs/screenshots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(out, { recursive: true });
const URL_ = 'http://localhost:5179/';
const PORT = 9333;
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
  .find((p) => fs.existsSync(p));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mh-shots-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEED = {
  settings: { server: 'orlando', faction: 'fib', opacity: 0.96, ghostOpacity: 0.72, font: 14, hkToggle: 'Alt+Q', hkGhost: 'Alt+W', hkDetain: 'Ctrl+1', hkArrest: 'Ctrl+2',
    procPractice: true, procDetain: '', procArrest: '', ref: 'num-doc', auto: false, pinned: true, lastCheck: Date.now(), autoApp: true, memoView: 'auto' },
  welcomed: true,
  recent: ['pk:17:1', 'uk:12.8:1', 'uk:10.5:1', 'uk:7.1:1'],
  favs: ['uk:12.8:1', 'pk:17:1'],
  case: [{ key: 'uk:12.8:1', part: null }, { key: 'uk:10.5:1', part: null }, { key: 'dk:8:1', part: null }],
};

// сцены: имя, размер окна, действия после загрузки (код в странице)
const SCENES = [
  { name: 'home', w: 1180, h: 760 },
  { name: 'search', w: 1180, h: 760, js: `q.value='угон'; q.dispatchEvent(new Event('input',{bubbles:true}));`, wait: 500,
    js2: `document.querySelector('#list [data-key]')?.click()` },
  { name: 'memo', w: 1180, h: 760, js: `document.querySelector('[data-memo="arrest"]').click()` },
  { name: 'checklist', w: 1180, h: 760, js: `document.querySelector('[data-act="proc-detain"]').click()`, wait: 500,
    js2: `(async()=>{for(const i of [0,1,2,3]){document.querySelector('#proc [data-pr="step:'+i+'"]')?.click(); await new Promise(r=>setTimeout(r,120));} document.querySelector('#toast')?.classList.remove('show');})()`, wait2: 3200 },
  { name: 'case', w: 1180, h: 760, js: `document.querySelector('[data-tab="case"]').click()` },
  { name: 'quiz', w: 1180, h: 760, js: `document.querySelector('[data-act="quiz"]').click()` },
  { name: 'settings', w: 1180, h: 800, js: `document.querySelector('#btnSettings').click()` },
  { name: 'narrow', w: 430, h: 780 },
];

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars',
  '--no-first-run', '--no-default-browser-check', '--lang=ru', 'about:blank'], { stdio: 'ignore' });

let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* ещё стартует */ }
}
if (!target) throw new Error('Chrome не запустился');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq; wait.set(id, (m) => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const run = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

await cdp('Page.enable');
await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
for (const s of SCENES) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1.5, mobile: false });
  await cdp('Page.navigate', { url: URL_ });
  await sleep(300);
  await run(`localStorage.clear(); ${Object.entries(SEED).map(([k, v]) => `localStorage.setItem('ogh.${k}', ${JSON.stringify(JSON.stringify(v))});`).join('')} true`);
  await cdp('Page.navigate', { url: URL_ });
  for (let i = 0; i < 60; i++) { await sleep(150); if (await run(`!!document.querySelector('#list [data-key], #list .memo-chip')`)) break; }
  await sleep(500);
  if (s.js) { await run(`(()=>{const q=document.querySelector('#q'); ${s.js}})()`); await sleep(s.wait || 700); }
  if (s.js2) { await run(`(()=>{${s.js2}})()`); await sleep(s.wait2 || 700); }
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, s.name + '.png'), Buffer.from(data, 'base64'));
  console.log('✓', s.name);
}
ws.close(); chrome.kill();
await sleep(500);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome ещё держит файлы */ }
