/**
 * Chord Stab's chord patterns (js/chordProgressionSequencer.js).
 *
 * Run with:  node --test tests/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ChordProgressionSequencer, chordRoot } from '../js/chordProgressionSequencer.js';
import { buildPalettes } from '../js/palette.js';

const METHODS = ['random', 'circle-fifths', 'functional', 'root-melody', 'voice-leading'];

const chord = (name, root, notes) => ({ name, root, notes });
/** C, Am and F over a C bass, G over B: as the "Smooth" style voices them. */
const OVER_C = [
    chord('C', 0, [60, 64, 67]), chord('G', 7, [59, 62, 67]), chord('Am', 9, [60, 64, 69]), chord('F', 5, [60, 65, 69]),
    chord('C', 0, [64, 67, 72]), chord('C7', 0, [60, 64, 67, 70])
];

function sequencer(settings) {
    return Object.assign(new ChordProgressionSequencer(), settings);
}
const play = (seq, palette, n) => Array.from({ length: n }, () => palette[seq.getNextChord(palette)].name);
const palette = (key = 0, progression = 'I—V—vi—IV') => buildPalettes({ key, mode: 'Major', progression, generationMode: 'template' })[0].chords;

test('every method moves through its pattern, locked or not', () => {
    // Regression: unlocked, which is the default, the pattern was generated
    // again at each change and only its first chord was ever heard.
    for (const method of METHODS) {
        for (const lockPattern of [false, true]) {
            const heard = play(sequencer({ method, lockPattern, patternLength: 8 }), palette(), 24);
            assert.ok(new Set(heard).size >= 3, `${method}, ${lockPattern ? 'locked' : 'unlocked'}: ${heard.join(' ')}`);
        }
    }
});

test('a pattern plays to its end; then a lock repeats it, and no lock replaces it', () => {
    const chords = palette();
    const locked = sequencer({ method: 'random', lockPattern: true, patternLength: 6 });
    const first = play(locked, chords, 6);
    const pattern = locked.sequence;
    assert.deepEqual(play(locked, chords, 6), first);
    assert.equal(locked.sequence, pattern, 'locked: the same pattern');

    const free = sequencer({ method: 'random', lockPattern: false, patternLength: 6 });
    free.regenerate(chords);
    const shown = free.sequence;
    for (let i = 0; i < 6; i++) assert.equal(free.getNextChord(chords), shown[i], 'what the preview shows is what plays');
    free.getNextChord(chords);
    assert.notEqual(free.sequence, shown, 'unlocked: another one');
});

test('root melody and circle of fifths follow the root, not the bass', () => {
    // Regression: C, Am and F over C all counted as C.
    const names = (method, extra = {}) => play(sequencer({ method, patternLength: 4, ...extra }), OVER_C, 4);
    assert.deepEqual(names('root-melody'), ['C', 'F', 'G', 'Am']);
    assert.deepEqual(names('root-melody', { rootMelodyPattern: 'descending' }), ['Am', 'G', 'F', 'C']);
    assert.deepEqual(names('circle-fifths'), ['C', 'G', 'Am', 'F']);
    assert.equal(chordRoot({ notes: [59, 62, 67] }), 11, 'without a stated root, the lowest note');
});

test('a root melody keeps its shape in every key', () => {
    const shape = key => {
        const chords = palette(key);
        const seq = sequencer({ method: 'root-melody', patternLength: 6 });
        return Array.from({ length: 6 }, () => (chordRoot(chords[seq.getNextChord(chords)]) - key + 12) % 12);
    };
    const inC = shape(0);
    assert.equal(inC[0], 0, 'from the first chord');
    for (let key = 1; key < 12; key++) assert.deepEqual(shape(key), inC, `key ${key}`);
});

test('voice leading does not swing between two pads that hold the same chord', () => {
    const heard = play(sequencer({ method: 'voice-leading', patternLength: 4 }), OVER_C, 4);
    assert.equal(new Set(heard).size, 4, heard.join(' '));
    const pair = [OVER_C[0], OVER_C[4]];
    assert.deepEqual(play(sequencer({ method: 'voice-leading', patternLength: 3 }), pair, 3), ['C', 'C', 'C'], 'one chord only: no crash');
});

test('small and empty palettes are survived by every method', () => {
    for (const method of METHODS) {
        for (const voiceLeadingOptimization of ['smooth', 'interesting', 'contrasting']) {
            const seq = sequencer({ method, voiceLeadingOptimization });
            assert.equal(seq.getNextChord([]), 0, method);
            for (const size of [1, 2, 3]) {
                seq.regenerate(OVER_C.slice(0, size));
                for (let i = 0; i < 9; i++) assert.ok(seq.getNextChord(OVER_C.slice(0, size)) < size, method);
            }
        }
    }
});

test('a random walk stays among the roots, however few', () => {
    // Regression: a step of three down from the first of two roots left the list
    for (const count of [1, 2, 3]) {
        for (let run = 0; run < 50; run++) {
            const heard = play(sequencer({ method: 'root-melody', rootMelodyPattern: 'random-walk', patternLength: 16 }), OVER_C.slice(0, count), 16);
            assert.ok(heard.every(Boolean));
        }
    }
});

test('the preview names chords, and promises a loop only when there is one', () => {
    const seq = sequencer({ method: 'root-melody', patternLength: 4 });
    seq.regenerate(OVER_C);
    assert.equal(seq.getPreviewString(OVER_C), 'C → F → G → Am → …');
    seq.lockPattern = true;
    assert.equal(seq.getPreviewString(OVER_C), 'C → F → G → Am → (loop)');
});

test('the worker\'s sequencer takes over the page\'s pattern, without losing its place in it', () => {
    const page = sequencer({ method: 'random', patternLength: 5 });
    page.regenerate(OVER_C);
    const worker = new ChordProgressionSequencer();
    worker.applySettings(page.exportSettings());
    assert.deepEqual(worker.sequence, page.sequence);
    assert.equal(worker.method, 'random');

    worker.getNextChord(OVER_C);
    worker.getNextChord(OVER_C);
    page.lockPattern = true;
    worker.applySettings(page.exportSettings());
    assert.equal(worker.lockPattern, true);
    assert.equal(worker.sequencePosition, 2, 'same pattern: carries on');

    page.sequence = [3, 2, 1];
    worker.applySettings(page.exportSettings());
    assert.equal(worker.getNextChord(OVER_C), 3, 'another pattern: from its start');
});
