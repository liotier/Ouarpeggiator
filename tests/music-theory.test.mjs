/**
 * Voicing helpers in musicTheory.js.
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

test('voicing terminates on notes that are not numbers', () => {
    // An out-of-range key used to make chord notes NaN, and the search for
    // the next matching pitch class then never ended, freezing the page.
    assert.equal(applyCloseVoicing([Number.NaN, Number.NaN, Number.NaN]).length, 3);
    assert.equal(applySpreadVoicing([Number.NaN, Number.NaN, Number.NaN]).length, 3);
});
