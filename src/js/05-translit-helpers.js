/* Key normalizer for cross-script verse matching */
function normVerseKey(str) {
  if(!str) return '';
  return str.toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640\u200C\u200D]/g, '')
    .replace(/[،۔؟!,.;:?"'«»()\[\]\-–—/]/g, '')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[هۀۂە]/g, 'ہ')
    .replace(/[āáâ]/g, 'aa')
    .replace(/[īíî]/g, 'ii')
    .replace(/[ūúû]/g, 'uu')
    .replace(/[ñṅ]/g, 'n')
    .replace(/[ṭ]/g, 't')
    .replace(/[ḍ]/g, 'd')
    .replace(/[ṛ]/g, 'r')
    .replace(/[ṣ]/g, 's')
    .replace(/[żẕẓž]/g, 'z')
    .replace(/ṡ|s̱|s̤/g, 's')
    .replace(/[z̤]/g, 'z')
    .replace(/[t̤]/g, 't')
    .replace(/[ḥ]/g, 'h')
    .replace(/[ʿʽ‘']/g, '')
    .replace(/[ʾ’]/g, '')
    .replace(/kh/g, 'x')
    .replace(/\bhua\b/g, 'huaa')
    .replace(/\bkya\b/g, 'kyaa')
    .replace(/\bdava\b/g, 'davaa')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Universal indexed dictionary of all classical verses across all 4 scripts */
const KNOWN_VERSES = {};
function registerKnownVerse(obj) {
  if(!obj) return;
  const entry = {
    ur: obj.ur || '',
    hi: obj.hi || '',
    ro: obj.ro || '',
    ascii: obj.ascii || ''
  };
  ['ur', 'hi', 'ro', 'ascii'].forEach(k => {
    if(obj[k]) {
      const nk = normVerseKey(obj[k]);
      if(nk) KNOWN_VERSES[nk] = entry;
    }
  });
}

// Index all exercises lines (226 lines across 24 ghazals)
EXERCISES_DATA.forEach(ex => {
  if(ex.lines) ex.lines.forEach(l => registerKnownVerse(l));
});

// Index the extended Ghalib corpus too, so Scan/Compose use its verified
// ur/hi/ro instead of regenerating (lossy) transliteration for these lines.
GHALIB_EXT_DATA.forEach(g => {
  if(g.lines) g.lines.forEach(l => registerKnownVerse(l));
});

// Index the extended Mir corpus too, for the same reason as the Ghalib block above.
MIR_EXT_DATA.forEach(g => {
  if(g.lines) g.lines.forEach(l => registerKnownVerse(l));
});

// The poet collections: only the hand-checked ghazals (their Roman is verified) are known verses, as the old "More Poets" were.
// Rekhta's own Roman is not registered: typed lines keep Pritchett's spelling (ʿishq, imtiḥāñ, āge) wherever she has one.
poetCollections().forEach(([, items]) => items.forEach(g => {
  if(g.verified && g.lines) g.lines.forEach(l => registerKnownVerse(l));
}));

// Index all family famous verses (25 verses across 12 families)
function indexFamsVerses() {
  try {
    const list = (typeof window !== 'undefined' && window.FAMS) ? window.FAMS : null;
    if(list) {
      list.forEach(f => {
        if(f.gz) {
          f.gz.forEach(g => {
            registerKnownVerse({ ur: g.ur, hi: g.hi, ro: g.ro, ascii: g.ascii });
            if(g.ascii2) registerKnownVerse({ ur: g.ur2, hi: g.hi2, ro: g.ro2, ascii: g.ascii2 });
          });
        }
      });
    }
  } catch(e){}
}

/* Transliteration helpers for novel/arbitrary inputs */
/* Arabic script as Urdu, Punjabi and Saraiki write it: the main block plus Arabic Supplement (ݨ ݪ ݙ) and Extended-A (ࣇ) */
const AR_RANGE = '\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF';
const AR_SCRIPT = new RegExp('[' + AR_RANGE + ']');
/* Punjabi and Saraiki letters. The parser patch's table (PUE_EXTRA_LETTERS, pritchett_scripts/ghalib.js) gives each its ASCII,
   Devanagari and Roman; three have a second spelling (ڻ ṇ, Saraiki's and Sindhi's; ࣇ ḷ, Unicode's newer; ڏ d̤, Sindhi's), and
   each falls back to a Persian letter (Fārsī output has none of them). */
const PA_ALT = { 'ڻ': 'ݨ', 'ࣇ': 'ݪ', 'ڏ': 'ݙ' };
const PA_FA = { 'ݨ': 'ن', 'ݪ': 'ل', 'ٻ': 'ب', 'ڄ': 'ج', 'ݙ': 'د', 'ڳ': 'گ' };
const PA_LETTERS = {};   // letter → { ascii, hi, ro, fa }
(typeof PUE_EXTRA_LETTERS !== 'undefined' ? PUE_EXTRA_LETTERS : []).forEach(([ascii, ur, hi, ro]) => { PA_LETTERS[ur] = { ascii, hi, ro, fa: PA_FA[ur] }; });
Object.keys(PA_ALT).forEach(a => { PA_LETTERS[a] = PA_LETTERS[PA_ALT[a]]; });
/* a word with one: no word list has them, so it is read by its letters (a list key drops them: پاݨی is not پای) */
const PA_LETTER = new RegExp('[' + Object.keys(PA_LETTERS).join('') + ']');
const PA_LETTER_ALL = new RegExp(PA_LETTER.source, 'g');
const paMap = field => Object.fromEntries(Object.entries(PA_LETTERS).map(([u, x]) => [u, x[field]]));
/* Devanagari -> Pritchett ASCII. A consonant with no vowel sign has the inherent a, dropped as Hindi drops it: at a word's end,
   and between a vowel and a consonant that has its own vowel (समझना samajhnā, मोहब्बत mohabbat, नैनन nainan, लड़की laṛkī), the rule
   urduGuessAscii reads Urdu by. ृ / ऋ ri, ज्ञ gy (gyān, as it is said), the visarga silent (दुःख dukh), ॐ om, the avagraha dropped.
   ण stays n (Hindi गुण is Urdu گن); ळ and Sindhi's implosive letters are the parser patch's (pritchett_scripts/ghalib.js). */
const DEV_CONS = {
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'n',
  'च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n',
  'ट':';t','ठ':';th','ड':';d','ढ':';dh','ण':'n',
  'त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m',
  'य':'y','र':'r','ल':'l','व':'v',
  'श':'sh','ष':'sh','स':'s','ह':'h',
  'ळ':'.l','ॿ':'.b','ॼ':'.j','ॾ':'.d','ॻ':'.g'
};
const DEV_NUKTA = { 'क':'q','ख':';x','ग':';g','ज':'z','ड':';r','ढ':';rh','फ':'f' };
const DEV_VOWEL = { 'अ':'a','आ':'aa','इ':'i','ई':'ii','उ':'u','ऊ':'uu','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऋ':'ri','ऑ':'o','ॐ':'om' };
const DEV_MATRA = { 'ा':'aa','ि':'i','ी':'ii','ु':'u','ू':'uu','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ॉ':'o' };
function devToAscii(str) {
  if(!str) return '';
  /* precomposed nukta letters (क़ ड़ …) are decomposed first, so one rule reads a base letter and its nukta */
  const s = str.normalize('NFD').replace(/ऽ/g, '');
  let out = '', seg = [];
  const isC = x => x && x.c != null, isV = x => x && x.v != null;
  const flush = () => {
    const vow = seg.map((x, k) => !isC(x) ? null : x.m != null ? x.m : (k === seg.length - 1 ? '' : 'a'));
    const voiced = j => isC(seg[j]) && (isV(seg[j + 1]) || !!vow[j]);
    for (let k = seg.length - 1; k >= 0; k--) {
      if (vow[k] !== 'a') continue;
      const before = seg[k - 1], after = seg[k + 1];
      const vowelBefore = before && (isV(before) || (vow[k - 1] != null && vow[k - 1] !== ''));
      if (vowelBefore && isC(after) && voiced(k + 1)) vow[k] = '';
    }
    seg.forEach((x, k) => { out += isV(x) ? x.v : x.c + (vow[k] === 'A' ? 'a' : (vow[k] || '')); });
    seg = [];
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], next = s[i + 1] || '', last = seg[seg.length - 1];
    if (ch === 'ज' && next === '्' && s[i + 2] === 'ञ') { seg.push({ c: 'gy' }); i += 2; continue; }
    if (DEV_CONS[ch]) {
      if (next === '़') { seg.push({ c: DEV_NUKTA[ch] || DEV_CONS[ch] }); i++; } else seg.push({ c: DEV_CONS[ch] });
      continue;
    }
    if (ch === '़') continue;
    if (DEV_MATRA[ch]) { if (isC(last) && last.m == null) last.m = DEV_MATRA[ch]; else seg.push({ v: DEV_MATRA[ch] }); continue; }
    if (ch === '्') { if (isC(last)) last.m = ''; continue; }
    if (DEV_VOWEL[ch]) { seg.push({ v: DEV_VOWEL[ch] }); continue; }
    if (ch === 'ं' || ch === 'ँ') {   // the nasal: after a bare consonant it says that consonant's a (रंग rang, कंत kant)
      const bare = isC(last) && last.m == null;
      if (bare) last.m = 'A';
      /* after a short vowel it is a written n (rang, kintu); after a long one the nūn ghunna (āñkh, kahāñ, meñ) */
      const short = bare || (isC(last) && /^[aiu]$/.test(last.m)) || (isV(last) && /^[aiu]$/.test(last.v));
      seg.push({ v: short && /^[कखगघचछजझटठडढतथदधपफबभ]/.test(next) ? 'n' : ';n' }); continue;
    }
    if (ch === 'ः') continue;
    flush(); out += ch;
  }
  flush();
  return out;
}

/* ---- Casual typed Roman (no diacritics): ishq, gham, aaj, mohabbat, ye, vo, na ----
   Most people type Roman without ā ī ū ḳh ġh ʿ, so a typed word is looked up by a folded key in ROMAN_CASUAL_MAP (built from
   every known ghazal word, most frequent spelling wins; see scripts/build_app.py, whose _casual_key this mirrors). Words typed
   WITH Pritchett's marks are left to the letter rules, which read them exactly. */
const CASUAL_ALIAS = { ye: 'yih', vo: 'vuh', wo: 'vuh', pe: 'pah', toh: 'to',   // toh: Indian casual typing; Dakshina (Pakistani typists) never writes it
  keh: 'kih', dile: 'dil-e', kahi: 'kahii;N', nahi: 'nahii;N',
  kubra: 'kubr;aa', kubraa: 'kubr;aa', sughra: '.su;Gr;aa', sughraa: '.su;Gr;aa', uzma: '((u:zm;aa', uzmaa: '((u:zm;aa',
  musa: 'muus;aa', musaa: 'muus;aa', fatwa: 'fatv;aa', fatwaa: 'fatv;aa', taqwa: 'taqv;aa', taqwaa: 'taqv;aa',
  adna: 'adn;aa', adnaa: 'adn;aa', yahya: 'ya;hy;aa', yahyaa: 'ya;hy;aa', mujtaba: 'mujtab;aa', mujtabaa: 'mujtab;aa',
  murtaza: 'murta:z;aa', murtazaa: 'murta:z;aa',
  hum: 'ham', humein: 'hame;N', humne: 'ham ne', unko: 'un ko', inko: 'in ko', usko: 'us ko', isko: 'is ko',
  aake: 'aa ke', jaake: 'jaa ke', hoke: 'ho ke', karke: 'kar ke',
  gayen: 'ga))ii;N', gayein: 'ga))ii;N',
  gi: 'gii', ge: 'ge',   // the future's -gī -ge written apart (ho gi, kare ge): Pritchett joins them, so the list's only gi / ge is gaʾī / gaʾe,
                         // which Dakshina's typists write gayi / gaye (گی is typed gi 51 times, گئی never)
  gaaye: 'gaa))e', gaae: 'gaa))e', gaayi: 'gaa))ii', gaayee: 'gaa))ii',
  roye: 'ro))e',
  dhoyi: 'dho))ii', dhoyee: 'dho))ii',
  soyi: 'so))ii', soyee: 'so))ii',
  khoyi: 'kho))ii', khoyee: 'kho))ii',
  boye: 'bo))e', boyi: 'bo))ii', boyee: 'bo))ii',
  huyein: 'huu))ii;N', huyen: 'huu))ii;N',   // hu))ii;N parses as ہئیں
  chaaye: 'chaa))e', chaye: 'chaa))e',
  raaye: 'raa))e', raye: 'raa))e',
  bhaayi: 'bhaa))ii',
  bataayi: 'bataa))ii', batayi: 'bataa))ii', bataayee: 'bataa))ii',
  bulaayee: 'bulaa))ii',
  samaaye: 'samaa))e', samaye: 'samaa))e',
  baDe: 'ba;Re',
  faayda: 'faa))idah', faeda: 'faa))idah', fayda: 'faa))idah',
  harchand: 'har-chand',
  garchi: 'garchih', garche: 'garchih',
  jag: 'jag',
  ghat: 'gha;t', ghaat: 'ghaa;t', nain: 'nain',
  humko: 'ham ko', tumko: 'tum ko', jinko: 'jin ko', jinki: 'jin kii', jinke: 'jin ke', unki: 'un kii', unke: 'un ke', inki: 'in kii', inke: 'in ke',
  /* Braj (bhajan, qavvālī, kāfī): the possessive mora, more, mori (my) no list has (Pritchett's loose mora is moṛā, turned); tohe (to you) */
  mora: 'moraa', more: 'more', mori: 'morii', tohe: 'tohe', bhayi: 'bha))ii',   // bhayi: Braj bhaī, became (bhaayi is bhāʾī, brother)
  maharaj: 'mahaaraaj', maharaja: 'mahaaraajaa' };
function casualKey(s, level) {   // level 0 strict (long vowels kept), 1 loose, 2 lax (also o~u, e~i): mirrors _casual_key in build_app.py
  s = s.normalize('NFC').toLowerCase().replace(/ć/g, 'ch').replace(/[āáâ]/g, 'aa').replace(/[īíî]/g, 'ii').replace(/[ūúû]/g, 'uu').replace(/ee/g, 'ii').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/;g/g, 'gh').replace(/;x/g, 'kh').replace(/[;.:()'’‘ʿʾ-]/g, '').replace(/oo/g, 'uu').replace(/w/g, 'v');
  if (level >= 1) s = s.replace(/aa/g, 'a').replace(/ii/g, 'i').replace(/uu/g, 'u');
  if (level >= 2) s = s.replace(/o/g, 'u').replace(/e/g, 'i');
  return level >= 1 ? s.replace(/(.)\1+/g, '$1') : s.replace(/([^aiu])\1+/g, '$1');
}
/* ROMAN_CASUAL_MAP[level]: casual key → the corpora's spelling, rebuilt from each spelling's frequency (ASCII_FREQ, in the order the
   build met them) by scripts/build_app.py's own rules: per key the most frequent spelling (on a tie, the first met); a strict
   (level 0) entry only when it is at least 10% of its loose group. tests/packed_data.js checks it against the build's digest. */
const ASCII_FREQ = /*@@ASCII_FREQ@@*/;
const ROMAN_CASUAL_DIGEST = /*@@ROMAN_CASUAL_DIGEST@@*/;
function buildCasualMap(freq) {
  const best = [{}, {}, {}], loose = {};
  Object.keys(freq).forEach(a => {
    const c = freq[a];
    for (let lv = 0; lv < 3; lv++) {
      const k = casualKey(a, lv), b = best[lv][k];
      if (!b || c > b[1]) best[lv][k] = [a, c];
      if (lv === 1) loose[k] = (loose[k] || 0) + c;
    }
  });
  const map = best.map(m => { const o = {}; for (const k in m) o[k] = m[k][0]; return o; });
  for (const k0 in best[0]) if (best[0][k0][1] < 0.1 * (loose[casualKey(best[0][k0][0], 1)] || 0)) delete map[0][k0];
  return map;
}
const ROMAN_CASUAL_MAP = buildCasualMap(ASCII_FREQ);
const CASUAL_SPECIAL = /[ḥṣẓżẕṡṭḍṛġḳʿʾñ;:()]|\u0324/;   // spelled with marks (or already ASCII): the letter rules read these exactly
const CASUAL_CAPITAL = /(?<=[a-zāīūñ'])[TRDNHSZ]/;   // a capital inside a word marks a letter (baRi ṛ, roTi ṭ): the scorer below reads it
function casualLookup(plain, minLv, maxLv) {   // levels minLv..maxLv (default all three)
  if (typeof ROMAN_CASUAL_MAP === 'undefined') return null;
  for (let lv = minLv || 0; lv <= (maxLv == null ? 2 : maxLv); lv++) {
    const k = casualKey(plain, lv);
    if (Object.prototype.hasOwnProperty.call(ROMAN_CASUAL_MAP[lv], k)) return ROMAN_CASUAL_MAP[lv][k];
  }
  return null;
}

/* ---- How a casual typist spells a word: one scorer in place of per-word aliases ----
   A typed word no list matches as typed is looked for among every spelling of Pritchett's corpora (ASCII_FREQ, with its count)
   and of the poets' list, under typing variants of its key (d or D for ṛ, g for ġh, k for q, f for ph, j for z, ai for e, au for
   o, eh for ah, a final -a for a silent -ah, kh for ḳhv) and under its consonant skeleton (vowels dropped: bohot ~ bahut,
   zindgi ~ zindagī, sheher ~ shahr). Each candidate is scored by typingCost: an alignment of what was typed against the
   candidate's sounds, each sound with the spellings casual typists use for it and what they cost (ā typed a is cheap, a typed aa
   is not; ṛ typed d or r costs a little; a short vowel dropped between consonants, a doubled consonant typed once, a silent ʿain
   or hamza cost little or nothing; a long vowel left out or an ending added costs a lot). A capital inside a word is a mark: T is
   ṭ, D or R is ṛ (or ḍ), N is ñ. Less a little for how common the spelling is. No word is named here: a word the lists have is
   reachable by every casual spelling of it at once. The constants were tuned on Rekhta poets the benchmarks do not score. */
const CASUAL_SCORE = {
  beta: 0.1,      // per log of a spelling's count: how far being common outweighs being closer
  tau: 0.5,       // a typing cost above this is another word, not a casual spelling of this one
  tauCap: 0.3,    // the same for a word with a capital mark (the capital is a precise spelling)
  strong: 0.7,    // a list match as typed gives way only when what was typed contradicts it this clearly (chaand: chāñd, not chand)
  margin: 0.5,    //   and the other spelling is this much closer
  poetsN: 3, poets: 0.1,   // the poets' list has no counts: a spelling of it counts as a few uses, a little behind Pritchett's
  tie: 0.15,       // two spellings typed this nearly as closely are a tie: how common each word is today decides (WORD_FREQ,
  tieBands: 2,    //   when one is this many log2 bands commoner: 8 times; Pritchett's counts are classical)
  rule: 0.05,     // an inflection rule's spelling (no list confirms it) is a little behind a list word as close
  skelMax: 40     // how many of one consonant skeleton's spellings are scored, commonest first
};
/* the sounds of an ASCII spelling, as a typist hears them: one token per letter (ḳh, ā, ṛ, ʿ ...); a final -ah is a + silent h */
const ASCII_SOUNDS = [[';xv', 'ḳh v'], [';x', 'ḳh'], [';g', 'ġh'], [';th', 'ṭh'], [';t', 'ṭ'], [';dh', 'ḍh'], [';d', 'ḍ'], [';rh', 'ṛh'], [';r', 'ṛ'],
  [':t', 't̤'], [';s', 'ṡ'], ['.s', 'ṣ'], [';z', 'ż'], ['.z', 'ẓ'], [':z', 'z̤'], [';h', 'ḥ'], ['((', 'ʿ'], ['))', 'ʾ'], [';n', 'ñ'], [';aa', 'ā'],
  ['chh', 'chh'], ['ch', 'ch'], ['kh', 'kh'], ['gh', 'gh'], ['sh', 'sh'], ['zh', 'zh'], ['ph', 'ph'], ['bh', 'bh'], ['th', 'th'], ['dh', 'dh'],
  ['jh', 'jh'], ['aa', 'ā'], ['ii', 'ī'], ['uu', 'ū'], ['ai', 'ai'], ['au', 'au']];
const _asciiSounds = new Map();
function asciiSounds(ascii) {
  let out = _asciiSounds.get(ascii);
  if (out) return out;
  const s = String(ascii).replace(/;([A-Z])/g, (m, x) => ';' + x.toLowerCase()).replace(/-/g, '');
  out = [];
  for (let i = 0; i < s.length;) {
    const hit = ASCII_SOUNDS.find(([p]) => s.startsWith(p, i));
    if (hit) { out.push(...hit[1].split(' ')); i += hit[0].length; }
    else { if (!/[';:.]/.test(s[i])) out.push(s[i]); i++; }
  }
  if (out.length > 1 && out[out.length - 1] === 'h' && out[out.length - 2] === 'a') out[out.length - 1] = 'h̥';   // the silent final h
  _asciiSounds.set(ascii, out);
  return out;
}
const SOUND_VOWEL = { a: 1, ā: 1, i: 1, ī: 1, u: 1, ū: 1, e: 1, ai: 1, o: 1, au: 1 };
/* how each sound is typed and what that costs: 0 as expected, ~0.3 a common casual spelling, ~1 another letter */
const SOUND_TYPED = {
  'ā': [['aa', 0], ['a', 0.15], ['A', 0.1]], 'a': [['a', 0], ['aa', 0.7], ['e', 0.8], ['u', 1], ['i', 1], ['o', 1]],
  'ī': [['ii', 0], ['ee', 0], ['i', 0.1], ['ie', 0.4], ['y', 0.5], ['e', 0.7], ['ey', 0.6]], 'i': [['i', 0], ['e', 0.6], ['ee', 0.6], ['y', 0.6], ['a', 1], ['u', 1]],
  'ū': [['uu', 0], ['oo', 0], ['u', 0.15], ['o', 0.5], ['ou', 0.5]], 'u': [['u', 0], ['o', 0.4], ['oo', 0.6], ['a', 1], ['i', 1]],
  'e': [['e', 0], ['ai', 0.45], ['ay', 0.5], ['ae', 0.5], ['ei', 0.5], ['ee', 0.8], ['i', 0.8]],
  'ai': [['ai', 0], ['ay', 0.3], ['e', 0.4], ['ae', 0.4], ['ei', 0.4]],
  'o': [['o', 0], ['oo', 0.5], ['u', 0.45], ['ou', 0.5], ['au', 0.6], ['ow', 0.6]],
  'au': [['au', 0], ['ou', 0.3], ['aw', 0.3], ['o', 0.4], ['ow', 0.4]],
  'ḳh': [['ḳh', 0], ['kh', 0], ['x', 0.1], ['k', 0.8]], 'ġh': [['ġh', 0], ['gh', 0], ['g', 0.35]], 'q': [['q', 0], ['k', 0.35]], 'k': [['k', 0], ['q', 0.6], ['c', 0.6]],
  'kh': [['kh', 0], ['k', 0.5]], 'gh': [['gh', 0], ['g', 0.5]], 'ph': [['ph', 0], ['f', 0.3]], 'f': [['f', 0], ['ph', 0.4]],
  'bh': [['bh', 0], ['b', 0.5]], 'th': [['th', 0], ['t', 0.5]], 'dh': [['dh', 0], ['d', 0.5]], 'jh': [['jh', 0], ['j', 0.5]],
  'chh': [['chh', 0], ['ch', 0.35], ['cch', 0.2], ['c', 0.7]], 'ch': [['ch', 0], ['c', 0.5]], 'sh': [['sh', 0], ['s', 0.6]], 'zh': [['zh', 0], ['z', 0.4], ['j', 0.5]],
  'ṭ': [['ṭ', 0], ['T', 0], ['t', 0.3]], 'ṭh': [['ṭh', 0], ['Th', 0], ['th', 0.3], ['t', 0.7]], 't̤': [['t', 0], ['T', 0.6]], 't': [['t', 0], ['T', 0.7]],
  'ḍ': [['ḍ', 0], ['D', 0], ['d', 0.3]], 'ḍh': [['ḍh', 0], ['Dh', 0], ['dh', 0.3]], 'd': [['d', 0], ['D', 0.7]],
  'ṛ': [['ṛ', 0], ['R', 0], ['D', 0.05], ['r', 0.3], ['d', 0.35]], 'ṛh': [['ṛh', 0], ['Rh', 0], ['Dh', 0.05], ['rh', 0.3], ['dh', 0.35]], 'r': [['r', 0], ['R', 0.7]],
  'ṡ': [['ṡ', 0], ['s', 0], ['S', 0.2]], 'ṣ': [['ṣ', 0], ['s', 0], ['S', 0.2]], 's': [['s', 0], ['S', 0.5]],
  'ż': [['ż', 0], ['ẕ', 0], ['z', 0], ['Z', 0.2], ['j', 0.6]], 'ẓ': [['ẓ', 0], ['z', 0], ['Z', 0.2], ['j', 0.6]], 'z̤': [['z', 0], ['Z', 0.2], ['j', 0.6]], 'z': [['z', 0], ['Z', 0.5], ['j', 0.6]],
  'ḥ': [['ḥ', 0], ['h', 0], ['H', 0.1]], 'h': [['h', 0], ['H', 0.5]], 'h̥': [['h', 0]],
  'ʿ': [['ʿ', 0], ["'", 0], ['.', 0]], 'ʾ': [['ʾ', 0], ["'", 0], ['.', 0], ['y', 0.15], ['i', 0.4]],
  'ñ': [['ñ', 0], ['n', 0], ['N', 0], ['m', 0.5]], 'n': [['n', 0], ['N', 0.5], ['m', 0.5]],
  'v': [['v', 0], ['w', 0], ['u', 0.6]], 'y': [['y', 0], ['i', 0.3], ['e', 0.5]], 'j': [['j', 0], ['z', 0.7]]
};
/* a sound the typist left out */
function soundDropped(C, j) {
  const c = C[j], prev = C[j - 1], next = C[j + 1];
  if (c === 'ʿ' || c === 'ʾ') return 0;
  if (c === 'h̥') return 0.1;
  if (c === prev && !SOUND_VOWEL[c]) return 0.25;                    // a doubled consonant typed once (mohabat)
  if (c === 'v' && prev === 'ḳh') return 0.15;                       // the silent v of ḳhvāb (khaab)
  if (c === 'ñ') return next ? 0.6 : 0.45;                           // nahi for nahīñ
  if (c === 'a' || c === 'i' || c === 'u') return (prev && !SOUND_VOWEL[prev] && next && !SOUND_VOWEL[next]) ? 0.4 : 0.8;   // a short vowel dropped between consonants (zindgi)
  if (c === 'h' || c === 'ḥ') return 0.6;
  if (c === 'y' && prev && SOUND_VOWEL[prev] && next && SOUND_VOWEL[next]) return 0.3;
  if (c === 'ā' || c === 'ī' || c === 'ū') return next ? 1.3 : 1.6;   // a long vowel left out, worst at the end (paid is not paidā)
  return SOUND_VOWEL[c] ? 0.9 : 1;
}
/* a letter the typist added */
function letterAdded(T, i) {
  const ch = T[i], prevT = T[i - 1];
  if (ch === "'" || ch === '.') return 0;
  if (ch === 'ʿ' || ch === 'ʾ') return 0.1;                          // Rekhta's ʿain / hamza mark, which a list spelling may not write
  if (ch === prevT && !/[aeiouh]/.test(ch)) return 0.4;              // a consonant typed twice (not the h of chh: chhup is not chup)
  if (/[aiue]/.test(ch) && prevT && !/[aeiou]/i.test(prevT) && T[i + 1] && !/[aeiou]/i.test(T[i + 1])) return 0.4;   // a short vowel added (fikar, subah)
  if (/[aeiou]/.test(ch) && i === T.length - 1) return 1.2;          // a final vowel added: an ending, not a spelling
  if (ch === 'y' && prevT && /[aeiou]/.test(prevT) && T[i + 1] && /[aeiou]/.test(T[i + 1])) return 0.2;   // a glide (gaye)
  return 1;
}
/* What people actually type, learned from native speakers' romanizations (Google's Dakshina, scripts/learn_typing.js →
   data/typing_costs.json): for each sound in its context (soundContext) the share of each spelling, and for each added letter
   (letterContext) how often it is extra, as costs on the table's scale. Each cost counts above the sound's likeliest spelling, so
   a word typed as most people type it costs nothing; typingCost takes, sound by sound, the cheaper of this and the hand-written
   table above (which knows the notations no one in Dakshina used: Rekhta's capitals and dots). */
const TYPING_COSTS = /*@@TYPING_COSTS@@*/;
const LEARNED_TYPED = (() => {
  const out = {};
  Object.keys((TYPING_COSTS && TYPING_COSTS.real) || {}).forEach(k => {
    const t = TYPING_COSTS.real[k], lo = Math.min(...Object.values(t));
    out[k] = {};
    Object.keys(t).forEach(x => { out[k][x] = t[x] - lo; });
  });
  return out;
})();
/* a sound in its context: last in the word (#), a vowel before h / ḥ / ʿ (>h), a consonant doubled (=), the v of ḳhv (<ḳh) */
function soundContext(C, j) {
  const c = C[j], next = C[j + 1], prev = C[j - 1];
  if (!next) return c + '#';
  if (SOUND_VOWEL[c] && (next === 'h' || next === 'ḥ' || next === 'ʿ')) return c + '>h';
  if (!SOUND_VOWEL[c] && c === prev) return c + '=';
  if (c === 'v' && prev === 'ḳh') return 'v<ḳh';
  return c;
}
/* a typed letter in its context: last (#), a consonant doubled (=), between two consonants (|cc) or two vowels (|vv) */
function letterContext(T, i) {
  const ch = T[i], p = T[i - 1], n = T[i + 1], isV = x => /[aeiou]/.test(x || '');
  if (i === T.length - 1) return ch + '#';
  if (ch === p && !isV(ch)) return ch + '=';
  if (p && n && !isV(p) && !isV(n)) return ch + '|cc';
  if (p && n && isV(p) && isV(n)) return ch + '|vv';
  return ch;
}
/* the learned cost of typing sound c (in context key) as str ('' = left out); Infinity where the data has nothing */
function learnedTyped(key, c, str) {
  const t = LEARNED_TYPED[key];
  if (t && t[str] != null) return t[str];
  const b = LEARNED_TYPED[c];
  return b && b[str] != null ? b[str] + (key !== c ? 0.1 : 0) : Infinity;
}
function learnedAdded(T, i) {
  const ins = (TYPING_COSTS && TYPING_COSTS.ins) || {}, k = letterContext(T, i);
  return ins[k] != null ? ins[k] : ins[T[i]] != null ? ins[T[i]] + 0.1 : Infinity;
}
/* the cost of typing the sounds C as the letters T */
function typingCost(T, C) {
  const n = T.length, m = C.length, W = n + 1, dp = new Array((m + 1) * W).fill(Infinity);
  dp[0] = 0;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const d = dp[j * W + i];
    if (d === Infinity) continue;
    if (i < n) dp[j * W + i + 1] = Math.min(dp[j * W + i + 1], d + Math.min(letterAdded(T, i), learnedAdded(T, i)));
    if (j === m) continue;
    const c = C[j], next = C[j + 1], key = soundContext(C, j), ways = new Map();
    for (const [str, w0] of SOUND_TYPED[c] || [[c, 0]]) {
      let w = w0;
      if ((c === 'a' || c === 'i') && str === 'e' && (next === 'h' || next === 'ḥ' || next === 'ʿ')) w = 0.25;   // kehna, mehmaan, eʿtibaar
      else if (c === 'a' && str === 'e' && next === 'r' && j === m - 2) w = 0.35;                                // a final -ar typed -er (jidher, ander: a quarter of Dakshina's)
      else if (c === 'ā' && str === 'a' && j === m - 1) w = 0.1;                                                 // a final ā typed a (kya)
      ways.set(str, w);
    }
    [LEARNED_TYPED[key], LEARNED_TYPED[c]].forEach(t => t && Object.keys(t).forEach(str => { if (str) ways.set(str, Math.min(ways.has(str) ? ways.get(str) : Infinity, learnedTyped(key, c, str))); }));
    if (i < n && !ways.has(T[i])) ways.set(T[i], Math.min(1.2, learnedTyped(key, c, T[i])));   // another letter
    ways.forEach((w, str) => {
      if (!T.startsWith(str, i)) return;
      const at = (j + 1) * W + i + str.length;
      dp[at] = Math.min(dp[at], d + w);
    });
    dp[(j + 1) * W + i] = Math.min(dp[(j + 1) * W + i], d + Math.min(soundDropped(C, j), learnedTyped(key, c, '')));
  }
  return dp[m * W + n];
}
/* the typed word as the scorer reads it: long-vowel marks as doubled letters, a capital inside the word kept as a mark */
function typedLetters(piece, keepFirst) {
  const s = String(piece).normalize('NFC').replace(/[āáâ]/g, 'aa').replace(/[īíî]/g, 'ii').replace(/[ūúû]/g, 'uu').replace(/[’‘]/g, "'");
  const rest = s.slice(1).replace(/[A-Z]/g, x => /[TDRNHSZ]/.test(x) ? x : x.toLowerCase());
  return (keepFirst && /[TD]/.test(s[0]) ? s[0] : s[0].toLowerCase()) + rest;
}
/* what typing the sounds C as piece costs. A first capital is a mark (Rekhta's Thanḍī, Dūbtī) or only a capital (Dil, Tum): the
   cheaper reading counts */
function typedCost(piece, C) {
  const a = typingCost(typedLetters(piece), C);
  return /^[TD]/.test(piece) ? Math.min(a, typingCost(typedLetters(piece, true), C)) : a;
}
/* a spelling's consonant skeleton: its lax casual key without vowels, y, h or doubled letters */
function consonantSkeleton(s) { return casualKey(s, 2).replace(/[aeiouy]/g, '').replace(/h/g, '').replace(/(.)\1+/g, '$1'); }
/* the typed word's keys with the casual spellings undone */
function typedKeys(t) {
  const keys = new Set([t.toLowerCase(), t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]);   // Rekhta's dots are evidence for the cost, not for the key
  const alt = (re, to) => [...keys].forEach(k => { const v = k.replace(re, to); if (v !== k) keys.add(v); });
  alt(/ai/g, 'e'); alt(/au|ou|ow/g, 'o'); alt(/e(?=h)/g, 'a'); alt(/a$/, 'ah'); alt(/([aeiou])y(?=[aeiou])/g, '$1');
  alt(/x/g, 'kh'); alt(/g(?!h)/g, 'gh'); alt(/k(?!h)/g, 'q'); alt(/f/g, 'ph'); alt(/j/g, 'z'); alt(/^kh(?=[aeiou])/, 'khv');
  alt(/(?<=.)d(?!h)/g, 'r'); alt(/(?<=.)dh/g, 'rh');
  return [...keys].slice(0, 24);
}
/* How common a word is today, beside Pritchett's classical counts: a log2 band of uses per 10M words of Urdu Wikipedia and the
   Rekhta poets (scripts/build_word_freq.js → data/word_freq.json), for the words the scorer can confuse. Keyed by wordFreqKey. */
const WORD_FREQ = /*@@WORD_FREQ@@*/;
function wordFreqKey(w) {
  return String(w || '').normalize('NFC').replace(/[\u064B-\u0670\u065F\u0640\u0651\u0654\u0614\u200C\u200D]/g, '')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ۂۀ]/g, 'ہ').replace(/[^\u0621-\u06FF]/g, '');
}
let _wordFreq = null;
function wordFreqBand(ur) {
  if (!_wordFreq) {
    _wordFreq = new Map();
    Object.keys(WORD_FREQ || {}).forEach(b => WORD_FREQ[b].split(' ').forEach(w => _wordFreq.set(w, +b)));
  }
  return _wordFreq.get(wordFreqKey(ur)) || 0;
}
/* the index the scorer looks in, built on first use: every spelling of Pritchett's corpora and of the poets' list, under its lax
   casual key and its consonant skeleton. A test that swaps ROMAN_FALLBACK calls casualIndexReset after it. */
let _casualIndex = null;
const _casualCands = new Map();
function casualIndexReset() { _casualIndex = null; _casualCands.clear(); }
function casualIndex() {
  if (_casualIndex) return _casualIndex;
  const byKey = new Map(), bySkel = new Map(), seen = new Set();
  const add = (a, n, src) => {
    if (!a || /[\s-]/.test(a) || seen.has(a)) return;
    seen.add(a);
    const e = { a, n, src };
    [[byKey, casualKey(a, 2)], [bySkel, consonantSkeleton(a)]].forEach(([m, k]) => { if (!m.has(k)) m.set(k, []); m.get(k).push(e); });
  };
  Object.keys(ASCII_FREQ).forEach(a => add(a, ASCII_FREQ[a], 'list'));
  if (typeof ROMAN_FALLBACK !== 'undefined') Object.keys(ROMAN_FALLBACK).forEach(k => add(ROMAN_FALLBACK[k], CASUAL_SCORE.poetsN, 'poets'));
  bySkel.forEach(arr => arr.sort((a, b) => b.n - a.n));
  return (_casualIndex = { byKey, bySkel });
}
/* candidate x is typed as closely as y, and its word is far commoner today */
function casualTieWins(x, y) { return x.tc <= y.tc + CASUAL_SCORE.tie && x.m >= y.m + CASUAL_SCORE.tieBands; }
/* the typed word's candidate spellings, cheapest first: [{a: ASCII, tc: typing cost, cost: tc less its commonness, n, src}] */
function casualCands(piece) {
  if (_casualCands.has(piece)) return _casualCands.get(piece);
  const P = CASUAL_SCORE, idx = casualIndex(), seen = new Map(), T = typedLetters(piece);
  const consider = e => {
    if (seen.has(e.a)) return;
    const tc = typedCost(piece, asciiSounds(e.a));
    if (e.m == null) e.m = wordFreqBand(asciiToScripts(e.a).ur);
    seen.set(e.a, { a: e.a, tc, n: e.n, m: e.m, src: e.src, cost: tc - P.beta * Math.log(1 + e.n) + (e.src === 'poets' ? P.poets : 0) });
  };
  typedKeys(T).forEach(k => (idx.byKey.get(casualKey(k, 2)) || []).forEach(consider));
  (idx.bySkel.get(consonantSkeleton(T.toLowerCase())) || []).slice(0, P.skelMax).forEach(consider);
  const out = [...seen.values()].sort((a, b) => a.cost - b.cost);
  /* a tie in typing goes to the word commoner today */
  for (let k = 1; k < out.length; k++) if (casualTieWins(out[k], out[0])) { out.unshift(out.splice(k, 1)[0]); break; }
  _casualCands.set(piece, out);
  return out;
}
/* Hindustani Metaphone / phonetic key: normalizes multi-variant casual Roman
   (kareeb ~ qariib, khwaab ~ xwab ~ khvaab, phool ~ fool, shikwa ~ shikvah, etc.)
   lax: false preserves e and o, true folds e~i and o~u. */
function phoneticKey(s, lax) {
  if (!s) return '';
  var str = String(s).toLowerCase().normalize('NFC')
    .replace(/;x/g, 'kh').replace(/;g/g, 'gh').replace(/;n/g, 'n').replace(/;t/g, 't')
    .replace(/;d/g, 'd').replace(/;r/g, 'r').replace(/\.s/g, 's').replace(/\.z/g, 'z')
    .replace(/:z/g, 'z').replace(/:t/g, 't').replace(/;h/g, 'h').replace(/;s/g, 's').replace(/;z/g, 'z')
    .replace(/[āáâ]/g, 'a').replace(/[īíî]/g, 'i').replace(/[ūúû]/g, 'u').replace(/[ñṅṉ]/g, 'n')
    .replace(/[ṭt̤]/g, 't').replace(/[ḍ]/g, 'd').replace(/[ṛ]/g, 'r').replace(/s̤|[ṣṡs̱]/g, 's')
    .replace(/[żẕẓžz̤]/g, 'z').replace(/[ḥ]/g, 'h').replace(/[ḳ]/g, 'k').replace(/[ġ]/g, 'g')
    .replace(/[ʿʽ‘'ʾ’"`;.:()\-]/g, '');

  str = str.replace(/^(?:khw|xw|xv|khv)/, 'kh');
  str = str.replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/q/g, 'k')
    .replace(/x/g, 'kh')
    .replace(/chh/g, 'ch')
    .replace(/zh/g, 'z');

  str = str.replace(/oo|uu/g, 'u')
    .replace(/ee|ii/g, 'i')
    .replace(/aa/g, 'a')
    .replace(/ai|ay|ei|ey|ae/g, 'e')
    .replace(/au|aw/g, 'o');

  if (lax) {
    str = str.replace(/o/g, 'u').replace(/e/g, 'i');
  }

  str = str.replace(/ah$/, 'a').replace(/([b-df-hj-np-tv-z])h$/, '$1');
  str = str.replace(/(.)\1+/g, '$1');
  return str;
}
var _trPhoneticIndex = null;
function trPhoneticIndex() {
  if (_trPhoneticIndex) return _trPhoneticIndex;
  var strict = {}, lax = {};
  if (typeof ASCII_FREQ !== 'undefined') {
    Object.keys(ASCII_FREQ).forEach(function (asc) {
      var c = ASCII_FREQ[asc];
      var ks = phoneticKey(asc, false), kl = phoneticKey(asc, true);
      if (ks) { (strict[ks] || (strict[ks] = [])).push({ ascii: asc, count: c, tag: 'list' }); }
      if (kl) { (lax[kl] || (lax[kl] = [])).push({ ascii: asc, count: c, tag: 'loose' }); }
    });
  }
  if (typeof ROMAN_FALLBACK !== 'undefined') {
    Object.keys(ROMAN_FALLBACK).forEach(function (k1) {
      var asc = ROMAN_FALLBACK[k1];
      var ks = phoneticKey(asc, false), kl = phoneticKey(asc, true);
      if (ks && !(strict[ks] || []).some(function (x) { return x.ascii === asc; })) {
        (strict[ks] || (strict[ks] = [])).push({ ascii: asc, count: 1, tag: 'poets' });
      }
      if (kl && !(lax[kl] || []).some(function (x) { return x.ascii === asc; })) {
        (lax[kl] || (lax[kl] = [])).push({ ascii: asc, count: 1, tag: 'poets' });
      }
    });
  }
  Object.keys(strict).forEach(function (k) { strict[k].sort(function (a, b) { return b.count - a.count; }); });
  Object.keys(lax).forEach(function (k) { lax[k].sort(function (a, b) { return b.count - a.count; }); });
  _trPhoneticIndex = { strict: strict, lax: lax };
  return _trPhoneticIndex;
}
function trPhoneticHits(plain) {
  var idx = trPhoneticIndex();
  var ks = phoneticKey(plain, false);
  var hs = idx.strict[ks] || [];
  if (hs.length) return hs;
  var kl = phoneticKey(plain, true);
  return idx.lax[kl] || [];
}
/* Rekhta-style marks, for a word the lookup does not know: a capital in the middle of a word is retroflex (jhūTī ṭ, ulTī ṭ, baḌā ṛ);
   .e .ī after a vowel are a hamza (aa.e, jaa.e); .a .i .u are an ʿain (shā.ir, ma.asūm, va.ade); .h is ḥ (sub.h) */
function rekhtaMarks(piece) {
  let s = piece
    .replace(/(?<=[a-zāīūñ])Rh/g, ';rh').replace(/(?<=[a-zāīūñ])R/g, ';r').replace(/Ḍ|Ṛ/g, ';r')
    .replace(/(?<=[a-zāīūñ])Th/g, ';th').replace(/(?<=[a-zāīūñ])T/g, ';t')
    .replace(/(?<=[a-zāīūñ])Dh/g, ';dh').replace(/(?<=[a-zāīūñ])D(?!h)/g, ';d')
    .replace(/(?<=[a-zāīūñ])N/g, ';n')
    .replace(/(?<=[a-zāīūñ])H/g, ';h')
    .replace(/(?<=[a-zāīūñ])S/g, '.s')
    .replace(/(?<=[a-zāīūñ])Z/g, '.z')
    .replace(/\.h/g, ';h').replace(/\.(e|ī|ii|ai)/g, '))$1').replace(/\.([aiuāū])/g, '(($1');
  if (/(?:;[trd]h?|;n|\.[sz])[a-zāīūñ]*(?<![iī])i$/i.test(s)) s = s.replace(/i$/, 'ii');
  if (/(?:;[trd]h?|;n|\.[sz])[a-zāīūñ]*(?<![aā])a$/i.test(s)) s = s.replace(/a$/, 'aa');
  return s;
}
/* Neighbour rules (data/collocations.json, built by scripts/build_collocations.py): a typed word whose casual key stands for
   several words (rah / raah, ab / aab) is settled by the word before it (L1) or after it (R1). A rule answers with the strict
   casual key, which ROMAN_CASUAL_MAP[0] turns into the full spelling. null when no rule applies. */
function collocSpelling(key, prevWord, nextWord) {
  if (typeof COLLOCATIONS === 'undefined' || typeof ROMAN_CASUAL_MAP === 'undefined') return null;
  const nb = w => (w ? casualKey(w.split('-')[w === prevWord ? w.split('-').length - 1 : 0], 1) : '');
  const pk = nb(prevWord), nk = nb(nextWord);
  const label = (pk && nk && COLLOCATIONS.LR && COLLOCATIONS.LR[pk + '|' + key + '|' + nk]) ||
                (pk && COLLOCATIONS.L1 && COLLOCATIONS.L1[pk + ' ' + key]) ||
                (nk && COLLOCATIONS.R1 && COLLOCATIONS.R1[key + ' ' + nk]);
  if (key === 'ki') return label === 'ki' ? 'kih' : label === 'kii' ? 'kii' : null;   // Rekhta writes ki for کہ and kī for کی
  return (label && ROMAN_CASUAL_MAP[0][label]) || null;
}
/* Fallback word list for typed Roman (ROMAN_FALLBACK, data/roman_fallback.json, built by scripts/build_roman_fallback.js): words the
   Rekhta poets have and Pritchett's classical corpora lack (khud, khushbu, khatra, zinda, varna). Keyed like ROMAN_CASUAL_MAP[1] (loose
   casual key); each spelling is checked to give the right Urdu word through the real pipeline (Pritchett's ASCII writes a silent v
   in خوش = ;xvush and a final h in زندہ = zindah, which Roman hides). It holds no key her map has, so it fills gaps and never
   overrides her. Measured on held-out poets with scripts/casual_roman_eval.js. */
function rekhtaFallback(plain) {
  if (typeof ROMAN_FALLBACK === 'undefined') return null;
  return ROMAN_FALLBACK[casualKey(plain, 1)] || null;
}
/* Urdu letters in Persian orthography: ہ ھ → ه, ے ۓ → ی, ں → ن, ۂ → هٔ */
function trUrToFa(ur) {
  return String(ur || '').replace(/ۂ/g, 'هٔ').replace(/[ہھ]/g, 'ه').replace(/[ےۓ]/g, 'ی').replace(/ں/g, 'ن')
    .replace(PA_LETTER_ALL, c => PA_LETTERS[c].fa);
}
function trUrSpelling(w) {
  return String(w || '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[هۀة]/g, function (c) { return c === 'ه' ? 'ہ' : 'ۂ'; });
}
/* the Persian list's Roman (Sufinama's notation) in ours: its dots as ʿ ʾ, its doubled long vowels (iiñ, aab) as ā ī ū. Its ñ is kept:
   it marks the nūn the meter does not count after a long vowel (jāñ: one long syllable), which the Classical style drops
   (trFaClassical). Its .h is ح only where the word is spelled with one; else the dot keeps a plain h apart from the letter before
   (maz.hab مذہب, not zh ژ): kept in the reading, since the meter needs it, and dropped for show (trFaSep) */
function trFaRo(ro, ur) {
  var s = String(ro || '').replace(/aa/g, 'ā').replace(/ii/g, 'ī').replace(/uu/g, 'ū').replace(/kH/g, 'ḳh').replace(/gH/g, 'ġh').replace(/zH/g, 'zh');
  if (!ur || /ح/.test(ur)) s = s.replace(/\.h/g, 'ḥ');
  /* its a.a is the aʿ of a closed syllable (ma.anī معنی maʿnī, sa.adī saʿdī, tama.a طمع tamaʿ), not a second vowel; a doubled
     consonant after it, or a written ہ, says the vowel is real (ta.alluq taʿalluq, soma.a صومعہ somaʿa) */
  if (/ع/.test(ur || '')) s = s.replace(/a\.a(?=([bcdfgjklmnpqrstvyzḳġñ]h?)(?!\1))/g, 'aʿ').replace(/a\.a$/, /ع[ہه]$/.test(ur) ? 'aʿa' : 'aʿ');
  var ain = /ع/.test(ur || ''), ham = /[ئءؤأ]/.test(ur || '');
  if (ain && !ham) return s.replace(/\.(?!h)/g, 'ʿ');
  if (ham && !ain) return s.replace(/\.(?!h)/g, 'ʾ');
  return s.replace(/\.(e|ī|ii|ai)/g, 'ʾ$1').replace(/\.([aiuāū])/g, 'ʿ$1');
}
function trFaSep(ro) { return String(ro || '').replace(/\.hā(?=$|[\s-])/g, '-hā').replace(/\.h/g, 'h'); }   // the plural keeps a hyphen: shab-hā, not bh

var TR_FA_INDEX = null;
function trFaIndex() {
  if (TR_FA_INDEX) return TR_FA_INDEX;
  TR_FA_INDEX = { strict: {}, loose: {} };
  var lex = (typeof FA_LEXICON !== 'undefined' && FA_LEXICON) || {};
  Object.keys(lex).forEach(function (ur) {
    var e = lex[ur];
    if (!e || !e[0]) return;
    var ro = trFaRo(e[0], ur);
    if (/[āū]$/.test(ro) && /[اآو]ئے$/.test(ur)) ur = ur.slice(0, -2);   // ابروئے read abrū: the list's iẓāfat spelling of ابرو
    var k0 = casualKey(ro, 0), k1 = casualKey(ro, 1);
    var hit = { ur: ur, ro: ro, hi: e[1] || '', n: e[2] || 0 }, put = function (t, k) { if (k && (t[k] || (t[k] = [])).indexOf(hit) < 0) t[k].push(hit); };
    put(TR_FA_INDEX.strict, k0); put(TR_FA_INDEX.loose, k1);
    var open = ro.replace(/aʿ(?![aeiouāīū])/g, 'aʿa');   // most people type the ʿ as a vowel: saadi, yaani
    if (open !== ro) { put(TR_FA_INDEX.strict, casualKey(open, 0)); put(TR_FA_INDEX.loose, casualKey(open, 1)); }
  });
  Object.keys(TR_FA_INDEX.strict).forEach(function (k) { TR_FA_INDEX.strict[k].sort(function (a, b) { return b.n - a.n; }); });
  Object.keys(TR_FA_INDEX.loose).forEach(function (k) { TR_FA_INDEX.loose[k].sort(function (a, b) { return b.n - a.n; }); });
  return TR_FA_INDEX;
}
function trFaHits(plain) {
  var idx = trFaIndex();
  var k0 = casualKey(plain, 0), k1 = casualKey(plain, 1);
  var h0 = idx.strict[k0] || [];
  if (h0.length) return h0;
  return idx.loose[k1] || [];
}
function trFaHitsStrict(plain) {
  var idx = trFaIndex();
  var k0 = casualKey(plain, 0);
  return idx.strict[k0] || [];
}

var RO_FA_PREFIXES = [
  ['naa', 'نا', 'nā', 'ना'],
  ['na',  'نا', 'nā', 'ना'],
  ['be',  'بے', 'be', 'बे'],
  ['baa', 'با', 'bā', 'बा'],
  ['bah', 'بہ', 'bah', 'बह'],
  ['ba',  'بہ', 'ba', 'ब'],
  ['ham', 'ہم', 'ham', 'हम'],
  ['dar', 'در', 'dar', 'दर'],
  ['bar', 'بر', 'bar', 'बर']
];
var RO_FA_SUFFIXES = [
  ['ashan', 'شاں', 'ashān', 'शाँ'], ['ashaan', 'شاں', 'ashān', 'शाँ'],
  ['atan', 'تاں', 'atān', 'ताँ'], ['ataan', 'تاں', 'atān', 'ताँ'],
  ['aman', 'ماں', 'amān', 'माँ'], ['amaan', 'ماں', 'amān', 'माँ'],
  ['and', 'ند', 'and', 'न्द'], ['ast', 'ست', 'st', 'स्त'],
  ['ash', 'ش', 'ash', 'श'], ['at', 'ت', 'at', 'त'], ['am', 'م', 'am', 'म'],
  ['ha', 'ہا', 'hā', 'हा'], ['haa', 'ہا', 'hā', 'हा'],
  ['an', 'اں', 'ān', 'ाँ'], ['aan', 'اں', 'ān', 'ाँ'],
  ['id', 'ید', 'īd', 'ीद'], ['eed', 'ید', 'īd', 'ीद'],
  ['im', 'یم', 'īm', 'ीम'], ['eem', 'یم', 'īm', 'ीम'],
  ['ee', 'ئی', 'ī', 'ई'], ['ii', 'ئی', 'ī', 'ई'], ['i', 'ئی', 'ī', 'ई']
];

/* A dictionary's scholarly Roman (Platts, Steingass, the Persian list after trFaRo) → the ASCII scheme Pue's parsers read.
   One converter for all of them: scripts/build_roman_fallback.js reads Platts through it too. ur (optional): a final ہ/ه
   after short a is written -ah, as Pritchett does. */
function scholarRoToAscii(ro, ur) {
  if (!ro) return '';
  var s = String(ro).trim().toLowerCase()
    .replace(/k[̱_]h[̱_]|ḵẖ|k͟h/g, ';x').replace(/g[̱_]h[̱_]|g̱ẖ|g͟h/g, ';g')
    .replace(/ḳh|ḳ|ḵ/g, ';x').replace(/ġh|ġ/g, ';g')
    .replace(/ćh/g, 'chh').replace(/ć/g, 'ch')
    .replace(/ś|ṣh/g, 'sh').replace(/ṣ/g, '.s')
    .replace(/ż|ẕ/g, ';z').replace(/ẓ/g, '.z')
    .replace(/z̤/g, ':z').replace(/t̤/g, ':t').replace(/ṭ/g, ';t').replace(/ḍ/g, ';d').replace(/ṛ/g, ';r')
    .replace(/ḥ/g, ';h').replace(/s̱|ṡ|s̤/g, ';s')
    .replace(/[āáâ]/g, 'aa').replace(/[īíî]/g, 'ii').replace(/[ūúû]/g, 'uu')
    .replace(/[ñṅṉ]|n̐/g, ';n')
    .replace(/[ʻ‘ʿ]/g, '((').replace(/[ʼ’ʾ']/g, '))')
    .replace(/w/g, 'v');
  if (ur && /[ہه]$/.test(ur) && /a$/.test(s)) s = s.slice(0, -1) + 'ah';
  if (ur && /[ءؤ]$/.test(ur) && /\)\)$/.test(s)) s = s.slice(0, -2);
  return s.replace(/\.h/g, "'h");   // the Persian list's maz.hab: Pritchett's nak'hat
}

/* an ASCII-scheme string in the three scripts (Pue's parsers); '' for a script whose parser is missing or fails. An iẓāfat typed
   -ye or -yi (the same joiner after a vowel: abrū-yi butān, ḳhudā-ye man) is written as -e is, ابروئے بتاں, not as a word یے / یی;
   the Roman keeps it as typed */
function asciiToScripts(asc) {
  var out = { ur: '', hi: '', ro: '' }, iz = String(asc || '').replace(/-y[ei](?=[-\s]|$)/g, '-e');
  [['ur', 'p_ur'], ['hi', 'p_hi'], ['ro', 'p_di']].forEach(function (pair) {
    try {
      var obj = (typeof window !== 'undefined' && window[pair[1]]) || (typeof globalThis !== 'undefined' && globalThis[pair[1]]);
      if (obj && typeof obj.parse === 'function') out[pair[0]] = obj.parse(pair[0] === 'ro' ? asc : iz);
    } catch (e) {}
  });
  out.ur = out.ur.replace(/\|/g, '');   // a stem | ending join (formJoin): two letters, not a tashdid
  return out;
}

function resolveFaStem(core) {
  if (!core || core.length < 2) return null;
  var hits = trFaHits(core);
  if (hits.length) {
    var ascHits = scholarRoToAscii(hits[0].ro, hits[0].ur);
    return { ur: hits[0].ur, ro: hits[0].ro, hi: hits[0].hi || '', stem: hits[0].ro, ascii: ascHits };
  }
  for (var lv = 0; lv <= 2; lv++) {
    var cas = casualLookup(core, lv, lv);
    if (cas) {
      var p = asciiToScripts(cas);
      return { ur: p.ur || cas, ro: p.ro || core, hi: p.hi || '', stem: p.ro || cas, ascii: cas };
    }
  }
  var normCore = core.replace(/([āa])y([iq])/g, '$1i$2').replace(/yi/g, 'i');
  if (normCore !== core) {
    for (var lv2 = 0; lv2 <= 2; lv2++) {
      var cas2 = casualLookup(normCore, lv2, lv2);
      if (cas2) {
        var p2 = asciiToScripts(cas2);
        return { ur: p2.ur || cas2, ro: p2.ro || core, hi: p2.hi || '', stem: p2.ro || cas2, ascii: cas2 };
      }
    }
  }
  var fb = rekhtaFallback(core);
  if (fb) {
    var p3 = asciiToScripts(fb);
    return { ur: p3.ur || fb, ro: p3.ro || core, hi: p3.hi || '', stem: p3.ro || fb, ascii: fb };
  }
  return null;
}

/* One Persian prefix / stem / suffix split → its Urdu, Fārsī (plain and ZWNJ), Roman, Devanagari and ASCII. pfx, sfx: rows of
   RO_FA_PREFIXES / RO_FA_SUFFIXES or null. lāʾiq is written لایق in Fārsī. The Roman joins an ending to its word, as the corpora
   do (farmūdī, kitābam, kudāmast), and keeps a hyphen after a vowel or a silent h (karda-am), before -hā (shab-hā, not bh), after a
   prefix (nā-lāyiqam), and where one was typed (hyph); the parts themselves are in morph, for the word panel */
function faAffix(pfx, st, stemStr, sfx, hyph) {
  var laiq = /l[aā]+[yi]*q/i.test(stemStr), faStem = laiq ? 'لایق' : trUrToFa(st.ur);
  var pUr = pfx ? pfx[1] : '', pFa = trUrToFa(pUr), pAsc = !pfx ? '' : (pfx[0] === 'na' || pfx[0] === 'naa') ? 'naa' : pfx[0];
  var stemAsc = laiq ? 'laa))iq' : (st.ascii || st.stem), r = { stem: st.ro, stemUr: st.ur };
  if (pfx) { r.pfx = pfx[2]; r.pfxUr = pUr; }
  if (!sfx) {
    r.ur = pUr + st.ur; r.fa = pFa + faStem; r.zwnj = pFa + '‌' + faStem;
    r.ro = pfx[2] + '-' + st.ro; r.hi = pfx[3] + '-' + st.hi; r.morph = pfx[2] + ' + ' + st.ro; r.ascii = pAsc + stemAsc;
    return r;
  }
  /* the suffix's Urdu, Fārsī and ZWNJ forms and ASCII: -ī after a silent h or a vowel takes hamza, -am after h a joiner */
  var isI = /^(i|ii|ee)$/.test(sfx[0]), isHeh = /[ہه]$/.test(st.ur), u, f, z, a;
  if (isI && isHeh) { u = '‌ئی'; f = z = '‌ای'; a = '-ii'; }
  else if (isI && /[آاو]$/.test(st.ur)) { u = f = 'ئی'; z = '‌ئی'; a = '))ii'; }
  else if (isI) { u = f = 'ی'; z = '‌ی'; a = 'ii'; }
  else if (sfx[0] === 'am') { if (isHeh) { u = f = z = '‌ام'; a = '-am'; } else { u = f = 'م'; z = '‌ام'; a = 'am'; } }
  else { u = sfx[1]; f = trUrToFa(sfx[1]); z = '‌' + f; a = sfx[0]; }
  var pRo = pfx ? pfx[2] + '-' : '';
  r.ur = pUr + st.ur + u; r.fa = pFa + faStem + f; r.zwnj = pFa + faStem + z;
  var join = !hyph && !isHeh && !/^ha/.test(sfx[0]) && /[^aeiouāīūâêîôûʿʾ]$/i.test(st.ro);
  var sRo = join ? (sfx[0] === 'ast' ? 'ast' : sfx[2]) : '-' + sfx[2], sHi = join ? (isI ? 'ी' : sfx[3]) : '-' + sfx[3];
  r.ro = pRo + st.ro + sRo; r.roFa = pRo + (laiq ? 'lāyiq' : st.ro) + sRo;
  r.hi = pfx ? pfx[3] + '-' + st.hi + sHi : (st.hi ? st.hi + sHi : '');
  r.sfx = sfx[2]; r.morph = pRo.replace('-', ' + ') + st.ro + ' + ' + sfx[2]; r.ascii = pAsc + stemAsc + a;
  return r;
}

/* Verse's forms typed with a hyphen, which Persian writes as one word (whole: read as one, not piece by piece): the old "don't",
   ma- + a verb (ma-kun مکن; only where the list or the verb table has the word, so mā-sivā stays ماسوا), and az / kih / va cut to one
   letter before a vowel (z-īn زین "from this", k-az کز, v-az وز) */
function faDontTyped(t) {
  var f = function (s) { return s.normalize('NFD').replace(/ā|aa/g, 'A').replace(/a\u0304/g, 'A').replace(/[\u0300-\u036f]/g, '').replace(/ee|ii|e/g, 'i').replace(/oo|uu|o/g, 'u').replace(/a[vw]$/, 'au').replace(/khv|khw/g, 'kh').replace(/w/g, 'v'); };
  var want = f(t);
  return Object.keys(FA_DONT).find(function (k) { return f(FA_DONT[k][0]) === want; }) || null;
}
function faVerseForm(plain) {
  var m = /^ma-([^-]{2,})$/.exec(plain), st, w, r, h;
  if (m) for (w of [m[1], m[1].replace(/o/g, 'u')]) {
    if (!(st = resolveFaStem(w)) || !(faLex['م' + faKey(st.ur)] || FA_VERB_SET.has('م' + faKey(st.ur)))) continue;
    r = faAffix(['ma', 'م', 'ma', 'म'], st, w, null); r.zwnj = r.fa; r.whole = true;
    return r;
  }
  /* a verb the lists do not have so (ma-khor, ma-ranjaan, ma-shav): the table of imperatives, by its sounds */
  if (m) {
    st = faDontTyped(m[1]);
    r = st && faDontScripts('م' + st);
    if (r) return { ur: 'م' + st, fa: trUrToFa('م' + st), ro: 'ma-' + r.ro.slice(2), hi: r.hi, ascii: scholarRoToAscii(r.ro, 'م' + st), whole: true, morph: 'ma + ' + r.ro.slice(2) };
  }
  m = /^([zkv])-(az|[aā]+n|[iī]+n|[uū]+|ar|andar)$/.exec(plain);
  h = m && trFaHits(m[1] + m[2])[0];
  return h ? { ur: h.ur, fa: trUrToFa(h.ur), ro: h.ro, hi: h.hi, ascii: scholarRoToAscii(h.ro, h.ur), whole: true,
    morph: { z: 'az', k: 'kih', v: 'va' }[m[1]] + ' + ' + m[2] } : null;
}

/* A Persian word typed in Roman as prefix + stem + suffix (naalaaiqam), prefix + stem (naadaan) or stem + suffix (dilam,
   farmuda-i), the stem found by resolveFaStem */
function tryFaDecompose(plain) {
  if (!plain || plain.length < 3) return null;
  if (/(?:^|[-_])(?:e|y[ei]|o)(?:[-_]|$)/i.test(plain)) return null;
  var old = faVerseForm(plain.toLowerCase());
  if (old) return old;
  var raw = plain.toLowerCase().replace(/[-_]/g, ''), hyph = /[-_]/.test(plain), st, stem, i, j, pfx, sfx;
  for (i = 0; i < RO_FA_PREFIXES.length; i++) {
    pfx = RO_FA_PREFIXES[i];
    if (raw.length <= pfx[0].length + 3 || raw.indexOf(pfx[0]) !== 0) continue;
    var rem = raw.slice(pfx[0].length);
    for (j = 0; j < RO_FA_SUFFIXES.length; j++) {
      sfx = RO_FA_SUFFIXES[j];
      if (rem.length <= sfx[0].length + 2 || rem.slice(-sfx[0].length) !== sfx[0]) continue;
      stem = rem.slice(0, -sfx[0].length);
      if ((st = resolveFaStem(stem))) return faAffix(pfx, st, stem, sfx, hyph);
    }
    if (rem.length >= 2 && (st = resolveFaStem(rem))) return faAffix(pfx, st, rem, null);
  }
  for (j = 0; j < RO_FA_SUFFIXES.length; j++) {
    sfx = RO_FA_SUFFIXES[j];
    if (raw.length <= sfx[0].length + 2 || raw.slice(-sfx[0].length) !== sfx[0]) continue;
    stem = raw.slice(0, -sfx[0].length);
    if (sfx[0] === 'at' && stem.length < 4 && !plain.includes('-')) continue;
    if ((st = resolveFaStem(stem))) return faAffix(null, st, stem, sfx, hyph);
  }
  return null;
}

/* a stem as typed ('a' alone is no stem). Retroflex ṛ is not guessed from r (mur- may be muṛ- or mur-, as in murjhānā): Transcribe
   gets it from the dictionary (DICT_STORE.formsFor) */
function stemClean(s) { return !s || s === 'a' ? '' : s; }

/* Urdu inflectional morphology: productive verbal future/subjunctive/imperative & plural noun forms */
function tryUrMorphDecompose(plain) {
  if (!plain || plain.length < 3) return null;
  const s = plain.toLowerCase().replace(/[-_]/g, '');

  // 1. Feminine plural nouns in -ā'eñ / -ā'oñ (duayein, hawayein, sadayein, adayein, duaoon, hawaon)
  let m = s.match(/^(du|hav|sad|ad|vaf|dav)(?:a|aa)(?:y|)(?:e|ee|ei)n$/);
  if (m) {
    const rootMap = { du: 'du((aa))e;N', hav: 'havaa))e;N', sad: 'sadaa))e;N', ad: 'adaa))e;N', vaf: 'vafaa))e;N', dav: 'davaa))e;N' };
    return { ascii: rootMap[m[1]], stem: m[1] + 'aa', sfx: '-eñ', morph: m[1] + 'aa + plural', listed: true };
  }
  m = s.match(/^(du|hav|sad|ad|vaf|dav)(?:a|aa)(?:y|)(?:oo|uu|u)n$/);
  if (m) {
    const rootMap = { du: 'du((aa))o;N', hav: 'havaa))o;N', sad: 'sadaa))o;N', ad: 'adaa))o;N', vaf: 'vafaa))o;N', dav: 'davaa))o;N' };
    return { ascii: rootMap[m[1]], stem: m[1] + 'aa', sfx: '-oñ', morph: m[1] + 'aa + oblique plural', listed: true };
  }

  // 2. Vowel-stem future 1st person: basaaungaa, sajaaoonga, chhuraaoonga, banaaunga, aaungaa, etc.
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:oo|uu|u|o)ng(a|aa|i|ii)$/);   // -ongi too: jaongi, as Indian typists write it
  if (m) {
    const isF = m[2].startsWith('i');
    const stem = stemClean(m[1]);
    const spaceAsc = (stem ? (stem + 'aa') : 'aa') + '))uu;N ' + (isF ? 'gii' : 'gaa');
    return { ascii: spaceAsc, stem: stem ? (stem + 'aa') : 'aa', sfx: isF ? '-ūṅgī' : '-ūṅgā', morph: (stem ? (stem + 'ā') : 'ā') + (isF ? ' + -ūṅgī' : ' + -ūṅgā') };
  }

  // 3. Vowel-stem future 2nd/3rd plural / polite: basaayenge, basaaenge, aayenge, jaayenge
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:y|)(?:e|ee)ng(e|ee|i|ii|ay)$/);
  if (m) {
    const isF = m[2].startsWith('i');
    const stem = stemClean(m[1]);
    const spaceAsc = (stem ? (stem + 'aa') : 'aa') + '))e;N ' + (isF ? 'gii' : 'ge');
    return { ascii: spaceAsc, stem: stem ? (stem + 'aa') : 'aa', sfx: isF ? '-eṅgī' : '-eṅge', morph: (stem ? (stem + 'ā') : 'ā') + (isF ? ' + -eṅgī' : ' + -eṅge') };
  }

  // 4. Vowel-stem future 2nd/3rd singular: basaayega, aayega, jaayega, khaayega
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:y|)(?:e|ee)g(a|aa|i|ii)$/);
  if (m) {
    const isF = m[2].startsWith('i');
    const stem = stemClean(m[1]);
    const spaceAsc = (stem ? (stem + 'aa') : 'aa') + '))e ' + (isF ? 'gii' : 'gaa');
    return { ascii: spaceAsc, stem: stem ? (stem + 'aa') : 'aa', sfx: isF ? '-egī' : '-egā', morph: (stem ? (stem + 'ā') : 'ā') + (isF ? ' + -egī' : ' + -egā') };
  }

  // 5. Vowel-stem subjunctive 1st person: basaaoon, basaaun, sajaaoon, banaaoon, aaun, jaaoon
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:oo|uu|u)n$/);
  if (m && !/(?:qanoon|joon|noon|khoon|funoon|haroon|mamnoon)/.test(s)) {
    const stem = stemClean(m[1]);
    return { ascii: (stem ? (stem + 'aa') : 'aa') + '))uu;N', stem: stem ? (stem + 'aa') : 'aa', sfx: '-ūṅ', morph: (stem ? (stem + 'ā') : 'ā') + ' + -ūṅ' };
  }

  // 6. Vowel-stem subjunctive plural / polite: basaayein, basaaen, aaein, jaayein
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:y|)(?:e|ee|ei)n$/);
  if (m) {
    const stem = stemClean(m[1]);
    return { ascii: (stem ? (stem + 'aa') : 'aa') + '))e;N', stem: stem ? (stem + 'aa') : 'aa', sfx: '-eñ', morph: (stem ? (stem + 'ā') : 'ā') + ' + -eñ' };
  }

  // 6b. Vowel-stem past plural: -aaye / -aye (basaaye, dikhaaye, sunaaye, banaaye, etc.)
  m = s.match(/^([a-zāīū]+?)(?:a|aa)y(?:e|ee)$/);
  if (m) {
    const stem = stemClean(m[1]);
    return { ascii: (stem ? (stem + 'aa') : 'aa') + '))e', stem: stem ? (stem + 'aa') : 'aa', sfx: '-e', morph: (stem ? (stem + 'ā') : 'ā') + ' + past pl' };
  }

  // 6c. Vowel-stem past feminine: -aayi / -ayi (basaayi, dikhaayi, sunaayi, banaayi, etc.)
  m = s.match(/^([a-zāīū]+?)(?:a|aa)y(?:i|ii|ee)$/);
  if (m) {
    const stem = stemClean(m[1]);
    return { ascii: (stem ? (stem + 'aa') : 'aa') + '))ii', stem: stem ? (stem + 'aa') : 'aa', sfx: '-ī', morph: (stem ? (stem + 'ā') : 'ā') + ' + past fem' };
  }

  // 7. Polite Imperatives: aaiye, jaaiye, bataaiye, aaiyega, jaaiyega
  m = s.match(/^([a-zāīū]*?)(?:a|aa)(?:y|)(?:i|ee)ye(?:h|)(g(?:a|aa)|)$/);
  if (m) {
    const stem = stemClean(m[1]);
    const gPfx = m[2] ? ' gaa' : '';
    return { ascii: (stem ? (stem + 'aa') : 'aa') + '))iye' + gPfx, stem: stem ? (stem + 'aa') : 'aa', sfx: m[2] ? '-iyegā' : '-iye', morph: (stem ? (stem + 'ā') : 'ā') + (m[2] ? ' + -iyegā' : ' + -iye') };
  }

  // 8. Vowel-stem verbs in -o- / -u-: so-oonga, soonga, ro-oonga, roonga, dho-oonga, dhoonga, so-yega, ro-yega
  m = s.match(/^(dh|s|r|chh)(?:o|oo|u)(?:o|oo|uu|u|)ng(a|aa|i|ii)$/);
  if (m) {
    const isF = m[2].startsWith('i');
    const stem = m[1] === 'chh' ? 'chhu;' : m[1];
    const spaceAsc = stem + 'o))uu;N ' + (isF ? 'gii' : 'gaa');
    return { ascii: spaceAsc, stem: stem + 'o', sfx: isF ? '-ūṅgī' : '-ūṅgā', morph: stem + 'o + future' };
  }
  m = s.match(/^(dh|s|r|chh)(?:o|oo)(?:y|)(?:e|ee)g(a|aa|i|ii)$/);
  if (m) {
    const isF = m[2].startsWith('i');
    const stem = m[1] === 'chh' ? 'chhu;' : m[1];
    return { ascii: stem + 'o))e ' + (isF ? 'gii' : 'gaa'), stem: stem + 'o', sfx: isF ? '-egī' : '-egā', morph: stem + 'o + future 3sg' };
  }

  // 9. Consonant-stem future: dekhoonga, boloonga, rokoonga, chhoroonga, bhejoonga
  m = s.match(/^([a-zāīū]+?)(?:oo|uu|u)ng(a|aa|i|ii)$/);
  if (m && !m[1].endsWith('a')) {
    const isF = m[2].startsWith('i');
    const stem = stemClean(m[1]);
    const spaceAsc = stem + 'uu;N ' + (isF ? 'gii' : 'gaa');
    return { ascii: spaceAsc, stem: stem, sfx: isF ? '-ūṅgī' : '-ūṅgā', morph: stem + (isF ? ' + -ūṅgī' : ' + -ūṅgā') };
  }


  // 10. Honorific imperatives: kijiye, kijiyega, dijiye, dijiyega, lijiye, lijiyega
  m = s.match(/^(k|d|l)(?:i|ee)j(?:i|ee)ye(?:h|)(g(?:a|aa)|)$/);
  if (m) {
    const rMap = { k: 'kiijiye', d: 'diijiye', l: 'liijiye' };
    const gPfx = m[2] ? ' gaa' : '';
    return { ascii: rMap[m[1]] + gPfx, stem: m[1], sfx: m[2] ? '-iyegā' : '-iye', morph: rMap[m[1]] + (m[2] ? ' gaa' : '') };
  }

  // 11. High-frequency regular oblique plural nouns in -on / -oñ: kitabon, doston, etc.
  const OBL_NOUN_MAP = {
    kitabon: 'kitaabo;N', kitaabon: 'kitaabo;N', doston: 'dosto;N',
    raaton: 'raato;N', raton: 'raato;N', baaton: 'baato;N', baton: 'baato;N',
    aankhon: 'aankho;N', ankhon: 'aankho;N', dilon: 'dilo;N', gharon: 'gharo;N',
    shehron: 'shahro;N', shahron: 'shahro;N', khwabon: ';xvaabo;N', khwaabon: ';xvaabo;N',
    gulon: 'gulo;N', shamon: 'shaamo;N', shaamon: 'shaamo;N', ashkon: 'ashko;N'
  };
  if (OBL_NOUN_MAP[s]) {
    return { ascii: OBL_NOUN_MAP[s], stem: s.replace(/oñ?$/, ''), sfx: '-oñ', morph: s + ' (oblique plural)', listed: true };
  }

  return null;
}

/* One typed piece (a word, or one side of a hyphen) → {s, tier}: the ASCII-scheme spelling and which list answered, in the order
   tried. tier: conn (e / ye / o joining a compound), typed (already marked, or one letter: the letter rules read it exactly),
   known (Pritchett's lists, a neighbour rule, an alias), poets (the Rekhta poets' list), loose (her laxest match), persian (a
   Persian prefix/suffix split), derived (an Urdu inflection rule, tryUrMorphDecompose: no list confirms it), guess (no list: the
   letter rules). casualRomanLine takes .s; the Transcribe view (src/js/24-transcribe.js) also shows .tier. */
function casualPiece(piece, i, tokHasHyphen, prev, next) {
  const plain = piece.toLowerCase().replace(/[āáâ]/g, 'ā').replace(/[īíî]/g, 'ī').replace(/[ūúû]/g, 'ū');
  if (i > 0 && (plain === 'e' || plain === 'ye' || plain === 'yi' || plain === 'o')) return { s: piece, tier: 'conn' };   // -yi: ALA-LC's iẓāfat after a vowel (-yī is the indefinite yā)
  if (tokHasHyphen && i === 0) {
    if (plain === 'na' || plain === 'naa') return { s: 'naa', tier: 'known' };
    if (plain === 'bah') return { s: 'bah', tier: 'known' };
    if (plain === 'baa' || plain === 'bā') return { s: 'baa', tier: 'known' };
  }
  if (tokHasHyphen && i > 0) {
    if (plain === 'am' || plain === 'at' || plain === 'ash') return { s: plain, tier: 'persian' };
    if (plain === 'ee' || plain === 'ii' || plain === 'i') return { s: 'ii', tier: 'persian' };
    if (plain === 'im' || plain === 'eem') return { s: 'im', tier: 'persian' };
    if (plain === 'id' || plain === 'eed') return { s: 'id', tier: 'persian' };
    if (plain === 'and' || plain === 'ast') return { s: plain, tier: 'persian' };
  }
  const cleanApos = piece.toLowerCase().replace(/['’]/g, '');
  if (cleanApos === 'buad' || cleanApos === 'buwad') return { s: 'buvad', tier: 'known' };
  if (CASUAL_ALIAS[piece] || CASUAL_ALIAS[plain]) return { s: CASUAL_ALIAS[piece] || CASUAL_ALIAS[plain], tier: 'known' };
  const apos = /['’]/.test(piece.slice(1, -1));   // an apostrophe inside a word marks an ʿain or a hamza (mo'tabar, jur'at)
  /* a word written with Rekhta's dots (ḳhud, shaḳhs, ruḳhsat) is as precise as one with a capital: the list word it spells (the
     lists write the silent v of ḳhvud, the ṣ of ruḳhṣat) if the scorer finds one that way, else the letter rules read the marks */
  const dotted = CASUAL_SPECIAL.test(piece) && !/[;:()\u0324]/.test(piece) && /^[a-zāīūḥṣẓżẕṡṭḍṛġḳʿʾñ.'’]+$/.test(plain);
  if (plain.length < 2 || (!dotted && (!/^[a-zāīū.'’]+$/.test(plain) || CASUAL_SPECIAL.test(piece)))) return { s: rekhtaMarks(piece), tier: 'typed' };
  if (dotted) {
    const best = casualCands(piece)[0];
    return best && best.tc <= CASUAL_SCORE.tauCap ? { s: best.a, tier: 'known' } : { s: rekhtaMarks(piece), tier: 'typed' };
  }
  /* a capital inside the word (baRi, roTi) or an apostrophe is a precise mark: the list word closest to it, if a typist could have
     meant it; otherwise the letter rules read the marks, and the vowels are still a guess */
  if (CASUAL_CAPITAL.test(piece) || apos) {
    const best = casualCands(piece)[0];
    if (best && best.tc <= CASUAL_SCORE[apos ? 'tau' : 'tauCap']) return { s: best.a, tier: 'known' };
    return { s: rekhtaMarks(piece), tier: 'guess' };
  }
  if (!tokHasHyphen) {   // hyphenated compounds keep their own pieces
    const c = collocSpelling(casualKey(plain, 1), prev, next);
    if (c) return { s: c, tier: 'known' };
  }
  if (plain === 'ki') {   // کہ (that) or کی (of): line-initial (!prev) or after clause conjunctions / speech verbs is always کہ (kih);
    // otherwise the next word decides where the corpora know it (KI_NEXT); کی is the commoner reading overall
    if (!prev) return { s: 'kih', tier: 'known' };
    const pk = (prev || '').toLowerCase().replace(/[^a-z]/g, '');
    if (pk === 'jab' || pk === 'tab' || pk === 'ab' || pk === 'ta' || pk === 'balke' || pk === 'chunki' ||
        pk === 'kaha' || pk === 'dekha' || pk === 'socha' || pk === 'samjha' || pk === 'chaha') return { s: 'kih', tier: 'known' };
    const n = (typeof KI_NEXT !== 'undefined' && KI_NEXT[casualKey(next.split('-')[0], 1)]) || null;
    return { s: n ? (n[1] > 2 * n[0] ? 'kii' : 'kih') : 'kii', tier: 'known' };
  }
  /* Braj's perfective -yau / -yo after a vowel stem (Snell, Braj in Brief, p. 3: आयौ, गयौ, भयौ): aayo, gayo, bhayo are آیو, گیو,
     بھیو. The lists' nearest words are the imperatives āʾo, gāʾo (آؤ, گاؤ), which an Urdu typist writes aao. A consonant stem
     (kahyo, sunyo) is already the lists' word. listed: trBuild keeps the rule against the dictionary's tying āʾo form */
  if (plain.length >= 4 && /^[a-z]*[aā]yo$/.test(plain)) return { s: plain.replace(/ā/g, 'aa'), tier: 'derived', urDec: { listed: true } };
  /* Pritchett's strict and loose matches stand, unless what was typed clearly says another of her spellings (chaand: chāñd, not
     chand; chhup: chhup, not chup); then the poets' verified list; then the closest spelling of either, if a casual typist would
     type it so (casualCands); only then her laxest match (o~u, e~i), which otherwise hijacks khud as khod (کھود) */
  const P = CASUAL_SCORE, cands = casualCands(piece), best = cands[0];
  let h;
  if ((h = casualLookup(plain, 0, 1))) {
    const own = cands.find(c => c.a === h), ownCost = own ? own.tc : typedCost(piece, asciiSounds(h));
    if (best && best.a !== h && ownCost >= P.strong && best.tc <= ownCost - P.margin && best.tc <= P.tau) return { s: best.a, tier: 'known' };
    /* typed as closely, and the other word far commoner today (hazar: ہزار, not the list's classical حذر) */
    if (best && own && best.a !== h && casualTieWins(best, own)) return { s: best.a, tier: 'known' };
    return { s: h, tier: 'known' };
  }
  if (plain.includes('eh')) {
    const ah = plain.replace(/e(?=h)/g, 'a');
    if ((h = casualLookup(ah, 0, 1))) return { s: h, tier: 'known' };
    if ((h = rekhtaFallback(ah))) return { s: h, tier: 'poets' };
  }
  if ((h = rekhtaFallback(plain))) return { s: h, tier: 'poets' };
  if (best && best.tc <= P.tau) {
    /* the same word as an inflection rule builds it is spelled the rule's way: a future apart, as Urdu writes it now (jaayega:
       جائے گا, where Pritchett's corpora join it, جاۓگا) */
    const ud = (typeof tryUrMorphDecompose === 'function') ? tryUrMorphDecompose(plain) : null;
    if (ud && ud.ascii && ud.ascii.replace(/\s/g, '') === best.a) return { s: ud.ascii, tier: 'derived', urDec: ud };
    /* an inflection rule's spelling competes on the same cost: closer to what was typed than the list word, it wins (chalaye:
       chalāʾe, not the list's chaliye) */
    if (ud && ud.ascii && typedCost(piece, asciiSounds(ud.ascii.replace(/\s/g, ''))) + P.rule < best.tc) return { s: ud.ascii, tier: 'derived', urDec: ud };
    return { s: best.a, tier: best.src === 'poets' ? 'poets' : 'loose' };
  }
  if ((h = casualLookup(plain, 2, 2))) return { s: h, tier: 'loose' };
  var faDec = (typeof tryFaDecompose === 'function') ? tryFaDecompose(plain) : null;
  if (faDec && faDec.ascii) return { s: faDec.ascii, tier: 'persian' };

  var urDec = (typeof tryUrMorphDecompose === 'function') ? tryUrMorphDecompose(plain) : null;
  if (urDec && urDec.ascii) return { s: urDec.ascii, tier: 'derived', urDec: urDec };

  return { s: casualGuessVowels(rekhtaMarks(piece)), tier: 'guess' };
}
/* a word no list or rule knows is spelled from its letters, so say what a casual typist means by them, not Pue's ASCII: ee and oo
   are ī and ū (preet: پریت, soojh: سوجھ, not پرییت, سووجھ), a final -ey is -e (hey, pey: ہے, پے), and a final -a after a consonant
   is an alif (kirpa, aaja, joganya: کرپا, آجا, جوگنیا; Pue's final a is a zabar the script does not write) */
function casualGuessVowels(s) {
  if (/[;.)(:]/.test(s)) return s;   // a precise mark was typed: the letter rules read it as typed
  return s.replace(/ee/gi, 'ii').replace(/oo/gi, 'uu').replace(/ey$/i, 'e').replace(/([b-df-hj-np-tv-z])a$/i, '$1aa');
}
function casualRomanLine(line) {
  const toks = line.split(/(\s+)/), words = toks.filter(t => t && !/^\s+$/.test(t));
  let wi = 0;
  const out = toks.map(tok => {
    if (!tok || /^\s+$/.test(tok)) return tok;
    const next = words[++wi] || '', prev = words[wi - 2] || '';
    tok = tok.replace(/^['’‘]+|['’‘]+$/g, '');   // a quoted takhallus: 'dāġh'
    const hyph = tok.includes('-');
    if (hyph) {
      const faWhole = (typeof tryFaDecompose === 'function') ? tryFaDecompose(tok) : null;
      if (faWhole && (faWhole.sfx || faWhole.whole) && faWhole.ascii) return faWhole.ascii;
    }
    return tok.split('-').map((piece, i) => casualPiece(piece, i, hyph, prev, next).s).join('-');
  }).join('');
  return out.replace(/(\S)\s+o\s+(\S)/g, '$1-o-$2');   // dard o gham -> dard-o-gham (the conjunction و)
}

function romanToAscii(str) {
  if(!str) return '';
  let s = casualRomanLine(str).toLowerCase();
  /* standalone / fused iẓāfat: 'dil e nādāñ', 'dile nādāñ' -> dil-e */
  s = s.replace(/([a-zāīūñḍṭṛḥ])\s+e(?=\s)/g, '$1-e')
       /* Urdu words do not end in a short -a after i: diya, liya, kiya, dariya = -iyā */
       .replace(/([a-z]i)ya\b/g, '$1yaa');
  s = s.replace(/[āáâ]/g, 'aa')
       .replace(/[īíî]/g, 'ii')
       .replace(/[ūúû]/g, 'uu')
       .replace(/ñ/g, ';n')
       /* Punjabi ṇ ḷ and Saraiki's implosives, as ALA-LC writes them or in IPA (the underlined ḇ ḏ g̱ j̱ are not read: g̱h is غ
          in Platts and Fallon, ḏ is ذ in DIN). The ASCII letters are the parser patch's (pritchett_scripts/ghalib.js). */
       .replace(/ṇ|ṇ/g, '.n').replace(/ḷ|ḷ/g, '.l')
       .replace(/b̤|ɓ/g, '.b').replace(/j̈|ʄ/g, '.j').replace(/d̤|ɗ/g, '.d').replace(/g̈|ɠ/g, '.g')
       .replace(/ġh|ġ/g, ';g')
       .replace(/ḳh|ḳ/g, ';x')
       .replace(/ṭ/g, ';t')
       .replace(/ḍ/g, ';d')
       .replace(/ṛ/g, ';r')
       .replace(/ṣ/g, '.s')
       .replace(/ż|ẕ/g, ';z')            /* ذ: Pritchett writes ż, scholars ẕ */
       .replace(/ẓ/g, '.z')                /* ض */
       .replace(/ṡ|s̱|s̤/g, ';s')              /* ث: Pritchett ṡ, scholars s̱, Platts s̤ */
       .replace(/z̤/g, ':z')
       .replace(/t̤/g, ':t')
       .replace(/ḥ/g, ';h')
       .replace(/ʿ/g, '((')
       .replace(/[’ʾ']/g, '))')
       .replace(/u([aā])/g, 'u))$1')
       .replace(/aa(?!\)\))(?=[ieo])/g, 'aa))');
  return s;
}

/* Rekhta's Urdu is unvocalised, so what the engine cannot see in it, the Roman does say. The Roman is split on
   spaces and hyphens; where it lines up word-for-word with the Urdu, each Urdu word gets
     - a zer for iẓāfat (bulbul-e-betāb; ۂ for a final ہ), and
     - a shadda on the letter the Roman doubles (jannat, muqaddar, patthar = pat+thar), the one unwritten-tashdid case.
   The engine reads written marks literally. The takhallus sign ؔ (U+0614) is stripped: it is a name mark, not a letter.
   A line that does not align keeps its plain Urdu.
   (Used by the reader and Look up scans for Rekhta lines, and by scripts/lib_scan.js: one copy.) */
const RK_NON_LATIN = /[\u0600-\u06ff\u0900-\u097f]/;
const RK_ROMAN_VOWEL = /[aeiouāīūñ]/;
const RK_URDU_NONCONS = /[اآىیےںءأئؤۂھً-ٰٟؔ]/;   // و ہ ی can be consonants: tried per word below
const RK_MAYBE_CONS = ['و', 'ی', 'ہ'];
const RK_DIGRAPH_H = /[bcdgjkpstṭḍṛḳġ]/;

function rkRomanConsonants(word) {   // [{ch, dbl}] one entry per consonant letter ('th' = one), doubled letters marked
    const w = word.toLowerCase().replace(/[-’‘ʾ']/g, ''), out = [];
    let afterVowel = true;
    for (let i = 0; i < w.length; i++) {
        const c = w[i];
        if (RK_ROMAN_VOWEL.test(c)) { afterVowel = true; continue; }
        const last = out[out.length - 1];
        if (c === '.') {   // .a .i .u = ʿain (ta.alluq); .e .ī after a vowel = hamza (aa.e), which is not a consonant here
            if (/[aiu]/.test(w[i + 1] || '')) { out.push({ ch: 'ʿ', dbl: false }); afterVowel = false; }
            continue;
        }
        if (c === 'h' && last && !afterVowel && last.ch.length === 2 && last.ch[1] === 'h') continue;   // chh: the h of an aspirate already taken
        let unit = c;
        if (w[i + 1] === 'h' && RK_DIGRAPH_H.test(c)) { unit = c + 'h'; i++; }
        if (last && !afterVowel && (last.ch === unit || (unit.length === 2 && last.ch === unit[0]))) { last.dbl = true; last.ch = unit; }
        else out.push({ ch: unit, dbl: false });
        afterVowel = false;
    }
    return out;
}

function rkAddTashdid(uw, rw) {   // uw: one Urdu word, rw: its Roman; returns uw with a shadda where Roman doubles a consonant
    if (/ّ/.test(uw)) return uw;
    const rc = rkRomanConsonants(rw);
    const di = rc.findIndex(u => u.dbl);
    if (di < 0) return uw;
    const letters = [...uw.normalize('NFC')];
    for (let mask = 0; mask < 8; mask++) {   // which of و ی ہ count as consonants in this word
        const extra = RK_MAYBE_CONS.filter((_, k) => mask & (1 << k));
        const cons = [];
        letters.forEach((ch, i) => { if (!RK_URDU_NONCONS.test(ch) && (!RK_MAYBE_CONS.includes(ch) || extra.includes(ch))) cons.push(i); });
        if (cons.length === rc.length) { letters.splice(cons[di] + 1, 0, 'ّ'); return letters.join(''); }
    }
    return uw;   // not a clean letter-for-letter match: leave it
}

/* The pen-name sign is not a letter. Allāh is spelled several ways (اللّٰہ الّلہ, with an honorific sign: اللہؐ) and joined
   with a stray ZWNJ (رسول‌ اللہ); the engine reads plain اللہ (handbook 3.4 waṣl). Other words keep their honorific sign:
   the engine already reads محمدؐ as the poets do. */
function rkPlain(ur) {
    return ur.replace(/[\ufb50-\ufdff\ufe70-\ufeff]/g, c => c.normalize('NFKC')).replace(/ؔ/g, '').replace(/\u200c(?=\s)|(?<=\s)\u200c/g, '')
        .replace(/(?:الل[ّٰ]+ہ|الّلہ|اللہ)[\u0610-\u061a]*/g, 'اللہ');   // only the two-lām spellings: الٰہ (ilāh) is another word
}

/* ---- Persian (Fārsī) input for the Scan tab ----
   faScanText: a line in Persian spelling, written the way the engine reads verse. Iranian letters → the engine's (ه → ہ,
   ي → ی, ك → ک, هٔ / ۀ → ۂ for the iẓāfat), the half-space joiner (نمی‌دانم) → a space, and a nūn after a long vowel at a word's end
   → ں: Persian prosody does not count it (این chūn → ایں, جان → جاں), exactly as Urdu verse spelling marks it.
   detectScanLang: 'fa' when the text uses Iranian letters or reads as Persian (است، نیست، می‌، را …), else 'ur'. */
/* Iranian spelling the Urdu-script engine misreads, fixed while the ZWNJ still shows what is one word:
   - ast written onto a word with a ZWNJ is contracted (مشکل‌ست mush-ki-last, سوخته‌ست sūḳh-tast: the ه goes);
   - final -وی after a consonant is ū + y (روی rūy, موی, هایاهوی), written وئے as Urdu writes it, which the engine reads
     as rū, rūy or rū-yi (به رویی), not ravī; the -avī adjectives (قوی, معنوی) and the verbs ravī / shavī (می‌روی, نشوی, bare شوی) keep their spelling;
   - آ inside a word opens a compound's second word (دلآویز), split off so liaison may join it (di-lā-vez);
   - so does the alif of a verb stem after the preverbs bar-, dar-, farā-, furū- (برافشانیم ba-raf-shā-nīm, دراندازیم
     da-ran-dā-zīm), which the engine would otherwise read as a long ā;
   - final -ای after ā is the iẓāfat (or yā) -ye, as Urdu writes it ائے (سودای saudā-ye, دعای, برای);
   - کاین is ke + īn, one syllable (کیں kīn); توی is tu-yī ("you are"), not ū + y.
   Punctuation goes first: the engine would read ، or ؟ as a letter (دل، as two syllables). */
/* how common a meter is in Persian, to break a tie between equally good fits: Ganjoor's verse count for it (PERSIAN_METERS,
   data/persian_meters.json, summed over the Ganjoor meters that are this Urdu meter). The rubāʿī's 24 patterns are not in that
   list; they rank with the middle of it. */
let _faMeterVerses = null;
function getFaMeterPopularity(id) {
  if (!_faMeterVerses) {
    let list = null;
    try { list = PERSIAN_METERS; } catch (e) { /* declared in a later file (17c-circles.js): not yet, in a partial load */ }
    if (!Array.isArray(list)) return String(id).startsWith('R') ? 60000 : 0;   // not cached: asked again once it exists
    _faMeterVerses = {};
    list.forEach(m => {
      (m.urdu || []).forEach(u => { _faMeterVerses[u] = (_faMeterVerses[u] || 0) + (m.verses || 0); });
      _faMeterVerses['F' + m.gid] = m.verses || 0;
    });
  }
  const s = String(id);
  return s.startsWith('R') ? 60000 : (_faMeterVerses[s] || 0);
}
const FA_PREVERB = /(^|[\s\u200c])(بر|در|فرا|فرو|باز|پیش)(?=(آمد|آید|آورد|افشان|انداز|انداخت|افروز|افروخت|افکن|افگن|افت|اوفت|انگیز|انگیخت|افراز|افراشت|اندیش|ایست|نگذر|نگرد|ندار|نرو|نبین|نشنو|نمان|نرس|نگوی|نخواه|گذر|گذشت|گشای|گشود|خورد|خوان|شنو|پذیر|گرد|گشت))/g;
const FA_AVI = /^(قوی|معنوی|علوی|نبوی|دنیوی|اخروی|لغوی|مولوی|ثانوی|پهلوی|نحوی|دعوی|تقوی|فتوی|سلوی|عیسوی|موسوی|اموی|بدوی|خسروی|کسروی)$/;
function faIranianSpelling(s) {
  return s.replace(/[،؛؟!?.:«»"“”()…]+/g, ' ').replace(/ه\u200cا?ست(?=$|[\s،.!؟])/g, 'ست')
    .replace(/([^\sاوی\u200c])\u200cا?ست(?=$|[\s،.!؟])/g, '$1ست')
    .replace(/(^|[\s\u200c])([^\s\u200c]*[^\s\u200cا]وی)(?=$|[\s\u200c،.!؟])/g, (m, a, w, at, str) => {
      const verb = /^[نب]?(رو|شو)ی$/.test(w) && (w !== 'روی' || /می\u200c?$|می $/.test(str.slice(0, at + a.length)));
      if (w === 'توی') return a + 'توئی';
      return a + (verb || FA_AVI.test(w) ? w : w.slice(0, -1) + 'ئے');
    })
    .replace(/(^|[\s\u200c])([^\s\u200c]+ا)ی(?=$|[\s\u200c])/g, '$1$2ئے')
    .replace(/(^|[\s\u200c])کاین(?=$|[\s\u200c])/g, '$1کیں')
    .replace(/(^|[\s\u200c])کارام(?=$|[\s\u200c])/g, '$1کہ آرام')
    .replace(/(^|[\s\u200c])(چونکه|چونکہ|چونک)(?=$|[\s\u200c])/g, '$1چوں کہ')
    .replace(/(^|[\s\u200c])(زانکه|زانکہ|زانک)(?=$|[\s\u200c])/g, '$1از آں کہ')
    .replace(/(^|[\s\u200c])یکدیگرند(?=$|[\s\u200c])/g, '$1یک دیگرند')
    .replace(/(^|[\s\u200c])یکدیگر(?=$|[\s\u200c])/g, '$1یک دیگر')
    .replace(/ذوال/g, 'ذو ال')
    .replace(/([^\s\u200c])آ/g, (m, c, at, str) => {
      const w = (str.slice(0, at + m.length).match(/\S+$/) || [''])[0];
      return /^(مرآ|قرآ|مآ)/.test(w) ? m : c + ' آ';
    })
    .replace(FA_PREVERB, '$1$2 ');
}
function faScanText(s) { return faProsodyText(faScanSpelling(s)); }
/* the spelling half of faScanText, word by word (no line-end prosody): for word lists (data/fa_scan.json verbs) */
function faScanSpelling(s) {
  return faIranianSpelling(String(s || '').normalize('NFC')
    .replace(/[\ufb50-\ufdff\ufe70-\ufeff]/g, c => c.normalize('NFKC'))
    .replace(/\u200c(?=[\u064B-\u0655])/g, '')   // an editor's zer after a ZWNJ (دورباش‌ِ) belongs to the letter before it
    .replace(/\u0652|\u0640/g, ''))   // sukūn (fully voweled text): the engine reads a bare consonant as closing the syllable anyway
    .replace(/\u200c/g, ' ').replace(/ي|ى/g, 'ی').replace(/ك/g, 'ک')
    .replace(/هٔ|ۀ/g, 'ۂ').replace(/ه/g, 'ہ')
    .replace(/ہ یِ(?=$|\s)/g, 'ۂ')   // دیده‌یِ: the iẓāfat after a silent h, as Urdu writes it (dīda-e)
    .replace(/([آاو])یِ(?=$|\s)/g, '$1ئِ')   // رویِ, جایِ: -ye after a long vowel, Urdu روئے (rū-e)
    .replace(/([آاو])یی(?=$|\s)/g, '$1ئی')   // تویی, جایی: ī after a long vowel, Urdu توئی
    .replace(/([آاوی])ن(?=$|[\s،۔؟!])/g, '$1ں')   // آن is آں in Urdu spelling, like جان → جاں
    .replace(/[ \t]+/g, ' ').trim();
}
/* Persian prosody spelled out for the engine (Persian lines only): after a consonant, ast loses its alif and joins the word
   (دیگر است → دیگرست dī-ga-rast, as Persian often writes it); after a vowel it stays a word of its own. */
function faProsodyText(s) {
  return String(s || '').replace(/(^|\s)(\S*[^\sاوی‌ہۂۓ])\s+است(?=$|[\s،۔؟!])/g, (m, a, w) => a + w.replace(/ں$/, 'ن') + 'ست')   // jā-nast: the n starts a syllable
    /* the line's last word ending in a long vowel + s/sh/kh/f + t (dōst, nīst, dāsht, sākht, yāft) is one long syllable at the
       end of a line; the engine lets only ONE final consonant go uncounted, so the t is dropped here. Only these clusters:
       Urdu script hides short vowels, so دیدم (dī-dam) looks like an overlong ending and must not be touched. */
    .replace(/([^\s])([اوی])([سشخف])ت(?=[\s،۔؟!]*$)/, '$1$2$3')   // a word-initial alif is a short a (ast, hast): not touched
    /* and so is any long ā / ī + one consonant there (andāzīm, jahān, yār): the last syllable of a hemistich counts long, whatever
       it holds. Not after و, which may be the consonant v (shavad, ravad), nor ی after ا or و, the consonant y (bar-ā-yad,
       ḥikā-yat, gū-yad, ā-yad): those end in a short vowel + consonant */
    .replace(/([^\s])ا([^\sاویںہۂئ])(?=[\s،۔؟!]*$)/, '$1ا')
    .replace(/([^\sاوآ])ی([^\sاویںہۂئ])(?=[\s،۔؟!]*$)/, '$1ی')
    /* mid-line the same word is long + short, never more (Mahdavi Mazdeh 2019: a syllable holds at most three morae, the
       second coda consonant is extrametrical): navāḳht yār → navāḳh yār, dōst ke → dōs ke. Not before a vowel-initial word,
       where the t starts the next syllable (dōst-ast) */
    .replace(/([^\s])([اوی])([سشخف])ت(?=\s+[^\sاآ])/g, '$1$2$3');
}
window.faProsodyText = faProsodyText;

/* Persian liaison (vasl), optional and decided by the meter: a word ending in a consonant joins a following word that opens
   with alif (ke ʿeshq-āsān, bar ān → ba-rān, ham az → ha-maz). آ keeps its long ā; ا before a consonant is a short vowel and
   goes. -> the line's variants: each join alone, and all of them together. */
function faLiaisonVariants(text) {
  const W = String(text || '').split(' ');
  const at = [];
  /* the conjunction و after a consonant takes that consonant (afshānīm-o → af-shā-nī-mo, dil-o jān): written as the word
     less its last letter + that letter with و, which the engine reads as one short syllable (its own join costs 1.2) */
  for (let i = 0; i < W.length - 1; i++) if ((/^[اآ]/.test(W[i + 1]) || W[i + 1] === 'و') && W[i].length > 1 && !/[اوی‌ہۂۓِ]$/.test(W[i])) at.push(i);
  const join = idx => {
    const v = W.slice();
    for (const i of idx.slice().reverse()) {
      if (W[i + 1] === 'و') { v[i] = W[i].slice(0, -1); v[i + 1] = W[i].slice(-1) + 'و'; continue; }
      v[i] = v[i] + v[i + 1].replace(/^آ/, 'ا').replace(/^ا(?=[^ا])/, m => W[i + 1][0] === 'آ' ? m : ''); v.splice(i + 1, 1);
    }
    return v.join(' ');
  };
  const out = at.map(i => join([i]));
  if (at.length > 1) out.push(join(at));
  /* contractions (Shams-i Qays; Mahdavi Mazdeh 2019), also optional: ke / che before a vowel lose their e (که از → کز kaz,
     که این → کیں kīn, که او → کو kū), and ast after a vowel loses its alif (مردہ است → مردست murdast, دانا است → داناست) */
  for (let i = 0; i < W.length - 1; i++) {
    const v = W.slice();
    if (/^(کہ|چہ)$/.test(W[i]) && /^[اآ]/.test(W[i + 1])) v[i] = W[i].slice(0, -1) + W[i + 1].replace(/^آ/, 'ا').replace(/^ا(?=[^ا])/, m => W[i + 1][0] === 'آ' ? m : '');
    else if (W[i + 1] === 'است' && /[اوی]$|[^\s]ہ$/.test(W[i]) && W[i].length > 1) v[i] = W[i].replace(/ہ$/, '') + 'ست';
    /* و "and" and ز "from" before a vowel are v- and z- (Thiesen §60, §79: v-agar, v-az, z-andar), one syllable with the word */
    else if ((W[i] === 'و' || W[i] === 'ز') && /^[اآ]/.test(W[i + 1])) v[i] = W[i] + W[i + 1].replace(/^آ/, 'ا').replace(/^ا(?=[^ا])/, m => W[i + 1][0] === 'آ' ? m : '');
    else continue;
    v.splice(i + 1, 1);
    out.push(v.join(' '));
  }
  return out;
}
/* every fit of a Persian line, as written or with liaison, the cheaper per meter; a fit found only through liaison carries
   `liaison` (its text), since its syllables belong to the joined line, not to the words as written */
/* Where Persian grammar lets an iẓāfat go (the archived Jahanshiri grammar, "Genitive case" and "Noun phrase"; UT Austin
   Persian Online Resources, "Ezafe"): it joins a noun or adjective to what modifies it, so
   - never on a preposition, conjunction, particle, demonstrative (īn, ān), quantifier that takes none (har, hīch, chand),
     pronoun, number, the copula, a verb, a word already marked, a word ending in the yā of unity (ے), or the line's last word;
   - never before و, را, a preposition or conjunction (bī- is a prefix: suḳhanān-e bī-ḥasīb), the copula or a verb (the word before closes its phrase).
   Verbs: the forms scripts/lib_fa_verbs.js generates (FA_VERBS, data/fa_scan.json), and any word after می / نمی. -> word indexes */
const FA_IZ_NO_HEAD = new Set(('از بہ ب در بر با بی بے تا چو چوں کہ ک کی گر اگر و را ای اے یا نہ نی مگر چہ چنیں چناں ہر ہیچ چند ' +
  'ایں آں ہمیں ہماں من تو او ما شما ایشاں وی یک دو سہ است ست نیست ہست بود شد می نمی ہمی ز کز وز زاں زیں بدیں بداں دریں دراں ' +
  'ازیں ازاں نیز ہم باز ہنوز اگرچہ ولی لیک لیکن پس جز بجز کجا چگونہ کو آیا مرا ترا تورا یکی آری').split(' '));
const FA_IZ_NO_NEXT = new Set(('از بہ ب در بر با تا چو چوں کہ ک کی گر اگر و را ای اے یا مگر است ست نیست ہست بود شد می نمی ' +
  'ہمی ز کز وز نیز ہم باز ہنوز اگرچہ ولی لیک لیکن پس جز بجز زاں زیں بدیں بداں دریں دراں ازیں ازاں ہر').split(' '));
const FA_VERB_SET = new Set((typeof FA_VERBS !== 'undefined' && FA_VERBS) || []);
function faIzafatSlots(W) {
  const verb = i => FA_VERB_SET.has(W[i]) || FA_VERB_SET.has(W[i].replace(/یی/g, 'ئی')) || (i > 0 && /^(می|نمی|ہمی)$/.test(W[i - 1]));   // جوییم = جوئیم
  return W.map((_, i) => i).filter(i => i < W.length - 1 && W[i].length > 1 && !FA_IZ_NO_HEAD.has(W[i]) && !verb(i) &&
    !/[ِٔ]$|ۂ$|ے$/.test(W[i]) && !FA_IZ_NO_NEXT.has(W[i + 1]) && !verb(i + 1));
}
window.faIzafatSlots = faIzafatSlots;
function faScanFits(S, text, opts) {
  const best = new Map();
  /* liaison changes the words, so its fit only lends its cost to a fit of the line as written (or carries `liaison`); a guessed
     iẓāfat keeps the words, so its fit (syllables and all) stands, marked `izafat` with the text it scanned */
  const add = (fits, how, t, extra) => (fits || []).forEach(f => {
    if (f.meter && f.meter.id === 'H') return;
    const k = String(f.meter.id), had = best.get(k), c = f.c + extra;
    if (had && c >= had.c - 1e-9) return;
    if (how === 'liaison') best.set(k, had ? Object.assign({}, had, { c }) : Object.assign({}, f, { c, liaison: t }));
    else if (how === 'izafat') best.set(k, Object.assign({}, f, { c, izafat: t }));
    else if (how === 'refrain') best.set(k, Object.assign({}, f, { c, refrain: t }));
    else best.set(k, f);
  });
  /* opts.target (a Set of meter ids): only whether those fit matters (a ghazal's known meter), so stop at the first fit */
  const target = opts && opts.target;
  const done = () => !!target && [...target].some(id => { const f = best.get(String(id)); return f && f.c <= 2; });
  /* opts.mustazad (meter ids): a mustazād ghazal's line, also scanned as meter + tail (faMustazadScan) */
  const mz = opts && opts.mustazad;
  const scan = (t, how, extra) => {
    if (done()) return;
    try { add(S.scanLine(t).fits, how, t, extra); if (mz) add(faMustazadScan(S, t, mz).fits, how, t, extra); } catch (e) { /* a variant the engine cannot read */ }
  };
  scan(text, null, 0);
  for (const v of faLiaisonVariants(text)) scan(v, 'liaison', 0);
  /* opts.guessIzafat (true for up to three, or a number): text with no Roman to say where the iẓāfat goes (pasted Iranian text,
     Ganjoor's plain text). Only where Persian grammar allows one (faIzafatSlots), each at a small cost so the line as written wins
     when it fits; fewest first. */
  if (opts && opts.guessIzafat) {
    const W = String(text || '').split(' ');
    const at = faIzafatSlots(W), most = opts.guessIzafat === true ? 3 : opts.guessIzafat;
    const iz = w => /[ہ]$/.test(w) ? w.replace(/ہ$/, 'ۂ') : w.replace(/ں$/, 'ن') + 'ِ';   // nāzanī-ne: before an iẓāfat the n is a full consonant
    let sets = [[]];
    for (const i of at) sets = sets.concat(sets.filter(x => x.length < most).map(x => x.concat(i)));
    sets = sets.slice(1).sort((a, b) => a.length - b.length);
    for (const idx of sets) scan(W.map((w, i) => idx.includes(i) ? iz(w) : w).join(' '), 'izafat', 0.3 * idx.length);
  }
  /* opts.refrain (with a target): a line that still misses its meter may carry a sung refrain (faRefrainVariants); the shortened
     line counts only where it fits a target meter at ≤ 2, and its fit carries `refrain` (the text it scanned) */
  if (opts && opts.refrain && target && !done()) {
    const want = new Set([...target].map(String));
    const keep = (fits, t) => add((fits || []).filter(f => want.has(String(f.meter.id)) && f.c <= 2), 'refrain', t, 0);
    for (const v of faRefrainVariants(text)) for (const t of [v].concat(faLiaisonVariants(v))) {
      if (done()) break;
      try { keep(S.scanLine(t).fits, t); if (mz) keep(faMustazadScan(S, t, mz).fits, t); } catch (e) { /* unreadable variant */ }
    }
  }
  const nonHindi = [...best.values()].filter(f => f.meter.id !== 'H');
  return nonHindi.sort((a, b) => {
    const diff = a.c - b.c;
    if (Math.abs(diff) > 0.05) return diff;
    const popA = getFaMeterPopularity(a.meter.id);
    const popB = getFaMeterPopularity(b.meter.id);
    return (popB - popA) || diff;
  });
}
window.faLiaisonVariants = faLiaisonVariants;
window.faScanFits = faScanFits;

/* Mustazād (Persian): each line of a meter followed by an added phrase made of the meter's first and last feet (hazaj #8 +
   mafʿūlu faʿūlun: "har lahza ba-shakle but-e-'ayyār bar āmad / dil burd-o-nihāñ shud"). The head (all but the last 2–6
   words) fits a meter at cost ≤ 2, the tail exactly that meter's first + last foot (≤ 2), and no grafted word crosses the
   split. -> a scanLine-like result {words, units, fits}: per meter its cheapest split, as ONE fit under the meter's own id whose
   pattern runs on through the tail after a caesura, so explain() and the chips give the whole line (fit.mustazad = words in the
   head). ids (meter ids): only those meters (a mustazād ghazal's own); none: every meter. Two shapes are no mustazād and are
   left out unless opts.loose (the ghazal meter vote, scripts/lib_scan.js, keeps them as it always had): a tail that repeats
   the words before it (a sung repeat), and a meter whose first + last foot are just its last two feet (a sālim meter running
   on: Rumi's "biyā biyā dildār-e man dildār-e man / darā darā dar kār-e man dar kār-e man" is a bayt of rajaz musaddas). */
const FA_MZ_PARTS = new WeakMap();   // meter row -> {tail, meter, runOn} or null
function faMustazadParts(S, m) {
  if (FA_MZ_PARTS.has(m)) return FA_MZ_PARTS.get(m);
  const feet = String(m.raw || '').split(/\s*\/\/?\s*/).filter(Boolean);
  let P = null;
  if (feet.length >= 3 && m.vars && m.toks) {
    const tailRaw = feet[0] + ' / ' + feet[feet.length - 1], toks = S.parseRaw(tailRaw), seq = toks.filter(t => t !== '|' && t !== '//');
    const tailVars = [{ seq, extra: 0 }, { seq: seq.concat(['c']), extra: 0 }];   // the tail ends the line: its last short may go unscanned
    P = {
      runOn: (feet[0] + feet[feet.length - 1]).replace(/\s/g, '') === (feet[feet.length - 2] + feet[feet.length - 1]).replace(/\s/g, ''),
      tail: { id: m.id, kind: m.kind, seq, vars: tailVars },
      meter: Object.assign({}, m, { raw: m.raw + ' // ' + tailRaw, toks: m.toks.concat(['//'], toks), seq: m.seq.concat(seq), cae: m.seq.length, mustazad: true,
        vars: m.vars.flatMap(h => tailVars.map(t => ({ seq: h.seq.concat(t.seq), extra: h.extra + t.extra }))) })
    };
  }
  FA_MZ_PARTS.set(m, P);
  return P;
}
function faMustazadScan(S, text, ids, opts) {
  const loose = !!(opts && opts.loose);
  const words = S.tokenize(String(text || '')), n = words.length, res = { words, units: [], fits: [] };
  if (n < 5) return res;
  const units = res.units = S.buildUnits(words);
  const want = ids ? new Set([...ids].map(String)) : null;
  const rows = S.METERS.filter(m => (!want || want.has(String(m.id))) && faMustazadParts(S, m) && (loose || !faMustazadParts(S, m).runOn));
  const same = (a, b, k) => { for (let j = 0; j < k; j++) if (words[a + j].raw !== words[b + j].raw) return false; return true; };
  const best = new Map();
  for (let t = 2; t <= Math.min(6, n - 3); t++) {
    const s = n - t;
    if (!loose && s >= t && same(s - t, s, t)) continue;
    const head = units.slice(0, s).map(us => us.filter(u => u.to < s));
    const tail = units.slice(s).map(us => us.map(u => Object.assign({}, u, { from: u.from - s, to: u.to - s, at: u })));
    for (const m of rows) {
      const h = S.matchMeter(head, s, m);
      if (!h || h.c > 2) continue;
      const P = faMustazadParts(S, m), r = S.matchMeter(tail, t, P.tail);
      if (!r || r.c - r.prior > 2) continue;
      const c = h.c + r.c - r.prior, k = String(m.id), had = best.get(k);   // the meter's prior counts once
      if (had && had.c <= c) continue;
      best.set(k, { meter: P.meter, c, seq: h.seq.concat(r.seq), mustazad: s,
        path: h.path.concat(r.path.map(st => Object.assign({}, st, { u: st.u.at, pos: st.pos + h.seq.length }))) });
    }
  }
  res.fits = [...best.values()].sort((a, b) => a.c - b.c);
  return res;
}
/* Is a Persian ghazal a mustazād? When at least half of its Persian lines miss its meter as a whole (ScanFa, cost ≤ 2) and
   scan as meter + tail (faMustazadScan, strict). texts: those lines as the engine reads them (faProsodyText); ids: the
   ghazal's meters. One rule for scripts/lib_scan.js (scanGhazal), tests/benchmark_fa.js and the reader (scanCorpusLine). */
const FA_MUSTAZAD_SHARE = 0.5;
function faMustazadGhazal(S, texts, ids) {
  if (!ids || !ids.length || !texts.length) return false;
  const want = new Set([...ids].map(String)), need = FA_MUSTAZAD_SHARE * texts.length;
  let yes = 0, left = texts.length;
  for (const t of texts) {
    if (yes >= need || yes + left < need) break;
    left--;
    try { if (!S.scanLine(t).fits.some(f => want.has(String(f.meter.id)) && f.c <= 2) && faMustazadScan(S, t, want).fits.length) yes++; }
    catch (e) { /* a line the engine cannot read */ }
  }
  return yes >= need;
}
window.faMustazadScan = faMustazadScan;
window.faMustazadGhazal = faMustazadGhazal;

/* Sung refrains written into a Persian line (Jami: "gul az ruḳhat āmoḳhta nāzuk badanī rā badanī rā badanī rā"): the line
   without the repeats of its last 1–4 words, and its first half when the second half repeats it. Only tried where the line as
   written misses its ghazal's meter, and kept only where the shortened line fits it (faScanFits opts.refrain, scanCorpusLine):
   Rumi repeats words inside the meter too ("zahe ʿishq zahe ʿishq", "āyina-am man āyina-am man"). */
function faRefrainVariants(text) {
  const W = String(text || '').split(' ').filter(Boolean), n = W.length, out = [];
  const eq = (a, b, k) => W.slice(a, a + k).join(' ') === W.slice(b, b + k).join(' ');
  for (let k = 1; k <= 4; k++) {
    let cut = n;
    while (cut - 2 * k >= 0 && eq(cut - 2 * k, cut - k, k)) cut -= k;
    if (cut < n && cut >= 3) out.push(W.slice(0, cut).join(' '));
  }
  if (n >= 6 && n % 2 === 0 && eq(0, n / 2, n / 2)) out.push(W.slice(0, n / 2).join(' '));
  return [...new Set(out)];
}
window.faRefrainVariants = faRefrainVariants;

/* ---- A Persian line read by its own Roman ----
   Urdu script hides the short vowels, so the engine guesses a word's syllables from its letters and its word list; Sufinama's
   Roman writes every vowel. For a line that misses its ghazal's meter as the script reads it, the syllable weights are taken
   from the line's own Roman instead, word by word, and matched by the engine's own matcher (matchMeter), so the fit explains
   and plays like any other. Only the ghazal's meters are tried: read this way a line fits a meter that is not its own about
   one time in a hundred (the script engine: one in seven).

   faRomanWeights: Roman (Sufinama spelling) → weights, the same reading scripts/lib_fa_scan.js romanWeights gives the word list
   (tests/persian_helpers.js holds the two together). Long vowel or closed syllable = l, open short = s; a consonant left over
   after a syllable that already closed (jān, dast, dōst) is an extra short; the nasal ñ is not counted. */
const FA_RO_LONG = /^(aa|ā|ii|ī|uu|ū|ai|au|e|ē|o|ō)/, FA_RO_SHORT = /^(a|i|u)/;
const FA_RO_CONS2 = /^(ḳh|kh|ġh|gh|sh|ch|zh|th|ph|bh|dh|jh|ṭh|ḍh|ṛh)/;
function faRomanWeights(word) { const r = faRomanSyllables(word); return r ? r.ws : null; }
/* -> {ws, lc}: the weights, and for the chips how many of the word's letters each syllable takes: one for a consonant, a long
   vowel or the nasal, none for a short vowel but the one that opens the word (alif) or closes it (the silent h) */
function faRomanSyllables(word) {
  let s = String(word || '').toLowerCase().normalize('NFC').replace(/['’‘ʿʾ"]/g, '').replace(/\./g, '');
  if (!s || /[^a-zāīūēōḳġṭḍṛñṣẓḥʔ-]/.test(s)) return null;
  s = s.replace(/-/g, '');
  const units = [];   // [kind, letters]
  while (s) {
    let m;
    if ((m = s.match(FA_RO_LONG))) { units.push(['L', 1]); s = s.slice(m[0].length); }
    else if ((m = s.match(FA_RO_SHORT))) { units.push(['S', (!units.length || s.length === m[0].length) ? 1 : 0]); s = s.slice(m[0].length); }
    else if (s[0] === 'ñ') { if (units.length) units[units.length - 1][1]++; s = s.slice(1); }
    else if ((m = s.match(FA_RO_CONS2))) { units.push(['C', 1]); s = s.slice(m[0].length); }
    else { units.push(['C', 1]); s = s.slice(1); }
  }
  const ws = [], lc = [];
  let i = 0, onset = 0;
  while (i < units.length && units[i][0] === 'C') { onset += units[i][1]; i++; }
  if (i === units.length) return null;
  while (i < units.length) {
    const v = units[i++];
    let codas = 0;
    while (i < units.length && units[i][0] === 'C') { codas++; i++; }
    const last = i >= units.length, keep = last ? codas : Math.max(0, codas - 1);   // between vowels the last consonant opens the next syllable
    if (v[0] === 'L') { ws.push('l'); lc.push(onset + v[1]); if (keep >= 1) { ws.push('s'); lc.push(keep); } }
    else if (keep === 0) { ws.push('s'); lc.push(onset + v[1]); }
    else { ws.push('l'); lc.push(onset + v[1] + 1); if (keep >= 2) { ws.push('s'); lc.push(keep - 1); } }
    onset = last ? 0 : codas - keep;
  }
  return { ws, lc };
}
window.faRomanWeights = faRomanWeights;

/* The Roman's words: an iẓāfat (-e, -ye) and the conjunction (-o, va) belong to the word before them, as the engine's own
   tokenizer hangs و on the word before it. -> [{ro, sc, iz, o}] ('o': written -o, 'va': a word of its own). `ro` is the word
   for pairing with the script; `sc` the word as it scans, with what Sufinama's notation marks kept as a consonant (ʔ): the
   ʿain or hamza inside a word (vus'at, ma'akum, sham', mir.āt), and the dot that keeps two letters apart (sub.h, maz.har:
   not bh, zh). A pen name's quotes and a word's opening ʿain weigh nothing. */
const FA_RO_VOWEL_END = /[aiuāīūeoēō]$/, FA_RO_VOWEL_START = /^[aiuāīūeoēō]/;
const FA_RO_V = 'aiuāīūeoēō', FA_RO_C = 'b-df-hj-np-tv-zḳġṭḍṛṣẓḥʔ';
function faRomanAtoms(ro) {
  const t = String(ro || '').toLowerCase().normalize('NFC').replace(/["“”,!?;:()]/g, '')
    .replace(/(^|[\s-])['’‘]([^\s'’‘]+)['’‘](?=$|[\s-])/g, '$1$2')
    .replace(/(^|[\s-])['’‘ʿʾ]+/g, '$1').replace(/['’‘ʿʾ]+(?=-)/g, 'ʔ').replace(/['’‘ʿʾ]/g, 'ʔ')
    .replace(/o\.a/g, 'uʔ').replace(/e\.a/g, 'iʔ').replace(new RegExp('([' + FA_RO_C + '])\\.a(?=$|[\\s-])', 'g'), '$1ʔ')   // sho.ala, mo.ajiz, daf.a: shuʿla, muʿjiz, dafʿ
    .replace(new RegExp('([' + FA_RO_C + '])\\.h', 'g'), '$1ḥ').replace(new RegExp('([' + FA_RO_C + '])\\.(?=[' + FA_RO_V + '])', 'g'), '$1ʔ')
    .replace(/\./g, '')
    .replace(/aa/g, 'ā').replace(/ii/g, 'ī').replace(/uu/g, 'ū').replace(/\s+e(?=\s|$)/g, '-e');
  const atoms = [];
  t.split(/\s+/).filter(Boolean).forEach(tok => tok.split('-').filter(Boolean).forEach((p, i) => {
    const last = atoms[atoms.length - 1], plain = p.replace(/ʔ/g, '').replace(/ḥ/g, 'h');
    if (!plain) return;
    if (last && i > 0 && /^(e|ye)$/.test(plain)) last.iz = true;
    else if (last && i > 0 && plain === 'o') last.o = 'o';
    else if (last && i === 0 && /^(o|va|vo)$/.test(plain) && tok === p) last.o = 'va';
    else atoms.push({ ro: plain, sc: p });
  }));
  return atoms;
}
/* Sufinama's spelling → the sounds the meter counts. ñ after a short vowel is the n of rang, chun (after a long vowel it is
   the nasal, not counted); e and o before h are the short i and u of mihr, dihad, muḥammad (not kōh, andōh, gurōh); a word
   cannot open on two consonants (pyāla, frā, drāz: piyāla, firā, dirāz; ḳhv- is ḳh); the ā written before a closing ʿain is
   short (vā'da, kā'ba: vaʿda, kaʿba); dariyā is daryā and torā turā. */
const FA_RO_OH_LONG = /^(k|and|gir|gur|shik|shuk|anb|sut)oh/;
function faRomanScanWord(w) {
  let s = String(w || '').replace(/(^|[^a])([aiu])ñ/g, '$1$2n').replace(/eh/g, 'ih');
  if (!FA_RO_OH_LONG.test(s)) s = s.replace(/oh/g, 'uh');
  if (!/^(ḳhv|khv)/.test(s) && !FA_RO_CONS2.test(s) && new RegExp('^[' + FA_RO_C + ']{2}').test(s)) s = s[0] + 'i' + s.slice(1);
  else if (FA_RO_CONS2.test(s) && !/^(ḳhv|khv)/.test(s) && new RegExp('^..[' + FA_RO_C + ']').test(s) && !FA_RO_CONS2.test(s.slice(1))) s = s.slice(0, 2) + 'i' + s.slice(2);
  return s.replace(new RegExp('āʔ(?=[' + FA_RO_C + '])', 'g'), 'aʔ').replace(/^dariy/, 'dary').replace(/^torā$/, 'turā');
}
/* One Roman word → its weights with what verse leaves open marked x (long or short): the iẓāfat and the conjunction, a final
   long vowel other than ā (Thiesen §89), the word's final -a (the silent h: ḳhāna, hama), and the particles that scan either
   way. A diphthong before the iẓāfat or the conjunction opens (mai-e: ma-ye, ḳhusrau-e: ḳhus-ra-ve).
   -> {ws, lc, cons (ends in a consonant, nothing hung on it), base} or null */
const FA_RO_PARTICLE = /^(ki|ke|ba|bi|be|za|ze|na|tu|to|do|chu|cho|va)$/;
function faRomanAtomWeights(a, sep) {
  let base = faRomanScanWord(a.sc || a.ro), flex = false;
  const extra = [];
  if ((a.iz || a.o) && /a[iu]$/.test(base)) base = base.slice(0, -1) + (/i$/.test(base) ? 'y' : 'v');
  const openA = !a.iz && !a.o && new RegExp('[' + FA_RO_C + ']a$').test(base);
  if (a.iz) { if (FA_RO_VOWEL_END.test(base)) extra.push('x'); else { base = base.replace(/ñ$/, 'n') + 'e'; flex = true; } }
  if (a.o) {
    if (extra.length || FA_RO_VOWEL_END.test(base) || (sep && a.o === 'va')) extra.push('x');
    else { base = base.replace(/ñ$/, 'n') + 'o'; flex = true; }
  }
  const r = faRomanSyllables(base);
  if (!r) return null;
  const ws = r.ws, lc = r.lc;
  if (flex) lc[lc.length - 1] = Math.max(1, lc[lc.length - 1] - 1);   // the iẓāfat and the hung conjunction have no letter in the word
  if (flex || openA || /[īūeoēō]$/.test(base) || FA_RO_PARTICLE.test(base)) ws[ws.length - 1] = 'x';
  return { ws: ws.concat(extra), lc: lc.concat(extra.map(() => 1)), cons: !extra.length && !FA_RO_VOWEL_END.test(base), base };
}
/* The word's readings: as written, and the short forms verse uses (Thiesen ch. XII): dīgar as digar, ummīd as umīd, a final
   -āh as -ah (gunāh, rāh, siyāh). -> [{ws, lc, cons}], the written one first */
function faRomanAtomAlts(a, sep) {
  const sc = a.sc || a.ro, forms = [sc];
  if (/^dīgar/.test(sc)) forms.push(sc.replace(/^dī/, 'di'));
  if (/^ummīd/.test(sc)) forms.push(sc.replace(/^umm/, 'um'));
  if (/.āh$/.test(sc)) forms.push(sc.replace(/āh$/, 'ah'));
  const out = [], seen = new Set();
  forms.forEach(f => {
    const w = faRomanAtomWeights(f === sc ? a : Object.assign({}, a, { sc: f }), sep);
    if (!w || seen.has(w.ws.join(''))) return;
    seen.add(w.ws.join(''));
    out.push(w);
  });
  return out;
}
/* Two Roman words run into one, where verse does: a particle before a vowel loses its own (ki az: kaz, na az: naz, ki ū: kū);
   ast after a vowel loses its a (jādū ast: jādūst); the verb prefix closes on the stem's first consonant (ba-shikast:
   bishkast, ma-pasand: mapsand); and inside one written word a consonant opens the next vowel (nihān-ast: nihā-nast). */
function faRomanJoins(A, B, sameWord) {
  const out = [];
  if (A.iz || A.o) return out;
  const a = A.sc || A.ro, b = B.sc || B.ro;
  if (sameWord && !FA_RO_VOWEL_END.test(a) && FA_RO_VOWEL_START.test(b)) out.push(a.replace(/ñ$/, 'n') + b);
  if (/^(ki|ke|na|chu|cho|ma|ba|za|ze)$/.test(a) && FA_RO_VOWEL_START.test(b)) out.push(a.slice(0, -1) + b);
  if (b === 'ast' && FA_RO_VOWEL_END.test(a)) out.push(a + 'st');
  const m = /^(ba|bi|be|na|ma)$/.test(a) && b.match(new RegExp('^((?:ḳh|kh|ġh|gh|sh|ch|zh)|[' + FA_RO_C + '])[aiu]((?:ḳh|kh|ġh|gh|sh|ch|zh)|[' + FA_RO_C + '])(?=[' + FA_RO_V + '])'));
  if (m) out.push(a + m[1] + m[2] + b.slice(m[0].length));
  return out;
}
/* the word's letters shared out over its syllables for the chips: `lc` letters each (faRomanSyllables), any difference from
   the letters there are made up on the long syllables, from the end */
function faRomanLetters(letters, ws, lc) {
  const m = ws.length, want = ws.map((w, i) => Math.max(1, (lc && lc[i]) || (w === 's' ? 1 : 2)));
  let diff = letters.length - want.reduce((x, y) => x + y, 0);
  for (let i = m - 1; i >= 0 && diff > 0; i--) if (ws[i] !== 's') { want[i]++; diff--; }
  if (diff > 0) want[m - 1] += diff;
  for (let pass = 0; pass < 3 && diff < 0; pass++) for (let i = m - 1; i >= 0 && diff < 0; i--) if (want[i] > 1) { want[i]--; diff++; }
  const out = [];
  let at = 0;
  want.forEach(k => { out.push(letters.slice(at, at + k)); at += k; });
  return out;
}
/* The line's written words paired with its Roman words -> [[u0, u1, p0, p1]] (words u0..u1-1 are atoms p0..p1-1) or null.
   Word for word when the counts agree; else rkAlignWords, and if the Roman has too many words for it, with the prefixes it
   writes apart (na-shanāsī, ba-ḳhudā) joined to their word first. The line's last word may have lost its closing consonants
   to faProsodyText (چیست scanned as چی), so there the Roman need only begin as the script does. */
const FA_RO_PREFIX = /^(ba|bi|be|na|ma|mī|za|ze|dar|bar)$/;
function faRomanPair(raw, atoms) {
  const n = raw.length, m = atoms.length;
  const like = (u, r) => { const a = rkSkelUr(u), b = rkSkelRo(r); return (!a && !b) || rkSim(a, b) >= 0.34; };
  const lastOk = (u, r) => { const a = rkSkelUr(u), b = rkSkelRo(r); return like(u, r) || (!!a && b.indexOf(a) === 0); };
  if (n === m && raw.every((w, i) => (i === n - 1 ? lastOk : like)(w, atoms[i].ro))) return raw.map((_, i) => [i, i + 1, i, i + 1]);
  const align = (uw, list) => {   // list: [{ro, p0, p1}]
    const g = rkAlignWords(uw, list.map(x => x.ro));
    return g && g.map(([u0, u1, q0, q1]) => [u0, u1, list[q0].p0, list[q1 - 1].p1]);
  };
  const plain = atoms.map((a, p) => ({ ro: a.ro, p0: p, p1: p + 1 })), merged = [];
  atoms.forEach((a, p) => {
    const prev = merged[merged.length - 1];
    if (prev && prev.open) { prev.ro += a.ro; prev.p1 = p + 1; prev.open = FA_RO_PREFIX.test(a.ro) && !a.iz && !a.o; }
    else merged.push({ ro: a.ro, p0: p, p1: p + 1, open: FA_RO_PREFIX.test(a.ro) && !a.iz && !a.o });
  });
  for (const list of m > n ? [plain, merged] : [plain]) {
    const g = align(raw, list);
    if (g) return g;
    /* the last word apart */
    const L = list[list.length - 1];
    if (n > 1 && list.length > 1 && lastOk(raw[n - 1], L.ro)) {
      const h = align(raw.slice(0, -1), list.slice(0, -1));
      if (h) return h.concat([[n - 1, n, L.p0, L.p1]]);
    }
  }
  return null;
}
/* res: the line's scan (its words, as the engine tokenized them); ro: its Roman; want: a Set of meter ids.
   -> the fits of those meters by the Roman's reading ([{meter, c, path, seq, roman: true}], cheapest first), [] when the Roman
   cannot be paired with the words or does not fit. The words keep their places: a group of words the Roman writes as one
   (or one word it writes as two) is a single unit, and so is a liaison across two or three. */
function faRomanFits(S, res, ro, want) {
  if (!res || !res.words || !ro || RK_NON_LATIN.test(ro) || !want || !want.size) return [];
  const words = res.words, n = words.length, atoms = faRomanAtoms(ro);
  if (!n || !atoms.length) return [];
  const groups = faRomanPair(words.map(w => w.raw), atoms);
  if (!groups) return [];
  const lettersOf = (u0, u1) => [].concat(...words.slice(u0, u1).map(w => w.letters || []));
  /* the weights of atoms p0..p1-1 run together, each `sep` choice of a free-standing va (hung on the word, or its own syllable) */
  const run = (p0, p1, sep) => {
    let acc = [{ ws: [], lc: [], cons: false }];
    for (let p = p0; p < p1; p++) {
      const alts = faRomanAtomAlts(atoms[p], sep), next = [];
      if (!alts.length) return [];
      for (const x of acc) for (const y of alts) if (next.length < 12) next.push({ ws: x.ws.concat(y.ws), lc: x.lc.concat(y.lc), cons: y.cons });
      acc = next;
    }
    return acc;
  };
  const units = words.map(() => []);
  const end = (x, u1) => {   // the line's last syllable counts long whatever it holds; a consonant left over there is not counted
    const ws = x.ws.slice(), lc = x.lc.slice();
    if (u1 === n) {
      if (x.cons && ws.length > 1 && ws[ws.length - 1] === 's') { ws.pop(); lc[lc.length - 2] += lc.pop(); }
      ws[ws.length - 1] = 'x';
    }
    return { ws, lc };
  };
  const unit = (u0, u1, list, graft) => {
    const seen = new Set(), opts = [];
    list.forEach(x => {
      if (!x) return;
      const { ws, lc } = end(x, u1), key = ws.join('');
      if (seen.has(key)) return;
      seen.add(key);
      const parts = faRomanLetters(lettersOf(u0, u1), ws, lc);
      const syl = ws.map((w, j) => ({ k: 'LEX', t: parts[j] || [], w, xs: 0 }));
      if (words[u1 - 1].suffix === 'o') syl[syl.length - 1].suf = 'o';
      opts.push({ syl, c: 0, n: '', _oi: opts.length });
    });
    if (!opts.length) return;
    const have = units[u0].find(x => x.to === u1 - 1);
    if (!have) { units[u0].push({ from: u0, to: u1 - 1, opts, graft: !!graft }); return; }
    opts.forEach(o => { if (!have.opts.some(h => h.syl.map(y => y.w).join('') === o.syl.map(y => y.w).join(''))) { o._oi = have.opts.length; have.opts.push(o); } });
  };
  const vowelWord = i => /^[اآ]/.test(words[i].raw);
  for (let g = 0; g < groups.length; g++) {
    const [u0, u1, p0, p1] = groups[g];
    const a = run(p0, p1, false);
    if (!a.length) return [];
    unit(u0, u1, a.concat(run(p0, p1, true)), u1 - u0 > 1);
    /* liaison: this group's last consonant opens the next word, which begins with a vowel (alif; not ʿain, a consonant) */
    for (let h = g + 1; h < groups.length && h <= g + 2; h++) {
      const v1 = groups[h][1];
      let ok = true, joined = '';
      for (let k = g; k < h && ok; k++) {
        const lastAtom = atoms[groups[k][3] - 1], w = faRomanAtomWeights(lastAtom, false);
        ok = !!w && w.cons && !lastAtom.iz && !lastAtom.o && vowelWord(groups[k + 1][0]) && FA_RO_VOWEL_START.test(atoms[groups[k + 1][2]].ro)
          && (k === g || groups[k][3] - groups[k][2] === 1);
      }
      if (!ok) break;
      /* the joined words as one Roman word; atoms before the first and after the last keep their own weights */
      const firstG = groups[g], lastG = groups[h];
      for (let k = g; k <= h; k++) joined += atoms[k === g ? groups[k][3] - 1 : groups[k][2]].ro.replace(/ñ$/, k < h ? 'n' : 'ñ');
      const head = run(firstG[2], firstG[3] - 1, false)[0];
      const mid = faRomanAtomWeights(Object.assign({}, atoms[lastG[2]], { ro: joined, sc: joined }), false);
      const tail = lastG[3] > lastG[2] + 1 ? run(lastG[2] + 1, lastG[3], false)[0] : null;
      if (!head || !mid || (lastG[3] > lastG[2] + 1 && !tail)) continue;
      unit(u0, v1, [{ ws: head.ws.concat(mid.ws, tail ? tail.ws : []), lc: head.lc.concat(mid.lc, tail ? tail.lc : []), cons: tail ? tail.cons : mid.cons }], true);
    }
  }
  /* two neighbouring Roman words run into one (faRomanJoins), in one written word or across two */
  const groupOf = [];
  groups.forEach((g, gi) => { for (let p = g[2]; p < g[3]; p++) groupOf[p] = gi; });
  for (let p = 0; p + 1 < atoms.length; p++) {
    const gp = groupOf[p], gq = groupOf[p + 1];
    if (gp === undefined || gq === undefined) continue;
    faRomanJoins(atoms[p], atoms[p + 1], gp === gq).forEach(j => {
      const head = run(groups[gp][2], p, false)[0], tail = run(p + 2, groups[gq][3], false)[0];
      if (!head || !tail) return;
      const mids = faRomanAtomAlts(Object.assign({}, atoms[p + 1], { ro: j, sc: j }), false);
      unit(groups[gp][0], groups[gq][1], mids.map(m => ({ ws: head.ws.concat(m.ws, tail.ws), lc: head.lc.concat(m.lc, tail.lc), cons: tail.ws.length ? tail.cons : m.cons })), true);
    });
  }
  const fits = [];
  S.METERS.forEach(m => {
    if (!want.has(String(m.id)) || !m.vars) return;
    let r = null;
    try { r = S.matchMeter(units, n, m); } catch (e) { r = null; }
    if (r) fits.push({ meter: m, c: r.c, path: r.path, seq: r.seq, roman: true });
  });
  return fits.sort((x, y) => x.c - y.c);
}
window.faRomanFits = faRomanFits;


/* Which language a line is: Iranian letters (ي ك ۀ, final ه) say Persian outright; otherwise each word's log-odds of Persian
   over Urdu (LANG_WORDS, data/lang_words.json, mined by scripts/build_lang_words.js from the line languages of the shipped
   collections) is summed, from the two languages' share of lines; Persian above a margin. Scored by tests/benchmark_lang.js. */
const LANG_WORDS = /*@@LANG_WORDS@@*/;
function detectScanLang(text) {
  const t = String(text || '');
  if (/[يكۀ]|هٔ|ه(?=$|[\s،۔])/.test(t)) return 'fa';   // (not the ZWNJ: Rekhta's Urdu uses it too, شعلہ‌رو)
  const roman = /[a-zA-Z]/.test(t), table = (LANG_WORDS && LANG_WORDS[roman ? 'ro' : 'ur']) || {};
  const toks = roman ? t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ʿʾ’'‘.]/g, '').split(/[^a-z]+/)
    : t.normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').split(/[\s،۔؟!]+/);
  let score = (LANG_WORDS && LANG_WORDS.prior) || 0;
  new Set(toks.filter(Boolean)).forEach(w => { if (table[w]) score += table[w]; });
  return score > (roman ? 2.5 : 4) ? 'fa' : 'ur';   // margins set on the mining half (Urdu kept at 99.8%+): reading Urdu as Persian respells it, so the doubt goes to Urdu
}
window.faScanText = faScanText;
window.faScanSpelling = faScanSpelling;
window.detectScanLang = detectScanLang;

/* ---- Persian words in Roman and Devanagari (Sufinama's spellings, data/fa_lexicon.json) ----
   faKey must stay identical to scripts/lib_fa_lexicon.js. A word not in the list is tried as a known stem with Persian
   prefixes (mī-, namī-, be-, ba-, na-) and endings (-hā, -ān, -am, -ī, -ash …); failing that, the caller falls back. */
let faLex = (typeof FA_LEXICON !== 'undefined' && FA_LEXICON) || {};
function setFaLexicon(lex) { faLex = lex || {}; }   // tests/benchmark_fa.js scores a list built without its test poets
function faKey(w) {
  return String(w || '').normalize('NFC')
    .replace(/[\ufb50-\ufdff\ufe70-\ufeff]/g, c => c.normalize('NFKC'))
    .replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d\u0610-\u061a\u0654]/g, '')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[هۂۀة]/g, 'ہ').replace(/ں/g, 'ن')
    .replace(/[^\u0621-\u06d3]/g, '');
}
const FA_PREFIX = [['نمی', 'namī-', 'नमी-'], ['می', 'mī-', 'मी-'], ['بی', 'be-', 'बे-'], ['ب', 'ba-', 'ब-'], ['ن', 'na-', 'न-']];
/* ئے after a vowel is the iẓāfat / yā of a known word (روئے rū, faLineScripts adds the -e); a silent h after a known stem is the
   participle's -a (کردہ karda, شدہ shuda) */
const FA_SUFFIX = [['ئے', '', ''], ['ہا', '-hā', '-हा'], ['ہای', '-hā-e', '-हा-ए'], ['ان', 'ān', 'ान'], ['یم', 'īm', 'ीम'], ['ید', 'īd', 'ीद'], ['ہ', 'a', 'ः'],
  ['ند', 'and', 'न्द'], ['ست', 'st', 'स्त'], ['ام', 'am', 'म'], ['م', 'am', 'म'], ['ش', 'ash', 'श'], ['ت', 'at', 'त'], ['ی', 'ī', 'ी']];
/* exact spelling first; then the other final yeh (Iranian ی for Urdu ے, and back). Written ی, the ending reads -ī even when the list
   has the word only with ے (سجودی sujūdī, its سجودے sujūde), as it does for a word the list lacks (نمازی namāzī): one ending, one
   vowel, and بیداری is bedārī. Two-letter words (بی be, نی) and an iẓāfat's ی after a vowel (ابروی abrū) keep the list's reading */
function faLookup(k) {
  const swap = !faLex[k] && k.length > 2 && /ی$/.test(k) && faLex[k.slice(0, -1) + 'ے'];
  if (swap && /[^aeiouāīūʾ.]e$/.test(swap[0])) return { ro: swap[0].slice(0, -1) + 'ī', hi: (swap[1] || '').replace(/े$/, 'ी') };
  const e = faLex[k] || (/ی$/.test(k) && faLex[k.slice(0, -1) + 'ے']) || (/ے$/.test(k) && faLex[k.slice(0, -1) + 'ی']);
  return e ? { ro: e[0], hi: e[1] || '' } : null;
}
/* a Persian word its neighbours decide: بہ before از / ز / کہ is bih, "better" (better than, better that: never the preposition ba
   there), and ای is the caller's ai, "O", unless it ends a participle (کردہ ای karda ī, "you have done") */
function faContextWord(w, prev, next) {
  const k = faKey(w), p = faKey(prev), n = faKey(next);
  if (k === 'بہ' && /^(از|ز|کہ)$/.test(n)) return { ro: 'bih', hi: 'बिह' };
  if (k === 'ای' && !(/ہ$/.test(p) && !/^(کہ|بہ)$/.test(p))) return { ro: 'ai', hi: 'ऐ' };
  return null;
}
/* The old "don't": م + a verb's imperative (مکن "don't do"; today نکن). Imperative as written after the م: [its classical Roman,
   the verb, its Roman, "don't …", what else the word can be, today's form where it is not ن + the imperative]. One table gives the
   reading of a form no list has (faWordScripts, faVerseForm) and the word panel's note and dictionary entry (faVerseNote), so they
   agree. Left out: imperatives that make another common word (منال, مرس) */
const FA_DONT = {
  'کن': ['kun', 'کردن', 'kardan', 'do'], 'شو': ['shau', 'شدن', 'shudan', 'become'], 'رو': ['rau', 'رفتن', 'raftan', 'go'],
  'گو': ['gū', 'گفتن', 'guftan', 'say'], 'دہ': ['dih', 'دادن', 'dādan', 'give'], 'زن': ['zan', 'زدن', 'zadan', 'strike'],
  'خور': ['ḳhur', 'خوردن', 'ḳhurdan', 'eat or drink', '{غم مخور|ġham maḳhur} is “don’t grieve”.'], 'پرس': ['purs', 'پرسیدن', 'pursīdan', 'ask'], 'باش': ['bāsh', 'بودن', 'būdan', 'be'],
  'جو': ['jū', 'جستن', 'justan', 'seek'], 'جوی': ['jūy', 'جستن', 'justan', 'seek'], 'گیر': ['gīr', 'گرفتن', 'giriftan', 'take'],
  'کش': ['kush', 'کشتن', 'kushtan', 'kill', 'Read {|makash}, it is “don’t draw” or “don’t bear”.'],
  'دار': ['dār', 'داشتن', 'dāshtan', 'keep', 'It can also be the noun {|madār}, “orbit, pivot”.', 'نداشتہ باش'],
  'نہ': ['nih', 'نہادن', 'nihādan', 'put'], 'بر': ['bar', 'بردن', 'burdan', 'carry off'], 'ساز': ['sāz', 'ساختن', 'sāḳhtan', 'make'],
  'سوز': ['sūz', 'سوختن', 'sūḳhtan', 'burn'], 'بند': ['band', 'بستن', 'bastan', 'bind'], 'نشین': ['nishīn', 'نشستن', 'nishastan', 'sit'],
  'خواہ': ['ḳhāh', 'خواستن', 'ḳhāstan', 'want'], 'دان': ['dān', 'دانستن', 'dānistan', 'suppose'], 'گرد': ['gard', 'گشتن', 'gashtan', 'turn'],
  'پیچ': ['pīch', 'پیچیدن', 'pīchīdan', 'twist'], 'شکن': ['shikan', 'شکستن', 'shikastan', 'break'], 'پوش': ['pūsh', 'پوشیدن', 'pūshīdan', 'cover'],
  'خند': ['ḳhand', 'خندیدن', 'ḳhandīdan', 'laugh'], 'ریز': ['rīz', 'ریختن', 'rīḳhtan', 'spill'], 'ران': ['rān', 'راندن', 'rāndan', 'drive away'],
  'گذار': ['guzār', 'گذاشتن', 'guzāshtan', 'leave'], 'گذر': ['guzar', 'گذشتن', 'guzashtan', 'pass by'], 'فروش': ['furūsh', 'فروختن', 'furūḳhtan', 'sell'],
  'خر': ['ḳhar', 'خریدن', 'ḳharīdan', 'buy'], 'ترس': ['tars', 'ترسیدن', 'tarsīdan', 'be afraid'], 'کوش': ['kosh', 'کوشیدن', 'koshīdan', 'strive'],
  'گریز': ['gurez', 'گریختن', 'gureḳhtan', 'flee'], 'خوان': ['ḳhān', 'خواندن', 'ḳhāndan', 'call or read'], 'رنج': ['ranj', 'رنجیدن', 'ranjīdan', 'take offence'],
  'رنجان': ['ranjān', 'رنجانیدن', 'ranjānīdan', 'hurt'], 'پندار': ['pindār', 'پنداشتن', 'pindāshtan', 'suppose'], 'نوش': ['nūsh', 'نوشیدن', 'nūshīdan', 'drink'],
  'مان': ['mān', 'ماندن', 'māndan', 'stay'], 'میر': ['mīr', 'مردن', 'murdan', 'die'], 'نگر': ['nigar', 'نگریستن', 'nigarīstan', 'look'],
  'گشا': ['gushā', 'گشادن', 'gushādan', 'open'], 'یا': ['yā', 'آمدن', 'āmadan', 'come'], 'یازار': ['yāzār', 'آزردن', 'āzardan', 'hurt'],
  'یاور': ['yāvar', 'آوردن', 'āvardan', 'bring'], 'یفگن': ['yafgan', 'افگندن', 'afgandan', 'throw', '', 'نیفکن'], 'ینداز': ['yandāz', 'انداختن', 'andāḳhtan', 'throw']
};
function faDont(k) { return k[0] === 'م' && Object.prototype.hasOwnProperty.call(FA_DONT, k.slice(1)) ? FA_DONT[k.slice(1)] : null; }
function faDontScripts(k) {
  const d = faDont(k), ro = d && 'ma' + d[0];
  return d ? { ro: ro, hi: asciiToScripts(scholarRoToAscii(ro, k)).hi || '' } : null;
}
/* Verse's short and joined forms: [the reading it must have (مہ mah, not mih), the full word or words, meaning, what else it can be] */
const FA_SHORT = {
  'ز': [/^z/, [['از', 'az']], '“from” or “than”'], 'کز': [/^kaz/, [['کہ', 'ki'], ['از', 'az']], '“that … from”, “from which”'],
  'وز': [/^vaz/, [['و', 'va'], ['از', 'az']], '“and from”'], 'زان': [/^zā/, [['از', 'az'], ['آن', 'ān']], '“from that”'],
  'زین': [/^zī/, [['از', 'az'], ['این', 'īn']], '“from this”', 'It can also be {|zīn}, “saddle”.'],
  'گر': [/^gar/, [['اگر', 'agar']], '“if”'], 'ار': [/^ar/, [['اگر', 'agar']], '“if”'], 'ور': [/^var/, [['و', 'va'], ['اگر', 'agar']], '“and if”'],
  'چو': [/^ch/, [['چون', 'chūn']], '“like” or “when”'], 'مہ': [/^mah/, [['ماہ', 'māh']], '“moon” or “month”'],
  'شہ': [/^shah/, [['شاہ', 'shāh']], '“king”'], 'رہ': [/^rah/, [['راہ', 'rāh']], '“road, way”'],
  'گہ': [/^gah/, [['گاہ', 'gāh']], '“time” or “place”; {گہ گہ|gah gah} is “now and then”']
};
/* What the word panel says about a classical form in a Persian line, or null: its sentence ({script|Roman} marks a quoted word),
   the dictionary words to look up in its place (ز: از, not زہ; the form itself too where it is also another word). The word as
   read decides (ro), so the note never says other than the Roman beside it; بہ and ای go by faContextWord, as their reading does */
function faVerseNote(ur, ro, prev, next) {
  const k = faKey(ur).replace(/^اے$/, 'ای'), me = '{' + k + '|' + ro + '}', s = Object.prototype.hasOwnProperty.call(FA_SHORT, k) && FA_SHORT[k], d = faDont(k);
  if (!k || !ro) return null;
  if (s) return !s[0].test(ro) ? null : { key: k, look: s[1].filter(x => !/^(و|کہ)$/.test(x[0])).concat(s[3] ? [[k, ro]] : []),
    text: me + ' is ' + (s[1].length > 1 ? '' : 'short for ') + s[1].map(x => '{' + x.join('|') + '}').join(' + ') + ', ' + s[2] + '. Common in verse.' + (s[3] ? ' ' + s[3] : '') };
  if (d) return !/^ma/.test(ro) ? null : { key: k, look: [[d[1], d[2]]],
    text: me + ' is “don’t ' + d[3] + '”, from {' + d[1] + '|' + d[2] + '}. Verse says {م} where today’s Persian says {ن}: {' + (d[5] || 'ن' + k.slice(1)) + '}.' + (d[4] ? ' ' + d[4] : '') };
  if (k === 'ہمی' && /^hamī/.test(ro)) return { key: k,
    text: me + ' is the old form of {می|mī}, for an ongoing action: {ہمی گویم|hamī gūyam} is today’s {می‌گویم}, “I say”.' };
  if (!faContextWord(k, prev, next)) return null;
  if (k === 'بہ' && /^b[ie]h/.test(ro)) return { key: k, look: [['بہ', 'beh']], text: /^کہ$/.test(faKey(next))
    ? me + ' before {کہ|ki} is “better”: “better than” ({این بہ کہ آن|īn bih ki ān}, “this is better than that”) or “it is better that”. Asking “to whom?”, it is {|ba ki}: {بہ کہ گویم|ba ki gūyam}, “whom shall I tell?”'
    : me + ' is “better” here, not “to”: {بہ از این|bih az īn} is “better than this”.' };
  if (k === 'ای' && /^(ai|e)/.test(ro)) return { key: k, look: [['ای', 'ay']], text: me + ' is “O”, said to the one being called: {ای دل|ai dil}, “O heart”.' };
  return null;
}
function faWordScripts(w) {
  const k = faKey(w);
  if (!k) return null;
  let hit = faLookup(k);
  if (!hit || (faDont(k) && !/^m/.test(hit.ro))) hit = faDontScripts(k) || hit;   // the mined list has مگو as "go", its م lost
  if (hit) return hit;
  const withSuffix = stem => {
    for (const [u, r, h] of FA_SUFFIX) {
      if (stem.length > u.length + 1 && stem.endsWith(u)) {
        const s = faLookup(stem.slice(0, -u.length));
        if (s && s.ro) return { ro: s.ro + r, hi: s.hi ? s.hi + h : '' };
      }
    }
    return null;
  };
  if ((hit = withSuffix(k))) return hit;
  for (const [u, r, h] of FA_PREFIX) {
    if (k.length > u.length + 1 && k.startsWith(u)) {
      const rest = k.slice(u.length), s = faLookup(rest) || withSuffix(rest);
      if (s && s.ro) return { ro: r + s.ro, hi: s.hi ? h + s.hi : '' };
    }
  }
  return null;
}
/* Arabic inside Persian kalaam: formulae that follow Arabic rules (al- assimilated, case endings) no Persian word list gives.
   Matched as whole phrases (faKey per word), longest first, before the word-by-word lookup. [Urdu-script, Roman, Devanagari] */
const FA_ARABIC = [
  ['الا یا ایہا الساقی', 'alā yā ayyuha-s-sāqī', 'अला या अय्युहस्साक़ी'],
  ['ادر کاسا و ناولہا', 'adir ka.san va nāvilhā', 'अदिर कासन व नाविलहा'],
  ['صلی اللہ علیہ وسلم', 'sallallāhu ʿalaihi va sallam', 'सल्लल्लाहु अलैहि व सल्लम'],
  ['لا الہ الا اللہ', 'lā ilāha illallāh', 'ला इलाह इल्लल्लाह'],
  ['سبحان الذی اسری', 'subhānallazī asrā', 'सुब्हानल्लज़ी असरा'],
  ['الصلوۃ والسلام علیک', 'as-salātu vas-salāmu ʿalaik', 'अस्सलातु वस्सलामु अलैक'],
  ['رحمۃ للعالمین', 'rahmatul-lil-ʿālamīn', 'रहमतुल-लिल-आलमीन'],
  ['یا رسول اللہ', 'yā rasūlallāh', 'या रसूलल्लाह'],
  ['یا حبیب اللہ', 'yā habīballāh', 'या हबीबल्लाह'],
  ['علی ولی اللہ', 'ʿalī valiyullāh', 'अली वलीयुल्लाह'],
  ['ان شاء اللہ', 'inshā-allāh', 'इंशा-अल्लाह'],
  ['ما شاء اللہ', 'mā-shā-allāh', 'मा-शा-अल्लाह'],
  ['بسم اللہ', 'bismillāh', 'बिस्मिल्लाह'],
  ['سبحان اللہ', 'subhānallāh', 'सुब्हानल्लाह'],
  ['الحمد للہ', 'alhamdulillāh', 'अल्हम्दुलिल्लाह'],
  ['اللہ اکبر', 'allāhu akbar', 'अल्लाहु अकबर'],
  ['انا الحق', 'anal-haq', 'अनल-हक़'],
  ['ہو الحق', 'huval-haq', 'हुवल-हक़'],
  ['خیر البشر', 'ḳhair-ul-bashar', 'ख़ैर-उल-बशर'],
  ['ذوالجلال', 'zul-jalāl', 'ज़ुल-जलाल'],
  ['والضحی', 'vaz-zuhā', 'वज़्ज़ुहा'],
  ['واللیل', 'val-lail', 'वल-लैल'],
  ['رسول اللہ', 'rasūlallāh', 'रसूलल्लाह']
];
let _faArabic = null;
function faArabicAt(words, i) {
  if (!_faArabic) _faArabic = FA_ARABIC.map(([u, r, h]) => ({ keys: u.split(' ').map(faKey), ro: r, hi: h })).sort((a, b) => b.keys.length - a.keys.length);
  for (const p of _faArabic) {
    if (i + p.keys.length > words.length) continue;
    const f = k => k.replace(/ٰ/g, '').replace(/[أإ]/g, 'ا');   // Arabic spellings: dagger alif, hamza on alif (کأسا)
    if (p.keys.every((k, j) => f(faKey(words[i + j])) === f(k))) return p;
  }
  return null;
}

/* a Fārsī line in Roman and Devanagari, word by word: the Persian list first, then the Urdu word map, then the letter map.
   A written iẓāfat (zer, ۂ, or ئے on a word) shows as -e. */
function faLineScripts(line) {
  const hi = [], ro = [];
  let known = 0, n = 0;
  const one = (w, prev, next) => {
    w = w.replace(/ۀ/g, 'ۂ');   // the Iranian sign for the same iẓāfat (جادۀ)
    n++;
    const fa = faContextWord(w, prev, next) || faWordScripts(w);
    let r = fa && fa.ro, h = fa && fa.hi;
    if (fa) known++;
    if (!r || !h) {
      const u = (typeof urduWordsToScripts === 'function') ? urduWordsToScripts(w) : null;
      r = r || (u && u.ro) || (typeof urduToRoman === 'function' ? urduToRoman(w) : w);
      h = h || (u && u.hi) || (typeof urduToDevanagari === 'function' ? urduToDevanagari(w) : w);
    }
    /* a written iẓāfat: zer or ۂ always; ئے only when the word's own Roman does not already end in it (جائے jā.e) */
    if ((/[\u0650]$|ۂ$/.test(w) || (/ئے$/.test(w) && !/e$/.test(r))) && !/-e$/.test(r)) { r += '-e'; h += '-ए'; }
    return [r, h];
  };
  const words = String(line || '').split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const ar = faArabicAt(words, i);
    if (ar) { ro.push(ar.ro); hi.push(ar.hi); n += ar.keys.length; known += ar.keys.length; i += ar.keys.length - 1; continue; }
    const parts = words[i].split('\u200c').filter(Boolean).map((p, j, a) => one(p, j ? a[j - 1] : words[i - 1], j < a.length - 1 ? a[j + 1] : words[i + 1]));   // صاحب‌دلان: two words, one compound
    let r = parts.map(p => p[0]).join('-'), h = parts.map(p => p[1]).join('-');
    /* Sufinama joins these particles to the next word: ba-qatl, za-dastam, be-niyāz */
    /* … and an iẓāfat to the word it joins: qatl-e-man */
    if ((/^(ba|bi|be|za|ze)$/.test(r) || /-e$/.test(r)) && i + 1 < words.length) { ro.push(r + '-'); hi.push(h + '-'); continue; }
    ro.push(r); hi.push(h);
  }
  return { ro: ro.join(' ').replace(/- /g, '-'), hi: hi.join(' ').replace(/- /g, '-'), known, words: n };
}
window.faKey = faKey;
window.faWordScripts = faWordScripts;
window.faLineScripts = faLineScripts;
window.setFaLexicon = setFaLexicon;

function rekhtaScanText(ur, ro) {
    const plain = rkPlain(ur);
    const honorific = ur.replace(/ؔ/g, '').split(/\s+/).filter(Boolean).map(w => /[\u0610-\u061a]/.test(w));   // محمدؐ: the engine's own reading, no tashdīd
    if (!ro || RK_NON_LATIN.test(ro)) return plain;
    const uw = plain.split(/\s+/).filter(Boolean);
    const parts = [];
    ro.replace(/\s+e(?=\s|$)/g, '-e').split(/\s+/).filter(Boolean).forEach(tok =>
        tok.split('-').forEach((p, i) => {
            if (i > 0 && /^(e|ye)$/i.test(p) && parts.length) parts[parts.length - 1].iz = true;
            else if (p) parts.push({ ro: p, iz: false });
        }));
    const izafa = w => /[ِٔ]$/.test(w) || /ے$/.test(w) ? w : (/[ہۂ]$/.test(w) ? w.replace(/[ہۂ]$/, 'ۂ') : w + 'ِ');
    if (parts.length === uw.length) {
        return uw.map((w, i) => {
            if (!honorific[i]) w = rkAddTashdid(w, parts[i].ro);
            return parts[i].iz ? izafa(w) : w;
        }).join(' ');
    }
    /* The Roman splits or joins words differently (Sufinama: ba-ḳhudā / بخدا, rasūlallāh / رسول اللہ): pair them up by
       consonant skeleton, letting one word stand for two or three, and keep the iẓāfat hints. Unsure → as written. */
    const groups = rkAlignWords(uw, parts.map(p => p.ro));
    if (!groups) return plain;
    return groups.map(([u0, u1, p0, p1]) => {
        const ws = uw.slice(u0, u1);
        /* a doubled Roman letter is a tashdīd only where one word pairs with one word (farruḳh / فرخ); across a split or a
           join it is too often not one */
        if (u1 - u0 === 1 && p1 - p0 === 1 && !honorific[u0]) ws[0] = rkAddTashdid(ws[0], parts[p0].ro);
        if (parts[p1 - 1].iz && !RK_NO_IZAFAT.has(ws[ws.length - 1])) ws[ws.length - 1] = izafa(ws[ws.length - 1]);
        return ws.join(' ');
    }).join(' ');
}

/* particles never take an iẓāfat: when the Roman drops one (… ārzū-e lab / آرزوئے بہ لب) the hint is not theirs */
const RK_NO_IZAFAT = new Set(['بہ', 'کہ', 'نہ', 'چہ', 'کی', 'کے', 'کا', 'و', 'ز', 'از', 'در', 'بر', 'تا', 'یا', 'سے', 'میں', 'پہ', 'ہے']);

/* Consonant skeletons for pairing Urdu words with Roman words: letters that the two scripts write alike, with و ی ہ ح ع
   and vowels left out (they are vowels as often as consonants) and doubles merged (tashdīd is unwritten). */
const RK_SKEL_UR = { 'ب': 'b', 'پ': 'p', 'ت': 't', 'ط': 't', 'ٹ': 't', 'ث': 's', 'س': 's', 'ص': 's', 'ج': 'j', 'چ': 'c',
    'خ': 'x', 'د': 'd', 'ڈ': 'd', 'ذ': 'z', 'ز': 'z', 'ض': 'z', 'ظ': 'z', 'ژ': 'z', 'ر': 'r', 'ڑ': 'r', 'ش': 'S', 'غ': 'g',
    'ف': 'f', 'ق': 'q', 'ک': 'k', 'ك': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ں': 'n' };
const RK_SKEL_UR_FULL = Object.assign({ 'ہ': 'h', 'ح': 'h', 'ھ': 'h', 'ی': 'y', 'ے': 'y', 'ئ': 'y', 'و': 'v' }, RK_SKEL_UR);
function rkSkelUr(w, full) { return [...w].map(c => (full ? RK_SKEL_UR_FULL : RK_SKEL_UR)[c] || '').join('').replace(/(.)\1+/g, '$1'); }
function rkSkelRo(w, full) {
    const s = w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/kh/g, 'x').replace(/gh/g, 'g').replace(/sh/g, 'S').replace(/ch/g, 'c').replace(/zh/g, 'z')
        .replace(/[^a-zS]/g, '').replace(/w/g, 'v').replace(/ī|ii/g, 'y');
    return (full ? s.replace(/[aeiou]/g, '') : s.replace(/[aeiouyvh]/g, '')).replace(/(.)\1+/g, '$1');
}
function rkSim(a, b) {
    if (!a && !b) return 1;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}
/* -> [[u0, u1, p0, p1], …] covering both lists (Urdu words u0..u1-1 ↔ Roman parts p0..p1-1), or null when unsure */
function rkAlignWords(uw, ro) {
    const U = uw.length, P = ro.length, NEG = -1e9;
    if (!U || !P || Math.abs(U - P) > Math.max(2, Math.round(U / 3))) return null;
    const us = uw.map(w => rkSkelUr(w)), ps = ro.map(w => rkSkelRo(w));
    const usF = uw.map(w => rkSkelUr(w, true)), psF = ro.map(w => rkSkelRo(w, true));   // with h y v: breaks ties
    const best = Array.from({ length: U + 1 }, () => new Array(P + 1).fill(NEG)), from = Array.from({ length: U + 1 }, () => new Array(P + 1));
    best[0][0] = 0;
    const STEPS = [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1]];
    for (let i = 0; i <= U; i++) for (let j = 0; j <= P; j++) {
        if (best[i][j] === NEG) continue;
        for (const [du, dp] of STEPS) {
            if (i + du > U || j + dp > P) continue;
            const dd = x => x.replace(/(.)\1+/g, '$1');   // b + bk → bk: a joined word's doubles merge too
            const sim = rkSim(dd(us.slice(i, i + du).join('')), dd(ps.slice(j, j + dp).join('')));
            const tie = 0.01 * rkSim(dd(usF.slice(i, i + du).join('')), dd(psF.slice(j, j + dp).join('')));
            const sc = best[i][j] + sim + tie - (du === 1 && dp === 1 ? 0 : 0.15);
            if (sc > best[i + du][j + dp]) { best[i + du][j + dp] = sc; from[i + du][j + dp] = [i, j, sim]; }
        }
    }
    if (best[U][P] === NEG) return null;
    const out = [];
    let i = U, j = P, low = 1, total = 0;
    while (i > 0 || j > 0) {
        const [pi, pj, sim] = from[i][j];
        out.unshift([pi, i, pj, j]);
        low = Math.min(low, sim); total += sim;
        i = pi; j = pj;
    }
    return (total / out.length >= 0.7 && low >= 0.34) ? out : null;
}

/* The text to scan for a ghazal line: a Rekhta line (marked `rk` when the poet data loads) is scanned with the izafat, tashdid and
   pen-name hints its Roman gives; every other line scans as written. Cached on the line. */
/* The Persian plural -hā on a word ending in a silent h is a word of its own for the scanner: Pue's parser writes Pritchett's
   naalah'haa-e as نالہہائے, which the engine reads nā-lah-hā-e (= = = -), where the verse says nā-la-hā-e (= - = -), as
   Urdu prints it (نالہ ہائے). Scan text only: the stored and displayed Urdu is left as it is. */
function urPluralHa(s) { return String(s || '').replace(/ہہا(?=$|[\s،۔؟!]|ئے|ے|ں|ی)/g, 'ہ ہا'); }
window.urPluralHa = urPluralHa;
function lineScanText(lineObj) {
  if (!lineObj) return '';
  if (lineObj._sc === undefined) lineObj._sc = urPluralHa(!lineObj.rk || !lineObj.ro ? lineObj.ur || '' : rekhtaScanText(lineObj.ur || '', lineObj.ro));
  return lineObj._sc;
}
window.lineScanText = lineScanText;

/* Which engine scans a corpus line: Persian lines (l.lang, set at load from the ghazal's lang/xl) on the Persian engine ScanFa,
   with Persian readings and meters and never the Hindi meter; everything else on the Urdu engine. engineOf(result) gives back
   the engine that made a result, for explain / diagnose. */
function engineForLine(l) { return (l && l.lang === 'fa' && typeof ScanFa !== 'undefined') ? ScanFa : Scan; }
/* Whether the ghazal of a Persian corpus line (l.faG, set at load) is a mustazād: faMustazadGhazal, worked out once per ghazal,
   the first time one of its lines misses its meter. -> its meters, or null */
const FA_MUSTAZAD_OF = new WeakMap();
function lineMustazadIds(l) {
  const g = l && l.faG;
  if (!g || !g.meters || !g.meters.length || engineForLine(l) === Scan) return null;
  if (!FA_MUSTAZAD_OF.has(g)) FA_MUSTAZAD_OF.set(g, faMustazadGhazal(ScanFa, g.lines.filter(x => x.lang === 'fa').map(x => faProsodyText(lineScanText(x))), g.meters));
  return FA_MUSTAZAD_OF.get(g) ? g.meters : null;
}
/* ids (optional): the meters to judge the line by, by default its ghazal's. A Persian line that misses them as the script reads
   it (no fit at cost ≤ 2) is read again, each step only if the one before still misses (faCorpusScan). */
function scanCorpusLine(l, ids) {
  const eng = engineForLine(l), fa = !!(l && l.lang === 'fa');
  if (!fa) return eng.scanLine(lineScanText(l));
  const own = (ids && ids.length) ? ids : (l.faG && l.faG.meters) || [];
  return faCorpusScan(eng, faProsodyText(lineScanText(l)), l.ro || '', own, () => lineMustazadIds(l), l.gv ? { alt: l.gv } : null);
}
/* A Persian corpus line against its ghazal's meters `own` (S: the Persian engine; text: the line as the engine reads it,
   faProsodyText of its hinted text; ro: its Roman; mzOf: () => the ghazal's meters when it is a mustazād). -> a scanLine result,
   never with the Hindi meter. The steps, each only while the line still has no fit in its meter at cost ≤ 2:
     1. as written;
     2. in a mustazād ghazal, as meter + tail (faMustazadScan: one fit running through the whole line, `mustazad` set);
     3. by its own Roman (faRomanFits): the words stay, the fit carries `roman`;
     4. respelt and with liaison, as pasted Persian is read (faScanSpelling, faLiaisonVariants): the result is the respelt
        line's, `r.respelt` set;
     5. with no Roman to say where the iẓāfat goes, with up to three guessed where grammar allows one (faIzafatSlots; the
        guess is left to lines without Roman: on a line whose Roman marks them it only finds wrong meters): `r.izGuess`;
     6. without a sung refrain (faRefrainVariants), when that gives a fit cheaper than any the line has as written (and ≤ 5,
        a line that scans): the result covers the words before the refrain, r.refrain is the number of words left out.
   opts.basic: steps 1, 2 and 6 only (the reader before 2026-11; tests/benchmark_fa.js measures the others against it). */
function faCorpusScan(S, text, ro, own, mzOf, opts) {
  const scan = t => { const r = S.scanLine(t); r.fits = r.fits.filter(f => f.meter.id !== 'H'); r.__fa = 1; return r; };
  const r = scan(text);
  if (!own || !own.length) return r;
  const want = new Set([...own].map(String)), cost = x => Math.min(Infinity, ...x.fits.filter(f => want.has(String(f.meter.id))).map(f => f.c));
  if (cost(r) <= 2) return r;
  const mz = mzOf ? mzOf() : null;
  const withTail = (x, t) => { if (mz) x.fits = x.fits.concat(faMustazadScan(S, t, mz).fits).sort((a, b) => a.c - b.c); return x; };
  if (cost(withTail(r, text)) <= 2) return r;
  const hasRoman = !!ro && !RK_NON_LATIN.test(ro);
  if (!(opts && opts.basic)) {
    const rf = faRomanFits(S, r, ro, want);
    if (rf.length && rf[0].c <= 2) { r.fits = rf.concat(r.fits).sort((a, b) => a.c - b.c); return r; }
    const tryText = (v, mark) => {
      let r2;
      try { r2 = withTail(scan(v), v); } catch (e) { return null; }   // a variant the engine cannot read
      return cost(r2) <= 2 ? Object.assign(r2, mark, { text: v }) : null;
    };
    /* respelt with liaison; `guess`: also with up to three iẓāfats where grammar allows one. `mark`: what the scan is tagged with */
    const respell = (t, first, guess, mark) => {
      const sp = faProsodyText(faScanSpelling(t)), seen = new Set(first ? [] : [t]);
      for (const v of (first ? [t] : []).concat([sp], faLiaisonVariants(t), sp === t ? [] : faLiaisonVariants(sp))) {
        if (seen.has(v)) continue;
        seen.add(v);
        const r2 = tryText(v, mark || { respelt: true });
        if (r2) return r2;
      }
      if (!guess) return null;
      const W = sp.split(' '), at = faIzafatSlots(W);
      const iz = w => /[ہ]$/.test(w) ? w.replace(/ہ$/, 'ۂ') : w.replace(/ں$/, 'ن') + 'ِ';
      let sets = [[]];
      for (const i of at) sets = sets.concat(sets.filter(x => x.length < 3).map(x => x.concat(i)));
      for (const idx of sets.slice(1).sort((a, b) => a.length - b.length)) {
        const r2 = tryText(W.map((w, i) => idx.includes(i) ? iz(w) : w).join(' '), mark || { izGuess: idx.length });
        if (r2) return r2;
      }
      return null;
    };
    const r1 = respell(text, false, !hasRoman);
    if (r1) return r1;
    /* the line as Ganjoor's edition has it (opts.alt; scripts/build_ganjoor_lines.js keeps it only where it fits): other
       words than ours, so the scan says whose text it read (r.gv) */
    if (opts && opts.alt) {
      const r2 = respell(faProsodyText(faScanText(opts.alt)), true, true, { gv: opts.alt });
      if (r2) return r2;
    }
  }
  const n = text.split(' ').filter(Boolean).length;
  for (const v of faRefrainVariants(text)) {
    const r2 = withTail(scan(v), v), c = cost(r2);
    if (c <= 5 && c < cost(r)) return Object.assign(r2, { refrain: n - v.split(' ').length });
  }
  return r;
}
window.faCorpusScan = faCorpusScan;
/* Pasted Persian verse (the Scan tab; no Roman, no stored meter): once most of the lines agree on a meter, a line that misses
   it is read again as faCorpusScan reads a corpus line with no Roman, respelt with liaison and with up to three iẓāfats where
   grammar allows one, for that meter only. lines: the texts as scanned; base: their scans; groups: meter ids that count as one
   bahr ([[1, 9], [26], …]). -> [{i, text, r}]: the lines to scan as `text` instead (r.respelt / r.izGuess say how). Nothing for
   a single line, or when fewer than half the lines (or fewer than two) share a meter: then there is no meter to hold a line to. */
function faPastedRescue(S, lines, base, groups) {
  if (!lines || lines.length < 2) return [];
  const fitsG = (r, g) => { const f = r.fits.filter(x => g.includes(x.meter.id) && x.c <= 2).sort((a, b) => a.c - b.c)[0]; return f || null; };
  let best = null;
  groups.forEach(g => {
    let n = 0, c = 0;
    base.forEach(r => { const f = fitsG(r, g); if (f) { n++; c += f.c; } });
    if (n && (!best || n > best.n || (n === best.n && c < best.c))) best = { g, n, c };
  });
  if (!best || best.n < 2 || best.n * 2 < lines.length || best.n === lines.length) return [];
  const out = [];
  lines.forEach((t, i) => {
    if (fitsG(base[i], best.g)) return;
    let r = null;
    try { r = faCorpusScan(S, t, '', best.g.map(String), null); } catch (e) { r = null; }
    if (r && (r.respelt || r.izGuess) && r.text && fitsG(r, best.g)) out.push({ i, text: r.text, r });
  });
  return out;
}
window.faPastedRescue = faPastedRescue;
function engineOf(r) { return (r && r.__fa && typeof ScanFa !== 'undefined') ? ScanFa : Scan; }
window.engineForLine = engineForLine;
window.scanCorpusLine = scanCorpusLine;
window.engineOf = engineOf;

function urduToDevanagari(str) {
  if(!str) return '';
  str = str.normalize('NFC');
  const multiMap = [
    [/بھ/g, 'भ'], [/پھ/g, 'फ'], [/تھ/g, 'थ'], [/ٹھ/g, 'ठ'], [/جھ/g, 'झ'], [/چھ/g, 'छ'],
    [/دھ/g, 'ध'], [/ڈھ/g, 'ढ'], [/کھ/g, 'ख'], [/گھ/g, 'घ'], [/ڑھ/g, 'ढ़'],
    [/کیا/g, 'क्या'], [/کیوں/g, 'क्यों'], [/ہے/g, 'है'], [/ہیں/g, 'हैं'], [/تھے/g, 'थे'],
    [/تھی/g, 'थी'], [/تھا/g, 'था'], [/مجھ/g, 'मुझ'], [/تجھ/g, 'तुझ'], [/کچھ/g, 'कुछ'],
    [/دلِ/g, 'दिल-ए'], [/ہوا/g, 'हुआ'], [/دوا/g, 'दवा'], [/ناداں/g, 'नादाँ'], [/تجھے/g, 'तुझे'],
    [/[یى]ٰ/g, 'ा']
  ];
  let s = str;
  multiMap.sort((a, b) => b[0].source.length - a[0].source.length);
  multiMap.forEach(([re, rep]) => { s = s.replace(re, rep); });
  const singleMap = {
    'آ': 'आ', 'ا': 'ा', 'ب': 'ब', 'پ': 'प', 'ت': 'त', 'ٹ': 'ट', 'ث': 'स',
    'ج': 'ज', 'چ': 'च', 'ح': 'ह', 'خ': 'ख़', 'د': 'द', 'ڈ': 'ड', 'ذ': 'ज़',
    'ر': 'र', 'ڑ': 'ड़', 'ز': 'ज़', 'ژ': 'झ़', 'س': 'स', 'ش': 'श', 'ص': 'स',
    'ض': 'ज़', 'ط': 'त', 'ظ': 'ज़', 'ع': '', 'غ': 'ग़', 'ف': 'फ़', 'ق': 'क़',
    'ک': 'क', 'گ': 'ग', 'ل': 'ल', 'م': 'म', 'ن': 'न', 'ں': 'ँ', 'و': 'ो',
    'ہ': 'ह', 'ۂ': 'ह-ए', 'ھ': 'ह', 'ء': '', 'ی': 'ी', 'ے': 'े', 'ۓ': 'ए',
    'ِ': '-ए-', 'ُ': 'ु', 'َ': '',
    /* hamza on yeh / waw, tanwin, the Urdu comma, and the Arabic forms of yeh, alef maksura and kaf (Rekhta's Iqbal pages use them) */
    'ئ': 'ए', 'ؤ': 'ओ', 'ً': 'ं', '،': ',', 'ي': 'ी', 'ى': 'ा', 'ك': 'क', 'ٰ': 'ा',
    ...paMap('hi')
  };
  let out = '';
  for(let i = 0; i < s.length; i++) {
    const ch = s[i];
    if(singleMap[ch] !== undefined) {
      if(ch === 'ا' && (i === 0 || /\s/.test(s[i - 1]))) out += 'अ';
      else out += singleMap[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

function urduToRoman(str) {
  if(!str) return '';
  str = str.normalize('NFC');
  const multiMap = [
    [/بھ/g, 'bh'], [/پھ/g, 'ph'], [/تھ/g, 'th'], [/ٹھ/g, 'ṭh'], [/جھ/g, 'jh'], [/چھ/g, 'chh'],
    [/دھ/g, 'dh'], [/ڈھ/g, 'ḍh'], [/کھ/g, 'kh'], [/گھ/g, 'gh'], [/ڑھ/g, 'ṛh'],
    [/کیا/g, 'kyā'], [/کیوں/g, 'kyūñ'], [/ہے/g, 'hai'], [/ہیں/g, 'haiñ'], [/تھے/g, 'the'],
    [/تھی/g, 'thī'], [/تھا/g, 'thā'], [/مجھ/g, 'mujh'], [/تجھ/g, 'tujh'], [/کچھ/g, 'kuchh'],
    [/دلِ/g, 'dil-e'], [/ہوا/g, 'huʾā'], [/دوا/g, 'davā'], [/ناداں/g, 'nādāñ'], [/تجھے/g, 'tujhe'],
    [/[یى]ٰ/g, 'ā']
  ];
  let s = str;
  multiMap.sort((a, b) => b[0].source.length - a[0].source.length);
  multiMap.forEach(([re, rep]) => { s = s.replace(re, rep); });
  const singleMap = {
    'آ': 'ā', 'ا': 'ā', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ٹ': 'ṭ', 'ث': 'ṡ',
    'ج': 'j', 'چ': 'ch', 'ح': 'ḥ', 'خ': 'ḳh', 'د': 'd', 'ڈ': 'ḍ', 'ذ': 'ż',
    'ر': 'r', 'ڑ': 'ṛ', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': 'ṣ',
    'ض': 'ẓ', 'ط': 't̤', 'ظ': 'z̤', 'ع': 'ʿ', 'غ': 'ġh', 'ف': 'f', 'ق': 'q',
    'ک': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ں': 'ñ', 'و': 'o',
    'ہ': 'h', 'ۂ': 'h-e', 'ھ': 'h', 'ء': 'ʾ', 'ی': 'ī', 'ے': 'e', 'ۓ': 'ʾe',
    'ِ': '-e', 'ُ': 'u', 'َ': 'a',
    'ئ': 'ʾ', 'ؤ': 'ʾ', 'ً': 'an', '،': ',', 'ي': 'ī', 'ى': 'ā', 'ك': 'k', 'ٰ': 'ā',
    ...paMap('ro')
  };
  let out = '';
  for(let i = 0; i < s.length; i++) {
    const ch = s[i];
    if(singleMap[ch] !== undefined) {
      if(ch === 'ا' && (i === 0 || /\s/.test(s[i - 1]))) out += 'a';
      else out += singleMap[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

/* An Urdu-script word no list knows, read as a reader of Hindi reads its Devanagari: a consonant no vowel letter or mark follows
   carries an inherent a, and a schwa between two consonants that stand between vowels is dropped (Hindi schwa deletion, right
   to left; a final one always): درشن darshan, تڑپت taṛpat, محسوس maḥsūs, صدقہ ṣadqah, دستک dastak. Urdu writes no short vowels, so
   an i or u comes out a (جبر jabar) and the word stays a guess. A written zabar, zer, pesh, jazm or tashdīd is read as written.
   -> ASCII in Pritchett's scheme (asciiToScripts reads it), or null for a word with letters it does not know */
const UR_GUESS_C = { 'ب': 'b', 'پ': 'p', 'ت': 't', 'ٹ': ';T', 'ث': ';s', 'ج': 'j', 'چ': 'ch', 'ح': ';h', 'خ': ';x', 'د': 'd', 'ڈ': ';D',
  'ذ': ';z', 'ر': 'r', 'ڑ': ';R', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh', 'ص': '.s', 'ض': '.z', 'ط': ':t', 'ظ': ':z', 'ع': '((',
  'غ': ';G', 'ف': 'f', 'ق': 'q', 'ک': 'k', 'گ': 'g', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ہ': 'h', 'ء': '))', 'ئ': '))', 'ۃ': 't',
  ...paMap('ascii') };
const UR_GUESS_LONG = /^(aa|ii|uu|e|o|ai|au)$/;
var UR_GUESS_MID = { v: 'o', vEnd: 'o', y: 'ii' };
function urduGuessAscii(word) {
  /* Arabic spellings (ALA-LC's readings): a final ى after a fatha is alif maqṣūra (عِيسَى ʿīsā), a final -ū's alif is silent
     (آمَنُوا āmanū), the waṣla and hamza seats are alifs (ٱلْحَمْدُ, أحمد), tā marbūṭa is t as ۃ is (صلاة ṣalāt) */
  const w = String(word || '').normalize('NFC').replace(/\u064E\u0649$/, '\u064E\u0627').replace(/\u064F\u0648\u0627$/, '\u064F\u0648')
    .replace(/[ٱأ]/g, 'ا').replace(/ة/g, 'ۃ').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ه/g, 'ہ').replace(/[ـ‌‍ٔ]/g, '')
    .replace(/[ِ]$/, '');   // a final zer is the iẓāfat: the caller writes it -e
  const L = [...w];
  if (!L.length) return null;
  const seg = [];   // {c: ascii} a consonant, {v: ascii} a vowel; c.mark: its vowel is written (a / i / u / '' for jazm)
  const isC = s => s && s.c != null, isV = s => s && s.v != null;
  const VL = /[اآوےیں]/;   // the letters that write (or nasalise) a vowel
  for (let i = 0; i < L.length; i++) {
    const ch = L[i], prev = seg[seg.length - 1], next = L[i + 1], last = i === L.length - 1;
    if (ch === 'َ' || ch === 'ِ' || ch === 'ُ' || ch === 'ْ') { if (isC(prev)) prev.mark = { 'َ': 'a', 'ِ': 'i', 'ُ': 'u', 'ْ': '' }[ch]; continue; }
    if (ch === 'ّ') { if (isC(prev)) seg.splice(seg.length - 1, 0, { c: prev.c, mark: '' }); continue; }
    if (ch === 'ٰ' || ch === 'ً' || ch === 'ٌ' || ch === 'ٍ') { seg.push({ v: { 'ٰ': 'aa', 'ً': 'an', 'ٌ': 'un', 'ٍ': 'in' }[ch] }); continue; }   // tanvīn: -an -un -in
    if (ch === 'إ') { seg.push({ v: 'i', short: true }); continue; }   // إسلام islām
    if (ch === 'ؤ') { seg.push({ v: 'o' }); seg.push({ c: '))' }); continue; }   // مؤمن moʾmin: the hamza on its vāv
    /* a vowel mark before its own letter writes one long vowel: کِتَاب kitāb (not kita-āb), قُوت qūt, دِین dīn */
    if (isC(prev) && !/[\u064B-\u0652]/.test(next || '') && ((ch === 'ا' && prev.mark === 'a') || (ch === 'و' && prev.mark === 'u') || (ch === 'ی' && prev.mark === 'i'))) {
      if (ch === 'ا' && next === 'ً') { prev.mark = null; continue; }   // فوراً: the alif only seats the tanvīn
      prev.mark = ''; seg.push({ v: ch === 'ا' ? 'aa' : ch === 'و' ? 'uu' : 'ii' }); continue;
    }
    if (ch === 'ا' && next === 'ً' && i > 0) continue;   // فوراً fauran
    if (ch === 'ھ') { if (isC(prev)) prev.c += 'h'; continue; }
    if (ch === 'آ') { seg.push({ v: 'aa' }); continue; }
    if (ch === 'ا') {
      if (i === 0) {
        if (next === 'و') { seg.push({ v: 'au' }); i++; }
        else if (next === 'ی') { seg.push({ v: 'ai' }); i++; }
        else seg.push({ v: 'a', short: true });
      } else seg.push({ v: 'aa' });
      continue;
    }
    if (ch === 'ی' && next === 'ٰ') { seg.push({ v: 'aa' }); i++; continue; }   // alif maqṣūra: کبریٰ kubrā
    if (ch === 'و' && next === 'ٰ') { seg.push({ v: 'aa' }); i++; continue; }   // the vāv that writes ā: صلوٰۃ ṣalāt, زکوٰۃ zakāt
    if (ch === 'و' || ch === 'ی') {
      const glide = ch === 'و' ? 'v' : 'y';
      if (i === 0 || (isV(prev) && next && VL.test(next) && next !== 'ں')) { seg.push({ c: glide }); continue; }
      if (ch === 'ی' && isC(prev) && next && (/[اے]/.test(next) || (next === 'و' && L[i + 2] === 'ں'))) { seg.push({ v: 'i', short: true }); seg.push({ c: 'y' }); continue; }   // دیا diyā, آندھیوں āñdhiyoñ
      if (ch === 'و' && isC(prev) && next === 'ا') { seg.push({ c: 'v' }); continue; }   // جواب javāb
      seg.push({ v: ch === 'و' ? (last ? UR_GUESS_MID.vEnd : UR_GUESS_MID.v) : (last ? 'ii' : UR_GUESS_MID.y) });
      continue;
    }
    if (ch === 'ے') { seg.push({ v: 'e' }); continue; }
    if (ch === 'ں') { if (isV(prev)) prev.v += ';N'; else seg.push({ v: ';N' }); continue; }
    if (ch === 'ن' && isV(prev) && UR_GUESS_LONG.test(prev.v) && next && UR_GUESS_C[next] && next !== 'ہ' && next !== 'ئ' && next !== 'ء') { prev.v += ';N'; continue; }   // آنکھ āñkh
    if (ch === 'ہ' && last && isC(prev)) { seg.push({ c: 'h', silent: true }); continue; }   // the final silent h: Cah
    if (UR_GUESS_C[ch] != null) { seg.push({ c: UR_GUESS_C[ch] }); continue; }
    return null;
  }
  /* each consonant: its vowel. 'a' an inherent schwa (droppable), '' none, else written */
  const vow = seg.map((s, k) => {
    if (!isC(s)) return null;
    if (s.silent) return '';
    if (s.mark != null) return s.mark === 'a' ? 'A' : s.mark;   // a written zabar is kept, never dropped as a schwa (آمَنُوا āmanū)
    const nx = seg[k + 1];
    if (isV(nx)) return '';
    if (nx && nx.silent) return 'A';   // before a final silent h: a kept a (ṣadqah)
    if (!nx) return '';   // the final schwa is always dropped
    return 'a';
  });
  const voiced = j => isC(seg[j]) && (isV(seg[j + 1]) || !!vow[j]);   // consonant j is followed by a vowel
  for (let k = seg.length - 1; k >= 0; k--) {
    if (vow[k] !== 'a') continue;
    const before = seg[k - 1], after = seg[k + 1];
    const vowelBefore = before && (isV(before) || (vow[k - 1] != null && vow[k - 1] !== ''));
    if (vowelBefore && isC(after) && !after.silent && voiced(k + 1)) vow[k] = '';
  }
  let out = '';
  seg.forEach((s, k) => {
    if (isV(s)) { out += s.v; return; }
    out += s.c;
    const v = vow[k];
    out += v === 'A' ? 'a' : (v || '');
  });
  return out || null;
}

const MADE_LINE_SCRIPTS = new WeakMap();
/* A verse line in one script, as { text, approx } (approx: read off Urdu script, which does not write short vowels).
   getLineDisplay is its HTML (the text escaped, the "approximate" tag after it); getLineText the plain text, for a caller
   that escapes or wraps the words itself. */
const APPROX_BADGE = ' <span class="pill faint tiny approx-pill" title="Urdu script does not write short vowels; transliteration is approximate">approximate</span>';
function getLineDisplay(lineObj, script) {
  const p = lineDisplayParts(lineObj, script);
  return escapeHtml(p.text) + (p.approx ? APPROX_BADGE : '');
}
function getLineText(lineObj, script) { return lineDisplayParts(lineObj, script).text; }
function lineDisplayParts(lineObj, script) {
  const part = (text, approx) => ({ text: text || '', approx: !!(approx && text) });
  if(!lineObj) return part('', false);
  if(typeof lineObj === 'string') {
    const nk = normVerseKey(lineObj);
    if(KNOWN_VERSES[nk]) return lineDisplayParts(KNOWN_VERSES[nk], script);
    if(script === 'hi') return part(urduToDevanagari(lineObj), true);
    if(script === 'ro') return part(urduToRoman(lineObj), true);
    return part(lineObj, false);
  }
  /* A Persian line Sufinama gave no Roman for: read it with the Persian word list (once per line), not the letter map */
  if(lineObj.lang === 'fa' && lineObj.ur && (!lineObj.ro || !lineObj.hi) && (script === 'ro' || script === 'hi') && typeof faLineScripts === 'function') {
    let fa = MADE_LINE_SCRIPTS.get(lineObj);
    if(!fa) { fa = faLineScripts(lineObj.ur); MADE_LINE_SCRIPTS.set(lineObj, fa); }
    const ro = lineObj.ro || fa.ro, hi = lineObj.hi || fa.hi;
    return part(script === 'hi' ? hi : ro, lineObj.isApprox || fa.known < fa.words);
  }
  const isNovelUr = lineObj.isApprox;
  /* an Urdu line its source gives no Roman or Devanagari for (18 of Iqbal's ghazals): read word by word as Scan reads it (once per
     line), not by the letter map, which cannot see a short vowel (zindagī, not zndgī) */
  if((script === 'ro' || script === 'hi') && !lineObj[script] && lineObj.ur && typeof urduWordsToScripts === 'function') {
    let made = MADE_LINE_SCRIPTS.get(lineObj);
    if(!made) { made = urduWordsToScripts(lineObj.ur) || {}; MADE_LINE_SCRIPTS.set(lineObj, made); }
    if(made[script]) return part(made[script], true);
  }
  if(script === 'ascii') return part(lineObj.ascii || lineObj.ro || lineObj.ur, isNovelUr);
  if(script === 'hi') return part(lineObj.hi || urduToDevanagari(lineObj.ur) || lineObj.ascii, isNovelUr || (!lineObj.hi && lineObj.ur));
  if(script === 'ro') return part(lineObj.ro || urduToRoman(lineObj.ur) || lineObj.ascii, isNovelUr || (!lineObj.ro && lineObj.ur));
  return part(lineObj.fa || lineObj.ur || lineObj.ascii, false);   // fa: the same Persian line in Iranian spelling (scripts/build_poets.py)
}
window.getLineDisplay = getLineDisplay;

function translitText(str, script) {
  if(!str) return '';
  if(!script || script === 'ur') return str;
  if(script === 'hi') return (typeof urduToDevanagari === 'function') ? urduToDevanagari(str) : str;
  if(script === 'ro') return (typeof urduToRoman === 'function') ? urduToRoman(str) : str;
  if(script === 'ascii') return (typeof romanToAscii === 'function') ? romanToAscii((typeof urduToRoman === 'function') ? urduToRoman(str) : str) : str;
  return str;
}
window.translitText = translitText;

