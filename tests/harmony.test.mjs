/**
 * Ouarpeggiator's own harmonic helpers (js/modules/harmony.js): the scoring
 * behind "Harmonic" chord sequencing and the voice-leading summary shown
 * while playing. The generator has no equivalent; they live here.
 *
 * Run with:  node --test tests/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
    countCommonTones,
    isCircleOfFifthsMovement,
    calculateHarmonicScore,
    selectNextChordHarmonically,
    analyzeVoiceLeading
} from '../js/modules/harmony.js';

const C = { notes: [60, 64, 67] };
const Am = { notes: [57, 60, 64] };
const F = { notes: [53, 57, 60] };
const G = { notes: [55, 59, 62] };
const Fs = { notes: [66, 70, 73] };

function withRandom(value, fn) {
    const saved = Math.random;
    Math.random = () => value;
    try { return fn(); } finally { Math.random = saved; }
}

test('common tones count shared pitch classes, octave apart or not', () => {
    assert.equal(countCommonTones(C.notes, Am.notes), 2);
    assert.equal(countCommonTones(C.notes, [72, 76, 79]), 3);
    assert.equal(countCommonTones(C.notes, Fs.notes), 0);
    assert.equal(countCommonTones(null, C.notes), 0);
});

test('root motion by fourth or fifth is circle-of-fifths motion', () => {
    assert.equal(isCircleOfFifthsMovement(60, 67), true);
    assert.equal(isCircleOfFifthsMovement(60, 65), true);
    assert.equal(isCircleOfFifthsMovement(60, 62), false);
    assert.equal(isCircleOfFifthsMovement(60, 60), false);
});

test('harmonic score rewards shared tones, small moves and fifths', () => {
    assert.equal(calculateHarmonicScore(C, null), 0);
    assert.equal(calculateHarmonicScore({}, C), 0);
    // Identical chord: all tones shared, no motion, no root movement.
    assert.equal(calculateHarmonicScore(C, C), 80);
    const toAm = calculateHarmonicScore(C, Am);
    const toFs = calculateHarmonicScore(C, Fs);
    assert.ok(toAm > toFs, `${toAm} > ${toFs}`);
    for (const s of [toAm, toFs, calculateHarmonicScore(C, G), calculateHarmonicScore(C, F)]) {
        assert.ok(s >= 0 && s <= 100, `${s}`);
    }
    assert.equal(calculateHarmonicScore({ notes: [] }, { notes: [] }), 40);
});

test('full adherence picks the best-scoring other chord', () => {
    const palette = [C, Fs, Am, G];
    const best = selectNextChordHarmonically(C, palette, 100, 0);
    assert.equal(best, 2, 'A minor shares two tones with C');
});

test('selection never repeats the current pad and stays in range', () => {
    const palette = [C, Am, F, G, Fs];
    for (const adherence of [0, 30, 70]) {
        for (const r of [0, 0.25, 0.5, 0.999]) {
            const i = withRandom(r, () => selectNextChordHarmonically(C, palette, adherence, 0));
            assert.ok(i >= 1 && i < palette.length, `adherence ${adherence}, random ${r}: ${i}`);
        }
    }
});

test('weighted selection favours better scores as adherence rises', () => {
    const palette = [C, Am, Fs];
    // Low random draws land on the first, best-scored entry.
    assert.equal(withRandom(0, () => selectNextChordHarmonically(C, palette, 90, 0)), 1);
    // A draw at the very top falls through to the last entry.
    assert.equal(withRandom(0.999999, () => selectNextChordHarmonically(C, palette, 90, 0)), 2);
});

test('degenerate palettes', () => {
    assert.equal(selectNextChordHarmonically(C, [], 50, 0), 0);
    assert.equal(selectNextChordHarmonically(C, null, 50, 0), 0);
    assert.equal(withRandom(0.6, () => selectNextChordHarmonically(null, [C, Am, F], 50, 0)), 1);
    // Only the current chord: nothing else to score, so the next index.
    assert.equal(selectNextChordHarmonically(C, [C], 50, 0), 0);
    // A draw beyond the total weight falls through to the best-scored chord.
    assert.equal(withRandom(1.5, () => selectNextChordHarmonically(C, [C, Am, Fs], 50, 0)), 1);
});

test('voice-leading summary', () => {
    assert.equal(analyzeVoiceLeading([], C.notes), null);
    assert.equal(analyzeVoiceLeading(C.notes, null), null);
    // C E G to A C E: C and E shared; voices move 3, 4 and 3 semitones down.
    assert.deepEqual(analyzeVoiceLeading(C.notes, Am.notes), { commonTones: 2, stepMotion: 0, smoothness: 2 });
    // C E G to C F A: C stays, E-F and G-A move by step.
    assert.deepEqual(analyzeVoiceLeading(C.notes, [60, 65, 69]), { commonTones: 1, stepMotion: 2, smoothness: 3 });
    assert.deepEqual(analyzeVoiceLeading([60], [72]), { commonTones: 1, stepMotion: 0, smoothness: 1 });
});
