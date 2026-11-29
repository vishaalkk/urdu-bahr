// Fārsī transliteration judged by the meter, not by anyone's Roman. Ganjoor's text of 240 well-known ghazals of Hafiz, Saadi,
// Rumi and Jami (tests/data/ganjoor_testset.json, Iranian spelling, each with Ganjoor's meter) goes through the Transliterator
// as a user pastes it, and the Roman it gives is scanned word by word (faRomanFits: the weights its vowels give, matched by the
// engine's matcher). A right reading scans: a wrong short vowel, a lost iẓāfat or a misread word breaks the line, whatever the
// notation. Scores (lines whose ghazal's meter is one of ours):
//   plain    the line with every mark stripped, as text is usually pasted: its Roman fits the ghazal's meter at cost ≤ 2
//   marked   the line as Ganjoor prints it (zer, iẓāfat and tashdīd marked)
//   wrong    the control: the plain line's Roman offered the meter nearest in length that is NOT its own. A reading that only
//            got looser would raise plain and this together; printed, fails above WRONG_MAX
//   script   for reference: the Persian engine alone on the plain line (its letters, no Roman)
//   iẓāfat   the control for the iẓāfat the meter places in plain lines (trFaMeterIzafat): of the -e placed, the share on a word
//            Ganjoor's editors mark with one (zer, ۀ). A lower bound (they leave many unmarked: dil-e man, shab-e firāq); fails
//            below IZ_MIN
// Floors: tests/fa_translit_baseline.json (plain, marked); a fall fails, --update raises them.
// Run: node tests/benchmark_fa_translit.js [--update] [--misses=N]
const fs = require('fs'), path = require('path');
const { loadPage } = require('./lib_page');
const { checkFloors } = require('./lib_bench');
const ROOT = path.join(__dirname, '..');
const MISSES = +((process.argv.find(a => a.startsWith('--misses=')) || '=0').split('=')[1]);
const WRONG_MAX = 5, IZ_MIN = 35;
const FAE = require('../scripts/lib_fa_scan').loadFaEngine();
const { run } = loadPage();
const J = JSON.stringify;
const testset = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/ganjoor_testset.json'), 'utf8'));
const faMeters = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/persian_meters.json'), 'utf8')).map(m => [m.gid, m]));
const PAIRED = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/meters.json'), 'utf8')).standard.map(m => [String(m.id), m.paired.map(String)]));
const COMMON = ['26', '10', '8', '5', '3', '11', '4', '33', '27', '14', '1', '22'];   // as tests/benchmark_fa.js
const meterLen = id => { const m = FAE.Scan.METERS.find(x => String(x.id) === id); return m && m.vars ? m.vars[0].seq.length : 99; };
const unmarked = l => l.replace(/[ً-ٕ]/g, '').replace(/ۀ/g, 'ه');
const family = id => [id, ...(PAIRED.get(id) || [])];
/* the Transliterator's Roman of each line of a ghazal, as pasted (one paste, the language detected as the app does) */
/* -> [{ ro, iz }]: the reading's Roman, and per word whether the meter placed its iẓāfat */
const romanOf = lines => run(`(function (T) { return trBuild(T.join('\\n'), { choices: {} }).lines.map(function (l) {
  return l.blank ? { ro: '', iz: [] } : { ro: l.out.roRead != null ? l.out.roRead : l.out.ro, iz: l.words.map(function (w) { return !!w.izMeter; }) }; }); })(${J(lines)})`);
const izMarked = w => /\u0650$|ۀ$|ه\u0654$/.test(w.replace(/[؟،!?.,:؛»«"]+$/, ''));

const c = { n: 0, plain: 0, marked: 0, wrong: 0, script: 0, izN: 0, izOk: 0 };
const misses = [];
for (const t of testset) {
  const m = faMeters.get(t.metre_id);
  const want = (m && m.urdu.length ? m.urdu : (FAE.Scan.METERS.some(x => x.id === 'F' + t.metre_id) ? ['F' + t.metre_id] : [])).map(String);
  if (!want.length) continue;
  const own = new Set(want.flatMap(family));
  const L = Math.min(...[...own].map(meterLen));
  const other = new Set(family(COMMON.filter(x => !own.has(x)).sort((x, y) => Math.abs(meterLen(x) - L) - Math.abs(meterLen(y) - L))[0]));
  const plain = t.lines.map(unmarked), outPlain = romanOf(plain), roPlain = outPlain.map(x => x.ro), roMarked = romanOf(t.lines).map(x => x.ro);
  t.lines.forEach((l, i) => {
    const gw = l.split(/\s+/).filter(Boolean), iz = outPlain[i].iz;
    if (gw.length === iz.length) gw.forEach((w, k) => { if (iz[k]) { c.izN++; if (izMarked(w)) c.izOk++; } });
  });
  plain.forEach((l, i) => {
    let res;
    try { res = FAE.Scan.scanLine(FAE.ctx.faProsodyText(FAE.ctx.faScanText(l))); } catch (e) { return; }
    const fits = (ro, meters) => { try { return FAE.ctx.faRomanFits(FAE.Scan, res, ro, meters).some(f => f.c <= 2); } catch (e) { return false; } };
    c.n++;
    if ((res.fits || []).some(f => own.has(String(f.meter.id)) && f.c <= 2)) c.script++;
    if (fits(roMarked[i], own)) c.marked++;
    if (fits(roPlain[i], own)) c.plain++; else if (misses.length < MISSES) misses.push(`${t.poet}\t${roPlain[i]}\t${t.lines[i]}`);
    if (fits(roPlain[i], other)) c.wrong++;
  });
}
const pct = x => +(100 * x / Math.max(1, c.n)).toFixed(2);
const now = { n: c.n, plain: pct(c.plain), marked: pct(c.marked) };
console.log(`Fārsī Roman scanned against Ganjoor's meter (${c.n} lines of ${testset.length} ghazals): plain ${now.plain}%  marked ${now.marked}%`
  + `  · wrong meter ${pct(c.wrong)}% (max ${WRONG_MAX})  · script engine alone ${pct(c.script)}%`);
const izPct = +(100 * c.izOk / Math.max(1, c.izN)).toFixed(2);
console.log(`  iẓāfat placed by the meter: ${c.izN}, on a word Ganjoor marks with one ${izPct}% (min ${IZ_MIN})`);
misses.forEach(x => console.log('  ' + x));
let code = checkFloors(path.join(__dirname, 'fa_translit_baseline.json'), now, ['plain', 'marked']);
if (c.izN && izPct < IZ_MIN) { console.log(`FAIL: of the iẓāfat placed by the meter only ${izPct}% are on a word Ganjoor marks (min ${IZ_MIN})`); code = 1; }
if (pct(c.wrong) > WRONG_MAX) { console.log(`FAIL: the Roman fits a meter not its own on ${pct(c.wrong)}% of lines (max ${WRONG_MAX})`); code = 1; }
process.exitCode = code;
