// Выпуск новой версии:  npm run release -- 1.1.0 "что нового"  [--publish]
//  1) версия → tauri.conf.json, Cargo.toml, package.json;
//  2) подписанная сборка (tools/build.mjs);
//  3) latest.json рядом с установщиком — его читает автообновление у пользователей;
//  4) --publish: релиз на GitHub через gh (репозиторий берётся из endpoints в tauri.conf.json).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, KEY } from './build.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.join(root, p);
const args = process.argv.slice(2);
const publish = args.includes('--publish');
const [version, notes = ''] = args.filter((a) => !a.startsWith('--'));
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Укажи версию: npm run release -- 1.1.0 "что нового" [--publish]');
  process.exit(1);
}
if (!fs.existsSync(KEY)) { console.error(`Нет ключа подписи: ${KEY}`); process.exit(1); }

// 1) версия
const confPath = rel('src-tauri/tauri.conf.json');
const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
conf.version = version;
fs.writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
const pkgPath = rel('package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = version;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
const cargoPath = rel('src-tauri/Cargo.toml');
fs.writeFileSync(cargoPath, fs.readFileSync(cargoPath, 'utf8').replace(/^version = "[^"]+"/m, `version = "${version}"`));

// 2) сборка
build();

// 3) latest.json
const dir = rel('src-tauri/target/release/bundle/nsis');
const exe = `${conf.productName}_${version}_x64-setup.exe`;
const sig = fs.readFileSync(path.join(dir, exe + '.sig'), 'utf8').trim();
// GitHub заменяет пробелы в именах файлов релиза точками — сразу называем так же, иначе ссылка в latest.json не совпадёт
const asset = exe.replace(/\s+/g, '.');
if (asset !== exe) fs.copyFileSync(path.join(dir, exe), path.join(dir, asset));
const m = /github\.com\/([^/]+\/[^/]+)\/releases/.exec(conf.plugins.updater.endpoints[0]);
if (!m) { console.error('В endpoints нет ссылки на релизы GitHub'); process.exit(1); }
const repo = m[1];
const latest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: { 'windows-x86_64': { signature: sig, url: `https://github.com/${repo}/releases/download/v${version}/${asset}` } },
};
fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(latest, null, 2));
console.log(`\nГотово: ${path.join(dir, asset)}\n        ${path.join(dir, 'latest.json')}`);

// 4) публикация
if (publish) {
  const r = spawnSync('gh', ['release', 'create', `v${version}`, path.join(dir, asset), path.join(dir, 'latest.json'),
    '--repo', repo, '--title', `${conf.productName} ${version}`, '--notes', notes || `${conf.productName} ${version}`], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  console.log(`Опубликовано: https://github.com/${repo}/releases/tag/v${version}`);
} else {
  console.log(`Не опубликовано. Чтобы выложить: добавь --publish (нужен gh и репозиторий ${repo}).`);
}
