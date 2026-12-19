# Bahr — project guide

Interactive Urdu meter (bahr) handbook and scanner. Single-file app: `src/` + `data/` are built into `index.html`.
Design rules live in `docs/DESIGN_PRINCIPLES.md` — read it before touching any UI.

## Workflow rules

1. **Never hand-edit `index.html`** (build output). Edit `src/` or `data/`, then `npm run build`.
2. **Commit the rebuilt `index.html` with the source change.** CI fails if the committed file differs from a fresh build.
3. **`npm test` before pushing** (`scripts/check.sh`: build + every suite). It gates the GitHub Pages deploy.
4. **Preview on `localhost:8000`** (the user's own server). Never start a server on another port.
5. **Offline-first, zero runtime network requests.** No CDN fonts, scripts or stylesheets. Fonts are bundled in
   `src/fonts` and inlined at build.
6. **Do not touch the scansion engine** (`src/js/01-engine.js` block from `(function(root){ 'use strict'; /* ---------- meters`
   to `})(this);`). `tests/corpus_scan.js` slices the source on those exact strings. Engine and transliteration changes
   are separate, deliberate work. The one routine exception is lexicon data: words are added to the unwritten-tashdid block
   with `scripts/find_tashdid_words.js`, one reading at cost 0 each (several tie across meters and flip Ghalib/Mir results),
   and only if `node tests/benchmark.js` stays at its floors.
7. **Nothing may regress Fran's Ghalib/Mir transliteration and meters.** `tests/benchmark.js` enforces floors in
   `tests/benchmark_baseline.json`; raise a floor only with `--update`, never lower it.
8. **No inline `style=""` for anything visual**, in markup or JS template strings. Use classes and tokens.
9. **One agent per file at a time**; shared files (`base.css`, `manifest.json`, `scripts/build_app.py`, `test_runtime.py`)
   are edited serially.

## Architecture

- `src/head.html`, `src/body/*.html` (one partial per section), `src/styles/*.css`, `src/js/NN-name.js` (concatenated in
  `src/manifest.json` order), `src/fonts/`. `scripts/build_app.py` concatenates and injects `data/*.json` at
  `/*@@NAME@@*/` placeholders.
- Hash router in `src/js/02-store.js` (`handleRoute`). Never assume a view's DOM exists; `go(id)` is a legacy shim.

| Route | View |
|---|---|
| `#/home` | Landing page (what a bare URL opens) |
| `#/weight/{learn\|drill\|lookup}` | Weight |
| `#/meter/{learn\|drill\|lookup}` | Meter (`?open=<famId>`, `?meter=<id>`) |
| `#/scan` | Scan (`?g=ghalib/21` scans a ghazal by reference; `?t=<text>` pre-fills it) |
| `#/ghazals` | One list of every poet's ghazals by bahr (`gzLibrary`, `09-exercises-module.js`), filtered by `?poet=<key>&lang=ur\|fa&notes=1&q=<text>`; `?meter=<id>` opens that group. Poets rail (≥1260px) / Poets ▾ sheet. Old `#/ghazals/{handbook\|ghalib\|<poet>\|others}` become filters |
| `#/ghazals/{collection}/{id}` | Reader (unchanged addresses: `handbook`, `ghalib`, `mir`, a poet key). A Handbook exercise that is a poem already in its poet's collection is listed once; her notes show in that ghazal's reader (`gzExerciseOf`, matched by line text) |
| `#/guide`, `#/about` | How to use; sources and scanner accuracy |
| `#/letters` | Letters: every letter and mark the Transliterator reads, its Roman / Devanagari, an example (`?g=<group>` jumps) |
| `#/lab/tap`, `#/lab/practice`, `#/lab/transcribe` | Unlinked/experimental (`?t=<text>` pre-fills the Transliterator) |
| `#/handbook/chN` | Redirects to that chapter on Pritchett's site (no in-app reader) |

- **Poets** (Rekhta): `data/poets_extended.json`, built by `scripts/build_poets.py`, is the shipped data (one collection per poet; ids
  are stable, matched by Rekhta URL; each ghazal links to its Rekhta page). Pipeline, all local: `scripts/import_*.py` (scrape) →
  `data/poets/` → `node scripts/scan_poets.js` (meter per ghazal through the real engine, `scripts/lib_scan.js`) →
  `data/poets_scanned/` → `build_poets.py`. The scrape and scan folders are gitignored. Rekhta lines are scanned with the izafat,
  tashdid and pen-name hints their Roman gives (`rekhtaScanText` / `lineScanText`, `src/js/05-translit-helpers.js`). Poet data does NOT
  feed `WORD_ASCII_MAP`, `ROMAN_CASUAL_MAP` or the known-verse index: Rekhta's Roman must not override Pritchett's.
- **Persian** (plan and status: `docs/PERSIAN_PLAN.md`): Sufinama kalaam `scripts/import_sufinama.py` → `node scripts/scan_sufinama.js`
  (Persian-aware: line `lang`, no `H` on Persian lines) → `build_poets.py` (ghazal `lang`, `xl`, Ganjoor `gj`/`fa`). Gold:
  `scripts/match_ganjoor.py` → `tests/data/persian_gold.json`; `tests/benchmark_fa.js` gates it (`npm test` runs it `--quick`;
  the full ~14-minute run, with the Ganjoor line check, is `npm run bench:fa`: run it before changing the Persian engine or data). Ganjoor meters:
  `scripts/build_fa_meters.py` → `data/persian_meters.json` (the circles' Persian status; key rule mirrored in `faMeterKey`).
  Persian engine `window.ScanFa`: `build_app.py` splices `data/fa_scan.json` (`scripts/build_fa_scan.js`) into a second copy of the
  engine block; Persian lines (`l.lang === 'fa'`) scan on it via `scanCorpusLine` / `engineOf`. Persian-only meter ids are `F<Ganjoor id>`.
  A Persian corpus line that misses its ghazal's meter as the script reads it is read again by `faCorpusScan` (`05-translit-helpers.js`,
  the one function behind `scanCorpusLine` and the benchmark's `*.read2`), each step only while it still misses: by its own Roman
  (`faRomanFits`: Sufinama's Roman writes every vowel, so its weights go to the engine's `matchMeter` as the words' readings; only the
  ghazal's meters are tried, and `roman.wrong` in `tests/benchmark_fa.js` keeps its false fits under 2%; Sufinama's notation is turned into sounds by `faRomanAtoms` /
  `faRomanScanWord`, verse's short forms and run-together words by `faRomanAtomAlts` / `faRomanJoins`, each licence judged by lines
  gained against `roman.wrong`), respelt with liaison
  (`faScanSpelling`, `faLiaisonVariants`), and, only for a line with no Roman, with a guessed iẓāfat. Last, in Ganjoor's text of the line where
  it differs from ours and fits (`gv`, from `data/ganjoor_lines.json`: `node scripts/build_ganjoor_lines.js`, then `build_poets.py`; rerun it when
  the reader's steps or the shipped meters change); our text is never replaced, the reader says whose words it scanned. `read.wrong` is the false-fit control for all of these steps.
  A hand-corrected ghazal meter goes in `data/meter_fixes.json` with its reason (`build_poets.py --accept-meter-changes`). Pasted Persian in the
  Scan tab: a line that misses the meter most lines share is re-read the same way (`faPastedRescue`, scored by `ganjoor.scan2`). `*.own2` stays the script engine
  alone. `faRomanWeights` must read a word as `scripts/lib_fa_scan.js` `romanWeights` does (`tests/persian_helpers.js`).
  Persian word list `data/fa_lexicon.json` (`scripts/build_fa_lexicon.js`) for Fārsī Roman/Devanagari only.
  Steingass, Platts and Fallon (1879, Hindustani; stress apostrophes dropped from his Roman) live in ONE place,
  `data/dictionary_bundle.json.gz` (`scripts/import_steingass.py`, `scripts/import_platts.py`, `scripts/import_fallon.py`
  download the sources; `scripts/build_dictionary_bundle.py` builds it): the Transcribe drawer and the Dictionary tab read it
  (IndexedDB), ScanFa's build takes Steingass's classical readings from it (`lib_fa_steingass.js`, add-only), the typed-Roman
  fallback, `readingsOf` and `dictEntryForms` take Platts only (`dict === 'Platts'`).
  `scripts/compare_sufinama_ganjoor.py` lists where Sufinama's words differ from Ganjoor's (a review file; nothing is applied).
- **Transliterator** (`src/js/24-transcribe.js`, `#/lab/transcribe`): a whole text between Roman (casual or diacritics), Urdu script,
  Fārsī script and Devanagari, in any direction, no scansion. Persian-script lines read the Persian list first, and in a Persian line a word the Urdu lists know takes the Persian list's reading even with vowel length dropped (mara: مرا, not مارا); Fārsī output is
  `trUrToFa` (Urdu letters in Persian orthography). It adds no reading of its own: words come from Scan's pipeline (`romanToAscii`, `asciiToScripts`),
  and each word's tier (known / poets / persian / loose / derived / guess) is what `casualPiece` reports (Transcribe adds form: a dictionary word's
  regular form, once the dictionary has loaded; the dictionary's IndexedDB copy is kept while it matches `DICT_BUNDLE_HASH`, stamped by the build), the same chain `casualRomanLine` uses. Guessed
  words are filled from `FA_LEXICON` (Persian list, `trFaRo` turns its dots into ʿ ʾ); the user's corrections are kept per spelling
  (`store` key `trChoices`). Logic: `tests/transcribe_logic.js`.
  Urdu-script words: `urduWordReading` (`19-scan.js`) is the one reader Scan and Transcribe share: Pritchett's map, the poets'
  list read backwards (`poetsUrduIndex`), a listed word's inflected form (`listedFormAscii`, the `PARADIGMS` table backwards), the
  Persian list's own words, a word with a joined auxiliary (ہوگیا ho gayā), else `urduGuessAscii` (Hindi schwa rules: درشن darshan).
  Analyzer (`12-dictionary-module.js`): one table of Urdu's regular inflection (`PARADIGMS`), read forward (a dictionary word's
  forms: `dictEntryForms`, `knownForms`, `DICT_STORE.formsFor`) and backward (a form's dictionary words: `dictLemmas` in
  `DICT_STORE.lookup`); same-spelling readings `readingsOf`, sound-alikes `soundsLike`. Word families: `build_dictionary_bundle.py`
  reads each entry's own links ("v.n. fr. X", "caus. of", "pl. of", "corr. of", "= X", "fr. X"; "next"/"prec." resolved) into `rel`
  (only targets that are headwords); `DICT_STORE.family` follows them both ways, and the drawer leads with the verb for a verb form.
  The dictionaries' text is never edited: only Fallon's DSAL encoding is repaired (NFKC for ﮩ, `/?/` → ḳh / ġ / ʿ). Line language: `detectScanLang` sums word
  weights mined by `scripts/build_lang_words.js` → `data/lang_words.json`.
  Gates (all in `npm test`; floors only rise, `--update`; a new benchmark's floor is what the code BEFORE the change scores): `tests/typed_roman_heldout.js` (typed Roman on held-out Rekhta poets → Urdu,
  Roman, Devanagari, inflected words; `tests/typed_roman_baseline.json`), `tests/transcribe_golden.js` (what every hand-written exception
  gives, `tests/data/transcribe_golden.json`, frozen by `scripts/build_transcribe_golden.js`; its `todo` lists known-wrong words) and
  `tests/benchmark_dictionary.js` (drawer lookup on held-out words), `tests/benchmark_lemma.js` (gold form → dictionary word),
  `tests/benchmark_transcribe.js` (Transcribe's own output on held-out poets, incl. underlining: caught / calm),
  `tests/benchmark_readings.js` (Platts homographs offered), `tests/benchmark_lang.js` (line language),
  `tests/benchmark_urdu_input.js` (Urdu script in → Roman / Devanagari on held-out poets, Scan's and Transcribe's path); `tests/benchmark_fa_translit.js` (Fārsī judged by the meter, not by anyone's Roman:
  Ganjoor's 240 test ghazals pasted plain and marked, the Transliterator's reading `out.roRead` scanned against Ganjoor's meter by
  `faRomanFits`, with a wrong-meter control; `tests/fa_translit_baseline.json`); `tests/dictionary_cache.js`
  (IndexedDB copy kept per fingerprint); `tests/derived_data.js` (roman_fallback / fa_scan / lang_words match their builders: rebuild
  data with its script when its code changes). Shared: `tests/lib_page.js` (the built page in a vm), `tests/lib_bench.js` (folds, floors;
  `roFold` reads Rekhta's Ḍ as ṛ and Pritchett's final silent -ah as Rekhta's -a, notation, not error). Replace exceptions with general
  rules checked against the dictionary; never add an alias without a golden row. One converter from dictionary Roman: `scholarRoToAscii`.
  **Typed-word scorer** (`casualCands`, `typingCost`, `CASUAL_SCORE`, `05-translit-helpers.js`): a typed word no list matches as typed
  is looked up in Pritchett's list and the poets' list under its casual-spelling variants (d/D for ṛ, g for ġh, k for q, f for ph, ai
  for e, a final -a for a silent -ah …) and its consonant skeleton, and scored by how a typist spells each sound (`SOUND_TYPED`) less
  its commonness. A capital or apostrophe inside a word (baRi, mo'tabar) is a mark it reads, not a reason to skip the lists. A list
  word typed as the list spells it stands unless the typing clearly says otherwise (chaand: چاند). Before adding an alias, check the
  scorer cannot reach the word: `tests/transcribe_golden.js` fails on an alias whose word comes out the same without it. Aliases are
  for closed-class spellings (yih, vuh, nah; un ko; gaʾe) and words no list has (peṭ, nain, vuẓū). The poets' list
  (`data/roman_fallback.json`) is verified with the aliases off (an alias answering first once let ڈ through for ڑ: pade = pa;De).
  Typing costs are learned from real typing: `scripts/learn_typing.js` aligns native speakers' romanizations from Google's Dakshina
  (train split, local in `source_data/dakshina`, CC BY-SA, credited on About) to the sounds of words the lists know → `data/typing_costs.json`
  (`TYPING_COSTS`); `typingCost` takes, per sound, the cheaper of it and the hand table (`SOUND_TYPED`, which keeps the notations
  Dakshina lacks: Rekhta's capitals and dots). Two spellings typed about as closely (`CASUAL_SCORE.tie`) are settled by how common each word
  is today (`WORD_FREQ`: log2 bands from the Rekhta poets without the test poets and Makhzan's word counts, MIT, local in
  `source_data/makhzan`; `scripts/build_word_freq.js` → `data/word_freq.json`, confusable words only); Transcribe offers the other
  word second and underlines it (tag `tie`). Gate: `tests/benchmark_dakshina.js` (committed test word list and 1500 typed
  sentences; the honest number, since the Rekhta benchmarks only strip diacritics off tidy Roman; the word list counts a rare word
  as much as a common one, the sentences as often as it is used). **One deliberate exception to "floors only rise" (2026-10-22):** the
  tie rule gave Dakshina `all` 22.36 → 22.21, `known` 57.31 → 56.60 and Transcribe `calm` 41.66 → 41.57 for +1.1 points on typed
  sentences and +1.4 on held-out poets' words. Most of the new "misses" are the modern word winning over the list's classical one
  (hazar: ہزار, not حذر; insān: انسان, not انساں), which the word-list gold counts as wrong. No `tie` / `tieBands` setting held all
  three floors while keeping the gain (swept 0.05–0.30 × 2–5). Raise them from here, never lower them again. Persian lines read from script get the iẓāfat the script does not write from the meter (`trFaMeterIzafat`, the one place
  the Transliterator scans): the meter most lines fit (or, for a couplet or two, reach with their iẓāfat), then per line the fewest
  iẓāfat where grammar allows one (`faIzafatSlots`, not before a pause) that fit it; nothing for a single line. A Persian word's reading keeps Sufinama's ñ (the nūn the meter does not count after a long vowel); `trFaRo` turns the list's notation into ours
  (dots → ʿ ʾ, aa ii uu → ā ī ū) and the Classical style writes the ñ as n (`trFaClassical`, Steingass's spelling). The list's `.h` is ḥ only
  in a word spelled with ح; else the dot keeps a plain h apart (maz.hab مذہب): kept in `roRead`, which the meter scans, dropped for show (`trFaSep`). A word a list
  knows is never split by `tryFaDecompose` (namāzī is نمازی, not nā- + maze); one it does split shows its ending joined (kitābam, farmūdī; `faAffix` has the cases that keep a hyphen). Final ی reads -ī, ے reads -e, whichever of the two the list has (`faLookup`). Verse's own forms: `faContextWord` (بہ از / بہ کہ is bih,
  "better"; ای is ai, "O", except after a participle) and, typed, `faVerseForm` (ma-kun مکن, z-īn زین, k-az کز), both shared with Scan. `faVerseNote` explains such a form in the word panel (ز, زین, گر, مہ, ہمی, مکن, بہ از, ای), in
  Persian lines only and only where the reading shown agrees (رہ in رہ گیا is the Urdu verb); `note.look` is the word the dictionary opens at (ز: از). `FA_DONT` (م + imperative) gives the note
  and, for a form no list has, the reading. A word pasted in script opens only if it has a note (`w.noted`); the forms are listed under the output (`trForms`). A typed -ye / -yi is the iẓāfat (`asciiToScripts`: ئے / ۂ, a bare ی in Fārsī). Roman style (Classical / Modern: `trModernWord`'s rules plus a short `TR_MODERN_RO` table, gated by
  `tests/benchmark_modern_ro.js` against Dakshina's typed sentences) and a Roman typed in a word's box change only the Roman shown.
- **Collocations**: `data/collocations.json` (`scripts/build_collocations.py`) holds neighbour rules for typed Roman
  (`collocSpelling` in `05-translit-helpers.js`). Judge changes with `scripts/colloc_benchmark.py` and `scripts/casual_roman_eval.js`
  (typed Roman → right Urdu word, table mined without the test poets). `tests/benchmark.js` `typed.*` goes the other way (Urdu → Roman)
  and cannot see them.
- **Sound layers and the tabla** (`src/js/15c-taal.js`): every couplet ▶ in the reader, Scan, Look up and the Home example
  (`tkWants`: those `pbToggle` keys, lines of 6+ syllables) plays on one clock (`tkGo`) with the layers on or off: voice,
  melody (Tarannum), tabla theka, tanpura, harmonium, pulse. Each layer has its own gain, so a ribbon dot acts at once; the
  tabla changes the timing, so it restarts the couplet. With the tabla, lines are laid on the taal by mātrās (`tkLay`,
  Auto = `tkFits`), a cycle of theka first, a one-cycle tihai onto sam after. The ribbon under the playing couplet is the
  mixer (stays when paused); the bouncing ball (`settings.ball`) rides every couplet. Drills, Learn and pattern ▶ keep
  `play()`. `settings.style` is kept in step with the layers (`tkLegacy`) for the players that still read it. The recorded voice takes
  (`VOICEPACK`, `15-audio.js`) are MP3 (`lame -V 5 -m m`, from 22.05 kHz WAV); `on` is where each take's sound starts in the WAV, and
  `recShift` moves `off`/`dur` by however far a decoder's copy starts later (encoder lead-in). Strokes:
  `data/tabla/` → `scripts/build_tabla_strokes.py` → `data/tabla_strokes.json` (credited on About).
- **Punjabi, Saraiki and Arabic letters** (ALA-LC Roman; `#/letters`, `src/js/25-letters.js`, gate `tests/letters_page.js`):
  Pue's ASCII gains `.n .l` (ݨ ݪ / ण ळ / ṇ ḷ) and the Saraiki implosives `.b .j .d .g` (ٻ ڄ ݙ ڳ / ॿ ॼ ॾ ॻ / b̤ j̈ d̤ g̈) by a patch
  in `pritchett_scripts/ghalib.js` that extends the parser data before the parsers are built (each a plain consonant's class;
  ڄ's j̈ is inferred, ALA-LC's cell is blank). ڻ ࣇ ڏ are read as ݨ ݪ ݙ. The readers' maps all come from that one table (`PA_LETTERS`, `05-translit-helpers.js`). A word with one (`PA_LETTER`) skips the word lists
  (their keys drop the letter: پاݨی is not پای). Script regexes take U+0750–077F and U+08A0–08FF (where these letters live)
  alongside U+0600–06FF (`AR_RANGE` / `AR_SCRIPT`). Typed Roman reads ALA-LC marks and IPA (ɓ ʄ ɗ ɠ), not the underlined ḇ ḏ g̱ j̱ (g̱h is Platts' غ).
  Devanagari ण stays n (गुण is گن). `urduGuessAscii` reads Arabic spellings (ة ۃ t, وٰ ā, ٱ أ إ ؤ, tanvīn, ى after zabar ā,
  a written zabar kept); `devToAscii` gives Hindi's inherent a by the same schwa rule (नैनन nainan, समझना samajhnā), ृ ri, ज्ञ gy,
  ः silent, anusvār n before a consonant after a short vowel. The Letters page writes each example's Roman from its ASCII at
  render; the test checks the Transliterator reads the example the same way.
- **Scan and the Transliterator share one input** (`src/js/18c-verse-shared.js`, `src/styles/workspace.css`; built so the two
  can merge into one Read | Scan page later): the input box (`.vi-box` > `.vi-input` + `.vi-clear` ✕, `viClear`; no resize grip,
  the ✕ shows once there is text), `viDetect` + `viBadgeHTML` (the "Read as" badge and its menu), `viGrow` (the
  textarea grows with its text), `viSamplesHTML` (Scan's empty-state cards: whole ghazals), `viLangDir`, `viScrollTo`. Scan's
  results: a quiet summary (the famous verse in the bahr and the pattern lead; the technical name in the script being read, the
  number and "paired bahr" in a muted line), then a bar with the fit count, ▶ Play the ghazal (`scanPlayAll`) and Couplets |
  Rhythm map (`scanView`, stored as `scanView`). The map (`rhythmMapData` from `lineExplain`, never a second scan) draws
  every misra in the legend's own marks; Play the ghazal lights its marks (`data-i` = syllable index). A misra that does not
  fit says which foot and why (`unfitWhy`, measured against its own bahr, its partner misra, or the bahr most misras share:
  `benchmarkSource`); no reading is suggested. Outline rail of couplets at ≥1260px (`renderScanRail`). On phones (<768px) Scan's
  lede is one line, "Read as" shows only once there is text, and a scanned text folds into a one-line bar (`scanChrome`,
  `scan-in-folded`; typing or Edit opens it, `scanEditIn`; Scan ▸ `scanGo` and `scanLoadText`, the one way text is put in the box, fold it), and
  the legend stops pinning. The Transliterator:
  One script | Interlinear (`trView`; One script side by side numbers the lines in both panes and tints the caret's line in both,
  the output scrolling to it; a click on an output line puts the caret there: `trGutter`, a transparent copy of the text over the
  box that wraps as it does, `trMarkLine`, `trOutClick`; Interlinear is full width and folds the input to a bar, `trEditInput`); on phones (<768px) Roman
  style and layout sit behind ⋯ (`trMore`) and the word panel is a sheet above the bottom nav (`tr-sheet-open`, `trKeepWordInView`), the input
  override (`trInput`), word drawer with how sure a reading is (`TR_TIER_SURE`), hand-offs `trScanHref` (a line typed in Roman or Devanagari goes to Scan as the Roman read, never as the Urdu written from it, which loses its short vowels) / `scanTranscribeHref`
  and Letters links for Punjabi / Saraiki letters (`trPaGroups`). Gate: `tests/workspace_logic.js`.
- Scan pins a vowel-less word (عشق) to the engine split its readings in Pritchett's verses agree on (`romanPins`, `19-scan.js`,
  passed as `scanLine` overrides; gated by `tests/benchmark.js` `meter.pasted*`). The engine itself is unchanged.
- The Devanagari parser drops a word-initial ʿain before parsing (patch at `p_hi` in `pritchett_scripts/ghalib.js`: इश्क़, not िश्क़);
  the shipped corpora's stored `hi` was repaired to match (`scripts/fix_hi_ain.js`).
- Couplet and signature-verse lines shrink to stay on one line (`fitVerseLines`, `--vfit`, floor 0.62), alongside `fitChipRows`
  (syllable rows; floor `--fit-floor` 0.7, 0.6 on phones, where the tiles also lose their padding and labels stop at 10px).
- There is no site footer: How to use, Letters, About and the Handbook credit sit at the top of the ☰ Settings & help sheet
  (`src/body/settings.html`), one place for every page.
- Only the view the router marked `.on` is drawn (`base.css`): the scripts come last in an
  8 MB page, so a reload used to paint Home first. Don't add an early `<script>`: tests load the page by its first scripts.
- Navigating away stops playback (`pbCancel`). Last route is stored under `lastRoute`.
- Persistence is `store` / `localStorage`: script, theme, settings (voice, tempo, foot gap, drum, ASCII; the sound layers
  `voiceOn`/`melodyOn`/`tabla`/`drone`/`pulse`, `gapOn`, `taal`, `taalEnd`, `ball`; Tarannum's options, `src/js/15b-tarannum.js`), `lastRoute`,
  per-tab last sub-tab, `stats`, `poetLang` (Ghazals language filter).

## Gotchas

- `setScriptMode` must re-render every mounted verse view (meter labels, lists, reader, drills, filter options). Script
  switching must not change scroll position.
- `test_runtime.py` runs the inline scripts in a sandbox with a mocked `getElementById`. New code must tolerate missing
  elements (guard `$()` results).
- Meter ids mix numbers, arrays (`[14,15]`) and strings (`R1…R12`, `H`). Normalise to strings in filter and label code.
- `handleRoute` hides every `<section>` on the page when the route changes: markup inside a view uses `<div>`, never
  `<section>` (the Letters groups vanished on their own jump buttons). In-page jumps are a query (`?g=`), not a `#id` anchor.
- Prefer a verse's **stored Roman** over `urduToRoman`, which is a letter map that cannot see short vowels
  (`ban` → `bn`). Use `wordRomanMap(line, res)` or the corpus `ro` field; for a line without one (526 of the poets' lines, Iqbal's most)
  `getLineText(line, 'ro')`, which reads it with Scan's word reader.
- Scan edits are a learner exercise, judged against the **original** bahr, even if the edited line fits another meter.
  Any new validator rule must cite a handbook section.
- Every `.btn` and tag already has a flat style; adding a one-off high-specificity override (especially in
  `#weight-section` / `#meter-section` / `#ghazals-section`) will fight it. Edit the shared rule instead.

## Out of scope (parked)

- Tap / Echo a bahr and tap-to-scan: code kept reachable at `#/lab/tap`, not linked, not deleted.
- Nastaliq web font embedding (Noto Nastaliq Urdu is large); currently relies on installed fonts.
- Rhythm roll and the meter map (kept on disk in `features/`, not in the app).
