// ==UserScript==
// @name         Helper — парсер законодательной базы Majestic RP
// @namespace    helper.majestic.parser
// @version      1.0.0
// @description  Кнопка «Скачать базу для Helper» в разделе «Законодательная база» форума Majestic RP. Работает в твоём браузере под твоим входом на форум.
// @match        https://forum.majestic-rp.ru/forums/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

/*
 * Как пользоваться
 *  1. Установи Tampermonkey и добавь этот скрипт (или вставь весь файл в консоль браузера, F12 → Console).
 *  2. Войди на форум и открой раздел «Законодательная база» своего сервера
 *     (Orlando: https://forum.majestic-rp.ru/forums/zakonodatel-naya-baza.1405/).
 *  3. Нажми кнопку «⬇ База для Helper» справа внизу — скрипт по очереди откроет все темы-законы,
 *     разберёт статьи и скачает файл <server>.json.
 *  4. В Helper: Настройки → «Импорт с форума» → выбери этот файл.
 *
 * Формат результата совместим с Protocol-Data: { docId: { id, short, title, sub, icon, color, glow,
 *   parts: [ { title, chapters: [ { title, articles: [ { num, title, parts: [ { n, t } ] } ] } ] } ] } }
 */
(function () {
  'use strict';

  // ---------------- HTML → текст с сохранением строк ----------------
  const BLOCK = /^(DIV|P|LI|UL|OL|TR|TABLE|TBODY|BLOCKQUOTE|H[1-6]|SECTION|ARTICLE|HR)$/;
  function htmlToText(root) {
    let out = '';
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { out += c.nodeValue.replace(/\s*\n\s*/g, ' '); continue; }
        if (c.nodeType !== 1) continue;
        const tag = c.tagName;
        if (tag === 'BR') { out += '\n'; continue; }
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') continue;
        if (c.classList.contains('bbCodeSpoiler')) {
          // спойлер «Оглавление» дублирует список статей — пропускаем целиком
          const btn = c.querySelector('.bbCodeSpoiler-button');
          if (btn && /оглавлен|содержани/i.test(btn.textContent)) continue;
        }
        if (c.classList.contains('bbCodeSpoiler-button')) { // заголовок спойлера → отдельная строка
          out += '\n' + c.textContent.replace(/^\s*Спойлер\s*:?\s*/i, '').trim() + '\n';
          continue;
        }
        if (tag === 'TD' || tag === 'TH') { walk(c); out += ' | '; continue; }
        const block = BLOCK.test(tag);
        if (block) out += '\n';
        walk(c);
        if (block) out += '\n';
      }
    };
    walk(root);
    return out.replace(/[​‌‍﻿]/g, '').replace(/ /g, ' ').replace(/\r/g, '');
  }

  // ---------------- метаданные документов ----------------
  const KNOWN = [
    [/^уголовн\S* кодекс/i, 'uk', 'УК', '⛓️', '#f87171'],
    [/^административн\S* кодекс/i, 'ak', 'АК', '📄', '#f87171'],
    [/^дорожн\S* кодекс/i, 'dk', 'ДК', '🚦', '#4ade80'],
    [/^процессуальн\S* кодекс/i, 'pk', 'ПК', '📑', '#a78bfa'],
    [/^гражданск\S* кодекс/i, 'gk', 'ГК', '📜', '#fbbf24'],
    [/^трудов\S* кодекс/i, 'tk', 'ТК', '📄', '#f87171'],
    [/^этическ\S* кодекс/i, 'ek', 'ЭК', '🎩', '#22d3ee'],
    [/^конституция/i, 'konst', 'КШSA', '📄', '#f472b6'],
  ];
  const PALETTE = ['#22d3ee', '#34d399', '#e879f9', '#f472b6', '#a78bfa', '#fbbf24', '#60a5fa', '#fb923c'];
  const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
  const SKIP = new Set(['о', 'об', 'в', 'во', 'и', 'на', 'по', 'к', 'штата', 'штате', 'san', 'andreas', 'san-andreas', 'сан-андреас', 'территории', 'деятельности']);

  function hexToGlow(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},0.15)`;
  }
  function docMeta(title, used) {
    const clean = title.replace(/[«»“”"]/g, '"').trim();
    for (const [re, id, short, icon, color] of KNOWN) {
      if (re.test(clean)) return { id, short, icon, color };
    }
    const quoted = (/"([^"]+)"/.exec(clean) || [null, clean])[1];
    const words = quoted.toLowerCase().split(/[^а-яёa-z]+/).filter((w) => w && !SKIP.has(w));
    let id = words.slice(0, 3).map((w) => [...w.slice(0, 6)].map((c) => TR[c] ?? c).join('')).join('_') || 'doc';
    while (used.has(id)) id += '_';
    const head = /^конституционн/i.test(clean) ? 'КЗ' : /^приложение/i.test(clean) ? 'П' : /^закон/i.test(clean) ? 'З' : '';
    const short = (head + words.slice(0, 4 - head.length).map((w) => w[0]).join('')).toUpperCase();
    const color = PALETTE[used.size % PALETTE.length];
    return { id, short, icon: '📄', color };
  }

  // ---------------- разбор текста закона ----------------
  const FLAG_WORDS = [[/федеральн/i, 'F'], [/региональн/i, 'R']];
  function normTitle(raw) {
    let s = raw.trim();
    // «[Федеральная/Региональная]» → «(F/R)», как в существующей базе
    s = s.replace(/\[([^\]]+)\]/, (m, inner) => {
      const flags = FLAG_WORDS.filter(([re]) => re.test(inner)).map(([, f]) => f);
      return flags.length ? `(${flags.join('/')})` : m;
    });
    const stars = (/^(?:от\s*)?★+(?:\s*до\s*★+)?/.exec(s) || [''])[0];
    if (stars) s = stars + ' ' + s.slice(stars.length).trim();
    return s.replace(/\s+/g, ' ').replace(/^[.:\-—\s]+/, '').trim();
  }

  const RE_SKIP = /^(изменено|обновлено|обновление|последнее изменение|последняя редакция|редакция от|с уважением)/i;
  // «Раздел I. …» (римские цифры) — раздел кодекса; «Раздел 1. …» (арабские) — пункт внутри статьи
  const RE_PART = /^(общая часть|особенная часть|заключительн\S* (?:часть|положения)|переходн\S* положения|раздел\s+[ivxlcdm]+\b.*)$/i;
  const RE_SECTION_ITEM = /^(раздел\s+\d+(?:\.\d+)*)\.?\s*(.*)$/i;
  const RE_CHAPTER = /^глава\s+[ivxlcdm\d]+\b/i;
  const RE_SUBCHAPTER = /^подглава\s+[ivxlcdm\d]+\b/i;
  const RE_BIGPART = /^часть\s+[ivxlcdm\d]+\.\s+\S/i; // «Часть 1. Прелиминарные положения.», если за ней идёт глава
  const RE_TOC = /^(оглавление|содержание|развернуть оглавление|свернуть оглавление)$/i;
  // «Статья 12.8», «Статья 5.9*», «Статья 3:» — звёздочка после номера сохраняется в заголовке
  const RE_ARTICLE = /^статья\s*(\d+(?:\.\d+)*)\s*(\*+)?\s*[.:]?(?:\s+|$)(.*)$/i;
  const RE_CH = /^ч(?:асть)?\.?\s*(\d+(?:\.\d+)*)\.?(?:\s+|$)(.*)$/i;
  const RE_LABEL = /^(наказание|наказания|примечание|примечания|исключение|исключения|пояснение|пояснения|санкция|санкции)\s*[:.\-—]?\s*(.*)$/i;
  const RE_SUBITEM = /^([а-яa-z]\)|\d+\)|[-•–—]\s)/i;
  const RE_RULE = /^(\d+(?:\.\d+)+)\.?\s+(.+)$/;
  const RE_RULE_HEAD = /^(\d+)\.\s+(.{3,120})$/;

  function parseLawText(text, docTitle) {
    const lines = text.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
    const isCode = lines.some((l) => RE_ARTICLE.test(l));
    const parts = [];
    let part = null, chapter = null, art = null, cur = null, chapterBase = '';
    const ensurePart = () => { if (!part) { part = { title: isCode ? 'КОДЕКС' : 'ПРАВИЛА', chapters: [] }; parts.push(part); } };
    const ensureChapter = () => { ensurePart(); if (!chapter) { chapter = { title: '', articles: [] }; part.chapters.push(chapter); } };
    const lab = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (RE_SKIP.test(line) || RE_TOC.test(line)) continue;
      if (/^преамбула\.?$/i.test(line)) { art = null; cur = null; continue; } // преамбулу не приклеиваем к статье
      if (!art && i < 3 && line.replace(/[«»"“”]/g, '').toLowerCase() === docTitle.replace(/[«»"“”]/g, '').toLowerCase()) continue;
      let m;
      if (RE_PART.test(line) && line.length < 160) {
        part = { title: line, chapters: [] }; parts.push(part); chapter = null; art = null; cur = null; continue;
      }
      if (RE_BIGPART.test(line) && line.length < 160 && RE_CHAPTER.test(lines[i + 1] || '')) {
        part = { title: line, chapters: [] }; parts.push(part); chapter = null; art = null; cur = null; continue;
      }
      if (RE_CHAPTER.test(line) && line.length < 200) {
        ensurePart(); chapter = { title: line, articles: [] }; chapterBase = line; part.chapters.push(chapter); art = null; cur = null; continue;
      }
      if (RE_SUBCHAPTER.test(line) && line.length < 200) {
        ensurePart(); chapter = { title: (chapterBase ? chapterBase + ' · ' : '') + line, articles: [] }; part.chapters.push(chapter); art = null; cur = null; continue;
      }
      if (isCode && (m = RE_ARTICLE.exec(line))) {
        ensureChapter();
        art = { num: m[1], title: (m[2] ? '* ' : '') + normTitle(m[3]), parts: [] };
        chapter.articles.push(art); cur = null; continue;
      }
      if (!isCode) {
        if ((m = RE_RULE.exec(line))) {
          ensureChapter();
          art = { num: m[1], title: m[2].trim(), parts: [] };
          chapter.articles.push(art); cur = null; continue;
        }
        if ((m = RE_RULE_HEAD.exec(line)) && !RE_SUBITEM.test(line)) {
          ensurePart(); chapter = { title: line, articles: [] }; part.chapters.push(chapter); art = null; cur = null; continue;
        }
      }
      if (!art) continue; // преамбула до первой статьи
      if ((m = RE_CH.exec(line))) { cur = { n: 'ч. ' + m[1], t: m[2].trim() }; art.parts.push(cur); continue; }
      if ((m = RE_SECTION_ITEM.exec(line))) { cur = { n: m[1].replace(/\s+/, ' ').replace(/^р/, 'Р'), t: m[2].trim() }; art.parts.push(cur); continue; }
      if ((m = RE_LABEL.exec(line))) { cur = { n: lab(m[1]), t: m[2].trim() }; art.parts.push(cur); continue; }
      if (cur && (RE_SUBITEM.test(line) || cur.t === '')) { cur.t += (cur.t ? '\n' : '') + line; continue; }
      // статья без заголовка в строке «Статья N» — первая строка становится заголовком (если короткая)
      if (!art.title && !art.parts.length && line.length < 140 && !/[.;:]$/.test(line) && isCode) { art.title = normTitle(line); continue; }
      cur = { n: '', t: line }; art.parts.push(cur);
    }
    // дубли номеров (оглавление без спойлера и т. п.): оставляем вариант с текстом
    const best = new Map();
    for (const p of parts) for (const c of p.chapters) for (const a of c.articles) {
      const prev = best.get(a.num);
      if (!prev || (!prev.parts.length && a.parts.length)) best.set(a.num, a);
    }
    for (const p of parts) for (const c of p.chapters) c.articles = c.articles.filter((a) => a.parts.length || best.get(a.num) === a);
    // чистим пустые главы/разделы
    for (const p of parts) p.chapters = p.chapters.filter((c) => c.articles.length);
    return parts.filter((p) => p.chapters.length);
  }

  // ---------------- загрузка форума (в браузере пользователя) ----------------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function getDoc(url) {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error(`HTTP ${r.status} — ${url}`);
    const html = await r.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc.querySelector('.p-body') || /Вход \|/.test(doc.title)) throw new Error('нет доступа — войди на форум');
    return doc;
  }
  function lastPage(doc) {
    const nums = [...doc.querySelectorAll('.pageNav-main a')].map((a) => parseInt(a.textContent, 10)).filter(Boolean);
    return nums.length ? Math.max(...nums) : 1;
  }
  const pageUrl = (base, n) => (n <= 1 ? base : base.replace(/\/?$/, '/') + 'page-' + n);

  async function listThreads(sectionUrl, onProgress) {
    const first = await getDoc(sectionUrl);
    const pages = lastPage(first);
    const docs = [first];
    for (let p = 2; p <= pages; p++) { onProgress?.(`Список тем: страница ${p}/${pages}`); await sleep(300); docs.push(await getDoc(pageUrl(sectionUrl, p))); }
    const seen = new Set();
    const out = [];
    for (const d of docs) {
      for (const it of d.querySelectorAll('.structItem--thread')) {
        const a = [...it.querySelectorAll('.structItem-title a[href*="/threads/"]')].pop();
        if (!a) continue;
        const href = new URL(a.getAttribute('href').replace(/\/unread$/, '/'), location.origin).href.replace(/(\.\d+\/).*$/, '$1');
        const title = a.textContent.trim();
        if (seen.has(href) || !/(кодекс|закон|конституци|приложение|положение|регламент)/i.test(title)) continue;
        seen.add(href);
        out.push({ url: href, title });
      }
    }
    return out;
  }

  async function threadText(url, onProgress) {
    const first = await getDoc(url);
    const pages = lastPage(first);
    const docs = [first];
    for (let p = 2; p <= pages; p++) { await sleep(300); docs.push(await getDoc(pageUrl(url, p))); onProgress?.(`страница ${p}/${pages}`); }
    const posts = docs.flatMap((d) => [...d.querySelectorAll('article.message--post')]);
    if (!posts.length) return '';
    const starter = posts[0].getAttribute('data-author');
    return posts
      .filter((p) => p.getAttribute('data-author') === starter) // только посты автора темы (продолжения закона)
      .map((p) => p.querySelector('.message-body .bbWrapper'))
      .filter(Boolean)
      .map(htmlToText)
      .join('\n');
  }

  async function parseSection(sectionUrl, onProgress) {
    const threads = await listThreads(sectionUrl, onProgress);
    const result = {};
    const used = new Set();
    const report = [];
    for (let i = 0; i < threads.length; i++) {
      const t = threads[i];
      onProgress?.(`${i + 1}/${threads.length} · ${t.title}`);
      try {
        await sleep(350);
        const text = await threadText(t.url);
        const parts = parseLawText(text, t.title);
        const n = parts.reduce((s, p) => s + p.chapters.reduce((a, c) => a + c.articles.length, 0), 0);
        if (!n) { report.push({ title: t.title, articles: 0, note: 'статьи не распознаны' }); continue; }
        const meta = docMeta(t.title, used);
        used.add(meta.id);
        result[meta.id] = {
          id: meta.id, short: meta.short, title: t.title, sub: 'Штата San-Andreas', icon: meta.icon,
          color: meta.color, glow: hexToGlow(meta.color), source: t.url, parts,
        };
        report.push({ title: t.title, id: meta.id, articles: n });
      } catch (e) {
        report.push({ title: t.title, articles: 0, note: e.message });
      }
    }
    return { data: result, report, threads: threads.length };
  }

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------------- кнопка на странице раздела ----------------
  function guessServer() {
    const crumbs = [...document.querySelectorAll('.p-breadcrumbs a, .p-breadcrumbs span')].map((e) => e.textContent.trim().toLowerCase());
    const names = ['atlanta', 'boston', 'chicago', 'dallas', 'denver', 'detroit', 'houston', 'las vegas', 'los angeles', 'memphis', 'miami', 'new york', 'orlando', 'phoenix', 'portland', 'san diego', 'san francisco', 'seattle', 'washington'];
    for (const c of crumbs) for (const n of names) if (c.includes(n)) return n.replace(/\s/g, '');
    return 'server';
  }

  function mountButton() {
    if (!document.querySelector('.structItem--thread') || document.getElementById('helper-parse-btn')) return;
    const box = document.createElement('div');
    box.id = 'helper-parse-btn';
    box.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99999;font:600 13px/1.4 Segoe UI,system-ui,sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:8px';
    box.innerHTML = '<div id="helper-parse-log" style="display:none;max-width:340px;padding:10px 12px;border-radius:12px;background:#151821;color:#e9ebf3;border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 30px rgba(0,0,0,.5)"></div>' +
      '<button style="cursor:pointer;border:0;border-radius:12px;padding:11px 16px;color:#fff;background:linear-gradient(135deg,#ff8a3d,#ff3d7f);box-shadow:0 8px 22px rgba(255,80,90,.35);font:inherit">⬇ База для Helper</button>';
    document.body.appendChild(box);
    const log = box.querySelector('#helper-parse-log');
    const btn = box.querySelector('button');
    btn.onclick = async () => {
      btn.disabled = true; btn.style.opacity = '.6';
      log.style.display = 'block';
      const say = (t) => { log.textContent = t; };
      try {
        const sectionUrl = location.href.replace(/(\.\d+\/).*$/, '$1');
        const { data, report, threads } = await parseSection(sectionUrl, say);
        const total = report.reduce((s, r) => s + r.articles, 0);
        const bad = report.filter((r) => !r.articles);
        const server = guessServer();
        download(`${server}.json`, JSON.stringify(data));
        log.innerHTML = `✓ Готово: ${Object.keys(data).length} документов из ${threads}, ${total} статей.<br>Файл <b>${server}.json</b> скачан — импортируй его в Helper.` +
          (bad.length ? `<br><span style="color:#ffb4a8">Пропущено: ${bad.map((b) => b.title + ' (' + b.note + ')').join('; ')}</span>` : '');
        console.table(report);
      } catch (e) {
        log.innerHTML = `<span style="color:#ff8a8a">Ошибка: ${e.message}</span>`;
      } finally {
        btn.disabled = false; btn.style.opacity = '1';
      }
    };
  }

  const api = { htmlToText, parseLawText, normTitle, docMeta, listThreads, threadText, parseSection, download };
  if (typeof window !== 'undefined') {
    window.HelperParser = api;
    if (typeof document !== 'undefined' && location.hostname === 'forum.majestic-rp.ru') mountButton();
  }
  if (typeof module !== 'undefined') module.exports = api;
})();
