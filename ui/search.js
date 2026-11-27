// Поисковый движок: всё в памяти, без зависимостей.
//  • прямой переход по номеру: «12.8», «ук 12.8», «ст. 12.8 ч. 2 ук», «дк16», «eu 12.8» (не та раскладка)
//  • полнотекстовый поиск по смыслу: русский стеммер (Snowball) + префиксы + опечатки + BM25
//  • автоисправление раскладки: «ghtdsitybt crjhjcnb» → «превышение скорости»

// ---------------- нормализация и раскладка ----------------

export function norm(s) {
  return s.toLowerCase().replace(/ё/g, 'е');
}

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
const EN2RU = new Map([...EN].map((c, i) => [c, RU[i]]));
const LAYOUT_CHUNK = /^[a-z\[\];',.`]+$/;

/** Переводит куски, набранные в английской раскладке, в русскую. null — если нечего переводить. */
export function fixLayout(q) {
  let changed = false;
  const out = norm(q).split(/(\s+)/).map((chunk) => {
    if (!/[a-z]/.test(chunk) || !LAYOUT_CHUNK.test(chunk)) return chunk;
    let tail = '';
    if (chunk.endsWith('.') && chunk.length > 1) { tail = '.'; chunk = chunk.slice(0, -1); }
    changed = true;
    return [...chunk].map((c) => EN2RU.get(c) || c).join('') + tail;
  }).join('');
  return changed ? out : null;
}

// ---------------- стеммер Портера/Snowball для русского ----------------

const RVRE = /^(.*?[аеиоуыэюя])(.*)$/;
const PERFECTIVE = /((ив|ивши|ившись|ыв|ывши|ывшись)|((?<=[ая])(в|вши|вшись)))$/;
const REFLEXIVE = /(с[яь])$/;
const ADJECTIVE = /(ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|ем|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя|ою|ею)$/;
const PARTICIPLE = /((ивш|ывш|ующ)|((?<=[ая])(ем|нн|вш|ющ|щ)))$/;
const VERB = /((ила|ыла|ена|ейте|уйте|ите|или|ыли|ей|уй|ил|ыл|им|ым|ен|ило|ыло|ено|ят|ует|уют|ит|ыт|ены|ить|ыть|ишь|ую|ю)|((?<=[ая])(ла|на|ете|йте|ли|й|л|ем|н|ло|но|ет|ют|ны|ть|ешь|нно)))$/;
const NOUN = /(а|ев|ов|ие|ье|е|иями|ями|ами|еи|ии|и|ией|ей|ой|ий|й|иям|ям|ием|ем|ам|ом|о|у|ах|иях|ях|ы|ь|ию|ью|ю|ия|ья|я)$/;
const DERIVATIONAL = /[^аеиоуыэюя][аеиоуыэюя]+[^аеиоуыэюя]+[аеиоуыэюя].*(?<=о)сть?$/;

const stemCache = new Map();
export function stem(word) {
  if (word.length < 3 || /\d/.test(word) || /[a-z]/.test(word)) return word;
  const hit = stemCache.get(word);
  if (hit !== undefined) return hit;
  let res = word;
  const m = RVRE.exec(word);
  if (m && m[2]) {
    const pre = m[1];
    let rv = m[2];
    let t = rv.replace(PERFECTIVE, '');
    if (t === rv) {
      rv = rv.replace(REFLEXIVE, '');
      t = rv.replace(ADJECTIVE, '');
      if (t !== rv) rv = t.replace(PARTICIPLE, '');
      else {
        t = rv.replace(VERB, '');
        rv = t === rv ? rv.replace(NOUN, '') : t;
      }
    } else rv = t;
    rv = rv.replace(/и$/, '');
    if (DERIVATIONAL.test(rv)) rv = rv.replace(/ость?$/, '');
    t = rv.replace(/ь$/, '');
    if (t !== rv) rv = t;
    else rv = rv.replace(/ейше?/, '').replace(/нн$/, 'н');
    res = pre + rv;
    if (res.length < 2) res = word;
  }
  if (stemCache.size < 200000) stemCache.set(word, res);
  return res;
}

const WORD_RE = /[a-zа-я0-9]+(?:[.][0-9]+)*/g;
const STOP = new Set(('и в во не на с со по к ко о об от до из за для при без над под или либо а но ' +
  'что как то это его ее их же ли бы был была были быть также так если иной иных иные ' +
  'которые который которая которого настоящего настоящей настоящим лица лицо ст ч статья статьи').split(' '));

export function tokens(text) {
  return norm(text).match(WORD_RE) || [];
}

// ---------------- алиасы документов ----------------

const MANUAL_ALIASES = {
  uk: ['ук', 'укс', 'уголовка', 'уголовный'],
  ak: ['ак', 'коап', 'акш', 'админка', 'административный'],
  dk: ['дк', 'пдд', 'дорожный'],
  pk: ['пк', 'упк', 'процессуальный'],
  gk: ['гк', 'гражданский'],
  tk: ['тк', 'трудовой'],
  ek: ['эк', 'этический'],
  konst: ['конст', 'конс', 'кон', 'конституция', 'кшса', 'к'],
};

// игровой сленг → формулировки из законов
const SYNONYMS = {
  угон: ['завладение', 'транспорт'], угнал: ['завладение'], угонщик: ['завладение'],
  неподчинение: ['неповиновение'], неподчинился: ['неповиновение'], неповиновение: ['неподчинение'],
  бодикамера: ['видеофиксация', 'боди'], бодикам: ['видеофиксация', 'боди'], боди: ['видеофиксация'], бодик: ['видеофиксация'],
  теракт: ['терроризм', 'террористический'], терракт: ['терроризм'],
  фиб: ['fib'], фбр: ['fib'], лспд: ['lspd'], шериф: ['sheriff'], шерифы: ['sheriff'], емс: ['ems'], эмс: ['ems'],
  санг: ['sang'], нг: ['sang'], мед: ['ems', 'медицинский'], медики: ['ems'],
  нарко: ['наркотический'], наркота: ['наркотический'], гос: ['государственный'], госник: ['государственный'],
  ствол: ['оружие'], пушка: ['оружие'], огнестрел: ['огнестрельный'], бронник: ['бронежилет'],
  тачка: ['транспорт'], машина: ['транспорт', 'автомобиль'], авто: ['автомобиль', 'транспорт'],
  мент: ['сотрудник'], коп: ['сотрудник'], копы: ['сотрудник'], кпз: ['кпз', 'задержание'],
  дтп: ['авария', 'дорожно'], пдд: ['дорожный'], права: ['права', 'удостоверение'],
  взятка: ['взятка', 'взяточничество'], хулиганка: ['хулиганство'], митинг: ['митинг', 'собрание'],
};

// Описание ситуации → юридические формулировки.
//   re    — регулярка по слову запроса (нормализованному)
//   label — как понятие называется в подсказке «почему найдено»
//   words — юридические слова для поиска по тексту статей
//   title — регулярка по заголовку статьи: прямое попадание в нужный состав (самый сильный сигнал)
//   self  — искать ещё и само слово (оно тоже встречается в законах)
//   mod   — уточнение (кому/чем/где), само по себе состава не даёт: только усиливает другие эпизоды
const SITUATION = [
  { re: /^(убега|убеж|сбежа|сбега|удира|скры[лв]|скрыва|смыл|смыв|уеха|уезжа|погон|бегств|улизн|свалил|спряталс|прячетс|прятал[си]|розыск)/, label: 'побег от сотрудников', words: ['уклонение', 'задержания'], title: /уклонение от расследования/, needs: /^(сотрудник|побег от сотрудников)$/, needsWord: /^розыск/ },
  { re: /^(не ?подчин|неподчин|игнорир|проигнор|невыполн)/, label: 'неподчинение', words: ['неповиновение', 'требованию', 'распоряжению'], title: /неповиновение/ },
  { re: /^(отказ|отказа|отказыв)/, label: 'отказ', words: ['отказ', 'неповиновение', 'требованию'], title: /неповиновение/, self: true },
  { re: /^(стреля|выстрел|пальб|стрельб|шмаля|палил)/, label: 'стрельба', words: ['оружия', 'огнестрельного', 'использование'], title: /(использование|обнажение|применение)[^;]{0,60}оружи/ },
  { re: /^(пистолет|ствол|пушк|автомат|винтовк|дробовик|оружи|огнестрел|целил|прицел|навел|наставил|вооруж)/, label: 'оружие', words: ['оружия', 'обнажение', 'использование'], title: /незаконный оборот оружия|обнажение или использование оружия/, self: true, secondary: true },
  { re: /^(нож|заточк|бит[аоуы]?$|холодн|мачете|топор)/, label: 'холодное оружие', words: ['холодного', 'оружия'], title: /холодного оружия/ },
  { re: /^(удари|избил|избива|побил|побои|драк|подрал|дерет|дрался|напал|нападе|избиени|пнул|толкнул|кулак)/, label: 'насилие', words: ['телесных', 'повреждений', 'насилия'], title: /телесных повреждений|насили/ },
  { re: /^(убил|убийств|убива|завали|грохну|прикончи|труп|ранил|ранен|застрел|подстрел)/, label: 'убийство / ранение', words: ['смерти', 'убийство', 'телесных'], title: /^убийств|причинение смерти|посягательство на жизнь|телесных повреждений/ },
  { re: /^(укра|краж|своровал|ворова|стащи|спер|вынес|вор$|обокрал)/, label: 'кража', words: ['кража', 'хищение'], title: /кража|хищение/ },
  { re: /^(ограби|ограбл|грабе|граби|отобра|отнял|разбо|вырвал|выхвати|сорвал|сдернул)/, label: 'ограбление', words: ['грабеж', 'разбой', 'хищение'], title: /грабеж|разбой/ },
  { re: /^(угна|угон|угоня)/, label: 'угон', words: ['завладение', 'транспортным'], title: /завладение/ },
  { re: /^(гос$|госу|госа|гос[ао]в|государств|служебн|казенн|казён|фракционн|ведомствен)/, label: 'государственное', mod: true, words: ['государственного', 'государственным', 'государственное'], title: /государственн/ },
  { re: /^(машин|тачк|авто$|автомоб|транспорт|байк|мотоцикл|вертол)/, label: 'транспорт', mod: true, words: ['транспортного', 'средства', 'автомобилем'] },
  { re: /^(угрож|угроз|грози|запуги|шантаж)/, label: 'угроза', words: ['угроза', 'угрозы'], title: /угроз/, self: true },
  { re: /^(вымога)/, label: 'вымогательство', words: ['вымогательство'], title: /вымогательств/ },
  { re: /^(оскорб|обозва|обзыва|матом|матерился|матер|обматер|обругал|наорал|нахами|хами|посла[лв])/, label: 'оскорбление', words: ['оскорбление'], title: /оскорблен/ },
  { re: /^(коп|копа|копов|копу|мент|военн|солдат|военнослуж|полиц|полицейск|офицер|сотрудник|шериф|лспд|lspd|lssd|фиб|fib|госник|патрул|нацгвард|санг|ngsa|прокурор)/, label: 'сотрудник', mod: true, words: ['сотрудника', 'правоохранительного', 'представителя', 'власти'], title: /сотрудника правоохранительного|представителя власти|правомочного лица/, self: true },
  { re: /^(взятк|откуп|подкуп|занес)/, label: 'взятка', words: ['взятки', 'взятка'], title: /взятк/ },
  { re: /^(пьян|нетрезв|бухо|бухал|алкогол|выпил|синий|упорот|обдолб)/, label: 'опьянение', words: ['опьянения', 'алкогольного', 'состоянии'], title: /опьянени|алкогол|неприемлемом виде/ },
  { re: /^(нарк|травк|трав[аыуе]?$|порош|косяк|закладк|дурь|кокаин|героин|амфет|марихуан|конопл|каннаб|канаб|гашиш|метамф)/, label: 'наркотики', words: ['наркотических', 'психотропных'], title: /наркотическ/ },
  { re: /^(проник|залез|пролез|вош[её]л|зашел|перелез|ворвал)/, label: 'проникновение', words: ['проникновение', 'нахождение', 'территорию'], title: /проникновение/ },
  { re: /^(баз[аеуы]?$|территори|закрыт|охраняем|форт|склад)/, label: 'охраняемая территория', words: ['охраняемых', 'территорию', 'закрытых'], title: /проникновение|охраняем/, self: true },
  { re: /^(похити|похищ|заложн|увез|связал|запер|удержива|выкуп)/, label: 'похищение', words: ['похищение', 'лишение', 'свободы'], title: /похищение|лишение свободы|захват заложник/ },
  { re: /^(выращ|вырасти|плантац|варил|изготов|производ|лаборатор|нарвал|собирал)/, label: 'производство', mod: true, words: ['производство', 'изготовление', 'сбор'], title: /кустарное производство|изготовлени/ },
  { re: /^(бронежилет|бронник|тайзер|электрошок|спецсредств)/, label: 'спецсредства', words: ['специальных', 'средств', 'бронежилет'], title: /гражданскими лицами спец|спец.? средств/, self: true },
  { re: /^(секрет|тайн[аеуы]?$|засекреч|конфиденц|разгласи|разглаш|слил|утечк)/, label: 'разглашение', words: ['разглашение', 'тайны', 'сведений'], title: /разглашени/ },
  { re: /^(скорост|превыси|превышен)/, label: 'скорость', words: ['скоростной', 'лимит', 'скорости'], title: /скоростн\S* лимит|превышени\S* скорост/, self: true },
  { re: /^(гнал|разогнал|лихач|дрифт|безрассуд|встречк|встречн)/, label: 'опасное вождение', words: ['безрассудное', 'вождение', 'встречной'], title: /безрассудное вождение|встречн/ },
  { re: /^(рул|вождени|управля|водител|ехал|езди)/, label: 'вождение', mod: true, words: ['управление', 'вождение', 'водитель'] },
  { re: /^(сбил|дтп|авари|врезал|протаранил|таранил|наехал)/, label: 'ДТП', words: ['аварии', 'пострадавших', 'транспортного'], title: /авари/ },
  { re: /^(лиценз|удостоверени)/, label: 'лицензия', words: ['лицензии', 'удостоверения'], title: /лиценз/, self: true, secondary: true },
  { re: /^(ложн|пранк|фейков)/, label: 'ложный вызов', words: ['ложный', 'вызов'], title: /ложн(ый|ое) (вызов|сообщение)/, self: true },
  { re: /^(хулига|дебош|шуме|бузи|буянил|орал|кричал)/, label: 'хулиганство', words: ['хулиганство', 'общественного', 'порядка'], title: /хулиганств/ },
  { re: /^(митинг|протест|толп|беспорядк|бунт)/, label: 'митинг / беспорядки', words: ['собрания', 'митинга', 'беспорядки'], title: /собрания|беспорядки/, self: true },
  { re: /^(слома|разби|повреди|поцарапа|разгроми|сжег|уничтожи|испорти)/, label: 'порча имущества', words: ['повреждение', 'уничтожение', 'имущества'], title: /уничтожени\S* или повреждени|повреждение (чужого|государств)/ },
  { re: /^(подделал|поддел|фальшив|фальсиф)/, label: 'подделка', words: ['подделка', 'фальсификация'], title: /подделк|фальсификац/ },
  { re: /^(соврал|врал|наврал|ложь|обманул|обман)/, label: 'ложь / обман', words: ['ложные', 'показания', 'мошенничество'], title: /ложные показания|мошенничеств/ },
  { re: /^(улик|выброси|выкину|выкинул|утопил|избавил|спрятал$|спрята[лт]|зачисти)/, label: 'сокрытие улик', words: ['сокрытие', 'улик'], title: /улик/ },
  { re: /^(меша|помеша|препятств|влез)/, label: 'воспрепятствование', words: ['воспрепятствование'], title: /воспрепятствовани|вмешательств/ },
  { re: /^(подж[её]г|поджиг|поджо)/, label: 'поджог', words: ['поджога', 'уничтожение', 'повреждение'], title: /уничтожение или повреждение|поджог/ },
  { re: /^(взорва|взрыв|бомб|теракт|терак|граната|террор)/, label: 'взрыв / теракт', words: ['взрыва', 'терроризм'], title: /^терроризм/ },
  { re: /^(дезерт)/, label: 'дезертирство', words: ['дезертирство'], title: /^дезертирств/ },
  { re: /^(врач|медик|ems$|емс$|эмс$|фельдшер|парамедик)/, label: 'медик', mod: true, words: ['медицинского', 'работника'] },
  { re: /^(маск|капюш|балаклав|шлем)/, label: 'маска', mod: true, words: ['маске', 'маски', 'маску'], title: /маск|установлени\S* личност/, self: true },
  { re: /^(форм[аеуы]?$|формой|униформ|нашивк|жетон)/, label: 'форма', mod: true, words: ['форменной', 'одежды'] },
  { re: /^(документ|паспорт|личност|айди)/, label: 'документы', mod: true, words: ['документы', 'удостоверяющие', 'личность'], self: true },
  { re: /^(журналист|репорт|снима|камер|weazel|визел)/, label: 'журналисты', words: ['журналистов', 'видеофиксации'], title: /журналист/, self: true },
  { re: /^(судь|суд$|адвокат)/, label: 'суд / адвокат', mod: true, words: ['судьи', 'правосудия', 'адвоката'], self: true },
  { re: /^(штраф)/, label: 'штраф', words: ['штрафа', 'оплаты'], title: /штраф/, self: true, secondary: true },
  { re: /^(животн|собак|кошк|олен|охот|рыб)/, label: 'животные / охота', words: ['животными', 'браконьерство'], title: /животн|браконьерств/, self: true },
  { re: /^(курил|курит|курят|курящ|курени|покури|закури|сигарет|сигар)/, label: 'курение', words: ['курение'], title: /курение/ },
  { re: /^(голый|голая|голым|обнаж)/, label: 'неприемлемый вид', words: ['неприемлемом', 'виде'], title: /неприемлемом виде/ },
];
// Фразы целиком: смысл, который не виден по отдельным словам.
const SIT_PHRASES = [
  { re: /(отказ\S*\s+|не\s+(\S+\s+)?)(за)?(плат|оплат)\S*\s+(\S+\s+)?штраф|штраф\S*\s.{0,20}(не (плат|оплат)|отказ)/, label: 'неоплата штрафа', words: ['оплаты', 'штрафа'], title: /отказ от оплаты штрафа/, over: ['отказ', 'штраф'] },
  { re: /(угна|угон|угоня|завладел)[а-яё]*\s.{0,40}(патрульн|служебн|государствен|полицейск|фракционн|казенн|казён|lspd|lssd|fib|фиб|ems)/, label: 'угон госавто', words: ['завладение', 'государственным'], title: /завладение государственным/, over: ['транспорт'] },
  { re: /(^|[^\d.,])([0-2]([.,]\d+)?|пол|полграмм)\s*(грамм|гр(?![а-яё])|г(?![а-яё]))/, label: 'малое количество', words: ['менее', 'граммов'], title: /наркотическ\S* .*в количестве менее/ },
  { re: /(плат|деньг|денег)[а-яё]*.{0,30}(за защит|за крыш|крышу)|крышева|рэкет/, label: 'вымогательство', words: ['вымогательство'], title: /вымогательств/ },
  { re: /(разби|слома|повреди|уничтож|подж[её]г|подожг|испорти|разгроми)[а-яё]*\s.{0,50}(мэри|участ|госуд|правительств|полицейск|патрульн|больниц|капитоли)/, label: 'порча госимущества', words: ['повреждение', 'государственного', 'имущества'], title: /повреждение государственного/ },
  { re: /(распива|пьет|пьют|бухает|бухают|выпива)[а-яё]*.{0,40}(площад|улиц|парк|общественн|людн|пляж)/, label: 'распитие в общественном месте', words: ['неприемлемом', 'виде'], title: /неприемлемом виде/ },
  { re: /(торгу|прода[её]т|продают)[а-яё]*.{0,30}(с рук|на улиц|на площад|в общественн|ед[аоуы]|без лиценз)/, label: 'уличная торговля', words: ['торговой', 'деятельности'], title: /торговой деятельности/ },
  { re: /(lspd|lssd|шериф|полиц|офицер)[\s\S]{0,40}(патрулир|работа|выехал|приехал|катается)[а-яё]*.{0,40}(палето|сэнди|сенди|пустын|округ|блейн|город)/, label: 'чужая юрисдикция', words: ['территориальной', 'юрисдикции'], title: /территориальной юрисдикции/ },
  { re: /(предлож|предлага|дал|дает|сунул|протянул|занес|совал)[а-яё]*\s+(\S+\s+)?(деньг|денег|бабк|сумм|\$|долл|кэш|налик|\d{3,})/, label: 'взятка', words: ['взятки', 'дача'], title: /дача взятки/ },
  { re: /(деньг|денег|бабк|выкуп)[а-яё]*.{0,30}(требова|требует|вымога|просил)|(требова|требует|вымога)[а-яё]*.{0,30}(деньг|денег|бабк|выкуп)/, label: 'вымогательство', words: ['вымогательство'], title: /вымогательств/ },
  { re: /(не|отказ[а-яё]*)\s+(\S+\s+)?(показ|предъяв|назва|сня|снима|дать|давать)[а-яё]*\s+(\S+\s+)?(документ|паспорт|личност|имя|маск|id|айди)/, label: 'отказ выполнить требование', words: ['неповиновение', 'требованию', 'документы'], title: /неповиновение/ },
  { re: /(сел|сади|залез|прыгнул)[а-яё]*\s+в\s+(\S+\s+)?(чуж|не сво)|(чуж|не сво)[а-яё]*\s+(\S+\s+)?(авто|машин|тачк|транспорт|байк|мотоцикл|вертол)|без (\S+\s+)?(разрешения|спроса|ведома) (\S+\s+)?владельц/, label: 'угон', words: ['завладение', 'транспортным'], title: /неправомерное завладение/ },
  { re: /(напал|нападе|наставил|приставил|угрожа|угрож)[а-яё]*.{0,40}(нож|пистолет|ствол|оружи|автомат|битой|бита)|(нож|пистолет|ствол|оружи|автомат)[а-яё]*.{0,50}(отда|потребова|требова|забра|отобра|деньг|кошел|сумк)/, label: 'разбой', words: ['разбой', 'нападение'], title: /разбой/ },
  { re: /(без|нет|не было) (\S+\s+)?лиценз[а-яё]*.{0,40}(оружи|автомат|пистолет|ствол|винтовк|дробовик|пушк)|(оружи|автомат|пистолет|ствол|винтовк|дробовик|пушк)[а-яё]*.{0,40}(без|нет|не было) (\S+\s+)?лиценз|(нелегальн|незаконн|ворован)[а-яё]* (\S+\s+)?(оружи|автомат|пистолет|ствол)/, label: 'оружие без лицензии', words: ['незаконный', 'оборот', 'оружия'], title: /незаконный оборот оружия/ },
  { re: /(сотрудник|офицер|агент|коп|мент|полицейск|шериф|госник|прокурор|судья)[а-яё]*\s.{0,40}(взял|получил|брал|принял|берет|бер[её]т|попросил|требовал)[а-яё]*\s+(\S+\s+)?(\d|деньг|денег|бабк|\$|взятк|долл|кэш)/, label: 'получение взятки', words: ['получение', 'взятки'], title: /получение взятки/ },
  { re: /(форм[аеуыо][а-яё]*)\s+(\S+\s+)?(полиц|копа|копов|сотрудник|lspd|fib|фиб|шериф|агент)|(полицейск|копск|ментовск|фибовск)[а-яё]*\s+форм|выда[её]т\S* себя за|выдава\S* себя за|притвор\S* (полиц|копом|сотрудник|агент)|представ\S* (\S+\s+)?(полиц|сотрудник|агент)/, label: 'выдаёт себя за сотрудника', words: ['присвоение', 'полномочий'], title: /присвоение полномочий/ },
  { re: /(сотрудник|офицер|агент|коп|мент|полицейск|шериф|госник)[а-яё]*\s.{0,50}(избил|избива|ударил|бил|пытал|застрелил|покалечил)|(избил|избива|ударил|бил|пытал)[а-яё]*\s.{0,30}(задержанн|арестованн|подозреваем)/, label: 'превышение полномочий', words: ['превышение', 'полномочий'], title: /превышение должностных полномочий/, over: ['насилие'] },
  { re: /(911|позвонил|звонил|вызвал|сообщил)[\s\S]{0,80}(не было|не оказалось|наврал|соврал|пошутил|прикол|разыграл|ложн)/, label: 'ложный вызов', words: ['ложный', 'вызов'], title: /ложный вызов|заведомо ложное сообщение/ },
  { re: /(уехал|ушел|ушёл|покинул|сбежал|оставил|не вернулся)[а-яё]*\s.{0,30}(част[ьи]|базы|базу|службы|пост)|самоволк|самовольн/, label: 'самовольное оставление', words: ['самовольное', 'оставление', 'части'], title: /^самовольное оставление/, over: ['побег от сотрудников'] },
  { re: /(не|никому не) (\S+\s+)?(сообщ|донес|сказа|заяви|рассказ)[а-яё]*|умолчал|утаил|скрыл информац/, label: 'несообщение', words: ['несообщение', 'преступлении'], title: /несообщение о преступлении|недонесени/, needsAny: /(преступл|теракт|терроризм|убийств|готовит|видел|знал)/ },
  { re: /(заехал|въехал|ездил|ехал|катался|влетел)[а-яё]*\s.{0,40}(холл|здани|внутр|помещени|мэри|больниц|участ|магазин|торгов|офис)/, label: 'транспорт в здании', words: ['транспорта', 'внутри', 'зданий'], title: /видов транспорта/ },
  { re: /(стреля|выстрел|застрел|подстрел|открыл огонь|палил|ранил|убил|убить|напал)[а-яё]*\s.{0,30}(коп|полиц|офицер|сотрудник|агент|шериф|lspd|lssd|fib|фиб|госник|нацгвард|военн)/, label: 'посягательство на сотрудника', words: ['посягательство', 'жизнь', 'сотрудника'], title: /посягательство на жизнь сотрудника/ },
  { re: /(за рул|пьян[а-яё]* (вод|ехал|за рул)|(ехал|вел|управлял)[а-яё]* (\S+ )?(пьян|нетрезв)|нетрезв[а-яё]* вод)/, label: 'вождение в опьянении', words: ['управление', 'опьянения', 'вождение'] },
];
function situationWords(tok) {
  for (const s of SITUATION) if (s.re.test(tok)) return s;
  return null;
}
// слова описания, которые ничего не значат для поиска
const SIT_STOP = new Set(('человек человека гражданин гражданина игрок игрока парень мужик мужчина девушка женщина тип чел ' +
  'выписывал выписывать выписал выписать выписала он она они оно его ее её ему ей им их мне меня мной я мы вы ты нас вас себя свой своя свои своего ' +
  'после потом затем когда где куда откуда чтобы тоже еще ещё уже очень просто вдруг сразу снова опять там тут здесь ' +
  'начал начала начали стал стала стали был была были есть будет будут может могу мог могла хотел хотела пытался пыталась попытался ' +
  'который которая которые которого этот эта это эти той тот то того этого сначала время момент сказал сказала говорит ' +
  'сделал сделала делал делает идет шел шла пошел пошла взял взяла взяли какой какая какие кто что как также если ' +
  'ситуация случай что делать какую статью статья статьи дать выдать вменить нарушил нарушение ' +
  'прохожий прохожего прохожему прохожую прохожих требует требовал требовала предложил предложила предлагал дал дала ' +
  'деньги денег деньгами бабки бабок сумму меня нас него нее неё ним ней них при перед без через около возле рядом ' +
  'арестовал арестовала задержал задержала посадил посадила оформил оформила кпз показать показал показала показывать предъявить ' +
  'мин минут минуты минуту час часа часов секунд звезда звезды звезд звезду год года лет раз раза').split(' '));
function isOffense(it) {
  return !!(it.penalty || it.stars);
}

// ---------- метки «гос» ----------
// subj   — совершает госслужащий (взятка получение, превышение, халатность, воинские…)
// target — посягательство на госсотрудника / госимущество / охраняемый объект
const GOV_SUBJ = /(разглашение государственной тайны|утрата документов, содержащих государственную|злоупотреблени\S* должностн|превышени\S* должностн|получение взятки|халатност|неисполнение сотрудником|совершенн\S* сотрудник|сотрудниками гос|привлечение заведомо невиновного|заведомо незаконное задержание|лицом, производящим расследование|вынесение судь|государственного бюджета|деструктивное поведение|служебного положения|безразличия .{0,40}государственного служащ)/;
const GOV_TARG = /(дача взятки|присвоение полномочий|государственн\S* (транспорт|имуществ)|государственную тайну|сотрудника правоохранит|военнослужащ|представителя власти|правомочного лица|жизнь судьи|сената|занкудо|zancudo|военн\S* баз|государственного образца|медицинского работника|захват власти|территориальную целостность)/;
const GOV_TARG_BODY = /(занкудо|zancudo|охраняем\S* объект|военн\S* баз)/;
function govTag(it, docId) {
  if (!isOffense(it)) return null;
  const head = it.normTitle + ' ' + norm(it.chapter || '');
  if (GOV_SUBJ.test(head) || /против военной службы/.test(head)) return 'subj';
  if ((docId === 'uk' || docId === 'ak') && (GOV_TARG.test(head) || GOV_TARG_BODY.test(it.normBody.slice(0, 300)))) return 'target';
  return null;
}

// приоритет, если номер введён без указания кодекса
export const DOC_PRIORITY = ['uk', 'ak', 'dk', 'pk', 'konst', 'gk', 'tk', 'ek'];

// ---------------- индекс ----------------

function parseTitle(raw) {
  let title = (raw || '').trim();
  let stars = 0;
  let flags = '';
  // «★★★ (F/R) …» или «от ★ до ★★★★★ (F/R) …» (берём верхнюю границу)
  const m = /^\s*(?:от\s*★+\s*до\s*)?(★+)\s*(?:\(([^)]*)\))?\s*/.exec(title);
  if (m) {
    stars = m[1].length;
    flags = m[2] || '';
    title = title.slice(m[0].length).trim();
  } else {
    // «(F/R) Незаконное проникновение…» — пометка компетенции без звёзд
    const f = /^\s*\(([FRM](?:\s*[\/,]\s*[FRM])*)\)\s*/.exec(title);
    if (f) { flags = f[1].replace(/\s+/g, ''); title = title.slice(f[0].length).trim(); }
  }
  return { title, stars, flags };
}

const PENALTY_RE = /^(наказание|санкция|штраф)/i;
const SAFE_COLOR = /^#[0-9a-f]{3,8}$/i;

/**
 * Сокращения документов должны различаться: «Правила ограбления банков» и «…бизнесов» оба «ПОБ».
 * Второму дописываем буквы последнего слова названия: «ПОБиз».
 */
function uniqueShort(short, title, used) {
  const key = (s) => norm(s).replace(/[^a-zа-я0-9]/g, '');
  let res = short;
  if (used.has(key(res))) {
    const last = (norm(title).match(/[a-zа-я]+/g) || []).pop() || '';
    for (let n = 3; n <= last.length && used.has(key(res)); n++) res = short + last.slice(1, n);
    for (let n = 2; used.has(key(res)); n++) res = short + n;
  }
  used.add(key(res));
  return res;
}

export class LawIndex {
  constructor() {
    this.items = [];
    this.docs = new Map(); // docId -> doc meta
    this.aliases = new Map(); // alias -> docId
    this.post = new Map(); // term -> Map(itemIdx -> weight)
    this.terms = []; // отсортированные термины для префиксов
    this.avgLen = 1;
  }

  /** sets: [{ kind: 'law'|'rule', data: {docId: doc} }] */
  build(sets) {
    const t0 = performance.now();
    this.items = [];
    this.docs = new Map();
    this.aliases = new Map();
    this.post = new Map();
    const usedShorts = new Set();
    for (const { kind, data } of sets) {
      for (const [docId, doc] of Object.entries(data)) {
        const title = String(doc.title || docId);
        const meta = {
          id: docId, kind, short: uniqueShort(String(doc.short || docId), title, usedShorts), title, sub: doc.sub || '',
          // цвет и иконка приходят из сети / импортированного файла — в разметку только проверенное
          icon: String(doc.icon || '📄').replace(/[<>&"'`]/g, '').slice(0, 8) || '📄',
          color: SAFE_COLOR.test(doc.color || '') ? doc.color : '#a78bfa', chapters: [], count: 0,
        };
        this.docs.set(docId, meta);
        const seen = new Map();
        for (const part of doc.parts || []) {
          for (const ch of part.chapters || []) {
            const chapter = { title: ch.title || part.title || '', items: [] };
            meta.chapters.push(chapter);
            for (const a of ch.articles || []) {
              const num = String(a.num ?? '').trim();
              const occ = (seen.get(num) || 0) + 1;
              seen.set(num, occ);
              const { title, stars, flags } = parseTitle(a.title);
              const parts = (a.parts || []).map((p) => ({ n: (p.n || '').trim(), t: (p.t || '').trim() }));
              const item = {
                idx: this.items.length, key: `${docId}:${num}:${occ}`, kind, docId, doc: meta,
                chapter: chapter.title, num, title, stars, flags, parts,
                penalty: parts.filter((p) => PENALTY_RE.test(p.n)).map((p) => p.t).join(' '),
              };
              item.normTitle = norm(title);
              item.normBody = norm(parts.map((p) => p.t).join(' \n '));
              if (kind === 'law') item.gov = govTag(item, docId);
              this.items.push(item);
              chapter.items.push(item);
              meta.count++;
            }
          }
        }
      }
    }
    // алиасы: короткие названия из базы + ручные
    for (const [id, meta] of this.docs) {
      const add = (a) => { a = norm(a).replace(/[^a-zа-я0-9]/g, ''); if (a && !this.aliases.has(a)) this.aliases.set(a, id); };
      add(meta.short);
      add(id);
    }
    for (const [id, list] of Object.entries(MANUAL_ALIASES)) {
      if (this.docs.has(id)) for (const a of list) this.aliases.set(a, id);
    }
    // постинги
    let total = 0;
    for (const it of this.items) {
      const tf = new Map();
      const addText = (text, w) => {
        for (const tok of tokens(text)) {
          if (STOP.has(tok)) continue;
          const s = stem(tok);
          tf.set(s, (tf.get(s) || 0) + w);
        }
      };
      addText(it.title, 3);
      addText(it.chapter, 0.6);
      for (const p of it.parts) addText(p.t, 1);
      if (it.title === '' && it.parts[0]) addText(it.parts[0].t.slice(0, 200), 1);
      let len = 0;
      for (const [s, w] of tf) {
        let m = this.post.get(s);
        if (!m) this.post.set(s, (m = new Map()));
        m.set(it.idx, w);
        len += w;
      }
      it.len = len || 1;
      total += it.len;
    }
    this.avgLen = total / Math.max(1, this.items.length);
    this.terms = [...this.post.keys()].sort();
    this.buildMs = performance.now() - t0;
    return this;
  }

  // ---------- номера статей ----------

  resolveAlias(word) {
    const w = norm(word).replace(/[^a-zа-я0-9]/g, '');
    if (!w) return null;
    if (this.aliases.has(w)) return this.aliases.get(w);
    return null;
  }

  /** Пытается понять запрос как ссылку на статью. */
  parseRef(q) {
    let s = norm(q).trim()
      .replace(/(^|\s)(ч|ст|п)\.(?=\d)/g, '$1$2 ') // «ч.2 ст.12.8»
      .replace(/([a-zа-я])(\d)/g, '$1 $2')
      .replace(/(\d)([a-zа-я])/g, '$1 $2')
      .replace(/[«»"',;:]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!/\d/.test(s)) return null;
    const words = s.split(' ');
    let doc = null, num = null, part = null, i = 0;
    const isNum = (w) => /^\d+(\.\d+)*\.?$/.test(w);
    while (i < words.length) {
      const w = words[i];
      if (/^(ст|статья|статье|статьи|ст\.)$/.test(w) || w === '.') { i++; continue; }
      if (/^(ч|часть|части|ч\.|п|пункт|п\.)$/.test(w) && isNum(words[i + 1] || '')) {
        part = words[i + 1].replace(/\.$/, ''); i += 2; continue;
      }
      if (isNum(w)) {
        if (num === null) num = w.replace(/\.$/, '');
        else if (part === null) part = w.replace(/\.$/, '');
        else return null;
        i++; continue;
      }
      const d = this.resolveAlias(w);
      if (d && !doc) { doc = d; i++; continue; }
      return null; // посторонние слова — это не ссылка
    }
    if (num === null) return null;
    return { doc, num, part };
  }

  findRef(ref) {
    const exact = [], sub = [];
    for (const it of this.items) {
      if (ref.doc && it.docId !== ref.doc) continue;
      if (it.num === ref.num) exact.push(it);
      else if (it.num.startsWith(ref.num + '.')) sub.push(it);
    }
    const prio = (it) => {
      const p = DOC_PRIORITY.indexOf(it.docId);
      return (it.kind === 'rule' ? 100 : 0) + (p < 0 ? 50 : p);
    };
    exact.sort((a, b) => prio(a) - prio(b));
    sub.sort((a, b) => prio(a) - prio(b) || cmpNum(a.num, b.num));
    return [...exact, ...sub];
  }

  // ---------- полнотекстовый поиск ----------

  expand(qtok, isLast) {
    const s = stem(qtok);
    const out = new Map(); // term -> weight multiplier
    if (this.post.has(s)) out.set(s, 1);
    if (this.post.has(qtok)) out.set(qtok, 1);
    // префиксы: «оруж» → оружие, оружейный…
    const pfx = s.length >= 3 || (isLast && s.length >= 2) ? s : null;
    if (pfx) {
      let lo = 0, hi = this.terms.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.terms[mid] < pfx) lo = mid + 1; else hi = mid; }
      let n = 0;
      for (let i = lo; i < this.terms.length && this.terms[i].startsWith(pfx) && n < 60; i++, n++) {
        const t = this.terms[i];
        if (!out.has(t)) out.set(t, t.length - pfx.length <= 2 ? 0.9 : 0.7);
      }
    }
    // чередования основ: наркотик → наркотическ
    if (s.length >= 7) {
      const p2 = s.slice(0, -1);
      let lo = 0, hi = this.terms.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.terms[mid] < p2) lo = mid + 1; else hi = mid; }
      for (let i = lo, n = 0; i < this.terms.length && this.terms[i].startsWith(p2) && n < 40; i++, n++) {
        if (!out.has(this.terms[i])) out.set(this.terms[i], 0.5);
      }
    }
    // опечатки
    if (out.size === 0 && s.length >= 4 && !/\d/.test(s)) {
      const maxD = s.length >= 7 ? 2 : 1;
      for (const t of this.terms) {
        if (Math.abs(t.length - s.length) > maxD || t[0] !== s[0] && maxD === 1) continue;
        const d = damerau(s, t, maxD);
        if (d <= maxD) out.set(t, d === 1 ? 0.6 : 0.4);
      }
    }
    return out;
  }

  fullText(q, filter) {
    const qt = tokens(q).filter((t) => !STOP.has(t));
    if (!qt.length) return { items: [], terms: new Set(), coverage: 0 };
    const N = this.items.length;
    const k1 = 1.2, b = 0.6;
    const score = new Map(); // idx -> [score, coverageMask]
    const allTerms = new Set();
    qt.forEach((tok, qi) => {
      const exp = this.expand(tok, qi === qt.length - 1);
      for (const syn of SYNONYMS[tok] || []) {
        for (const [t, m] of this.expand(syn, false)) if (!exp.has(t)) exp.set(t, m * 0.85);
      }
      for (const [term, mult] of exp) {
        allTerms.add(term);
        const plist = this.post.get(term);
        const idf = Math.log(1 + (N - plist.size + 0.5) / (plist.size + 0.5));
        for (const [idx, w] of plist) {
          const it = this.items[idx];
          if (filter && !filter(it)) continue;
          const tfn = (w * (k1 + 1)) / (w + k1 * (1 - b + (b * it.len) / this.avgLen));
          let e = score.get(idx);
          if (!e) score.set(idx, (e = [0, 0]));
          e[0] += idf * tfn * mult;
          e[1] |= 1 << Math.min(qi, 30);
        }
      }
    });
    const nq = norm(q).trim();
    const res = [];
    let best = 0;
    for (const [idx, [sc, mask]] of score) {
      const it = this.items[idx];
      const cov = popcount(mask);
      let s = sc;
      if (nq.length >= 4) {
        if (it.normTitle.includes(nq)) s += 8;
        else if (it.normBody.includes(nq)) s += 3;
      }
      if (it.kind === 'law' && DOC_PRIORITY.includes(it.docId)) s *= 1.05;
      res.push({ it, s, cov });
      if (cov > best) best = cov;
    }
    res.sort((a, b2) => b2.cov - a.cov || b2.s - a.s);
    return { items: res.map((r) => r.it), terms: allTerms, coverage: best / qt.length };
  }

  // ---------- поиск по описанию ситуации ----------
  // «человек в маске убегал от полиции и стрелял» → запрос режется на понятия (эпизоды),
  // бытовые слова переводятся в юридические, каждое понятие оценивается отдельно (0..1):
  // попадание в заголовок состава — 1, совпадение в тексте — меньше. Сумма по понятиям
  // поднимает статьи, покрывающие несколько эпизодов, а лучшая статья каждого эпизода
  // гарантированно попадает в первую десятку.

  /** Строгое расширение: та же основа или очень близкая форма (без «прохожего → прохождения»). */
  expandStrict(tok) {
    const s = stem(tok);
    const out = new Map();
    if (this.post.has(s)) out.set(s, 1);
    if (tok !== s && this.post.has(tok)) out.set(tok, 1);
    if (s.length >= 4) {
      let lo = 0, hi = this.terms.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.terms[mid] < s) lo = mid + 1; else hi = mid; }
      for (let i = lo, n = 0; i < this.terms.length && this.terms[i].startsWith(s) && n < 30; i++, n++) {
        const t = this.terms[i];
        if (!out.has(t) && t.length - s.length <= 2) out.set(t, 0.9);
      }
    }
    if (!out.size && s.length >= 5 && !/\d/.test(s)) {
      for (const t of this.terms) {
        if (Math.abs(t.length - s.length) > 1 || t[0] !== s[0]) continue;
        if (damerau(s, t, 1) <= 1) out.set(t, 0.6);
      }
    }
    return out;
  }

  situational(q, filter) {
    const nq = norm(q);
    // «оружия не было», «денег нет» — отрицание: слово не эпизод
    const negated = new Set([...nq.matchAll(/([a-zа-яё]+)\s+(?:не было|не оказалось|нет)(?![а-яё])/g)].map((m) => m[1]));
    const raw = tokens(q).filter((t) => !STOP.has(t) && !SIT_STOP.has(t) && t.length > 1 && !/^\d/.test(t) && !negated.has(t));
    const N = this.items.length;
    const k1 = 1.2, b = 0.6;
    const concepts = [];
    const seen = new Set();
    const add = (label, rule, selfTok) => {
      const exp = new Map();
      if (selfTok) {
        for (const [t, m] of this.expandStrict(selfTok)) exp.set(t, m);
        for (const syn of SYNONYMS[selfTok] || []) for (const [t, m] of this.expandStrict(syn)) if (!exp.has(t)) exp.set(t, m * 0.85);
      }
      if (rule) for (const w of rule.words) for (const [t, m] of this.expandStrict(w)) if (!exp.has(t)) exp.set(t, m * 0.95);
      if (!exp.size && !(rule && rule.title)) return;
      const key = rule ? 'r:' + rule.label : [...exp.keys()].sort().join('|');
      if (seen.has(key)) return; // «убегал … сбежал» — одно понятие
      seen.add(key);
      concepts.push({ label, exp, title: rule ? rule.title : null, slang: !!rule, mod: !!(rule && rule.mod), secondary: !!(rule && rule.secondary), needs: rule && rule.needs, needsWord: rule && rule.needsWord });
    };
    const over = new Set();
    for (const ph of SIT_PHRASES) if (ph.re.test(nq) && (!ph.needsAny || ph.needsAny.test(nq))) { add(ph.label, ph, null); for (const o of ph.over || []) over.add(o); }
    for (const tok of raw) {
      const r = situationWords(tok);
      add(r ? r.label : tok, r, !r || r.self ? tok : null);
    }
    if (!concepts.length) return null;
    // «убежал» без полиции/розыска в описании — не побег от сотрудников, а просто действие: только уточнение
    for (const c of concepts) {
      if (!c.needs) continue;
      const ok = concepts.some((o) => o !== c && c.needs.test(o.label)) || (c.needsWord && raw.some((t) => c.needsWord.test(t)));
      if (!ok) c.mod = true;
    }
    // фраза уточнила общее понятие («угнал патрульную машину» → не просто угон; «уехал из части» → не побег): общее убираем
    for (let i = concepts.length - 1; i >= 0; i--) if (over.has(concepts[i].label)) concepts.splice(i, 1);
    // «оружие», «штраф», «лицензия» — предмет, а не действие: при явном составе («выбросил пистолет» — улики) только уточняют
    if (concepts.some((c) => c.title && !c.mod && !c.secondary)) for (const c of concepts) if (c.secondary) c.mod = true;

    const total = new Map(); // idx -> {s, strong:Set}
    const allTerms = new Set();
    const best = [];
    for (const c of concepts) {
      const body = new Map();
      for (const [term, mult] of c.exp) {
        allTerms.add(term);
        const plist = this.post.get(term);
        const idf = Math.log(1 + (N - plist.size + 0.5) / (plist.size + 0.5));
        for (const [idx, w] of plist) {
          const tfn = (w * (k1 + 1)) / (w + k1 * (1 - b + (b * this.items[idx].len) / this.avgLen));
          const v = idf * tfn * mult;
          if (v > (body.get(idx) || 0)) body.set(idx, v); // макс по формам одного понятия
        }
      }
      let max = 0;
      for (const v of body.values()) if (v > max) max = v;
      const sc = new Map();
      for (const [idx, v] of body) {
        const r = v / max;
        sc.set(idx, r * r * 0.7); // квадрат — слабые совпадения почти не влияют
      }
      if (c.title) {
        for (const it of this.items) if (c.title.test(it.normTitle.slice(0, 160))) sc.set(it.idx, 1);
      }
      let strongDf = 0;
      for (const v of sc.values()) if (v >= 0.5) strongDf++;
      if (!sc.size) continue;
      // редкие (точные) понятия весят больше общих вроде «сотрудник»
      const weight = 0.55 + 0.45 * Math.min(1, Math.log(1 + N / Math.max(1, strongDf)) / Math.log(1 + N / 2));
      let bestIdx = -1, bestV = 0;
      for (const [idx, v] of sc) {
        const it = this.items[idx];
        if (filter && !filter(it)) continue;
        let e = total.get(idx);
        if (!e) total.set(idx, (e = { s: 0, strong: new Set() }));
        e.s += v * weight;
        if (v >= 0.5) { e.strong.add(c.label); if (!c.mod) e.main = (e.main || 0) + 1; }
        const vb = v * (isOffense(it) ? 1.4 : 1) * (it.kind === 'rule' ? 0.7 : 1);
        if (vb > bestV) { bestV = vb; bestIdx = idx; }
      }
      if (bestIdx >= 0 && bestV >= 0.5 && !c.mod) best.push({ idx: bestIdx, label: c.label, slang: c.slang });
    }
    const res = [];
    for (const [idx, e] of total) {
      const it = this.items[idx];
      let s = e.s;
      if (isOffense(it)) s *= 1.3; // ищем, что вменить — составы с наказанием важнее
      if (it.kind === 'rule') s *= 0.75;
      else if (!DOC_PRIORITY.includes(it.docId)) s *= 0.85;
      if (!e.strong.size) s *= 0.5;
      else if (!e.main && concepts.some((c) => !c.mod)) s *= 0.45; // только «сотрудник»/«машина» — мимо сути
      else s *= 1 + 0.35 * Math.max(0, (e.main || 0) - 1) + 0.1 * (e.strong.size - (e.main || 0)); // несколько эпизодов сразу; уточнения — слабее
      res.push({ it, s, why: e.strong });
    }
    res.sort((a, b2) => b2.s - a.s);
    // разнообразие: лучшая статья каждого эпизода — в первой десятке
    const top = new Set(res.slice(0, 10).map((r) => r.it.idx));
    for (const { idx: bi } of best) {
      if (top.has(bi)) continue;
      const pos = res.findIndex((r) => r.it.idx === bi);
      if (pos > 0) { const [r] = res.splice(pos, 1); res.splice(Math.min(9, res.length), 0, r); top.add(bi); }
    }
    // хвост из случайных слабых совпадений не нужен
    const cut = res.length ? res[0].s * 0.12 : 0;
    const kept = res.filter((r, i) => i < 10 || r.s >= cut);
    const why = new Map(kept.map((r) => [r.it.idx, [...r.why]]));
    return {
      items: kept.map((r) => r.it), terms: allTerms, why, coverage: 1,
      concepts: concepts.map((c) => ({ label: c.label, slang: c.slang, mod: c.mod })),
      // лучшая статья каждого эпизода — для разбора «угнал, убегал и стрелял» по частям
      episodes: best.filter((b) => b.slang && why.has(b.idx)).map((b) => ({ label: b.label, it: this.items[b.idx] })),
    };
  }

  /** Номера статей внутри фразы: «арестовал 10.5 в кпз», «ук 12.8 и 17.6 при задержании». */
  extractRefs(q) {
    const words = norm(q)
      .replace(/([a-zа-я])(\d)/g, '$1 $2')
      .replace(/[«»"',;:()]/g, ' ')
      .split(/\s+/).filter(Boolean);
    const refs = [], rest = [];
    const used = new Set();
    const isArt = (w) => /^(ст|ст\.|статья|статье|статьи|статью)$/.test(w);
    for (let i = 0; i < words.length; i++) {
      const w = words[i].replace(/\.$/, '');
      const dotted = /^\d+(\.\d+)+$/.test(w);
      const prev = words[i - 1] || '';
      const prevDoc = i > 0 && !used.has(i - 1) && /^[a-zа-я]{1,6}$/.test(prev) ? this.resolveAlias(prev) : null;
      if (!dotted && !(/^\d+$/.test(w) && (prevDoc || isArt(prev)))) continue;
      let doc = prevDoc;
      if (prevDoc) used.add(i - 1);
      else {
        const next = words[i + 1] || '';
        const nd = /^[a-zа-я]{1,6}$/.test(next) && next !== 'в' && next !== 'и' ? this.resolveAlias(next) : null;
        if (nd) { doc = nd; used.add(i + 1); }
      }
      if (isArt(prev)) used.add(i - 1);
      used.add(i);
      refs.push({ doc, num: w, part: null });
    }
    if (!refs.length) return null;
    words.forEach((w, i) => { if (!used.has(i)) rest.push(w); });
    return { refs, rest: rest.join(' ') };
  }

  /** Главная точка входа. filter(item) → bool */
  search(query, filter) {
    const q = query.trim();
    if (!q) return { items: [], terms: new Set(), mode: 'empty' };
    const attempt = (qq) => {
      const words = norm(qq).replace(/[.]/g, '').trim().split(/\s+/);
      if (words.length === 1) {
        const d = this.resolveAlias(words[0]);
        if (d) return { items: [], terms: new Set(), mode: 'doc', doc: d, coverage: 1 };
      }
      const ref = this.parseRef(qq);
      if (ref) {
        let items = this.findRef(ref);
        if (filter) items = items.filter(filter);
        if (items.length) return { items, terms: new Set(), mode: 'ref', ref, coverage: 1 };
      }
      // «арестовал 10.5 в кпз» — номер внутри фразы: сама статья наверх, остальное — как контекст
      const emb = this.extractRefs(qq);
      if (emb) {
        const refItems = [];
        for (const rf of emb.refs) {
          let found = this.findRef(rf).filter((it) => it.num === rf.num);
          if (filter) found = found.filter(filter);
          if (!rf.doc) found = found.slice(0, 1); // без кодекса — по приоритету (УК → АК → ДК …)
          for (const it of found) if (!refItems.includes(it)) refItems.push(it);
        }
        if (refItems.length) {
          // «арестовал … в кпз» — служебные слова, искать по ним нечего (их подхватит памятка)
          const restContent = tokens(emb.rest).filter((t) => !STOP.has(t) && !SIT_STOP.has(t) && t.length > 1 && !/^\d/.test(t));
          const more = restContent.length ? textOrSituation(emb.rest) : null;
          const items = [...refItems, ...(more ? more.items.filter((it) => !refItems.includes(it)) : [])];
          return {
            items, refItems, rest: emb.rest, terms: more ? more.terms : new Set(), why: more && more.why,
            concepts: more && more.concepts, mode: 'context', coverage: 1,
          };
        }
      }
      return textOrSituation(qq);
    };
    // длинное описание ситуации или «бытовые» слова → поиск по понятиям
    const textOrSituation = (qq) => {
      const content = tokens(qq).filter((t) => !STOP.has(t) && !SIT_STOP.has(t) && t.length > 1 && !/^\d/.test(t));
      const phrase = SIT_PHRASES.some((p) => p.re.test(norm(qq)));
      const hasSlang = content.some((t) => situationWords(t));
      const one = content.length === 1 && situationWords(content[0]);
      const oneStrong = one && one.title && !one.mod && !this.post.has(content[0]); // само слово есть в законах — справится полнотекстовый
      if (phrase || content.length >= 3 || (hasSlang && content.length >= 2) || oneStrong) {
        const sres = this.situational(qq, filter);
        if (sres && sres.items.length) return { ...sres, mode: 'situation' };
      }
      const res = { ...this.fullText(qq, filter), mode: 'text' };
      // одно «бытовое» слово («теракт», «маска»): статья с этим понятием в названии — наверх,
      // иначе её обгоняют правила, где слово просто часто встречается
      if (one && one.title) {
        let hit = res.items.slice(0, 60).filter((it) => it.kind === 'law' && one.title.test(it.normTitle.slice(0, 160)));
        if (!hit.length) hit = this.items.filter((it) => it.kind === 'law' && (!filter || filter(it)) && one.title.test(it.normTitle.slice(0, 160)));
        if (hit.length) res.items = [...hit.slice(0, 3), ...res.items.filter((it) => !hit.slice(0, 3).includes(it))];
      }
      return res;
    };
    let r = attempt(q);
    const fixed = fixLayout(q);
    if (fixed && fixed !== norm(q)) {
      const r2 = attempt(fixed);
      const better = (r2.mode === 'ref' || r2.mode === 'doc') && r.mode === 'text';
      if ((r2.items.length || r2.mode === 'doc') && (better || !r.items.length || r2.coverage > r.coverage)) {
        r = { ...r2, layoutFixed: fixed };
      }
    }
    return r;
  }
}

// ---------------- утилиты ----------------

export function cmpNum(a, b) {
  const pa = a.split('.'), pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = parseFloat(pa[i] ?? '-1'), y = parseFloat(pb[i] ?? '-1');
    if (x !== y) return (isNaN(x) ? 0 : x) - (isNaN(y) ? 0 : y);
  }
  return 0;
}

function popcount(n) { let c = 0; while (n) { n &= n - 1; c++; } return c; }

function damerau(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[lb];
}

// ---------------- подсветка ----------------

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export { esc };

/** Экранирует текст и подсвечивает слова, чья основа входит в terms. */
export function highlight(text, terms) {
  if (!terms || !terms.size) return esc(text);
  let out = '', last = 0;
  const re = /[A-Za-zА-Яа-яЁё0-9]+(?:[.][0-9]+)*/g;
  let m;
  while ((m = re.exec(text))) {
    const w = norm(m[0]);
    if (w.length >= 2 && (terms.has(stem(w)) || terms.has(w))) {
      out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
  }
  return out + esc(text.slice(last));
}

/** Фрагмент текста статьи вокруг первого совпадения. */
export function snippet(item, terms, len = 170) {
  const parts = item.parts;
  if (!parts.length) return '';
  let bestPart = parts[0], bestPos = -1;
  if (terms && terms.size) {
    outer: for (const p of parts) {
      const re = /[A-Za-zА-Яа-яЁё0-9]+/g;
      let m;
      while ((m = re.exec(p.t))) {
        const w = norm(m[0]);
        if (w.length >= 2 && (terms.has(stem(w)) || terms.has(w))) { bestPart = p; bestPos = m.index; break outer; }
      }
    }
  }
  let t = bestPart.t;
  let start = 0;
  if (bestPos > len * 0.4) start = t.lastIndexOf(' ', bestPos - Math.floor(len * 0.3)) + 1;
  let piece = t.slice(start, start + len);
  if (start + len < t.length) piece = piece.replace(/\s+\S*$/, '') + '…';
  const label = /^ч\.?\s*\d/.test(bestPart.n) || !bestPart.n ? (bestPart.n ? bestPart.n + ' ' : '') : bestPart.n + ': ';
  return { label, html: (start > 0 ? '…' : '') + highlight(piece, terms) };
}
