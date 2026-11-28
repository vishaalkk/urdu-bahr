// The swap round trip, measured: Roman → Urdu → Roman through the Transliterator (trBuild, dictionary loaded), word by word.
// A measurement, not a gate: it tells how often a swap would hand back a different word, and lists the words that do.
//   tidy     Rekhta's Roman of the held-out poets (Jaun, Faraz, Parveen), as written (diacritics)
//   casual   Dakshina's typed sentences (tests/data/dakshina_ur_test_lines.tsv), as typed
// Each word, pass 1's Roman (what the app understood) against pass 2's (what it reads back from its own Urdu), by roFold:
//   same        the same word back
//   notation    the same word in another notation (duniyā / dunyā, yahī / yihī, ṣayyād / ṣaiyād, rañg / rang): not a mark
//   izafat      the word back with an iẓāfat -e added or dropped: one cause, counted apart from the words
//   confusable  a different word, but one the Urdu spelling is attested with in the poets' corpus (دل dil / dal): a real ambiguity
//   bug         a different word the corpus never reads that spelling as: the Urdu reader (or the writer) went wrong
// For tidy Roman, pass 1's Urdu is also checked against Rekhta's (writer) and pass 2's Roman against Rekhta's (gold).
// The poets' fallback list is rebuilt without the held-out poets, as in tests/benchmark_urdu_input.js.
// Run: node scripts/roundtrip_measure.js [--top=40] [--out=report.tsv]
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { loadPage } = require('../tests/lib_page');
const { roFold, urNorm } = require('../tests/lib_bench');
const root = path.join(__dirname, '..');
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const TOP = +arg('top', 40), OUT = arg('out', '');
const POETS = ['jaun', 'faraz', 'parveen'];
const J = JSON.stringify;

/* the page, with the held-out poets taken out of the poets' list */
const fb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-')), 'fallback.json');
execFileSync('node', [path.join(root, 'scripts/build_roman_fallback.js'), '--exclude', POETS.join(','), '--out', fb], { stdio: 'ignore' });
const page = loadPage({ withDict: true });
page.run(`Object.keys(ROMAN_FALLBACK).forEach(k => delete ROMAN_FALLBACK[k]); Object.assign(ROMAN_FALLBACK, ${fs.readFileSync(fb, 'utf8')}); _poetsByUr = null;`);

/* every reading the poets' corpus gives an Urdu spelling (all poets: this asks what the language allows, not what we learned) */
const poets = JSON.parse(fs.readFileSync(path.join(root, 'data/poets_extended.json'), 'utf8')).ghazals;
const attested = new Map();
for (const p of Object.keys(poets)) for (const g of poets[p]) for (const l of g.lines) {
    if (!l.ur || !l.ro || l.lang === 'fa') continue;
    const u = l.ur.split(/\s+/).filter(Boolean), r = l.ro.split(/\s+/).filter(Boolean);
    if (u.length !== r.length) continue;
    u.forEach((w, k) => { const key = urNorm(w), f = roFold(r[k]); if (!key || !f) return; if (!attested.has(key)) attested.set(key, new Set()); attested.get(key).add(f); });
}

/* Roman words as Urdu splits them: a compound's parts apart (be-faṣīl, ḥaram-o-dair), an iẓāfat kept on its word (marham-e hijr) */
const tokens = ws => ws.join(' ').replace(/-o-/g, ' o ').replace(/-e-/g, '-e ').replace(/-(?!e(?:\s|$))/g, ' ').split(/\s+/).filter(Boolean);
/* notation only: Pritchett's and Rekhta's ways of writing one word (on roFold's output: ā → aa, ī → ii, ñ → N) */
const variantFold = f => f.replace(/N(?=[bcdfghjklmpqrstvz])/g, 'n').replace(/iy(?=aa)/g, 'y').replace(/^(y|v)[aiu]h/, '$1ah').replace(/aiy/g, 'ayy');

/* both passes, in batches: per line, the words that are not punctuation, each with its Roman and Urdu */
function passes(texts) {
    const out = [];
    for (let b = 0; b < texts.length; b += 40) {
        out.push(...page.run(`(function (T) {
            const words = L => (L.words || []).filter(w => !w.plain);
            const one = trBuild(T.join('\\n'), { input: 'ro' }).lines;
            const ur = one.map(L => words(L).map(w => w.out.ur || '').join(' '));
            const two = trBuild(ur.join('\\n'), { input: 'ur' }).lines;
            return one.map((L, i) => ({ a: words(L).map(w => w.out.ro || ''), ur: ur[i], b: words(two[i] || {}).map(w => w.out.ro || '') }));
        })(${J(texts.slice(b, b + 40))})`));
    }
    return out;
}

function measure(name, texts, gold) {
    const res = passes(texts);
    const c = { words: 0, same: 0, notation: 0, izafat: 0, confusable: 0, bug: 0, skipped: 0, writerOk: 0, writerN: 0, goldOk: 0, goldN: 0 };
    const flips = new Map();   // Urdu spelling → { n, kind, pairs: Map('dil→dal', n) }
    res.forEach((r, i) => {
        const A = tokens(r.a), B = tokens(r.b), U = r.ur.split(/\s+/).filter(Boolean);
        if (A.length !== B.length || A.length !== U.length) { c.skipped += A.length; return; }
        const g = gold && gold[i], gu = g ? g.ur.split(/\s+/).filter(Boolean) : null, gr = g ? tokens(g.ro.split(/\s+/)) : null;
        A.forEach((w, k) => {
            const before = roFold(w), after = roFold(B[k]);
            if (!before) return;
            c.words++;
            if (gu && gu.length === A.length) { c.writerN++; c.writerOk += urNorm(U[k]) === urNorm(gu[k]); }
            if (gr && gr.length === A.length) { c.goldN++; c.goldOk += after === roFold(gr[k]); }
            if (before === after) { c.same++; return; }
            const key = urNorm(U[k]), seen = attested.get(key), both = seen && seen.has(before) && seen.has(after);
            const kind = both ? 'confusable' : roFold(w.replace(/-e$/, '')) === roFold(B[k].replace(/-e$/, '')) ? 'izafat'
                : variantFold(before) === variantFold(after) ? 'notation' : 'bug';
            c[kind]++;
            if (kind === 'notation') return;
            const fk = kind === 'izafat' ? 'izafat' : key;
            if (!flips.has(fk)) flips.set(fk, { ur: kind === 'izafat' ? '(iẓāfat)' : U[k], n: 0, kind, pairs: new Map() });
            const f = flips.get(fk); f.n++;
            const pr = `${w} → ${B[k]}`; f.pairs.set(pr, (f.pairs.get(pr) || 0) + 1);
        });
    });
    const pct = (a, d) => d ? (100 * a / d).toFixed(2) + '%' : '-';
    console.log(`\n${name}: ${texts.length} lines, ${c.words} words compared (${c.skipped} on lines whose word count changed)`);
    console.log(`  same word back ${pct(c.same, c.words)} · notation only ${pct(c.notation, c.words)} · iẓāfat added/dropped ${pct(c.izafat, c.words)} · confusable ${pct(c.confusable, c.words)} · bug ${pct(c.bug, c.words)}`);
    if (c.writerN) console.log(`  pass 1 Urdu = Rekhta's ${pct(c.writerOk, c.writerN)} · pass 2 Roman = Rekhta's ${pct(c.goldOk, c.goldN)}`);
    const per = texts.length ? (c.izafat + c.confusable + c.bug) / texts.length : 0;
    console.log(`  marks a swap would show today: ${per.toFixed(2)} per line; with the iẓāfat fixed and only real ambiguities: ${(c.confusable / Math.max(1, texts.length)).toFixed(2)}`);
    const list = [...flips.values()].sort((x, y) => y.n - x.n);
    for (const kind of ['bug', 'confusable']) {
        const top = list.filter(f => f.kind === kind).slice(0, TOP);
        console.log(`  top ${kind} words (${list.filter(f => f.kind === kind).length} spellings):`);
        console.log('    ' + top.map(f => `${f.ur} ${f.n}× [${[...f.pairs].sort((a, b) => b[1] - a[1]).slice(0, 2).map(p => p[0]).join('; ')}]`).join('\n    '));
    }
    return { c, list };
}

const lines = [];
for (const p of POETS) for (const g of poets[p]) for (const l of g.lines) if (l.ur && l.ro && l.lang !== 'fa') lines.push(l);
const tidy = measure('tidy (held-out poets, Rekhta Roman)', lines.map(l => l.ro), lines);
const dak = fs.readFileSync(path.join(root, 'tests/data/dakshina_ur_test_lines.tsv'), 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
const casual = measure('casual (Dakshina typed sentences)', dak.map(d => d[1]), null);

if (OUT) {
    const rows = ['set\tkind\tur\tn\tpairs'];
    [['tidy', tidy], ['casual', casual]].forEach(([s, m]) => m.list.forEach(f => rows.push([s, f.kind, f.ur, f.n, [...f.pairs].map(p => p[0] + ' ×' + p[1]).join('; ')].join('\t'))));
    fs.writeFileSync(OUT, rows.join('\n') + '\n');
    console.log(`\nall flips → ${OUT}`);
}
