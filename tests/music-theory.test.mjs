/**
 * Voicing helpers in musicTheory.js.
 *
 * musicTheory.js is inherited verbatim from the Chord Progression Generator
 * (README, "Inherited code") and is never changed here, so these tests pin
 * behaviour rather than drive changes: a sync that alters a voicing fails
 * here. The generator bounds both searches to one octave, so a NaN note no
 * longer hangs the page; persistence.js still refuses a key no option offers.
 *
 * Run with:  node --test tests/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { applyCloseVoicing, applySpreadVoicing } from '../js/modules/musicTheory.js';

test('close voicing stacks each pitch class just above the previous note', () => {
    assert.deepEqual(applyCloseVoicing([60, 64, 67]), [60, 64, 67]);
    // E5 and G4 above C4: G is placed first, then the next E above it.
    assert.deepEqual(applyCloseVoicing([60, 76, 67]), [60, 67, 76]);
    assert.deepEqual(applyCloseVoicing([]), []);
});

test('spread voicing places voices a fifth, then fourths, above the bass', () => {
    assert.deepEqual(applySpreadVoicing([60, 64, 67]), [60, 76, 79]);
    assert.deepEqual(applySpreadVoicing([60, 64]), [60, 64]);
});

test('a note that is not a number does not hang either search', () => {
    // A key restored as NaN once froze the tab in the close-voicing loop.
    assert.equal(applyCloseVoicing([Number.NaN, 64, 67]).length, 3);
    assert.equal(applySpreadVoicing([Number.NaN, 64, 67]).length, 3);
});
