// Чистые функции оформления: ссылки на статьи, сроки, деньги, склонения. Без DOM и состояния.

export const SERVERS = {
  orlando: 'Orlando', atlanta: 'Atlanta', boston: 'Boston', chicago: 'Chicago', dallas: 'Dallas', denver: 'Denver',
  detroit: 'Detroit', houston: 'Houston', lasvegas: 'Las Vegas', losangeles: 'Los Angeles', memphis: 'Memphis',
  miami: 'Miami', newyork: 'New York', phoenix: 'Phoenix', portland: 'Portland', sandiego: 'San Diego',
  sanfrancisco: 'San Francisco', seattle: 'Seattle', washington: 'Washington',
};

export const fmtDate = (iso) => {
  try {
    return new Date(iso).toLocaleDateString('ru-RU');
  } catch {
    return iso;
  }
};

export const fmtTime = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

/** plural(3, 'статья', 'статьи', 'статей') → «статьи» */
export function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

/** Обрезать по слову: clip('длинный текст…', 40) */
export function clip(t, n) {
  if (t.length <= n) return t;
  const sp = t.lastIndexOf(' ', n);
  return t.slice(0, sp > n * 0.6 ? sp : n).replace(/[\s,.;:]+$/, '') + '…';
}

export const stars = (n) => '★'.repeat(Math.max(0, Math.min(n || 0, 5)));

export function titleOf(it) {
  return it.title || (it.parts[0] ? it.parts[0].t : `Статья ${it.num}`);
}

/**
 * Ссылка на статью в выбранном формате.
 * «ч. 2» → ч. 2, «Раздел 3» → разд. 3; «Наказание», «Примечание» в ссылку не попадают.
 * @param {'num-doc'|'doc-num'|'short'} mode
 */
export function refText(it, part, mode = 'num-doc') {
  const d = it.doc.short;
  let mm, pp = null;
  if (part && (mm = /^ч\.?\s*(\S+)/i.exec(part))) pp = 'ч. ' + mm[1];
  else if (part && (mm = /^раздел\s*(\S+)/i.exec(part))) pp = 'разд. ' + mm[1];
  if (it.kind === 'rule') return `${d} п. ${it.num}${pp ? ' ' + pp : ''}`;
  switch (mode) {
    case 'doc-num': return `${d} ст. ${it.num}${pp ? ' ' + pp : ''}`;
    case 'short': return `${it.num}${pp ? ' ' + pp.replace('. ', '.') : ''} ${d}`;
    default: return `${pp ? pp + ' ' : ''}ст. ${it.num} ${d}`;
  }
}

export function fullText(it, mode) {
  const head = `${refText(it, null, mode)}${it.title ? ' — ' + it.title : ''}`;
  return [head, ...it.parts.map((p) => (p.n ? `${p.n}: ${p.t}` : p.t))].join('\n');
}

/** Сколько лет лишения свободы в наказании («3 года…», «от 2 до 3 лет» → верхняя граница). */
export function penaltyYears(it) {
  const p = it.penalty || '';
  const r = /от\s*(\d+)\s*до\s*(\d+)\s*(?:год|лет)/i.exec(p);
  if (r) return +r[2];
  const m = /(\d+)\s*(?:год|лет)/i.exec(p);
  return m ? +m[1] : 0;
}

/**
 * Штраф статьи из текста наказания: {min, max} в $ или null.
 * «штраф до $5.000», «штраф в размере от 20.000$ до 50.000$», «штраф в размере 7.500$».
 * Штрафы организациям и работодателям в «Дело» гражданина не идут.
 */
export function penaltyFine(it) {
  const p = (it.penalty || '').replace(/\s+/g, ' ');
  const m = /штраф\S*\s(.{0,90})/i.exec(p);
  if (!m) return null;
  let cl = m[1].split(/ или | ★|, а также| \/ |, юридическ|, обязател/)[0];
  if (/^(на организацию|работодателю|ответственн)/i.test(cl)) return null;
  cl = cl.replace(/^(в размере\s*)+/i, '');
  const nums = [...cl.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?=\s?\$)|(?<=\$\s?)\d+)/g)].map((x) => +x[1].replace(/[.,]/g, '')).slice(0, 2);
  if (!nums.length) return null;
  if (/^от/i.test(cl)) return { min: nums[0], max: nums[1] || nums[0] };
  if (/^до/i.test(cl)) return { min: 0, max: nums[0] };
  return { min: nums[0], max: nums[0] };
}

export const fmtMoney = (n) => '$' + n.toLocaleString('ru-RU');

/** Срок в годах (может быть дробным) → «2 года 3 мес.» */
export function fmtTerm(y) {
  const t = Math.round(y * 12), yy = Math.floor(t / 12), mm = t % 12;
  if (!yy) return `${mm} мес.`;
  return `${yy} ${plural(yy, 'год', 'года', 'лет')}${mm ? ` ${mm} мес.` : ''}`;
}

export const isCrime = (it) => !!(it.stars || /лишени[ея] свободы/i.test(it.penalty || ''));

/** Класс части статьи: наказание / примечание / обычная. */
export const partKind = (n) => (/наказ|санкц/i.test(n) ? 'pen' : /примеч|исключ|поясн/i.test(n) ? 'notep' : '');

/** «03:07», отрицательное — «−00:12». */
export function fmtClock(ms) {
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000), m = Math.floor(s / 60);
  return (neg ? '−' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
