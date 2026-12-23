/**
 * The palette adapter (js/palette.js) and the text lookup (js/locale.js).
 *
 * palette.js turns the generator's 16-pad grids (generation.js, inherited)
 * into the chords the sequencer and the grid read. These tests sweep every
 * template and mode of the generator's catalogue, so a sync that changes the
 * catalogue or the pad shape fails here rather than in the browser.
 *
 * Run with:  node --test tests/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loadLocale, setLocale, has, t } from '../js/locale.js';
import {
    keyName, buildPalettes, describePads, progressionGroups, modeGroups,
    matcherQualities, requirementName, matcherSuggestions
} from '../js/palette.js';

const EN = JSON.parse(readFileSync(new URL('../locales/en.json', import.meta.url), 'utf8'));
setLocale(EN);

const FAMILIES = new Set(['major', 'minor', 'dominant', 'diminished', 'augmented', 'suspended']);

function assertChord(chord, where) {
    assert.ok(Array.isArray(chord.notes) && chord.notes.length >= 2, `${where}: notes`);
    for (const n of chord.notes) assert.ok(Number.isInteger(n) && n >= 0 && n <= 127, `${where}: note ${n}`);
    assert.equal(typeof chord.name, 'string', `${where}: name`);
    assert.ok(chord.name.length > 0, `${where}: empty name`);
    assert.ok(chord.symbol, `${where}: numeral`);
    assert.ok(FAMILIES.has(chord.family), `${where}: family ${chord.family}`);
    assert.equal(chord.noteNames.length, chord.notes.length, `${where}: spelled notes`);
    assert.equal(chord.extrapolated, !chord.isProgressionChord, `${where}: flags`);
    assert.ok(chord.notes.some(n => n % 12 === chord.root), `${where}: root ${chord.root} is not in the chord`);
}

test('colours are measured from the tonic, which need not be on pad 1', () => {
    const symbolOf = v => v.chords[v.tonicIndex].symbol;
    const build = (progression, category) => buildPalettes({ key: 2, mode: 'Major', progression, category, generationMode: 'template' });
    for (const v of build('ii—V—I')) assert.match(symbolOf(v), /^I(?![IV])/, v.name);
    for (const v of build('vi—IV—I—V')) assert.match(symbolOf(v), /^I(?![IV])/, v.name);
    for (const mode of ['Dorian', 'Whole Tone']) {
        const [v] = buildPalettes({ key: 0, mode, generationMode: 'scale' });
        assert.equal(v.tonicIndex, 0, mode);
    }
});

test('the root is stated, whatever the inversion', () => {
    const inKey = (key, i) => buildPalettes({ key, mode: 'Major', progression: 'I—V—vi—IV', generationMode: 'template' })
        .map(variant => variant.chords[i].root);
    for (let key = 0; key < 12; key++) {
        [0, 7, 9, 5].forEach((degree, i) => {
            for (const root of inKey(key, i)) assert.equal(root, (key + degree) % 12, `key ${key}, pad ${i + 1}`);
        });
    }
});

// ---------------------------------------------------------------------------
// locale.js
// ---------------------------------------------------------------------------

test('t() fills placeholders, keeps unknown ones and returns the key on a miss', () => {
    setLocale({ a: { b: 'Chords 1-{{count}}, then {{next}} and {{other}}' }, n: { list: [1, 2] } });
    assert.equal(t('a.b', { count: 4, next: 5 }), 'Chords 1-4, then 5 and {{other}}');
    assert.equal(t('a.missing'), 'a.missing');
    assert.equal(t('nowhere.at.all'), 'nowhere.at.all');
    assert.deepEqual(t('n.list'), [1, 2]);
    assert.equal(has('a.b'), true);
    assert.equal(has('a.c'), false);
    setLocale(EN);
});

test('loadLocale() reads the file and rejects an HTTP error', async () => {
    const saved = globalThis.fetch;
    try {
        globalThis.fetch = async () => ({ ok: true, json: async () => ({ greeting: 'hello' }) });
        await loadLocale('x.json');
        assert.equal(t('greeting'), 'hello');

        globalThis.fetch = async () => ({ ok: false, status: 404 });
        await assert.rejects(loadLocale('missing.json'), /HTTP 404/);
    } finally {
        globalThis.fetch = saved;
        setLocale(EN);
    }
});

// ---------------------------------------------------------------------------
// Dropdowns
// ---------------------------------------------------------------------------

test('the template dropdown lists the whole catalogue, grouped by genre', () => {
    const groups = progressionGroups();
    assert.ok(groups.length >= 20, `${groups.length} genres`);
    let count = 0;
    for (const g of groups) {
        assert.notEqual(g.label, `progressionCategories.${g.genre}`, `${g.genre} has a label`);
        for (const o of g.options) {
            count++;
            assert.ok(o.value && o.text, `${g.genre}: option`);
        }
    }
    assert.ok(count >= 150, `${count} templates`);
    const pop = groups.flatMap(g => g.options).find(o => o.value === 'I—V—vi—IV');
    assert.ok(pop, 'the axis progression is listed');
    assert.match(pop.text, /\(.+\)$/, 'with its nickname');
});

test('the mode dropdown lists every mode with its name', () => {
    const groups = modeGroups();
    const options = groups.flatMap(g => g.options);
    assert.ok(options.length >= 30, `${options.length} modes`);
    assert.ok(options.some(o => o.value === 'Major'));
    assert.ok(options.some(o => o.value === 'Dorian'));
    for (const g of groups) assert.notEqual(g.label, `modeCategories.${g.category}`);
});

test('keyName() names keys 0-11 and falls back to C', () => {
    assert.equal(keyName(0), 'C');
    assert.equal(keyName(7), 'G');
    assert.equal(keyName(99), 'C');
});

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

test('every template gives 16 playable chords per variant, in three keys', () => {
    for (const g of progressionGroups()) {
        for (const o of g.options) {
            for (const key of [0, 6, 11]) {
                const variants = buildPalettes({
                    key, mode: 'Major', progression: o.value, category: g.genre, generationMode: 'template'
                });
                assert.ok(variants.length >= 1, `${o.value}: variants`);
                for (const v of variants) {
                    const where = `${o.value} in ${keyName(key)}, ${v.name}`;
                    assert.equal(v.chords.length, 16, where);
                    v.chords.forEach((c, i) => assertChord(c, `${where}, pad ${i + 1}`));
                    assert.ok(v.baseChordCount >= 1, `${where}: no progression pad`);
                    assert.ok(v.progressionChords.length >= 1, `${where}: written progression`);
                    for (const c of v.progressionChords) assert.ok(c.notes.length >= 2 && c.symbol, where);
                }
            }
        }
    }
});

test('the written progression keeps repeats and borrows the pads\' voicings', () => {
    const [smooth] = buildPalettes({
        key: 0, mode: 'Major', progression: 'I—V—vi—IV—I—V—iii—IV', generationMode: 'template'
    });
    assert.deepEqual(smooth.progressionChords.map(c => c.symbol), ['I', 'V', 'vi', 'IV', 'I', 'V', 'iii', 'IV']);
    for (const c of smooth.progressionChords) {
        const pad = smooth.chords.find(p => p.isProgressionChord && p.symbol === c.symbol);
        assert.deepEqual(c.notes, pad.notes, c.symbol);
    }
    assert.equal(smooth.chords[0].name, 'C');
    assert.equal(smooth.chords[0].family, 'major');
    assert.ok(smooth.chords[0].description.length > 0, 'role text');
});

test('variants carry the generator\'s style names and descriptions', () => {
    const variants = buildPalettes({ key: 0, mode: 'Major', progression: 'ii—V—I', generationMode: 'template' });
    const names = variants.flatMap(v => v.name.split(' + '));
    for (const n of names) assert.ok(has(`variants.${n}.tooltip`), n);
    for (const v of variants) assert.ok(!v.description.includes('variants.'), v.description);
});

test('every mode gives 16 chords in Scale Mode, one per degree first', () => {
    for (const g of modeGroups()) {
        for (const o of g.options) {
            const [v] = buildPalettes({ key: 2, mode: o.value, progression: '', generationMode: 'scale' });
            assert.equal(v.chords.length, 16, o.value);
            v.chords.forEach((c, i) => assertChord(c, `${o.value}, pad ${i + 1}`));
            assert.equal(v.progressionChords.length, v.baseChordCount, o.value);
        }
    }
    const [major] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale' });
    assert.equal(major.baseChordCount, 7);
    assert.deepEqual(major.progressionChords.map(c => c.symbol), ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    const [whole] = buildPalettes({ key: 0, mode: 'Whole Tone', progression: '', generationMode: 'scale' });
    assert.equal(whole.baseChordCount, 6);
});

test('a template the generator cannot parse throws, for the caller to catch', () => {
    assert.throws(() => buildPalettes({ key: 0, mode: 'Major', progression: 'nonsense', generationMode: 'template' }));
});

// ---------------------------------------------------------------------------
// The line under the grid
// ---------------------------------------------------------------------------

test('describePads() says which pads come from the progression', () => {
    const hint = t('variants.chordDistanceHint');

    const [pop] = buildPalettes({ key: 0, mode: 'Major', progression: 'I—V—vi—IV—I—V—iii—IV', generationMode: 'template' });
    assert.equal(describePads(pop, 'template'), t('variants.progressionClarification', { count: 8, next: 9 }) + hint);

    const [blues] = buildPalettes({ key: 0, mode: 'Major', progression: '12-bar-blues', generationMode: 'template' });
    const flagged = blues.chords.map((c, i) => (c.isProgressionChord ? i + 1 : 0)).filter(Boolean);
    const contiguous = flagged.every((n, i) => n === i + 1);
    if (!contiguous) assert.match(describePads(blues, 'template'), /^Pads \d+(-\d+)?(, \d+(-\d+)?)* from progression, the others extrapolated\. /);

    const [scale] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale' });
    assert.equal(describePads(scale, 'scale'),
        'Pads 1-7: one chord on each degree of the scale, 8-16: more chords from it. ' + hint);

    const sparse = { chords: [{ isProgressionChord: true }, {}, { isProgressionChord: true }, { isProgressionChord: true }, {}] };
    assert.equal(describePads(sparse, 'template'), 'Pads 1, 3-4 from progression, the others extrapolated. ' + hint);
    assert.equal(describePads({ chords: [{}, {}] }, 'template'), hint);
    assert.equal(describePads({ chords: [{}, {}], baseChordCount: 2 }, 'scale'), hint);
});

test('without the locale file the page shows plain names, never raw keys', () => {
    setLocale({});
    try {
        const groups = progressionGroups();
        assert.equal(groups[0].label, groups[0].genre);
        assert.ok(groups[0].options.every(o => o.text === o.value && o.title === ''));
        const modeGroup = modeGroups()[0];
        assert.equal(modeGroup.label, modeGroup.category);

        const [pop] = buildPalettes({ key: 0, mode: 'Major', progression: 'I—V—vi—IV—I—V—iii—IV', generationMode: 'template' });
        assert.equal(pop.description, '');
        assert.equal(pop.chords[0].description, '');
        assert.equal(describePads(pop, 'template'), 'Pads 1-8 from progression, the others extrapolated. ');

        const [scale] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale' });
        assert.equal(scale.name, 'Scale');
        assert.equal(scale.description, '');
    } finally {
        setLocale(EN);
    }
});

// ---------------------------------------------------------------------------
// Chord Matcher
// ---------------------------------------------------------------------------

const req = (note, quality) => ({ note, quality });

test('the matcher offers every quality the generator understands, in its menu order', () => {
    const qualities = matcherQualities();
    assert.deepEqual(qualities.map(q => q.value),
        ['major', 'minor', 'dim', 'aug', 'sus2', 'sus4', '6', 'm6', '7', 'maj7', 'm7', 'm7b5', 'dim7', 'mMaj7']);
    assert.equal(qualities.find(q => q.value === '7').text, 'Dominant 7');
    setLocale({});
    try {
        assert.equal(matcherQualities()[0].text, 'major');
    } finally {
        setLocale(EN);
    }
});

test('entered chords are named as the generator names them', () => {
    assert.equal(requirementName(req('F', 'major')), 'F');
    assert.equal(requirementName(req('C#', 'm7')), 'C#m7');
    assert.equal(requirementName(req('A', 'm7b5')), 'Am7b5');
    assert.equal(requirementName(req('C', 'unknown')), 'Cunknown');
});

test('suggestions are the keys and modes that hold every entered chord', () => {
    assert.deepEqual(matcherSuggestions([]), []);

    const groups = matcherSuggestions([req('C', 'major'), req('F', 'major'), req('G', 'major')]);
    const modesOf = name => groups.find(g => g.name === name)?.modes ?? [];
    assert.ok(modesOf('C').includes('Major'));
    assert.ok(modesOf('A').includes('Minor'));
    assert.ok(modesOf('D').includes('Dorian'));
    assert.ok(modesOf('G').includes('Mixolydian'));
    // G major has F♯, F major has B♭: neither holds all three chords.
    assert.ok(!modesOf('G').includes('Major'));
    assert.ok(!modesOf('F').includes('Major'));
    for (const g of groups) assert.equal(keyName(g.key), g.name, 'key index matches the dropdown');

    // Adding a chord can only narrow the list.
    const narrower = matcherSuggestions([req('C', 'major'), req('F', 'major'), req('G', 'major'), req('B', 'dim')]);
    const count = gs => gs.reduce((n, g) => n + g.modes.length, 0);
    assert.ok(count(narrower) < count(groups));
    for (const g of narrower) for (const m of g.modes) assert.ok(groups.find(x => x.key === g.key).modes.includes(m), `${g.name} ${m}`);

    assert.deepEqual(matcherSuggestions([req('C', 'major'), req('C#', 'major'), req('D', 'major')]), []);
    assert.deepEqual(matcherSuggestions([req('H', 'major')]), []);
});

test('entered chords reach the palette, where the generator flags them', () => {
    const [scale] = buildPalettes({
        key: 0, mode: 'Major', progression: '', generationMode: 'scale',
        chordRequirements: [req('A', 'minor'), req('G', 'major')]
    });
    assert.deepEqual(scale.chords.filter(c => c.isChordMatcherChord).map(c => c.name).sort(), ['Am', 'G']);

    const [palette] = buildPalettes({
        key: 0, mode: 'Major', progression: 'I—V—vi—IV—I—V—iii—IV', generationMode: 'template',
        chordRequirements: [req('D', 'minor')]
    });
    const flagged = palette.chords.filter(c => c.isChordMatcherChord);
    assert.equal(flagged.length, 1);
    assert.equal(flagged[0].name, 'Dm');

    const [plain] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale' });
    assert.ok(plain.chords.every(c => !c.isChordMatcherChord));
});

// The generator's spec 19: every entered chord is placed, compared by sound.

test('every entered chord is on every palette variant, whatever its root', () => {
    // Am and G are in the progression; E♭ and A♭aug are off C's major scale
    const entered = [req('A', 'minor'), req('G', 'major'), req('E', '7'), req('B', 'dim'), req('D#', 'major'), req('G#', 'aug')];
    const variants = buildPalettes({ key: 0, mode: 'Major', progression: 'I—V—vi—IV', generationMode: 'template', chordRequirements: entered });
    assert.ok(variants.length >= 1);
    for (const variant of variants) {
        const flagged = variant.chords.filter(c => c.isChordMatcherChord);
        assert.deepEqual(flagged.map(c => c.name).sort(), ['Abaug', 'Am', 'Bdim', 'E7', 'Eb', 'G'], variant.name);
        // A chord the progression plays is flagged where it stands, not repeated
        assert.deepEqual(flagged.filter(c => c.isProgressionChord).map(c => c.name).sort(), ['Am', 'G'], variant.name);
        assert.equal(variant.chords.filter(c => c.name === 'G').length, 1, variant.name);
        assert.equal(flagged.find(c => c.name === 'Eb').symbol, '♭III', variant.name);
    }
});

test('the Jazz style leaves an entered chord as entered', () => {
    const variants = buildPalettes({ key: 0, mode: 'Major', progression: 'I—V—vi—IV', generationMode: 'template', chordRequirements: [req('E', 'minor')] });
    for (const variant of variants) {
        const flagged = variant.chords.filter(c => c.isChordMatcherChord);
        assert.deepEqual(flagged.map(c => c.name), ['Em'], variant.name);
    }
});

test('entering a chord never changes how a style plays the progression', () => {
    // Hotel California: the Jazz style plays its iv, on pad 7, as Fm7
    const palettes = requirements => buildPalettes({ key: 0, mode: 'Major', progression: 'i—V—♭VII—IV—♭VI—♭III—iv—V', category: 'Pop/Rock', generationMode: 'template', chordRequirements: requirements });
    const progressionOf = variant => variant.chords.filter(c => c.isProgressionChord).map(c => `${c.name} ${c.notes}`);
    const plain = palettes([]);
    const jazz = variants => variants.find(v => v.name.split(' + ').includes('Jazz'));
    assert.equal(jazz(plain).chords[6].name, 'Fm7');
    for (const entered of [[req('F', 'minor')], [req('F', 'm7')], [req('G#', '6')]]) {
        const variants = palettes(entered);
        for (const variant of variants) {
            const same = plain.find(v => v.name.split(' + ').some(style => variant.name.split(' + ').includes(style)));
            assert.deepEqual(progressionOf(variant), progressionOf(same), `${variant.name} with ${requirementName(entered[0])}`);
        }
        const flagged = jazz(variants).chords.filter(c => c.isChordMatcherChord);
        if (entered[0].quality === 'minor') {
            // Fm is written, not played: it gets a pad of its own
            assert.deepEqual(flagged.map(c => [c.name, c.isProgressionChord]), [['Fm', false]]);
        } else {
            // Fm7, or G♯6 which sounds it, is flagged on the progression's Fm7
            assert.deepEqual(flagged.map(c => [c.name, c.isProgressionChord]), [['Fm7', true]]);
            assert.deepEqual(jazz(variants).chords.map(c => c.name), jazz(plain).chords.map(c => c.name));
        }
    }
});

test('up to eight entered chords always fit beside the progression', () => {
    // Eight chords, none of them in this eight-chord progression
    const entered = [req('D', 'minor'), req('D', '7'), req('B', 'dim'), req('D#', 'major'), req('G#', 'major'),
        req('A#', 'major'), req('C#', 'm7'), req('F#', 'm7b5')];
    for (const variant of buildPalettes({ key: 0, mode: 'Major', progression: 'I—V—vi—IV—I—V—iii—IV', generationMode: 'template', chordRequirements: entered })) {
        assert.equal(variant.chords.length, 16, variant.name);
        const flagged = variant.chords.filter(c => c.isChordMatcherChord);
        assert.equal(flagged.length, 8, variant.name);
        assert.ok(flagged.every(c => !c.isProgressionChord), variant.name);
    }
});

test('Scale Mode places a chord the scale holds, never one it does not', () => {
    const plain = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale' })[0].chords;
    // Dsus4 (D G A) is in C major but not on its grid; E7 needs G♯
    const [scale] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale', chordRequirements: [req('D', 'sus4'), req('E', '7')] });
    assert.deepEqual(scale.chords.filter(c => c.isChordMatcherChord).map(c => c.name), ['Dsus4']);
    assert.ok(!scale.chords.some(c => c.name === 'E7'));
    // The triads on the seven degrees stay
    assert.deepEqual(scale.chords.slice(0, 7).map(c => c.name), plain.slice(0, 7).map(c => c.name));
    // Compared by sound: F6 is the Dm7 the grid already has, Dm6 its Bm7♭5
    const [f6] = buildPalettes({ key: 0, mode: 'Major', progression: '', generationMode: 'scale', chordRequirements: [req('F', '6'), req('D', 'm6')] });
    assert.deepEqual(f6.chords.filter(c => c.isChordMatcherChord).map(c => c.name), ['Dm7', 'Bm7b5']);
    assert.deepEqual(f6.chords.map(c => c.name), plain.map(c => c.name));
});
