/* ================= TRANSLITERATOR (#/lab/transcribe) =================
   A whole text between Roman (casual or with Pritchett's diacritics), Urdu script, Fārsī script and Devanagari, in any
   direction: line for line, word by word, no scansion and no couplets. It runs the same pipeline Scan does for a typed line (romanToAscii, then Pue's parsers
   p_di / p_ur / p_hi), so a word comes out as it does in Scan. What it adds is the review:
     - every Roman word is tiered by where its spelling came from (the order casualRomanLine tries):
         known   Pritchett's word list (strict / loose key), a neighbour rule or an alias
         poets   the Rekhta poets' verified list (ROMAN_FALLBACK)
         persian the Persian list (FA_LEXICON, Sufinama's spellings), tried for words the Urdu lists do not have
         loose   Pritchett's laxest match (o~u, e~i): often right, worth a look
         derived built by an inflection rule (gaye, sunāʾeñ, dekhūñgā), not found in any list: worth a look
         form    a regular form of a Platts word (uṭhāʾe, laṛkiyāñ, paṛhūñgā): what derived and guess become once the dictionary loads
         guess   no list knows it: the letter rules read it, short vowels are a guess
         typed   already carries marks (ʿ ā ḥ …) or is a single letter: read exactly as written
     - a tap on a word opens its alternatives; a choice is kept per spelling and applies everywhere that spelling occurs.
   Pure logic (trBuild / trText) is unit-tested in tests/transcribe_logic.js. The DOM part is guarded. */

var TR_LEAD = /^["“”‘’'«»\[{<—–…¿¡]+/;
var TR_TRAIL = /[.,;:!?"“”‘’'«»\]}>—–…،۔؟؛]+$/;
var TR_LETTER = /[a-zāīūñḍṭṛḥṣẓżḳġʿʾṇḷɓʄɗɠ]/i;
var TR_SEVERITY = { guess: 4, loose: 3, derived: 3, persian: 2, form: 2, you: 1 };
var TR_SCRIPTS = [['ro', 'Roman'], ['ur', 'اردو'], ['fa', 'فارسی'], ['hi', 'हिन्दी']];
/* Roman style. Classical is Pritchett's own spelling (vuh, yih, kih). Modern spells words as most people type them today, by rule
   (trModernWord) with a short table for closed-class words and words the rules cannot reach; only the Roman changes, never the
   Urdu, the Devanagari or the scansion. A word's own choice (typed in its box) wins over both. The rules are judged against how
   native speakers type (Dakshina): tests/benchmark_modern_ro.js. */
var TR_STYLES = [['classical', 'Classical'], ['modern', 'Modern']];
var TR_MODERN_RO = { vuh: 'woh', yih: 'yeh', kih: 'ke', nah: 'na', chain: 'chaen', 'meñ': 'mein', 'haiñ': 'hain', 'nahīñ': 'nahin',
  'kyūñ': 'kyun', 'yūñ': 'yun', 'maiñ': 'main', 'ṣāḥib': 'sahab', saiyid: 'syed', 'shāʿir': 'shayar', 'shāʿirī': 'shayari',
  'ḳhatm': 'khatam', 'ʿumr': 'umar', balkih: 'balke', agarchih: 'agarche', 'kyūñkih': 'kyunki' };
var TR_V = 'aeiouāīū';
function trModernWord(w) {
  if (Object.prototype.hasOwnProperty.call(TR_MODERN_RO, w)) return TR_MODERN_RO[w];
  if (!/[a-zāīūñḍṭṛḥṣẓżḳġʿʾ]/.test(w)) return w;
  var s = w.normalize('NFC')
    .replace(new RegExp('([' + TR_V + '].*[^' + TR_V + '])ah$'), '$1a')        // ziyādah → ziyāda (a silent final -ah, not -aḥ)
    .replace(/āh$/, 'ah')                                                    // shāh → shah, nigāh → nigah
    .replace(new RegExp('([' + TR_V + '][^' + TR_V + ']+)y([aā])$'), '$1iy$2')  // dunyā → duniyā (not kyā)
    .replace(/ḳhvu/g, 'khu').replace(/ḳh/g, 'kh').replace(/ġh/g, 'gh').replace(/ḳ/g, 'q').replace(/ġ/g, 'gh')
    .replace(/[ḥ]/g, 'h').replace(/ṇ/g, 'n').replace(/ḷ/g, 'l').replace(/[\u0324\u0308]/g, '').replace(/[ṣṡ]|s̤/g, 's').replace(/[ẓż]|z̤/g, 'z').replace(/ṭ|t̤/g, 't').replace(/[ḍṛ]/g, 'd')
    .replace(/'h$/, 'ah').replace(/'/g, '')                                   // vaj'h → vajah, mash'hūr → mashhūr
    .replace(/([aā])ʾ([eī])/g, '$1y$2').replace(/uʾe/g, 'uye').replace(/ʾ/g, '')  // gaʾe → gaye, āʾī → āyī, huʾe → huye
    .replace(/aʿ/g, 'aa').replace(/ʿā/g, 'aa').replace(/ʿ/g, '')               // baʿd → baad, ʿām → aam, ʿalāvah → alāvah
    .replace(/v/g, 'w')
    .replace(/([^aeiouāīū])ah(?=[^aeiouāīūyw])/g, '$1eh')                       // pahle → pehle, taḥrīk → tehrīk
    .replace(/uh(?=[aā])/g, 'oh');                                              // muḥabbat → mohabbat
  s = s.replace(/eñ$/, 'ein').replace(/āñ/g, 'an').replace(/īñ/g, 'een').replace(/ūñ/g, 'oon').replace(/ñ/g, 'n');
  var last = s.length - 1, V = new RegExp('[' + TR_V + ']');
  /* long vowels doubled inside a word, single at its end; ā is single in an open syllable after the first letter (jātā → jata,
     vāle → wale) and doubled in a closed one or word-initially (kitāb → kitaab, sāth → saath, āyā → aaya) */
  return s.replace(/[āīū]/g, function (c, i) {
    var end = i === last && i > 0;
    if (c === 'ā') return end || (i > 0 && V.test(s.charAt(i + 2)) && !V.test(s.charAt(i + 1))) ? 'a' : 'aa';
    return c === 'ī' ? (end ? 'i' : 'ee') : (end ? 'u' : 'oo');
  });
}
function trToModernRo(ro) {
  if (!ro) return ro;
  return String(ro).split(' ').map(function (w) {
    return w.split('-').map(trModernWord).join('-');
  }).join(' ');
}
/* a Persian word's Classical Roman (Steingass's): the stored reading's ñ, the nūn the meter does not count, written n (jāñ → jān), and
   its separating dot dropped (maz.hab → mazhab) */
function trFaClassical(ro) { return trFaSep(ro).replace(/ñ/g, 'n'); }
function trStyleRo(ro) {
  if (TR.style !== 'modern' || !ro) return ro;
  return trToModernRo(ro);
}

/* ---- script helpers ---- */

/* ascii → {ro, hi, ur}: Scan's own helper (19-scan.js) */

/* Persian morphological decomposition and lexicon helpers (trUrToFa, trFaHits, tryFaDecompose)
   are defined in 05-translit-helpers.js so Scan and Transcribe share the exact same pipeline. */

/* a piece worth a second look: a word, not a joiner, punctuation or Devanagari we only read */
function trReviewable(p) { return p.tier !== 'conn' && !p.locked && TR_LETTER.test(p.src || ''); }

/* ---- one line ---- */

function trSplitEdges(tok) {
  var lead = '', trail = '', core = tok, m;
  if ((m = core.match(TR_LEAD))) { lead = m[0]; core = core.slice(lead.length); }
  if ((m = core.match(TR_TRAIL))) { trail = m[0]; core = core.slice(0, core.length - trail.length); }
  return { lead: lead, core: core, trail: trail };
}

/* Roman words of a line, each {lead, trail, pieces:[{src, ascii, tier, key, ...}]}. A standalone "o" or "e" joins its
   neighbours the way Scan's pipeline does (dard o gham → dard-o-gham, dil e nādāñ → dil-e nādāñ). */
function trRomanWords(raw, o) {
  var toks = raw.split(/\s+/).filter(Boolean).map(trSplitEdges);
  var cores = toks.map(function (t) { return t.core; });
  var ascii = romanToAscii(cores.filter(Boolean).join(' '));
  var atoks = ascii.split(/\s+/).filter(Boolean);

  /* units: lists of token indexes that become one ascii token */
  var units = [];
  toks.forEach(function (t, i) {
    var low = t.core.toLowerCase(), u = units[units.length - 1];
    if (u && low === 'o' && i < toks.length - 1 && !t.lead && !t.trail && !toks[u[u.length - 1]].trail && !toks[i + 1].lead && t.core) {
      u.push(i); u.__join = true; return;
    }
    if (u && u.__join === true && u[u.length - 1] === i - 1 && toks[u[u.length - 1]].core.toLowerCase() === 'o') { u.push(i); u.__join = false; return; }
    if (u && low === 'e' && i < toks.length - 1 && !t.lead && !t.trail && !toks[u[u.length - 1]].trail && /[a-zāīūñḍṭṛḥ]$/i.test(toks[u[u.length - 1]].core)) {
      u.push(i); return;
    }
    units.push([i]);
  });
  var words = [], aligned = units.filter(function (u) { return u.some(function (i) { return toks[i].core && TR_LETTER.test(toks[i].core); }); }).length;
  var letterUnits = units.filter(function (u) { return u.some(function (i) { return TR_LETTER.test(toks[i].core); }); });
  var useAscii = letterUnits.length === atoks.length;
  var ai = 0;
  units.forEach(function (u) {
    var first = toks[u[0]], last = toks[u[u.length - 1]];
    var hasLetters = u.some(function (i) { return TR_LETTER.test(toks[i].core); });
    var w = { lead: first.lead, trail: last.trail, pieces: [], plain: !hasLetters, src: u.map(function (i) { return toks[i].lead + toks[i].core + toks[i].trail; }).join(' ') };
    if (!hasLetters) { w.plainText = u.map(function (i) { return toks[i].core; }).join('-'); words.push(w); return; }
    var srcPieces = [], tokOf = [];
    u.forEach(function (ti, k) {
      var core = toks[ti].core;
      var faWhole = (typeof tryFaDecompose === 'function') ? tryFaDecompose(core) : null;
      if (faWhole && (faWhole.sfx || faWhole.whole) && core.includes('-')) {
        srcPieces.push(core);
        tokOf.push({ ti: ti, j: 0, hyph: false, joiner: false, faWhole: faWhole });
      } else {
        var ps = core.split('-');
        ps.forEach(function (p, j) { srcPieces.push(p); tokOf.push({ ti: ti, j: j, hyph: ps.length > 1, joiner: u.length > 1 && (k > 0) && j === 0 }); });
      }
    });
    var asc = useAscii ? atoks[ai++] : null;
    var ap = asc ? asc.split('-') : null;
    var piecewise = ap && ap.length === srcPieces.length;
    if (!piecewise) {
      /* the ascii does not line up piece for piece (a list word with its own hyphen): one opaque piece */
      var wholeFa = (typeof tryFaDecompose === 'function') ? tryFaDecompose(srcPieces.join('-')) : null;
      var tier = (u.length === 1 && srcPieces.length === 1) ? casualPiece(srcPieces[0], 0, false, '', '').tier : (wholeFa ? 'persian' : 'typed');
      var pObj = { src: srcPieces.join('-'), ascii: asc || (wholeFa && wholeFa.ascii) || romanToAscii(srcPieces.join('-')), tier: tier, key: srcPieces.join('-').toLowerCase(), opaque: true };
      if (wholeFa) {
        pObj.fixed = { ur: wholeFa.ur, ro: wholeFa.ro, hi: wholeFa.hi, decomp: wholeFa };
      }
      w.pieces.push(pObj);
    } else {
      srcPieces.forEach(function (p, k) {
        var t = tokOf[k], tier;
        if (t.faWhole) {
          tier = 'persian';
          w.pieces.push({ src: p, ascii: ap[k], tier: tier, key: p.toLowerCase(), fixed: { ur: t.faWhole.ur, ro: t.faWhole.ro, hi: t.faWhole.hi, decomp: t.faWhole } });
        } else if (t.joiner && /^(e|y[ei]|o)$/i.test(p)) {
          tier = 'conn';   // a standalone e / o that Scan's pipeline joins to its neighbour
          w.pieces.push({ src: p, ascii: ap[k], tier: tier, key: p.toLowerCase() });
        } else {
          tier = casualPiece(p, t.j, t.hyph, cores[t.ti - 1] || '', cores[t.ti + 1] || '').tier;
          w.pieces.push({ src: p, ascii: ap[k], tier: tier, key: p.toLowerCase() });
        }
      });
    }
    words.push(w);
  });
  return words;
}

/* The word map is keyed without vowel marks, so اِس and اُس find one reading. A zabar, zer or pesh written on the opening alif
   settles the first short vowel: اِس is, اُس us; اِن in, اُن un; اِدھر idhar, اُدھر udhar. ascii: the word map's reading. */
var TR_ALIF_MARK = { 'َ': 'a', 'ِ': 'i', 'ُ': 'u' };
function trMarkedAscii(core, ascii) {
  var c = String(core).normalize('NFC'), v = c.charAt(0) === 'ا' && TR_ALIF_MARK[c.charAt(1)];
  return v && /^[aiu](?![aiu])/.test(ascii) && ascii.charAt(0) !== v ? v + ascii.slice(1) : ascii;
}

/* a word typed in Urdu / Persian script: one piece carrying its scripts. A Persian line asks the Persian list first, an Urdu
   one Scan's word map first; the letter map is the last resort. A written iẓāfat (zer, ۂ) shows as -e, as in faLineScripts. */
function trArabicWord(core, lang, prev, next) {
  var literal = /[\u064B-\u065F\u0670]/.test(core), known = (typeof wordAscii === 'function') && wordAscii(core, literal);
  var fa = (typeof faWordScripts === 'function' && lang === 'fa' && !PA_LETTER.test(core)) ? (faContextWord(core, prev, next) || faWordScripts(core)) : null;
  var r;
  if (fa && fa.ro) r = { tier: 'persian', ro: trFaRo(fa.ro, core), hi: fa.hi || '' };
  else {
    var u = (typeof urduWordReading === 'function') ? urduWordReading(core, literal, prev, next) : null;   // Scan's reading of one word (19-scan.js)
    r = { tier: (u && u.tier) || (known ? 'known' : 'guess'), ro: (u && u.ro) || core, hi: (u && u.hi) || core };
    if (r.tier === 'persian') r.ro = trFaRo(r.ro, core);
    var marked = known && literal ? trMarkedAscii(core, known) : known;
    if (marked !== known) { var m = asciiToScripts(marked); if (m.ro) { r.ro = m.ro; r.hi = m.hi || r.hi; } }
  }
  if ((/[\u0650]$|ۂ$/.test(core)) && !/-e$/.test(r.ro)) { r.ro += '-e'; if (r.hi) r.hi += '-ए'; }
  return { tier: r.tier, fixed: { ur: trUrSpelling(core), ro: r.ro, hi: r.hi } };
}

function trScriptWords(raw, o) {
  var lang = (o && (o.input === 'ur' || o.input === 'fa')) ? o.input   // the reader set the language: it is not guessed again
    : (typeof detectScanLang === 'function' && AR_SCRIPT.test(raw)) ? detectScanLang(raw) : 'ur';
  var toks = raw.split(/\s+/).filter(Boolean), core = function (t) { return t ? trSplitEdges(t).core : null; };
  return toks.map(function (tok, ti) {
    var e = trSplitEdges(tok), w = { lead: e.lead, trail: e.trail, pieces: [], src: tok, plain: false };
    if (/[\u0900-\u097F]/.test(e.core)) {
      var asc = (typeof devToAscii === 'function') ? devToAscii(e.core) : e.core, p = asciiToScripts(asc);
      w.pieces.push({ src: e.core, tier: 'typed', key: e.core, fixed: { ur: p.ur || e.core, ro: p.ro || e.core, hi: e.core }, locked: true });
    } else if (!e.core) {
      w.plain = true; w.plainText = '';
    } else {
      var parts = e.core.split('\u200c').filter(Boolean);   // صاحب‌دلان: two words, one compound
      w.zwnj = parts.length > 1;
      parts.forEach(function (part, pi) {
        var r = trArabicWord(part, lang, pi ? parts[pi - 1] : core(toks[ti - 1]), pi < parts.length - 1 ? parts[pi + 1] : core(toks[ti + 1]));
        w.pieces.push({ src: part, tier: r.tier, key: part, fixed: r.fixed, script: true });
      });
    }
    return w;
  });
}

/* ---- candidates for one piece ---- */

function trCands(piece, def, lang) {
  var out = [], seen = {}, fUr = function (s) { return (typeof dictFoldUr === 'function') ? dictFoldUr(s) : (s || ''); };
  function add(c) {
    if (!c || !c.ro) return;
    if (c.ur) c.ur = c.ur.normalize('NFC');   // the parsers can give ا + ٓ for آ
    var normUr = fUr(c.ur);
    var k = normUr + '|' + casualKey(c.ro, 0);   // one word once: two spellings of one sound (صدا ṣadā, سدا sadā) are two words
    if (!seen[k]) {
      seen[k] = 1;
      out.push(c);
    }
  }
  var isFa = lang === 'fa';
  if (piece.script) {
    add({ ro: def.ro, hi: def.hi, ur: def.ur, fixed: { ur: def.ur, ro: def.ro, hi: def.hi }, tag: 'now', isDefault: true });
    trFaHits(piece.src).forEach(function (h) { add({ ro: h.ro, hi: h.hi, ur: isFa ? trUrToFa(piece.src) : piece.src, fixed: { ur: piece.src, ro: h.ro, hi: h.hi }, tag: 'persian' }); });
    /* the same spelling's other readings in Platts (حسن ḥasan, ḥusn), once the dictionary has loaded */
    if (!isFa && typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'ready')
      DICT_STORE.readingsOf(piece.src).slice(0, 3).forEach(function (r) { add({ ro: r.ro, hi: r.hi, ur: piece.src, fixed: { ur: piece.src, ro: r.ro, hi: r.hi }, tag: 'reading' }); });
    return out;
  }
  var plain = piece.src.toLowerCase().replace(/[āáâ]/g, 'ā').replace(/[īíî]/g, 'ī').replace(/[ūúû]/g, 'ū');
  function viaAscii(a, tag, isDefault) {
    var p = asciiToScripts(a);
    if (isFa && /[ñں]/.test(p.ur) && !/[ñ]/.test(plain)) {
      if (tag === 'list' || tag === 'loose' || tag === 'phonetic') return; // suppress Urdu colloquialisms like māñ in Persian context
    }
    add({ ro: p.ro, hi: p.hi, ur: isFa ? trUrToFa(p.ur) : p.ur, ascii: a, tag: tag, isDefault: !!isDefault });
  }
  if (def.fixed) add({ ro: def.fixed.ro, hi: def.fixed.hi, ur: isFa ? trUrToFa(def.fixed.ur) : def.fixed.ur, fixed: def.fixed, tag: 'persian', isDefault: true });
  else viaAscii(def.ascii, 'now', true);
  if (piece.chosen && piece.fixed) add({ ro: piece.fixed.ro, hi: piece.fixed.hi, ur: isFa ? trUrToFa(piece.fixed.ur) : piece.fixed.ur, fixed: piece.fixed, tag: 'you' });
  /* another word typed as closely and not far rarer today (the scorer's tie: ana is آنا or انا): second, and underlined */
  if (!isFa && !def.fixed && def.ascii && /^[a-z']+$/i.test(piece.src)) {
    var ur0 = asciiToScripts(def.ascii).ur, u0 = fUr(ur0), m0 = wordFreqBand(ur0);
    var tc0 = typedCost(piece.src, asciiSounds(def.ascii.replace(/[\s-]/g, '')));
    casualCands(piece.src).filter(function (c) { return c.tc <= tc0 + CASUAL_SCORE.tie && c.m > m0 - CASUAL_SCORE.tieBands && fUr(asciiToScripts(c.a).ur) !== u0; }).slice(0, 2)
      .forEach(function (c) { viaAscii(c.a, 'tie'); });
  }
  if (piece.near && piece.tier === 'guess') add({ ro: piece.near.ro, hi: piece.near.hi, ur: piece.near.ur, fixed: piece.near, tag: 'lexicon' });

  if (isFa) {
    trFaHits(plain).slice(0, 3).forEach(function (h) {
      add({ ro: h.ro, hi: h.hi, ur: trUrToFa(h.ur), fixed: { ur: h.ur, ro: h.ro, hi: h.hi }, tag: 'persian' });
    });
    var decomp = tryFaDecompose(plain);
    if (decomp) {
      if (decomp.roFa && decomp.roFa !== decomp.ro) {
        add({ ro: decomp.roFa, hi: decomp.hi, ur: decomp.fa || trUrToFa(decomp.ur), fixed: { ur: decomp.fa || decomp.ur, ro: decomp.roFa, hi: decomp.hi, decomp: decomp }, tag: 'persian' });
      }
      add({ ro: decomp.ro, hi: decomp.hi, ur: decomp.fa || trUrToFa(decomp.ur), fixed: { ur: decomp.fa || decomp.ur, ro: decomp.ro, hi: decomp.hi, decomp: decomp }, tag: 'persian' });
      if (decomp.zwnj) {
        add({ ro: decomp.roFa || decomp.ro, hi: decomp.hi, ur: decomp.zwnj, fixed: { ur: decomp.zwnj, ro: decomp.roFa || decomp.ro, hi: decomp.hi, decomp: decomp }, tag: 'persian' });
      }
      if (decomp.ur && decomp.ur !== decomp.fa) {
        add({ ro: decomp.ro, hi: decomp.hi, ur: decomp.ur, fixed: { ur: decomp.ur, ro: decomp.ro, hi: decomp.hi, decomp: decomp }, tag: 'persian' });
      }
    }
  }

  for (var lv = 0; lv <= 2; lv++) {
    var hit = casualLookup(plain, lv, lv);
    if (hit) viaAscii(hit, lv < 2 ? 'list' : 'loose');
  }
  if (plain.includes('eh')) {
    var ahPlain = plain.replace(/e(?=h)/g, 'a');
    for (var lvh = 0; lvh <= 2; lvh++) {
      var hAh = casualLookup(ahPlain, lvh, lvh);
      if (hAh) viaAscii(hAh, lvh < 2 ? 'list' : 'loose');
    }
    var fbAh = rekhtaFallback(ahPlain);
    if (fbAh) viaAscii(fbAh, 'poets');
  }
  var urMorph = (typeof tryUrMorphDecompose === 'function') ? tryUrMorphDecompose(plain) : null;
  if (urMorph && urMorph.ascii) {
    viaAscii(urMorph.ascii, 'standard', true);
  }
  /* a dictionary word's regular forms (for a word the lists know, they underline it only when as close to what was typed: trRivals) */
  if (!isFa && (piece.baseTier || piece.tier) !== 'typed' && typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'ready') {
    DICT_STORE.formsFor(plain).slice(0, 4).forEach(function (f) { viaAscii(f.ascii, 'form'); });
  }
  var fb = rekhtaFallback(plain);
  if (fb) viaAscii(fb, 'poets');
  if (/ya$/.test(plain)) {
    var stemI = plain.replace(/ya$/, 'i');
    var fbStem = rekhtaFallback(stemI);
    if (fbStem) viaAscii(fbStem, 'poets');
    trFaHits(stemI).slice(0, 2).forEach(function (h) { add({ ro: h.ro, hi: h.hi, ur: isFa ? trUrToFa(h.ur) : h.ur, fixed: { ur: h.ur, ro: h.ro, hi: h.hi }, tag: 'persian' }); });
  }

  if (!isFa) {
    trFaHits(plain).slice(0, 4).forEach(function (h) { add({ ro: h.ro, hi: h.hi, ur: h.ur, fixed: { ur: h.ur, ro: h.ro, hi: h.hi }, tag: 'persian' }); });
    var decomp2 = tryFaDecompose(plain);
    if (decomp2) {
      add({ ro: decomp2.ro, hi: decomp2.hi, ur: decomp2.ur, fixed: { ur: decomp2.ur, ro: decomp2.ro, hi: decomp2.hi, decomp: decomp2 }, tag: 'persian' });
      if (decomp2.roFa && decomp2.roFa !== decomp2.ro) {
        add({ ro: decomp2.roFa, hi: decomp2.hi, ur: decomp2.fa || decomp2.ur, fixed: { ur: decomp2.fa || decomp2.ur, ro: decomp2.roFa, hi: decomp2.hi, decomp: decomp2 }, tag: 'persian' });
      }
      if (decomp2.fa && decomp2.fa !== decomp2.ur) {
        add({ ro: decomp2.ro, hi: decomp2.hi, ur: decomp2.fa, fixed: { ur: decomp2.fa, ro: decomp2.ro, hi: decomp2.hi, decomp: decomp2 }, tag: 'persian' });
      }
      if (decomp2.zwnj) {
        add({ ro: decomp2.roFa || decomp2.ro, hi: decomp2.hi, ur: decomp2.zwnj, fixed: { ur: decomp2.zwnj, ro: decomp2.roFa || decomp2.ro, hi: decomp2.hi, decomp: decomp2 }, tag: 'persian' });
      }
    }
  }

  if (/^ba[ah]?$|^bā$/.test(plain)) {
    add({ ro: 'bā', hi: 'बा', ur: 'با', fixed: { ur: 'با', ro: 'bā', hi: 'बा' }, tag: 'persian' });
    add({ ro: 'ba', hi: 'ब', ur: isFa ? 'به' : 'بہ', fixed: { ur: isFa ? 'به' : 'بہ', ro: 'ba', hi: 'ब' }, tag: 'persian' });
  }

  /* other readings, from the dictionary (src/js/12-dictionary-module.js): the same spelling read otherwise (readingsOf: Platts'
     Devanagari tells بیچ bīch from bech, the stem of bećnā) and other spellings of the same sound (soundsLike: sada is صدا
     ṣadā or سدا sadā). A reading may differ from what was typed in o~u, e~i, ai~e, au~o (میل mail / mel), not a~i (ہم is not him) */
  if (typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'ready' && !(isFa && /^maa?n$/.test(plain))) {
    var asFixed = function (r, tag) { var u = isFa ? trUrToFa(r.ur) : r.ur; add({ ro: r.ro, hi: r.hi, ur: u, fixed: { ur: u, ro: r.ro, hi: r.hi }, tag: tag }); };
    /* a reading the typed word (or the reading given) could stand for: o~u and e~i, not a~i (ہم is ham, not him) */
    var lax = function (r) { return casualKey(String(r).replace(/ai/g, 'e').replace(/au/g, 'o'), 2); }, want = [lax(plain), out.length ? lax(out[0].ro || '') : ''];
    if (out.length) DICT_STORE.readingsOf(out[0].ur).filter(function (r) { return want.indexOf(lax(r.ro)) >= 0; }).slice(0, 3)
      .forEach(function (r) { asFixed(r, 'reading'); });
    DICT_STORE.soundsLike(plain).filter(function (r) { return !out.some(function (c) { return fUr(c.ur) === fUr(r.ur); }); }).slice(0, 3)
      .forEach(function (r) { asFixed(r, 'lexicon'); });
  }
  /* classical near-pairs no rule derives (a different letter and vowel: safar سفر / ṣifr صفر): offered both ways */
  TR_PAIRS.forEach(function (p) {
    if (casualKey(p[0], 1) !== casualKey(plain, 1) && casualKey(p[1], 1) !== casualKey(plain, 1)) return;
    [p[2], p[3]].forEach(function (c) { add({ ro: c[1], hi: '', ur: isFa ? trUrToFa(c[0]) : c[0], fixed: { ur: c[0], ro: c[1], hi: '' }, tag: 'pair' }); });
  });

  /* Generalized phonetic confusions: g↔gh always (classical near-homophones); others when the piece is not an exact known match */
  var isKnown = piece && (piece.tier === 'known' || piece.tier === 'poets');
  var TR_CONFUSIONS = [
    { p: /gh/g, r: 'g', always: true },
    { p: /(^|[^n])g(?!h)/g, r: '$1gh', always: true },
    { p: /q/g, r: 'k' },
    { p: /k(?!h)/g, r: 'q' },
    { p: /zh/g, r: 'z' },
    { p: /z(?!h)/g, r: 'zh' },
    { p: /kh/g, r: 'k' },
    { p: /(^|[^k])k(?!h)/g, r: '$1kh' },
    { p: /sh/g, r: 's' },
    { p: /(^|[^s])s(?!h)/g, r: '$1sh' }
  ];
  var confAlts = {};
  TR_CONFUSIONS.forEach(function (rule) {
    if ((rule.always || !isKnown) && rule.p.test(plain)) {
      var a = plain.replace(rule.p, rule.r);
      if (a !== plain && !confAlts[a]) confAlts[a] = 1;
    }
  });
  Object.keys(confAlts).forEach(function (alt) {
    for (var lv = 0; lv <= 2; lv++) {
      var h = casualLookup(alt, lv, lv);
      if (h) viaAscii(h, 'loose');
    }
    trFaHits(alt).slice(0, 2).forEach(function (h) {
      add({ ro: h.ro, hi: h.hi, ur: isFa ? trUrToFa(h.ur) : h.ur, fixed: { ur: h.ur, ro: h.ro, hi: h.hi }, tag: 'persian' });
    });
    var fbAlt = rekhtaFallback(alt);
    if (fbAlt) viaAscii(fbAlt, 'poets');
    var decAlt = tryFaDecompose(alt);
    if (decAlt) {
      add({ ro: decAlt.ro, hi: decAlt.hi, ur: isFa ? (decAlt.fa || trUrToFa(decAlt.ur)) : decAlt.ur, fixed: { ur: decAlt.ur, ro: decAlt.ro, hi: decAlt.hi, decomp: decAlt }, tag: 'persian' });
    }
  });

  /* Hindustani Metaphone / Soundex matches: multi-variant casual Roman (kareeb, xwab, ful, etc.) */
  if (!isFa && !isKnown && typeof trPhoneticHits === 'function') {
    var pHits = trPhoneticHits(plain);
    if (pHits && pHits.length) {
      pHits.slice(0, 3).forEach(function (h) {
        viaAscii(h.ascii, 'phonetic');
      });
    }
  }

  if (plain.includes('kh')) {
    var px = plain.replace(/kh/g, ';x');
    if (/ya$/.test(plain)) {
      viaAscii(px.replace(/ya$/, 'yaa'), 'letters');
      viaAscii(px.replace(/ya$/, 'yah'), 'letters');
    }
  }
  var rk = rekhtaMarks(plain);
  if (out.length === 0 || rk !== plain) {
    viaAscii(rk, 'letters');
  }
  return out;
}

/* ---- the model ----
   trBuild(text, { choices }) → { lines:[{src, blank?, verified?, words:[…], out:{ro,hi,ur}}], stats } */

function trBuild(text, opts) {
  opts = opts || {};
  var choices = opts.choices || {};
  var stats = { words: 0, known: 0, poets: 0, persian: 0, form: 0, loose: 0, derived: 0, guess: 0, you: 0, check: 0 };
  var lines = String(text || '').replace(/\r/g, '').split('\n').map(function (rawLine) {
    var raw = rawLine.normalize('NFC').trim();
    if (!raw) return { src: '', blank: true, words: [], out: { ro: '', roClass: '', rom: '', hi: '', ur: '', fa: '' } };
    var nk = normVerseKey(raw), kv = (typeof KNOWN_VERSES !== 'undefined') ? KNOWN_VERSES[nk] : null;
    var scripted = (AR_SCRIPT.test(raw) || /[\u0900-\u097F]/.test(raw)) && opts.input !== 'ro';   // input 'ro': the reader says it is Roman
    if (kv && kv.ro && kv.ur && !scripted) {
      /* a verse of Pritchett's own corpora: her Roman, verbatim */
      return { src: raw, verified: true, words: [], out: { ro: kv.ro, roClass: kv.ro, rom: trToModernRo(kv.ro), hi: kv.hi || '', ur: kv.ur, fa: trUrToFa(kv.ur) } };
    }
    var lineLang = (opts && opts.lang) || (opts.input === 'ur' || opts.input === 'fa' ? opts.input : (TR.script === 'fa' ? 'fa' : ((typeof detectScanLang === 'function') ? detectScanLang(raw) : 'ur')));
    var words = scripted ? trScriptWords(raw, opts) : trRomanWords(raw, opts);
    words.forEach(function (w) {
      w.lang = lineLang;
      w.pieces.forEach(function (p) {
        if (p.fixed) { p.def = { fixed: p.fixed }; }
        else p.def = { ascii: p.ascii };
        var ch = choices[p.key];
        if (!trReviewable(p)) return;
        /* a word no list knows, or that only the inflection regexes or the Persian splitter built: a regular form of a
           dictionary word, when the dictionary has one (formsFor, src/js/12-dictionary-module.js) */
        var forms = (!scripted && lineLang !== 'fa' && /^(guess|derived|persian)$/.test(p.tier) && !/-/.test(p.src) && typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'ready')
          ? DICT_STORE.formsFor(p.src) : [];
        /* a capital inside the word is a precise mark (roTi: ṭ): a form that has another letter there is another word (rotī) */
        if (forms.length && CASUAL_CAPITAL.test(p.src)) forms = forms.filter(function (f) { return typedCost(p.src, asciiSounds(f.ascii)) <= CASUAL_SCORE.tauCap; });
        /* a reading the lists or the Persian splitter gave stays unless the dictionary's is closer to what was typed; a tie goes to
           the dictionary (its form is checked), except against a hand-listed inflection (OBL_NOUN_MAP: shamon is shāmoñ) */
        if (forms.length && p.tier !== 'guess' && p.ascii && !forms.some(function (f) { return f.ascii === p.ascii; })) {
          var own = p.def.fixed ? 0 : typedDistance(p.src, asciiToScripts(p.ascii).ro || '');
          var listed = p.tier === 'derived' && (casualPiece(p.src, 0, false, '', '').urDec || {}).listed;
          if (p.def.fixed || own < forms[0].dist || (listed && own <= forms[0].dist)) forms = [];
        }
        if (forms.length) {
          p.ascii = forms[0].ascii; p.fixed = null; p.def = { ascii: p.ascii };
          p.baseTier = p.tier; p.tier = 'form';
        } else {
          /* a word no list knows, nor any rule: the dictionary word it sounds like, at most one short vowel or vowel length away
             (faasla: فاصلہ fāṣilah), spelled by the parsers (DICT_STORE.soundsLike), is its first alternative, not its reading: as the
             reading it gained Urdu words and lost Roman ones (the dictionary's Roman is classical: ḳhat̤rah, Rekhta's ḳhatra) */
          var near = (!scripted && lineLang !== 'fa' && p.tier === 'guess' && !/-/.test(p.src) && typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'ready')
            ? DICT_STORE.soundsLike(p.src.toLowerCase(), true)[0] : null;
          if (near && typedDistance(p.src, near.ro.replace(/ah$/, 'a')) <= 1) {   // its final -ah is the silent h typed -a
            p.near = { ur: near.ur, ro: near.ro, hi: near.hi };
          }
          if (!p.near && !scripted && lineLang !== 'fa' && p.tier === 'guess' && !/-/.test(p.src) && typeof trPhoneticHits === 'function') {
            var pNearList = trPhoneticHits(p.src.toLowerCase());
            if (pNearList && pNearList.length) {
              var pScripts = asciiToScripts(pNearList[0].ascii);
              if (pScripts && pScripts.ur && (!p.def || p.def.ascii !== pNearList[0].ascii)) {
                p.near = { ur: pScripts.ur, ro: pScripts.ro, hi: pScripts.hi };
              }
            }
          }
          if (!scripted && !p.opaque) {
            if (lineLang === 'fa' && /^(man|z[ei])$/i.test(p.src)) {   // ze, zi: verse's short az (ز), not Urdu's ذی
              var mHits = trFaHits(p.src.toLowerCase() === 'man' ? 'man' : 'za');
              if (mHits.length) {
                p.fixed = { ur: mHits[0].ur, ro: mHits[0].ro, hi: mHits[0].hi };
                p.baseTier = p.tier; p.tier = 'persian';
                p.def = { fixed: p.fixed };
              }
            } else if (p.tier === 'guess' || lineLang === 'fa') {
              var hits = (p.tier === 'guess') ? trFaHits(p.src) : trFaHitsStrict(p.src);
              if (!hits.length && p.tier !== 'guess') {
                /* casual typing drops vowel length (mara: مرا marā): the Persian word under the loose key, unless it is only the
                   word already read with the Persian ن for ں, a final ئے or an initial آ (darin دریں, ku کو, ab اب) */
                var loose = trFaIndex().loose[casualKey(p.src, 1)] || [];
                var fold = function (u) { return String(u || '').replace(/ں/g, 'ن').replace(/^آ/, 'ا').replace(/ئے$|ی$|ے$/, ''); };
                var cur = p.fixed ? p.fixed.ur : (p.ascii ? asciiToScripts(p.ascii).ur : '');
                if (loose.length && fold(loose[0].ur) !== fold(cur)) hits = loose;
              }
              if (hits.length) {
                p.fixed = { ur: hits[0].ur, ro: hits[0].ro, hi: hits[0].hi };
                p.baseTier = p.tier; p.tier = 'persian';
                p.def = { fixed: p.fixed };
              } else {
                /* prefix + stem + suffix only for a word no list has: a listed word is not taken apart (namāzī is نمازی, "a prayer",
                   not nā- + maze; jahān is جہان, not jāh-ān) */
                var decomp = /^(known|poets|loose)$/.test(p.tier) ? null : tryFaDecompose(p.src.toLowerCase());
                if (decomp) {
                  var chosenUr = (lineLang === 'fa' && decomp.fa) ? decomp.fa : decomp.ur;
                  var chosenRo = (lineLang === 'fa' && decomp.roFa) ? decomp.roFa : decomp.ro;
                  p.fixed = { ur: chosenUr, ro: chosenRo, hi: decomp.hi, decomp: decomp };
                  p.baseTier = p.tier; p.tier = 'persian';
                  p.def = { fixed: p.fixed };
                }
              }
            }
          }
        }
        if (ch) {
          if (ch.t === 'f') p.fixed = { ur: ch.ur || '', ro: ch.ro, hi: ch.hi || '', decomp: ch.decomp || null, ownRo: !!ch.ownRo };
          else { p.fixed = null; p.ascii = ch.a; }
          p.chosen = true; p.baseTier = p.tier; p.tier = 'you';
        }
      });
      w.out = trWordOut(w);
      var hasOwnRo = w.pieces.some(function (p) { return p.chosen && p.fixed && p.fixed.ownRo; });
      w.out.roRead = w.out.ro;   // the reading itself, before any style: what tests/benchmark_fa_translit.js scans
      var roClass = (lineLang === 'fa' && !hasOwnRo) ? trFaClassical(w.out.ro) : w.out.ro;
      w.out.roClass = roClass;
      w.out.rom = hasOwnRo ? roClass : trToModernRo(roClass);
      if (!hasOwnRo) w.out.ro = trStyleRo(roClass);
      var worst = null;
      w.pieces.forEach(function (p) {
        if (!(p.tier in TR_SEVERITY) && p.tier !== 'known' && p.tier !== 'poets') return;
        if (!worst || (TR_SEVERITY[p.tier] || 0) > (TR_SEVERITY[worst] || 0)) worst = p.tier;
      });
      w.tier = worst || (w.plain ? 'plain' : 'typed');
      w.reviewable = w.pieces.some(trReviewable);
      var cLang = (lineLang === 'fa' || (typeof TR !== 'undefined' && TR.script === 'fa')) ? 'fa' : 'ur';
      var hasChoice = w.reviewable && w.pieces.some(function (p) {
        if (!trReviewable(p)) return false;
        return trRivals(p, trCands(p, p.def, cLang)) > 0;
      });
      w.hasChoice = hasChoice;
      w.needsCheck = hasChoice || w.tier === 'guess' || w.tier === 'loose' || w.tier === 'derived' ||
        w.tier === 'form' ||   // a dictionary form is still a guess at which word: underlined (tests/benchmark_transcribe.js: caught)
        (w.tier === 'persian' && lineLang !== 'fa' && w.pieces.some(function (p) { return p.script; }));   // Urdu script read by the Persian list (tests/benchmark_urdu_input.js: caught)
      if (!w.plain) {
        stats.words++;
        if (stats[w.tier] != null) stats[w.tier]++;
        if (w.needsCheck) stats.check++;   // the underlined words, whatever made them so
      }
    });
    var line = { src: raw, words: words };
    line.out = { ro: trLineText(words, 'ro'), roRead: trLineText(words, 'roRead'), hi: trLineText(words, 'hi'), ur: trLineText(words, 'ur'), fa: trLineText(words, 'fa') };
    return line;
  });
  trFaMeterIzafat(lines);
  lines.forEach(trVerseNotes);
  return { lines: lines, stats: stats };
}

/* the classical forms of a Persian line (faVerseNote), and a verse form typed with its hyphen in any line (z-īn, ma-kun): p.note for
   the word panel, w.noted so that a word pasted in script, which has no other spellings to offer, can be opened for it */
function trVerseNotes(l) {
  if (l.blank || l.verified) return;
  var all = [];
  l.words.forEach(function (w) {
    w.pieces.forEach(function (p) {
      if (p.tier === 'conn') return;
      var s = p.fixed || (p.ascii ? asciiToScripts(p.ascii) : null);
      if (s && s.ur) all.push({ w: w, p: p, s: s });
    });
  });
  all.forEach(function (x, i) {
    if (x.w.lang !== 'fa' && !(x.s.decomp && x.s.decomp.whole)) return;
    x.p.note = faVerseNote(x.s.ur, trFaClassical(x.s.ro || ''), i ? all[i - 1].s.ur : '', all[i + 1] ? all[i + 1].s.ur : '');
    if (x.p.note) x.w.noted = true;
  });
}
/* a quoted word in a note, {script|Roman}: the script as the line shows it, the Roman in the reader's style */
function trNoteHtml(note, script) {
  return '<p class="tr-note">' + escapeHtml(note.text).replace(/\{([^|{}]*)(?:\|([^{}]*))?\}/g, function (m, ur, ro) {
    return (ur ? '<span class="tr-note-w" lang="fa" dir="rtl">' + (script === 'ur' ? ur : trUrToFa(ur)) + '</span>' : '') +
      (ro ? (ur ? ' ' : '') + '<i lang="und-Latn">' + trStyleRo(ro) + '</i>' : '');
  }) + '</p>';
}
/* under the output: the classical forms in the text, each opening its word */
function trFormsHtml(m, script) {
  var seen = {}, out = [];
  m.lines.forEach(function (l, li) {
    (l.words || []).forEach(function (w, wi) {
      w.pieces.forEach(function (p) {
        if (!p.note || seen[p.note.key]) return;
        seen[p.note.key] = 1;
        var ur = script === 'ur' ? p.note.key : trUrToFa(p.note.key);
        out.push('<button type="button" class="btn link tr-form" lang="fa" dir="rtl" onclick="trOpen(' + li + ',' + wi + ')">' + ur + '</button>');
      });
    });
  });
  return out.length ? 'Classical forms here: ' + out.join(' · ') : '';
}

/* Persian lines read from script: the iẓāfat the script leaves unwritten, placed by the meter. Each line's reading is tried as it
   is and with an iẓāfat where Persian grammar allows one (faIzafatSlots; not before a pause), fewest first, at most three, and
   scanned by its Roman (faRomanFits on ScanFa). The meter is the one most lines fit as read (by the Roman or the script engine),
   as Scan holds a pasted ghazal to the meter its lines share (faPastedRescue); when no meter has half the lines so (a couplet or
   two), the one the most lines reach with their iẓāfat (ties: the fewest). Nothing for a single line, or when fewer than half
   reach one. Each
   line then takes the fewest iẓāfat that fit that meter (w.izMeter). Judged by tests/benchmark_fa_translit.js (plain; the
   wrong-meter and iẓāfat controls). */
var TR_IZ_CACHE = {};
function trFaMeterIzafat(lines) {
  if (typeof ScanFa === 'undefined' || typeof faRomanFits !== 'function' || typeof faIzafatSlots !== 'function') return;
  var fa = lines.filter(function (l) {
    return !l.blank && !l.verified && l.words.some(function (w) { return !w.plain; }) &&
      l.words.every(function (w) { return w.plain || (w.lang === 'fa' && w.pieces.every(function (p) { return p.script; })); });
  });
  if (fa.length < 2) return;
  var inPair = {}; SCAN_PAIRS.forEach(function (g) { g.forEach(function (id) { inPair[id] = 1; }); });
  var groups = ScanFa.METERS.map(function (m) { return m.id; }).filter(function (id) { return !inPair[id] && id !== 'H'; })
    .map(function (id) { return [String(id)]; }).concat(SCAN_PAIRS.map(function (g) { return g.map(String); }));
  var all = new Set([].concat.apply([], groups));
  var roOf = function (ws, at) {
    return ws.map(function (w, i) { return at.indexOf(i) < 0 ? w.out.roRead : w.out.roRead.replace(/ñ$/, 'n') + (/[aeiouāīū]$/.test(w.out.roRead) ? '-ye' : '-e'); }).join(' ');
  };
  /* per line: for each meter it can reach, the fewest iẓāfat that reach it ({id: [word indexes]}) */
  var info = fa.map(function (l) {
    var ws = l.words.filter(function (w) { return !w.plain; }), key = l.src + '|' + ws.map(function (w) { return w.out.roRead; }).join(' ');
    if (TR_IZ_CACHE[key]) return Object.assign({ l: l, ws: ws }, TR_IZ_CACHE[key]);
    var res, reach = {};
    try { res = ScanFa.scanLine(faScanText(l.src)); } catch (e) { return null; }
    /* ابروی, روی, جای: the ی after the vowel is the iẓāfat's own letter, or the noun's old full form (rūy). The reading leaves it
       out (abrū), so the word can take the iẓāfat and the meter says which it is */
    var slots = faIzafatSlots(ws.map(function (w) {
      var u = faScanSpelling(w.pieces.map(function (p) { return p.src; }).join(''));
      return /[āū]$/.test(w.out.roRead) ? u.replace(/([اآو])ئے$/, '$1') : u;
    }))
      .filter(function (i) { return !/[،,؛;:!?؟.۔]/.test(ws[i].trail || ''); });   // a pause ends the phrase: no iẓāfat before it
    var sets = [[]];
    slots.forEach(function (i) { sets = sets.concat(sets.filter(function (x) { return x.length < 3; }).map(function (x) { return x.concat(i); })); });
    sets.sort(function (a, b) { return a.length - b.length; });
    sets.forEach(function (at) {
      try { faRomanFits(ScanFa, res, roOf(ws, at), all).forEach(function (f) { var id = String(f.meter.id); if (f.c <= 2 && !reach[id]) reach[id] = at; }); } catch (e) { /* unreadable */ }
    });
    var script = {};   // the meters the script engine fits as written: a vote for the meter, not a reading
    (res.fits || []).forEach(function (f) { if (f.c <= 2) script[String(f.meter.id)] = 1; });
    TR_IZ_CACHE[key] = { reach: reach, script: script };
    return { l: l, ws: ws, reach: reach, script: script };
  });
  var vote = function (most) {
    var best = null;
    groups.forEach(function (g) {
      var n = 0, iz = 0;
      info.forEach(function (x) {
        if (!x) return;
        var at = g.map(function (id) { return x.reach[id]; }).filter(function (a) { return a && a.length <= most; }).sort(function (a, b) { return a.length - b.length; })[0];
        if (at) { n++; iz += at.length; } else if (!most && g.some(function (id) { return x.script[id]; })) n++;
      });
      if (n && (!best || n > best.n || (n === best.n && iz < best.iz))) best = { g: g, n: n, iz: iz };
    });
    return best && best.n >= 2 && best.n * 2 >= fa.length ? best : null;
  };
  var best = vote(0) || vote(3);
  if (!best) return;
  info.forEach(function (x) {
    if (!x) return;
    var at = best.g.map(function (id) { return x.reach[id]; }).filter(Boolean).sort(function (a, b) { return a.length - b.length; })[0];
    if (!at || !at.length) return;
    at.forEach(function (i) {
      var w = x.ws[i], read = roOf([w], [0]), ur = /ہ$/.test(w.out.ur) ? w.out.ur.replace(/ہ$/, 'ۂ') : /[اآو](ی|ئے)$/.test(w.out.ur) && /[āū]$/.test(w.out.roRead) ? w.out.ur : w.out.ur + 'ِ';
      w.out.roRead = read; w.out.roClass = trFaClassical(read); w.out.rom = trToModernRo(w.out.roClass); w.out.ro = trStyleRo(w.out.roClass);
      w.out.hi = (w.out.hi || '') + '-ए'; w.out.ur = ur; w.out.fa = trUrToFa(ur); w.izMeter = true;
    });
    var ws = x.l.words;
    x.l.out = { ro: trLineText(ws, 'ro'), roRead: trLineText(ws, 'roRead'), hi: trLineText(ws, 'hi'), ur: trLineText(ws, 'ur'), fa: trLineText(ws, 'fa') };
  });
}

/* one word's three scripts. Ascii-backed pieces go through the parser together (it knows iẓāfat across a hyphen);
   a word with a piece from the Persian list or a typed correction is joined piece by piece. */
function trWordOut(w) {
  if (w.plain) return { ro: w.plainText, hi: w.plainText, ur: w.plainText, fa: w.plainText };
  var ps = w.pieces, o;
  if (!ps.some(function (p) { return p.fixed; })) {
    o = asciiToScripts(ps.map(function (p) { return p.ascii; }).join('-'));
    /* Persian writes the iẓāfat after ā / ū with a bare ی (بوی گل), Urdu with ئے (بوئے گل) */
    o.fa = trUrToFa(ps.some(function (p) { return p.tier === 'conn' && /^(e|y[ei])$/i.test(p.src); }) ? o.ur.replace(/([اآو])ئے(?= |$)/g, '$1ی') : o.ur);
    return o;
  }
  var parts = ps.map(function (p) {
    if (p.fixed) return { ro: p.fixed.ro, hi: p.fixed.hi || asciiToScripts(romanToAscii(p.fixed.ro)).hi, ur: p.fixed.ur || asciiToScripts(romanToAscii(p.fixed.ro)).ur, fa: p.fixed.fa || (p.fixed.decomp && p.fixed.decomp.fa) || trUrToFa(p.fixed.ur), conn: false };
    var t = asciiToScripts(p.ascii);
    return { ro: t.ro || p.src, hi: t.hi || p.src, ur: t.ur || p.src, fa: trUrToFa(t.ur), conn: p.tier === 'conn', src: p.src.toLowerCase() };
  });
  var ur = '', fa = '';
  parts.forEach(function (p, i) {
    if (w.zwnj && i > 0) { ur += '\u200c'; fa += '\u200c'; }
    if (p.conn && /^(e|y[ei])$/.test(p.src) && ur) {
      if (/[ہه]$/.test(ur)) {
        ur = ur.replace(/[ہه]$/, 'ۂ ');
        fa = fa.replace(/[ہه]$/, 'هٔ ');
      } else if (/[آاو]$/.test(ur)) {
        ur += 'ئے ';
        fa += 'ی ';
      } else {
        ur += 'ِ ';
        fa += 'ِ ';
      }
    }
    else if (p.conn && p.src === 'o') {
      ur = ur.trim() + ' و ';
      fa = fa.trim() + ' و ';
    }
    else {
      if (i > 0 && !w.zwnj && !parts[i - 1].conn && ur && !/\s$/.test(ur)) {
        ur += ' ';
        fa += ' ';
      }
      ur += p.ur;
      fa += (p.fa || trUrToFa(p.ur));
    }
  });
  ur = ur.trim().replace(/\s+/g, ' ');
  fa = fa.trim().replace(/\s+/g, ' ');
  return { ro: parts.map(function (p) { return p.ro; }).join('-'), hi: parts.map(function (p) { return p.hi; }).join('-'), ur: ur, fa: fa };
}

var TR_UR_PUNCT = { ',': '،', ';': '؛', '?': '؟', '.': '۔' };
function trEdge(s, script) {
  return (script === 'ur' || script === 'fa') ? s.replace(/[,;?.]/g, function (c) { return TR_UR_PUNCT[c]; }) : s;
}
function trLineText(words, script) {
  return words.map(function (w) { return trEdge(w.lead, script) + w.out[script] + trEdge(w.trail, script); }).join(' ');
}

/* plain text of a whole model in one script (or the script pick(line) names per line), a blank line where the text had one */
function trText(model, script) {
  return model.lines.map(function (l) { return l.blank ? '' : (l.out[typeof script === 'function' ? script(l) : script] || ''); }).join('\n').replace(/\n+$/, '');
}

/* ---- view ---- */

var TR = { script: 'ro', style: 'classical', open: null, model: null, choices: {}, timer: null, msg: '', dictTarget: null, line: -1,
  view: 'one', inter: { ro: true, rom: false, ur: true, fa: false, hi: true }, input: 'auto' };
/* interlinear row options: [key, toggle button label, row tag] */
var TR_INTER_ROWS = [
  ['ro', 'Roman · diacritics', 'Diacritics'],
  ['rom', 'Roman · modern', 'Modern'],
  ['ur', 'اردو', 'اردو'],
  ['fa', 'فارسی', 'فارسی'],
  ['hi', 'हिन्दी', 'हिन्दी']
];
/* how the reader may be told to read the input (the badge's menu): trBuild's opts.input */
var TR_INPUTS = [['auto', 'Detect from the text'], ['ro', 'Roman'], ['ur', 'Urdu'], ['fa', 'Fārsī']];
var TR_INPUT_LABEL = { ro: 'Roman', ur: 'Urdu', fa: 'Fārsī' };

function trSave(key, val) { try { if (typeof store !== 'undefined' && store.set) store.set(key, val); } catch (e) {} }
function trLoad(key, def) { try { if (typeof store !== 'undefined' && store.get) { var v = store.get(key, def); return v == null ? def : v; } } catch (e) {} return def; }

var TR_TIER_NOTE = {
  known: 'Pritchett’s word list', poets: 'the Rekhta poets’ list', persian: 'the Persian list', loose: 'a loose match: check it', derived: 'built by an inflection rule: check it', form: 'a regular form of a dictionary word',
  guess: 'no list knows it: read from the letters, short vowels are a guess', typed: 'as you typed it', you: 'your correction'
};
/* classical near-pairs: [typed, typed, [Urdu, Roman], [Urdu, Roman]] (offered for either typed spelling) */
var TR_PAIRS = [['sada', 'sadaa', ['صدا', 'ṣadā'], ['سدا', 'sadā']], ['safar', 'sifr', ['سفر', 'safar'], ['صفر', 'ṣifr']], ['halal', 'hilal', ['حلال', 'ḥalāl'], ['ہلال', 'hilāl']],
  ['khar', 'khwar', ['خار', 'ḳhār'], ['خوار', 'ḳhvār']], ['qaza', 'ghaza', ['قضا', 'qaẓā'], ['غزا', 'ġhazā']],
  ['salam', 'salām', ['سلام', 'salām'], ['سالم', 'sālim']], ['nazar', 'nazr', ['نظر', 'naz̤ar'], ['نذر', 'nażr']],
  ['durud', 'durūd', ['درود', 'durūd'], ['درود', 'darūd']], ['buvad', 'buad', ['بود', 'buvad'], ['بود', 'būd']], ['bood', 'būd', ['بود', 'buvad'], ['بود', 'būd']],
  ['main', 'meen', ['میں', 'maiñ'], ['مین', 'mīn']], ['mein', 'meen', ['میں', 'meñ'], ['مین', 'mīn']], ['gaye', 'gāye', ['گئے', 'gaʾe'], ['گیے', 'gaye']], ['naye', 'nayi', ['نئے', 'naʾe'], ['نیے', 'naye']], ['aaye', 'āye', ['آئے', 'āʾe'], ['آیے', 'āye']]];
/* how sure a reading is, in plain words (the drawer's first line): the tier trBuild gave the word */
var TR_TIER_SURE = {
  known: 'Sure: this word is in Pritchett’s word list.',
  poets: 'Fairly sure: the Rekhta poets’ list has it spelled this way.',
  persian: 'Fairly sure: it comes from the Persian list.',
  form: 'Fairly sure: a regular form of a dictionary word, but check it is the word you meant.',
  loose: 'Not sure: only a loose match to a listed word. Check it.',
  derived: 'Not sure: built by an inflection rule and found in no list. Check it.',
  guess: 'A guess: no list has this word, so it is read from its letters and the short vowels are a guess.',
  typed: 'Exact: you wrote it with marks, so it is read just as typed.',
  you: 'Your correction, kept for every place this spelling appears.'
};
var TR_TAG_NOTE = { now: 'as read now', list: 'Pritchett’s list', loose: 'loose match', poets: 'Rekhta poets', persian: 'Persian list', letters: 'from the letters', reading: 'same spelling, another word', lexicon: 'dictionary', pair: 'classical pair', form: 'dictionary word’s form', phonetic: 'sounds like', tie: 'typed the same way, another word' };

function trScriptAttrs(script) {
  var base = script === 'rom' ? 'ro' : script;
  var a = viLangDir(base);
  return 'class="tr-res tr-res-' + (base === 'fa' ? 'ur' : base) + '" lang="' + a.lang + '" dir="' + a.dir + '"';
}

function trWordHtml(w, li, wi, script, useClassRo) {
  var edgeScript = script === 'rom' ? 'ro' : script;
  var body = (useClassRo && script === 'ro' && w.out.roClass != null) ? w.out.roClass : w.out[script];
  var txt = escapeHtml(trEdge(w.lead, edgeScript) + (body != null ? body : w.out.ro) + trEdge(w.trail, edgeScript));
  var checkCls = w.tier === 'you' ? ' tr-t-you' : (w.needsCheck ? ' tr-t-choice' : '');
  var cls = 'tr-w tr-t-' + w.tier + checkCls;
  if (!w.reviewable && !w.noted) return '<span class="' + cls + '" data-li="' + li + '" data-wi="' + wi + '">' + txt + '</span>';
  var on = TR.open && TR.open.li === li && TR.open.wi === wi;
  var note = TR_TIER_NOTE[w.tier] || '';
  return '<button type="button" class="' + cls + (on ? ' on' : '') + '" data-li="' + li + '" data-wi="' + wi + '" aria-expanded="' + (on ? 'true' : 'false') + '" title="' + escapeHtml(note) + '" onclick="trOpen(' + li + ',' + wi + ')">' + txt + '</button>';
}

/* what a candidate looks like inside its button */
function trCandHtml(c, script) {
  var ro = escapeHtml(trFaSep(c.ro));
  var ur = escapeHtml(c.ur ? (script === 'fa' ? trUrToFa(c.ur) : trUrSpelling(c.ur)) : '');
  var hi = escapeHtml(c.hi || '');

  if (script === 'ro') {
    if (ur && ur !== ro) {
      return '<span class="tr-cand-script" lang="ur" dir="rtl">' + ur + '</span><span class="tr-cand-ro-lbl">' + ro + '</span>';
    }
    return '<span class="tr-cand-ro-lbl">' + ro + '</span>';
  } else if (script === 'ur') {
    return '<span class="tr-cand-script" lang="ur" dir="rtl">' + (ur || ro) + '</span><span class="tr-cand-ro-lbl">' + ro + '</span>';
  } else if (script === 'fa') {
    var fa = c.ur ? escapeHtml(trUrToFa(c.ur)) : ro;
    return '<span class="tr-cand-script" lang="fa" dir="rtl">' + fa + '</span><span class="tr-cand-ro-lbl">' + ro + '</span>';
  } else if (script === 'hi') {
    return '<span class="tr-cand-deva" lang="hi" dir="ltr">' + (hi || ro) + '</span><span class="tr-cand-ro-lbl">' + ro + '</span>';
  }
  return ro;
}

/* one line per piece: the spelling as typed, its alternatives as small tags, a box to type your own */
function trEditHtml(w, script) {
  var rows = [];
  var cls = 'tr-cand-' + script;
  var lang = script === 'ro' ? 'und-Latn' : script;
  var cLang = (script === 'fa' || w.lang === 'fa') ? 'fa' : 'ur';

  var rev = [];
  w.pieces.forEach(function (p, pi) {
    if (!trReviewable(p)) return;
    var cands = trCands(p, p.def, cLang);
    var hasChoice = trRivals(p, cands) > 0 || p.tier === 'guess' || p.tier === 'loose' || p.tier === 'derived' || p.chosen;
    rev.push({ p: p, pi: pi, cands: cands, hasChoice: hasChoice });
  });
  var hasAnyChoice = rev.some(function (r) { return r.hasChoice; });
  var activeRows = (rev.length > 1 && hasAnyChoice) ? rev.filter(function (r) { return r.hasChoice; }) : rev;

  activeRows.forEach(function (r) {
    var p = r.p, pi = r.pi, cands = r.cands;
    var cur = p.fixed ? p.fixed.ro : null;
    var btns = cands.map(function (c, ci) {
      var isCur = p.fixed ? (c.ro === cur && (!c.ur || !p.fixed.ur || c.ur === p.fixed.ur)) : (!c.fixed && c.ascii === p.ascii);
      var tip = c.ro + (TR_TAG_NOTE[c.tag] ? ' · ' + TR_TAG_NOTE[c.tag] : '');
      return '<button type="button" class="btn sm tr-cand ' + cls + (isCur ? ' on' : '') + '" lang="' + lang + '" aria-pressed="' + isCur + '" title="' + escapeHtml(tip) + '" onclick="trPick(' + pi + ',' + ci + ')">' + trCandHtml(c, script) + '</button>';
    }).join('');
    rows.push('<form class="tr-edit-row" onsubmit="return trCustom(' + pi + ', this)">' +
      '<span class="tr-edit-src" lang="und-Latn" dir="ltr" title="' + escapeHtml(TR_TIER_NOTE[p.tier] || '') + '">' + escapeHtml(p.src) + '</span>' + btns +
      '<input class="tr-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" lang="und-Latn" dir="ltr" aria-label="Type the spelling of ' + escapeHtml(p.src) + '" placeholder="type…">' +
      '<button type="submit" class="btn sm">Use</button></form>');
  });
  var activePiece = null;
  if (TR.dictTarget != null && w.pieces && w.pieces[Number(TR.dictTarget)]) {
    activePiece = w.pieces[Number(TR.dictTarget)];
  } else if (w.pieces) {
    for (var i = 0; i < w.pieces.length; i++) {
      if (w.pieces[i].chosen) { activePiece = w.pieces[i]; break; }
    }
    if (!activePiece && w.pieces.length > 0) {
      activePiece = w.pieces[0];
    }
  }
  var dictHtml = trDictSectionHtml(w, activePiece, script);
  var sure = '<p class="tr-sure tr-sure-' + escapeHtml(w.tier) + '">' + escapeHtml(TR_TIER_SURE[w.tier] || '') + '</p>';
  var notes = w.pieces.map(function (p) { return p.note ? trNoteHtml(p.note, script) : ''; }).join('');
  return '<div class="tr-edit" role="group" aria-label="' + (rows.length ? 'Spellings for ' : 'About ') + escapeHtml(w.src) + '"' + (rows.length ? ' title="A choice applies to every place this spelling appears."' : '') + '>' + notes + sure + rows.join('') + dictHtml +
    '<button type="button" class="btn ghost sm tr-close" aria-label="Close" onclick="trClose()">×</button></div>';
}

/* how many alternatives make a word worth a second look. For a word no list vouches for, any. For a word Pritchett's or the poets'
   lists know, only another Urdu word (the same Urdu in another Roman is offered on a tap, not underlined): one from the lists and
   rules; a regular form of a dictionary word as close to what was typed as the list's reading (the list may have the wrong
   word); and a dictionary word that sounds the same only if an Urdu dictionary has it (Platts or Fallon: a word only Steingass
   lists, such as haiʿ for hai, is no rival). Tuned on tests/benchmark_transcribe.js (caught: no silent errors; calm: no
   needless underlines). */
function trRivals(p, cands) {
  var alts = cands.filter(function (c) { return !c.isDefault; });
  /* Urdu script read from the poets' list: another reading of the spelling in Platts makes it a guess at which word */
  if (p.script && p.tier === 'poets') return alts.filter(function (c) { return c.tag === 'reading' && casualKey(c.ro, 0) !== casualKey(cands[0].ro || '', 0); }).length;
  if (!/^(known|poets)$/.test(p.tier) || !cands.length || typeof typedDistance !== 'function') return alts.length;
  var own = typedDistance(p.src, cands[0].ro || ''), u0 = dictFoldUr(cands[0].ur || '');
  var single = function (ur) { return dictFoldUr(ur || '').replace(/(.)\1/g, '$1'); }, typedTwice = /([b-df-hj-np-tv-z])\1/i.test(p.src);
  return alts.filter(function (c) {
    if (c.tag === 'reading' || c.tag === 'phonetic' || dictFoldUr(c.ur || '') === u0) return false;
    /* a form that only doubles a letter of the list's word (pahchānnā for pahchānā) is a rival when a letter was typed twice */
    if (c.tag === 'form') return typedDistance(p.src, c.ro || '') <= own && (typedTwice || single(c.ur) !== single(cands[0].ur));
    if (c.tag === 'lexicon') return typedDistance(p.src, c.ro || '') <= own && DICT_STORE.isUrduWord(c.ur);
    return true;
  }).length;
}

/* the reading shown is a regular form of a dictionary verb (hārī of hārnā, or participle rahī of rahnā): the drawer leads with the verb */
function trIsVerbForm(p) {
  if (!p || !p.src || !p.ascii || typeof DICT_STORE === 'undefined' || DICT_STORE.status !== 'ready') return false;
  return DICT_STORE.formsFor(p.src).some(function (f) {
    if (f.ascii !== p.ascii) return false;
    return /naa$/.test(f.base || '') || (f.e && f.e.def && /\bperf\.\s*part\.\s*of\s+[^\s)]+nā/i.test(f.e.def));
  });
}

/* the entries for the first of several spellings of one word that the dictionary knows */
function trLookupFirst(spellings) {
  for (var i = 0; i < spellings.length; i++) {
    if (!spellings[i]) continue;
    var h = DICT_STORE.lookup(spellings[i]);
    if (h.length) return h;
  }
  return [];
}

function trFoldRo(s) { return !s ? '' : s.normalize('NFC').replace(/ć/g, 'ch').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, ''); }

function trDictSectionHtml(w, activeP, script) {
  if (typeof DICT_STORE === 'undefined') return '';
  var src = w.src || '';
  var p = activeP || (w.pieces && w.pieces[0]) || null;
  var isSuffix = p && /^(i|ee|ii|am|at|ash|im|id|and|e|ye)$/i.test(p.src);
  if (isSuffix && w.pieces && w.pieces.length > 1) {
    p = w.pieces[0];
  }
  var decomp = (p && p.fixed && p.fixed.decomp) || null;
  if (!decomp && p && p.src) {
    var dCheck = tryFaDecompose(p.src.toLowerCase());
    if (dCheck && (p.tier === 'guess' || p.tier === 'persian' || w.lang === 'fa')) decomp = dCheck;
  }
  if (!decomp && src) {
    var dCheckW = tryFaDecompose(src.toLowerCase());
    if (dCheckW) decomp = dCheckW;
  }
  var morphBanner = '';
  var note = (p && p.note) || null;
  if (decomp && decomp.morph && !note) {   // a classical form's note says what it is made of
    var morphDesc = decomp.morph;
    if (decomp.pfx && decomp.stem) {
      morphDesc = decomp.pfx + ' (prefix) + ' + decomp.stem + (decomp.stemUr ? ' (' + decomp.stemUr + ')' : '') + (decomp.sfx ? ' + -' + decomp.sfx + ' (suffix)' : '');
    } else if (decomp.stem && decomp.sfx) {
      morphDesc = decomp.stem + (decomp.stemUr ? ' (' + decomp.stemUr + ')' : '') + ' + -' + decomp.sfx + ' (suffix)';
    }
    morphBanner = '<div class="tr-dict-morph dim small">' +
      '<strong>Morphology:</strong> ' + escapeHtml(morphDesc) + '</div>';
  }
  if (DICT_STORE.status !== 'ready') {
    if (DICT_STORE.status === 'unloaded') {
      return morphBanner + '<div class="tr-dict-teaser"><button type="button" class="btn link sm" onclick="triggerLoadDictionary()"><span class="icon">📖</span> View Platts / Fallon / Steingass definition</button></div>';
    } else if (DICT_STORE.status === 'loading') {
      return morphBanner + '<div class="tr-dict-teaser dim small">Loading dictionary…</div>';
    }
    return morphBanner;
  }

  var verbForm = trIsVerbForm(p);   // the lookup leads with the verb and its family; their order stands (no re-sort below)
  // Build candidate tabs. DICT_STORE.lookup already folds spellings and finds a form's dictionary word: what is left to try is
  // which spelling of the word to ask with (typed, Urdu, Roman, a compound whole or unspaced)
  var tabs = [];
  /* a classical form is looked up as the word it stands for (ز as از, مکن as کردن): note.look, which has the form itself too where it is also another word (زین, "saddle") */
  var single = !(w.pieces && w.pieces.length > 1), look = single && note && note.look;
  var lookHits = function (x) {
    var all = DICT_STORE.lookup(x[0]), same = all.filter(function (h) { return dictFoldUr(h.ur) === dictFoldUr(x[0]); });
    return same.length ? same : all;
  };
  (look || []).forEach(function (x, i) {
    var lh = lookHits(x);
    if (lh.length) tabs.push({ id: 'n' + i, label: x[0] + ' (' + x[1] + ')', hits: lh, look: x });
  });
  var wholeHits = src && src.includes('-') ? trLookupFirst([src, src.replace(/-/g, '')]) : [];
  if (!wholeHits.length && w.out && w.out.ur) {
    wholeHits = DICT_STORE.lookup(w.out.ur, 0, { verbFirst: verbForm });
    if (w.out.ro && w.out.ro !== w.out.ur) {
      DICT_STORE.lookup(w.out.ro).forEach(function (rh) {
        if (!wholeHits.some(function (wh) { return wh.ur === rh.ur && wh.ro === rh.ro && wh.def === rh.def; })) wholeHits.push(rh);
      });
    }
  }
  if (!wholeHits.length && decomp && decomp.stem) {
    wholeHits = trLookupFirst([decomp.pfxUr && decomp.stemUr && decomp.pfxUr + ' ' + decomp.stemUr, decomp.pfxUr && decomp.stemUr && decomp.pfxUr + decomp.stemUr,
      decomp.pfx && decomp.pfx + '-' + decomp.stem, decomp.pfx && decomp.pfx + decomp.stem]);
  }
  if (!wholeHits.length && src && !src.includes('-')) wholeHits = DICT_STORE.lookup(src);

  if (wholeHits.length && !tabs.length) {
    var wholeLabel = (w.pieces && w.pieces.length > 1 && w.out && w.out.ur)
      ? (w.out.ur + (w.out.ro ? ' (' + w.out.ro + ')' : ''))
      : (wholeHits[0].ur + ' (' + wholeHits[0].ro + ')');
    tabs.push({ id: 'whole', label: wholeLabel, hits: wholeHits });
  }

  if (w.pieces && w.pieces.length > 1) {
    w.pieces.forEach(function (pc, pi) {
      var isConn = (pc.tier === 'conn') || /^(e|ye|o)$/i.test(pc.src);
      if (isConn) return;
      var ur = (pc.fixed && pc.fixed.ur) || (pc.ascii && asciiToScripts(pc.ascii).ur) || pc.src;
      var ro = (pc.fixed && pc.fixed.ro) || (pc.ascii && asciiToScripts(pc.ascii).ro) || pc.src;
      var pl = pc.note && pc.note.look && pc.note.look[0];
      var hList = pl ? lookHits(pl) : trLookupFirst([ur, ro, pc.src]);
      tabs.push({ id: String(pi), pi: pi, p: pc, label: ur + ' (' + ro + ')', hits: hList, look: pl || null });
    });
  } else if (decomp && decomp.stem && !tabs.length) {
    var sUr = decomp.stemUr || '';
    var sRo = decomp.stem || '';
    var sHits = trLookupFirst([sUr, sRo]);
    tabs.push({ id: 'stem', label: (sUr || sRo) + (sRo ? ' (' + sRo + ')' : ''), hits: sHits });
  }

  var activeTab = null;
  var curTarget = (typeof TR !== 'undefined') ? TR.dictTarget : null;
  if (curTarget != null) {
    activeTab = tabs.find(function (t) { return t.id === String(curTarget); });
  }
  if (!activeTab && tabs.length > 0) {
    if (tabs[0].id === 'whole' && tabs.length > 1 && w.pieces && w.pieces.length > 1 && !src.includes('ba-') && !src.includes('na-')) {
      activeTab = tabs[1];
    } else {
      activeTab = tabs[0];
    }
  }

  var hits = (activeTab && activeTab.hits && activeTab.hits.length) ? activeTab.hits : [];
  if (!hits.length) {
    var targetP = (activeTab && activeTab.p) || p;
    var isSuff = targetP && /^(i|ee|ii|am|at|ash|im|id|and|e|ye)$/i.test(targetP.src);
    var urTarget = (!isSuff && ((targetP && targetP.fixed && targetP.fixed.ur) || (targetP && (targetP.ascii || (targetP.def && targetP.def.ascii)) && asciiToScripts(targetP.ascii || targetP.def.ascii).ur))) || '';
    hits = trLookupFirst([urTarget, !isSuff && targetP && targetP.fixed && targetP.fixed.ro, !isSuff && targetP && targetP.src, src]);
  }

  var tabsHtml = '';
  if (tabs.length > 1) {
    tabsHtml = '<div class="tr-dict-tabs row">' +
      tabs.map(function (t) {
        var isCur = t === activeTab;
        return '<button type="button" class="btn sm tr-dict-tab' + (isCur ? ' on' : '') + '" aria-pressed="' + isCur + '" onclick="trSetDictTarget(\'' + escapeHtml(t.id) + '\')">' + escapeHtml(t.label) + '</button>';
      }).join('') + '</div>';
  }

  if (!hits.length) return (morphBanner || tabsHtml) ? '<div class="tr-dict-box">' + morphBanner + tabsHtml + '<div class="dim small">No dictionary entry found.</div></div>' : '';

  var distinctReadings = [];
  var seenReadings = {};
  hits.forEach(function (x) {
    var normUr = (typeof dictFoldUr === 'function') ? dictFoldUr(x.ur) : (x.ur || '');
    var key = normUr + '|' + trFoldRo(x.ro) + '|' + (x.origin || '') + '|' + (x.dict || '');
    if (!seenReadings[key]) {
      var item = { primary: x, all: [x], ro: x.ro, origin: x.origin, dict: x.dict, ur: x.ur, page: x.page, def: x.def, phrases: x.phrases ? x.phrases.slice() : [] };
      seenReadings[key] = item;
      distinctReadings.push(item);
    } else {
      seenReadings[key].all.push(x);
      if (x.phrases && x.phrases.length) {
        seenReadings[key].phrases = seenReadings[key].phrases.concat(x.phrases);
      }
    }
  });

  var activeRo = (p && p.fixed && p.fixed.ro) || (p && p.ro) || (w.out && w.out.ro) || src;
  var activeUr = (p && p.fixed && p.fixed.ur) || (p && p.ascii && typeof asciiToScripts === 'function' && asciiToScripts(p.ascii).ur) || (w.out && w.out.ur) || '';
  if (activeTab && activeTab.look) { activeUr = activeTab.look[0]; activeRo = activeTab.look[1]; }
  var cleanSrc = trFoldRo(activeRo);
  var isFaMode = (typeof TR !== 'undefined' && TR.script === 'fa') || (w && w.lang === 'fa');

  function roMatchScore(cand) {
    if (!cleanSrc) return 0;
    var cr = trFoldRo(cand.ro);
    var nasalBonus = (/[ñṅ]/.test(cand.ro || '') === /[ñṅ]/.test(activeRo || '')) ? 5 : 0;
    var urCons = function (s) { return (typeof dictFoldUr === 'function' ? dictFoldUr(s) : (s || '')).replace(/[^ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنوہیئے]/g, '').slice(0, 2); };
    var urBonus = (activeUr && cand.ur && urCons(activeUr) === urCons(cand.ur)) ? 10 : 0;
    if (cr === cleanSrc) return 100 + nasalBonus + urBonus;
    // Adjective lemma: inflected ending in -i / -e matches masculine base ending in -a (e.g. baṛī/baṛe -> baṛā)
    if (/[ie]$/.test(cleanSrc) && /a$/.test(cr) && cr.replace(/a$/, '') === cleanSrc.replace(/[ie]$/, '')) return 95 + nasalBonus + urBonus;
    if (cr.replace(/na$/, '') === cleanSrc) return 90 + nasalBonus + urBonus;
    if (/na$/.test(cr) && cleanSrc.startsWith(cr.replace(/na$/, ''))) return 88 + nasalBonus + urBonus;
    if (cr.replace(/a$/, '') === cleanSrc) return 80 + nasalBonus + urBonus;
    return cr.startsWith(cleanSrc) ? (70 + nasalBonus + urBonus) : urBonus;
  }

  if (!verbForm) distinctReadings.sort(function(a, b) {
    var aScore = roMatchScore(a);
    var bScore = roMatchScore(b);
    if (aScore !== bScore) return bScore - aScore;
    if (isFaMode) {
      var aP = (a.origin === 'P' || a.dict === 'Steingass') ? 1 : 0;
      var bP = (b.origin === 'P' || b.dict === 'Steingass') ? 1 : 0;
      if (aP !== bP) return bP - aP;
    }
    return 0;
  });

  var defaultMatch = verbForm ? distinctReadings[0] : null;
  if (!defaultMatch && cleanSrc) {
    defaultMatch = (isFaMode ? distinctReadings.find(function(x) {
      return (roMatchScore(x) > 0) && (x.origin === 'P' || x.dict === 'Steingass');
    }) : null) || distinctReadings.find(function(x) {
      return roMatchScore(x) > 0;
    });
  }
  if (!defaultMatch && decomp && decomp.stem) {
    var dStemClean = trFoldRo(decomp.stem);
    defaultMatch = distinctReadings.find(function(x) {
      return trFoldRo(x.ro) === dStemClean && (x.origin === 'P' || !x.origin);
    }) || distinctReadings.find(function(x) {
      return trFoldRo(x.ro) === dStemClean;
    });
  }
  var selIdx = (typeof TR !== 'undefined' && TR.dictHitIdx != null) ? TR.dictHitIdx : (defaultMatch ? distinctReadings.indexOf(defaultMatch) : 0);
  if (selIdx < 0 || selIdx >= distinctReadings.length) selIdx = 0;
  var h = distinctReadings[selIdx] || (hits[0] ? { primary: hits[0], all: [hits[0]], ro: hits[0].ro, origin: hits[0].origin, dict: hits[0].dict, ur: hits[0].ur, page: hits[0].page, def: hits[0].def } : null);

  var dictSource = h.dict || (h.page ? 'Platts' : 'Steingass');
  var dictTitle = dictSource === 'Steingass' ? 'Steingass (Persian)' : dictSource === 'Fallon' ? 'Fallon (Hindustani)' : 'Platts (Urdu/Hindi)';
  var org = (typeof DICT_ORIGIN_NAMES !== 'undefined' && DICT_ORIGIN_NAMES[h.origin]) || h.origin || '';
  var badgeCls = h.origin ? 'origin-' + h.origin : 'origin-default';
  var phrasesHtml = (h.phrases && h.phrases.length) ? '<div class="tr-dict-phrases">' +
    h.phrases.slice(0, 3).map(function(ph){ return '<div><em>' + escapeHtml(ph.ro) + '</em>: ' + escapeHtml(ph.def) + '</div>'; }).join('') + '</div>' : '';

  var readingsHtml = '';
  if (distinctReadings.length > 1) {
    readingsHtml = '<div class="tr-dict-readings row">' +
      '<span class="tr-readings-lbl">Readings:</span>' +
      distinctReadings.slice(0, 6).map(function (dh, di) {
        var isCur = (di === selIdx);
        var dSrc = dh.dict || (dh.page ? 'Platts' : 'Steingass');
        var orgCode = dh.origin || (dSrc === 'Steingass' ? 'P' : '');
        var badgeCls = orgCode ? 'origin-' + orgCode : 'origin-default';
        var wordRo = dh.ro || dh.ur || '';
        var roTag = wordRo ? '<span class="tr-pill-ro">' + escapeHtml(wordRo) + '</span>' : '';
        var orgTag = orgCode ? '<span class="tr-pill-org ' + badgeCls + '">' + escapeHtml(orgCode) + '</span>' : '';
        return '<button type="button" class="tr-reading-pill' + (isCur ? ' on' : '') + '" ' +
          'onclick="trSetDictHit(' + di + ')">' + roTag + orgTag + '</button>';
      }).join('') + '</div>';
  }

  if (typeof TR !== 'undefined') {
    TR._curDictReadings = distinctReadings;
    TR._curDictPiece = p;
  }

  var curUr = (p && p.fixed && p.fixed.ur) || (p && p.ascii && typeof asciiToScripts === 'function' && asciiToScripts(p.ascii).ur) || '';
  var curRo = (p && p.fixed && p.fixed.ro) || (p && p.ascii && typeof asciiToScripts === 'function' && asciiToScripts(p.ascii).ro) || '';
  var normHUr = (typeof dictFoldUr === 'function' && h && h.ur) ? dictFoldUr(h.ur) : ((h && h.ur) || '');
  var normCurUr = (typeof dictFoldUr === 'function' && curUr) ? dictFoldUr(curUr) : curUr;
  var isCurReading = h && (normHUr === normCurUr) && (h.ro === curRo);
  /* nothing to apply from the word a form stands for (it would replace ز with از), or to a word pasted in script */
  var useBtn = (activeTab && activeTab.look) || (p && !trReviewable(p)) ? '' : isCurReading
    ? '<button type="button" class="btn sm tr-dict-use on" disabled title="Currently applied">✓ Applied</button>'
    : '<button type="button" class="btn sm tr-dict-use" onclick="trUseDictReading(' + selIdx + ')" title="Apply ' + escapeHtml((h && (h.ur || h.ro)) || '') + ' to ' + escapeHtml(p ? p.src : '') + '">Use this reading</button>';

  var defText = '';
  if (h && h.all && h.all.length > 1) {
    defText = h.all.map(function (entry, idx) {
      return '<div class="tr-dict-sense"><strong>(' + (idx + 1) + ')</strong> ' + escapeHtml(entry.def || '') + '</div>';
    }).join('');
  } else if (h) {
    defText = escapeHtml(h.def || (h.primary && h.primary.def) || '');
  }

  var headUr = (h && h.ur) ? '<span class="tr-dict-ur" dir="rtl">' + escapeHtml(h.ur) + '</span>' : '';
  var headRo = (h && h.ro) ? '<span class="tr-dict-ro">' + escapeHtml(h.ro) + '</span>' : '';

  return '<div class="tr-dict-box">' + morphBanner + tabsHtml + readingsHtml +
    '<div class="tr-dict-head">' + headUr + headRo +
    '<span class="tr-dict-title">' + escapeHtml(dictTitle) + '</span>' +
    (org ? '<span class="dict-lex-badge ' + badgeCls + '">' + escapeHtml(org) + '</span>' : '') +
    (h.page ? '<span class="dict-lex-page">p. ' + h.page + '</span>' : '') +
    useBtn + '</div>' +
    '<div class="tr-dict-body">' + defText + '</div>' +
    phrasesHtml + '</div>';
}

function trStatsHtml(s) {
  if (!s.words) return '';
  var bits = [s.words + (s.words === 1 ? ' word' : ' words')];
  bits.push(s.check ? s.check + ' to check' : 'all verified');
  if (s.you) bits.push(s.you + ' corrected');
  return bits.join(' · ');
}

function trCorrectionsHtml() {
  var keys = Object.keys(TR.choices);
  if (!keys.length) return '';
  var items = keys.map(function (k, i) {   // the handler gets a position, never user text
    var c = TR.choices[k], ro = c.t === 'f' ? c.ro : (asciiToScripts(c.a).ro || c.a);
    return '<li><span lang="und-Latn" dir="ltr">' + escapeHtml(k) + ' → ' + escapeHtml(ro) + '</span> <button type="button" class="btn link sm" onclick="trUndo(' + i + ')">Undo</button></li>';
  }).join('');
  return '<div class="tr-fixes"><div class="eyebrow">Your corrections</div><ul>' + items + '</ul>' +
    '<button type="button" class="btn ghost sm" onclick="trUndoAll()">Clear all</button></div>';
}

/* one output line in the chosen layout: one script, or every shown script stacked (interlinear) */
function trLineHtml(l, li) {
  if (l.blank) return '<div class="tr-gap" aria-hidden="true"></div>';
  var one = function (script, useClassRo) {
    var vtxt = (useClassRo && script === 'ro' && l.out.roClass != null) ? l.out.roClass : l.out[script];
    return '<div ' + trScriptAttrs(script) + '>' + (l.verified ? escapeHtml(vtxt != null ? vtxt : l.out.ro) : l.words.map(function (w, wi) { return trWordHtml(w, li, wi, script, useClassRo); }).join(' ')) + '</div>';
  };
  if (TR.view !== 'inter') return '<div class="tr-line' + (li === TR.line ? ' on' : '') + '" data-line="' + li + '" data-n="' + (li + 1) + '">' + one(TR.script, false) + '</div>';
  return '<div class="tr-line tr-line-inter">' + TR_INTER_ROWS.filter(function (s) { return TR.inter[s[0]]; }).map(function (s) {
    var base = s[0] === 'rom' ? 'ro' : s[0];
    var a = viLangDir(base);
    return '<div class="tr-il-row"><span class="tr-il-tag" lang="' + (base === 'ro' ? 'en' : a.lang) + '">' + s[2] + '</span>' + one(s[0], true) + '</div>';
  }).join('') + '</div>';
}
/* The hand-off to Scan: each line in the form that keeps its vowels. A line typed in Roman or Devanagari goes as the Roman read
   here (with the user's choices), not the Urdu written from it, which Scan would read again without short vowels (kahāñ → کہاں →
   kiān); a line typed in Urdu script goes as it is. A Fārsī text goes in Fārsī script. */
function trScanHref(model, fa) {
  return '#/scan?t=' + encodeURIComponent(trText(model, fa ? 'fa' : function (l) { return AR_SCRIPT.test(l.src) ? 'ur' : 'ro'; }));
}
/* Punjabi / Saraiki letters in a text: the Letters groups worth a link */
function trPaGroups(text) {
  var g = [];
  if (/[ݨݪࣇ]/.test(text)) g.push('punjabi');
  if (/[ٻڄݙڳڻڏ]/.test(text)) g.push('saraiki');
  return g;
}
/* Scan gets the Fārsī script when the text is read as Persian: shown or forced as Fārsī, else as its first word was read */
function trReadsFa(m) {
  if (TR.script === 'fa' || TR.input === 'fa') return true;
  var first = m.lines.find(function (l) { return l.words && l.words.length; });
  return !!first && first.words[0].lang === 'fa';
}

function trRender() {
  var host = $('trOut');
  if (!host || host.innerHTML === undefined) return;
  var ta = $('trIn'), text = ta ? ta.value : '';
  TR.model = trBuild(text, { choices: TR.choices, input: TR.input === 'auto' ? undefined : TR.input });
  var m = TR.model, script = TR.script, has = m.lines.some(function (l) { return !l.blank; });
  host.innerHTML = m.lines.map(trLineHtml).join('');
  if (typeof viGrow === 'function') viGrow(ta);
  trGutter();
  trMarkLine(!!ta && typeof document !== 'undefined' && document.activeElement === ta);

  var insp = $('trInspector');
  if (insp) {
    var openWord = (TR.open && m.lines[TR.open.li] && m.lines[TR.open.li].words[TR.open.wi]) || null;
    if (openWord) {
      var inspScript = TR.view === 'inter' ? (['ro', 'ur', 'fa', 'hi'].find(function (k) { return TR.inter[k]; }) || script) : script;
      insp.innerHTML = trEditHtml(openWord, inspScript);
      insp.classList.remove('hidden');
    } else {
      insp.innerHTML = '';
      insp.classList.add('hidden');
    }
    var secS = $('transcribe-section');   // phones: room to scroll the text above the sheet
    if (secS && secS.classList) secS.classList.toggle('tr-sheet-open', !!openWord);
  }

  var st = $('trStats'); if (st) st.textContent = trStatsHtml(m.stats);
  var fx = $('trFixes'); if (fx) fx.innerHTML = trCorrectionsHtml();
  var ac = $('trActions'); if (ac) ac.classList.toggle('hidden', !has);
  var lg = $('trLegend'); if (lg) lg.classList.toggle('hidden', !has);
  var ts = $('trToScan'); if (ts && has) ts.href = trScanHref(m, trReadsFa(m));
  var pl = $('trLetters');
  if (pl) {
    var pg = has ? trPaGroups(trText(m, 'ur')) : [];
    pl.classList.toggle('hidden', !pg.length);
    pl.innerHTML = pg.map(function (g) { return 'The text has ' + (g === 'punjabi' ? 'Punjabi' : 'Saraiki') + ' letters: <a href="#/letters?g=' + g + '">how they are read</a>.'; }).join(' ');
  }
  var fm = $('trForms');
  if (fm) { fm.innerHTML = has ? trFormsHtml(m, script) : ''; fm.classList.toggle('hidden', !fm.innerHTML); }
  var inter = TR.view === 'inter';
  /* Interlinear reads full width: the input folds into a one-line bar (Edit text opens it) */
  var sec = $('transcribe-section'), folded = inter && has && !TR.editIn;
  if (sec && sec.classList) { sec.classList.toggle('tr-inter', inter); sec.classList.toggle('tr-in-folded', folded); }
  var barT = $('trInBarText');
  if (barT) { var ls = text.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); barT.textContent = ls.length ? ls[0] + (ls.length > 1 ? '  · ' + ls.length + ' lines' : '') : ''; }
  var bar = $('trInBar'); if (bar && bar.classList) bar.classList.toggle('hidden', !folded);
  var done = $('trInDone'); if (done && done.classList) done.classList.toggle('hidden', !(inter && has && TR.editIn));
  var romanOn = !!(TR.inter.ro || TR.inter.rom);
  var sb = $('trScriptBtns');
  if (sb) {
    sb.innerHTML = TR_SCRIPTS.map(function (s) {
      var on = inter ? (s[0] === 'ro' ? romanOn : !!TR.inter[s[0]]) : TR.script === s[0];
      var cls = 'tr-script-btn tr-script-btn-' + s[0] + (on ? ' on' : '');
      var tip = inter ? ' title="Click to show or hide in Interlinear"' : '';
      return '<button type="button" class="' + cls + '" data-script="' + s[0] + '" aria-pressed="' + on + '"' + tip + ' onclick="' + (inter ? 'trToggleInter' : 'trSetScript') + '(\'' + s[0] + '\')">' + s[1] + '</button>';
    }).join('');
  }
  /* [label, on, handler]: switches, and the ⋯ menu on phones */
  var showStyle = inter ? romanOn : TR.script === 'ro';
  var styleOpts = TR_STYLES.map(function (st) {
    var ik = st[0] === 'modern' ? 'rom' : 'ro';
    return [st[1], inter ? !!TR.inter[ik] : TR.style === st[0], inter ? ('trToggleInterStyle(\'' + ik + '\')') : ('trSetStyle(\'' + st[0] + '\')')];
  });
  var viewOpts = [['one', 'One script'], ['inter', 'Interlinear']].map(function (v) { return [v[1], TR.view === v[0], 'trSetView(\'' + v[0] + '\')']; });
  var stb = $('trStyleBtns');
  if (stb) {
    stb.classList.toggle('hidden', !showStyle);
    var tip = inter ? ' title="Click to show or hide in Interlinear"' : '';
    stb.innerHTML = styleOpts.map(function (o) {
      return '<button type="button" class="tr-script-btn' + (o[1] ? ' on' : '') + '" aria-pressed="' + o[1] + '"' + tip + ' onclick="' + o[2] + '">' + o[0] + '</button>';
    }).join('');
  }
  var vb = $('trViewBtns');
  if (vb) vb.innerHTML = viewOpts.map(function (o) {
    return '<button type="button" class="tr-script-btn' + (o[1] ? ' on' : '') + '" aria-pressed="' + o[1] + '" onclick="' + o[2] + '">' + o[0] + '</button>';
  }).join('');
  var mo = $('trMore');
  if (mo) {
    var mItems = function (head, opts) {
      return '<span class="vi-menu-head">' + head + '</span>' + opts.map(function (o) {
        return '<button type="button" role="menuitemcheckbox" aria-checked="' + o[1] + '" class="vi-menu-item' + (o[1] ? ' on' : '') + '" onclick="viMenuClose();' + o[2] + '">' + o[0] + '</button>';
      }).join('');
    };
    mo.innerHTML = '<span class="vi-badge tr-more-badge"><button type="button" class="btn ghost sm vi-badge-btn tr-more-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Roman style and layout" onclick="viMenuToggle(this)">⋯</button>' +
      '<span class="vi-menu" role="menu" aria-label="Roman style and layout">' + (showStyle ? mItems('Roman', styleOpts) : '') + mItems('Layout', viewOpts) + '</span></span>';
  }
  var bd = $('trBadge'), det = viDetect(text);
  if (bd) bd.innerHTML = det ? viBadgeHTML({ id: 'trBadgeMenu', valId: 'trBadgeVal', current: TR.input, onPick: 'trSetInput', options: TR_INPUTS,
    text: TR.input === 'auto' ? det.label : TR_INPUT_LABEL[TR.input] + ' (set by you)' }) : '';
  var ms = $('trMsg'); if (ms) ms.textContent = TR.msg || '';
}

/* hovering or focusing a word marks the same word in every script line shown */
function trLinkSet(ev, on) {
  var t = ev && ev.target && ev.target.closest ? ev.target.closest('.tr-w[data-li]') : null, host = $('trOut');
  if (!host || !host.querySelectorAll) return;
  host.querySelectorAll('.tr-w.link').forEach(function (e) { e.classList.remove('link'); });
  if (on && t) host.querySelectorAll('.tr-w[data-li="' + t.getAttribute('data-li') + '"][data-wi="' + t.getAttribute('data-wi') + '"]').forEach(function (e) { e.classList.add('link'); });
}
function trSetInput(k) { TR.input = TR_INPUTS.some(function (x) { return x[0] === k; }) ? k : 'auto'; trSave('trInput', TR.input); TR.open = null; trRender(); }
function trSetView(v) { TR.view = v === 'inter' ? 'inter' : 'one'; TR.editIn = false; trSave('trView', TR.view); trRender(); }
function trEditInput() {
  TR.editIn = !TR.editIn; trRender();
  var ta = $('trIn'); if (TR.editIn && ta && typeof ta.focus === 'function') ta.focus();
  else { var b = $('trInBarBtn'); if (b && typeof b.focus === 'function') b.focus(); }
}
function trToggleInter(k) {
  var roOn = !!(TR.inter.ro || TR.inter.rom);
  var count = (roOn ? 1 : 0) + (TR.inter.ur ? 1 : 0) + (TR.inter.fa ? 1 : 0) + (TR.inter.hi ? 1 : 0);
  if (k === 'ro') {
    if (roOn && count === 1) return;
    if (roOn) { TR.inter.ro = false; TR.inter.rom = false; }
    else { TR.inter[TR.style === 'modern' ? 'rom' : 'ro'] = true; }
  } else {
    if (TR.inter[k] && count === 1) return;
    TR.inter[k] = !TR.inter[k];
  }
  trSave('trInter', TR.inter); trRender();
}
function trToggleInterStyle(ik) {
  var other = ik === 'rom' ? 'ro' : 'rom';
  if (TR.inter[ik] && !TR.inter[other]) return;
  TR.inter[ik] = !TR.inter[ik];
  trSave('trInter', TR.inter); trRender();
}

function trOnInput() {
  TR.open = null; TR.msg = '';
  var ta = $('trIn');
  if (ta) { trSave('trText', ta.value); TR.line = trCaretLine(ta); trGutter(); }
  if (TR.timer) clearTimeout(TR.timer);
  TR.timer = setTimeout(trRender, 120);
}
/* ---- Where you are (side by side, One script): the input's line numbers, and the caret's line tinted in both panes; a click
   on an output line puts the caret on its line. The numbers sit in #trGutter, a copy of the text (transparent) laid over the
   box that wraps as the box does, so a wrapped line keeps one number. Output line i is input line i (trBuild keeps blanks). */
function trGutterOn() { return TR.view !== 'inter' && !trIsPhone(); }
function trCaretLine(ta) { return typeof ta.selectionStart === 'number' ? ta.value.slice(0, ta.selectionStart).split('\n').length - 1 : -1; }
function trGutter() {
  var g = $('trGutter'), ta = $('trIn');
  if (!g || !ta || !g.style || typeof g.style.setProperty !== 'function') return;
  if (!trGutterOn() || !ta.value) { g.innerHTML = ''; return; }
  g.style.setProperty('--tr-cw', ta.clientWidth + 'px');
  g.style.setProperty('--tr-st', ta.scrollTop + 'px');
  g.innerHTML = '<div class="tr-gutter-in">' + ta.value.split('\n').map(function (s, i) {
    return '<div class="tr-gl' + (i === TR.line ? ' on' : '') + '" data-n="' + (i + 1) + '">' + (escapeHtml(s) || '\u200b') + '</div>';
  }).join('') + '</div>';
}
function trGutterScroll() { var g = $('trGutter'), ta = $('trIn'); if (g && ta && g.style && g.style.setProperty) g.style.setProperty('--tr-st', ta.scrollTop + 'px'); }
/* tint line TR.line in both panes; scrollOut: bring the output line into view when it is out of it */
function trMarkLine(scrollOut) {
  var mark = function (host, sel, attr) {
    var el = null;
    if (!host || typeof host.querySelectorAll !== 'function') return null;
    Array.prototype.forEach.call(host.querySelectorAll(sel), function (n, i) {
      var on = (attr ? +n.getAttribute(attr) : i) === TR.line;
      n.classList.toggle('on', on);
      if (on) el = n;
    });
    return el;
  };
  mark($('trGutter'), '.tr-gl', null);
  var el = mark($('trOut'), '.tr-line[data-line]', 'data-line'), wrap = el && el.closest && el.closest('.tr-out-wrap');
  if (!scrollOut || !trGutterOn() || !wrap || typeof el.getBoundingClientRect !== 'function') return;
  var r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
  if (r.top < w.top || r.bottom > w.bottom) wrap.scrollTop += r.top - w.top - wrap.clientHeight / 3;
}
function trCaret() {
  var ta = $('trIn'); if (!ta) return;
  var li = trCaretLine(ta);
  if (li !== TR.line) { TR.line = li; trMarkLine(true); }
}
function trOutClick(e) {
  var t = e && e.target, line = t && t.closest && t.closest('.tr-line[data-line]'), ta = $('trIn');
  if (!line || !ta || !trGutterOn()) return;
  var li = +line.getAttribute('data-line'), at = ta.value.split('\n').slice(0, li).join('\n').length + (li ? 1 : 0);
  TR.line = li;
  trMarkLine(false);
  if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(at, at);   // no focus: an open word's panel keeps it
  var gl = $('trGutter') && $('trGutter').querySelectorAll ? $('trGutter').querySelectorAll('.tr-gl')[li] : null;
  if (gl && (gl.offsetTop < ta.scrollTop || gl.offsetTop + gl.offsetHeight > ta.scrollTop + ta.clientHeight)) ta.scrollTop = gl.offsetTop - ta.clientHeight / 3;
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('resize', function () { trGutter(); });

function trSetScript(s) { TR.script = s; trSave('trScript', s); trRender(); }
function trSetStyle(s) { TR.style = s === 'modern' ? 'modern' : 'classical'; trSave('trRomanStyle', TR.style); trRender(); }
function trOpen(li, wi) {
  var wasClosed = !TR.open || TR.open.li !== li || TR.open.wi !== wi;
  TR.open = wasClosed ? { li: li, wi: wi } : null;
  TR.dictTarget = null; TR.dictHitIdx = null;
  trRender();
  if (wasClosed) {
    var insp = $('trInspector');
    if (trIsPhone()) trKeepWordInView(insp);
    else if (insp && typeof insp.scrollIntoView === 'function') {
      try { insp.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  }
}
function trIsPhone() { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches; }
/* phones: scroll the open word above the sheet */
function trKeepWordInView(insp) {
  var host = $('trOut');
  if (!insp || !host || typeof host.querySelectorAll !== 'function' || typeof insp.getBoundingClientRect !== 'function') return;
  var ws = host.querySelectorAll('.tr-w.on'), w = ws[ws.length - 1];
  if (!w || typeof w.getBoundingClientRect !== 'function') return;
  var over = w.getBoundingClientRect().bottom - insp.getBoundingClientRect().top + 24;
  if (over > 0 && typeof window.scrollBy === 'function') { try { window.scrollBy({ top: over, behavior: 'smooth' }); } catch (e) {} }
}
function trClose() { TR.open = null; TR.dictTarget = null; TR.dictHitIdx = null; trRender(); }
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('keydown', function (e) {   // Esc closes the word panel
    if (e.key !== 'Escape' || !TR.open || (e.target && e.target.closest && e.target.closest('.vi-badge.open'))) return;
    var sec = $('transcribe-section'); if (!sec || !sec.classList || !sec.classList.contains('on')) return;
    trClose();
  });
}
function trSetDictTarget(t) { TR.dictTarget = t; TR.dictHitIdx = null; trRender(); }
function trSetDictHit(idx) { TR.dictHitIdx = idx; trRender(); }
function trUseDictReading(idx) {
  if (!TR.open || !TR.model) return;
  var l = TR.model.lines[TR.open.li], w = l && l.words[TR.open.wi];
  if (!w || !w.pieces || !w.pieces.length) return;
  var pi = (TR.dictTarget != null && w.pieces[Number(TR.dictTarget)]) ? Number(TR.dictTarget) : 0;
  var p = w.pieces[pi];
  if (!p) return;
  var r = (TR._curDictReadings && TR._curDictReadings[idx]) || null;
  if (!r) return;
  var ur = r.ur || '';
  var ro = r.ro || '';
  var hi = r.hi || '';
  if (!hi && typeof asciiToScripts === 'function' && typeof scholarRoToAscii === 'function') {
    try { hi = asciiToScripts(scholarRoToAscii(ro, ur)).hi || ''; } catch (e) {}
  }
  if (!ro && typeof asciiToScripts === 'function' && typeof scholarRoToAscii === 'function') {
    try { ro = asciiToScripts(scholarRoToAscii(ro, ur)).ro || r.ro; } catch (e) {}
  }
  TR.choices[p.key] = { t: 'f', ur: ur, ro: ro, hi: hi };
  TR.dictHitIdx = null;
  trSave('trChoices', TR.choices);
  trRender();
}

function trChoiceFor(c) { return c.fixed ? { t: 'f', ro: c.fixed.ro, hi: c.fixed.hi || '', ur: c.fixed.ur || '', decomp: c.fixed.decomp || null } : { t: 'a', a: c.ascii }; }
function trOpenPiece(pi) {
  if (!TR.open || !TR.model) return null;
  var l = TR.model.lines[TR.open.li], w = l && l.words[TR.open.wi], p = w && w.pieces[pi];
  return p ? { w: w, p: p } : null;
}
function trPick(pi, ci) {
  var h = trOpenPiece(pi); if (!h) return;
  var cLang = (TR.script === 'fa' || (h.w && h.w.lang === 'fa')) ? 'fa' : 'ur';
  var c = trCands(h.p, h.p.def, cLang)[ci]; if (!c) return;
  if (c.isDefault) delete TR.choices[h.p.key]; else TR.choices[h.p.key] = trChoiceFor(c);
  TR.dictTarget = String(pi);
  TR.dictHitIdx = null;
  trSave('trChoices', TR.choices);
  trRender();
}
/* A spelling typed in the box: Urdu script is taken as written (its Roman and Devanagari read from it), Devanagari through
   devToAscii, Roman with Rekhta's capitals kept as marks (ungRi, ulTi, baDi: ṛ ṭ ḍ, which romanToAscii alone would lowercase
   away). Nothing readable, nothing changed: the word is never replaced by an empty one. */
function trCustomChoice(v, p) {
  if (AR_SCRIPT.test(v)) {
    var u = (typeof urduWordsToScripts === 'function' && urduWordsToScripts(v)) || {};
    return { t: 'f', ur: v, ro: u.ro || v, hi: u.hi || '' };
  }
  var a = /[\u0900-\u097F]/.test(v) ? devToAscii(v) : romanToAscii(rekhtaMarks(v.replace(/(?<=[a-zāīūñ])R/g, ';r')));
  if (!a || !/[a-z]/i.test(a)) return null;
  if (p.script) return { t: 'f', ro: asciiToScripts(a).ro || v, hi: asciiToScripts(a).hi, ur: p.src };
  /* plain Roman a typist could write for the word already shown (chaen for چین, woh for وہ: the scorer's typingCost): the word stays,
     and its Roman is kept as typed
     (a spelling with diacritics is read as one: mis̤l is miṡl) */
  var now = p.fixed || asciiToScripts(p.ascii || ''), nowAscii = p.fixed ? scholarRoToAscii(p.fixed.ro, p.fixed.ur) : p.ascii;
  if (/^[a-z' -]+$/i.test(v) && now.ur && nowAscii && v !== now.ro && typedCost(v, asciiSounds(nowAscii.replace(/\s/g, ''))) <= CASUAL_SCORE.tau)
    return { t: 'f', ur: now.ur, ro: v, hi: now.hi || '', ownRo: true };
  return { t: 'a', a: a };
}
function trCustom(pi, form) {
  var h = trOpenPiece(pi), inp = form && form.querySelector ? form.querySelector('input') : null;
  var v = inp ? inp.value.trim() : '';
  var c = h && v ? trCustomChoice(v, h.p) : null;
  if (c) {
    TR.choices[h.p.key] = c;
    trSave('trChoices', TR.choices);
    trRender();
  }
  return false;
}
function trUndo(i) { var k = Object.keys(TR.choices)[i]; if (k != null) delete TR.choices[k]; trSave('trChoices', TR.choices); trRender(); }
function trUndoAll() { TR.choices = {}; trSave('trChoices', TR.choices); trRender(); }

function trCopy() {
  if (!TR.model) trRender();
  var txt = trText(TR.model, TR.script);
  var done = function (ok) {
    TR.msg = ok ? 'Copied.' : 'Copy failed: select the text and copy it.';
    var ms = $('trMsg');
    if (ms) {
      ms.textContent = TR.msg;
      if (TR.msgTimer) clearTimeout(TR.msgTimer);
      TR.msgTimer = setTimeout(function () { if (ms) ms.textContent = ''; TR.msg = ''; }, 2500);
    }
  };
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(false); }); return; }
  } catch (e) {}
  try {
    var ta = document.createElement('textarea'); ta.value = txt; ta.className = 'sr-only'; document.body.appendChild(ta); ta.select();
    var ok = document.execCommand('copy'); document.body.removeChild(ta); done(ok);
  } catch (e2) { done(false); }
}

var TR_SAMPLE = 'dil-e nadan tujhe hua kya hai\naakhir is dard ki dava kya hai\nhum hain mushtaaq aur vo bezaar\nya ilaahi ye maajra kya hai';
function trSample() { var ta = $('trIn'); if (ta) { ta.value = TR_SAMPLE; TR.input = 'auto'; trOnInput(); trRender(); } }
function trClear() { var ta = $('trIn'); if (ta) ta.value = ''; TR.open = null; TR.msg = ''; trSave('trText', ''); trRender(); if (typeof setHashQuiet === 'function' && typeof location !== 'undefined' && /^#\/lab\/transcribe/.test(location.hash || '')) setHashQuiet('/lab/transcribe'); }

function mountTranscribe(params) {
  if (typeof TR === 'undefined' || !TR) return;   // a direct load reaches the router before this file's top level has run: the self-mount below picks it up
  var ta = $('trIn');
  if (!ta) return;
  TR.script = trLoad('trScript', 'ro');
  if (!TR_SCRIPTS.some(function (s) { return s[0] === TR.script; })) TR.script = 'ro';
  TR.style = trLoad('trRomanStyle', 'classical') === 'modern' ? 'modern' : 'classical';
  TR.view = trLoad('trView', 'one') === 'inter' ? 'inter' : 'one';
  var inter = trLoad('trInter', null);
  if (inter && typeof inter === 'object') TR.inter = { ro: inter.ro !== false, rom: !!inter.rom, ur: inter.ur !== false, fa: !!inter.fa, hi: inter.hi !== false };
  TR.input = trLoad('trInput', 'auto');
  if (!TR_INPUTS.some(function (x) { return x[0] === TR.input; })) TR.input = 'auto';
  var outEl = $('trOut');
  if (outEl && !outEl.__trLink && typeof outEl.addEventListener === 'function') {
    outEl.__trLink = true;
    ['mouseover', 'focusin'].forEach(function (e) { outEl.addEventListener(e, function (ev) { trLinkSet(ev, true); }); });
    ['mouseout', 'focusout'].forEach(function (e) { outEl.addEventListener(e, function (ev) { trLinkSet(ev, false); }); });
  }
  var saved = trLoad('trChoices', {});
  TR.choices = (saved && typeof saved === 'object') ? saved : {};
  if (params && params.t) ta.value = params.t;
  else if (!ta.value) ta.value = trLoad('trText', '') || '';
  TR.open = null;
  trRender();
  /* a dictionary this browser saved before is read at once (IndexedDB, no download); a first visit still loads it on a click */
  if (typeof DICT_STORE !== 'undefined' && DICT_STORE.status === 'unloaded' && typeof DICT_STORE.loadCached === 'function')
    DICT_STORE.loadCached().then(function (ready) { if (ready) trRender(); }, function () {});
}

/* self-mount: this file loads after 21-learn.js's initial handleRoute(), like 23-practice.js */
if (typeof document !== 'undefined') {
  var trSec = document.getElementById('transcribe-section');
  if (trSec && trSec.classList && typeof trSec.classList.contains === 'function' && trSec.classList.contains('on')) mountTranscribe(typeof parseHash === 'function' ? parseHash().params : null);
}
