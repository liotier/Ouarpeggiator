/**
 * Voicing helpers in musicTheory.js.
 *
 * musicTheory.js is shared with the AkaiMPC generator and is not changed here,
 * so these tests pin behaviour rather than drive changes. Both voicing
 * searches loop until they find a pitch class and never end on a NaN note:
 * callers must pass numbers (persistence.js refuses a key no option offers).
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
