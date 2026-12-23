/**
 * What a shared link may do to the state (js/settingsSchema.js).
 *
 * Run with:  node --test tests/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeSettings, wrapRotation } from '../js/settingsSchema.js';
import { progressions, modes } from '../js/modules/musicTheory.js';

const CURRENT = {
    pattern: { steps: 16, hits: 10, rotation: 10 },
    chordPattern: { steps: 16, hits: 4, rotation: 0 }
};
const clean = raw => sanitizeSettings(raw, CURRENT);

/** What collectSettings() saves for a page nobody has touched. */
const DEFAULTS = {
    gm: 'template', key: 0, mode: 'Major', prog: 'I—V—vi—IV—I—V—iii—IV', pg: 'Pop/Rock',
    h: 10, st: 16, rot: 10, oct: 1, ano: 'up', fr: false, tr: 0,
    bpm: 120, bpc: 1, hum: 0, sw: 0, pm: 'arpeggio',
    ha: 70, hv: 0, rv: 0, vl: 'smooth', com: 'harmonic', ss: 0, sd: 'up',
    cse: true, csl: true, csh: 4, css: 16, csr: 0,
    vel: { mode: 'fixed', fixed: 100, randomMin: 60, randomMax: 110, curveType: 'linear-ascending', curveMin: 60, curveMax: 120 },
    gate: { mode: 'fixed', fixed: 0.8, randomMin: 0.5, randomMax: 0.9, curveType: 'linear-ascending', curveMin: 0.3, curveMax: 0.95 },
    sync: false, out: 'midi:4F0C1A', wave: 'sawtooth',
    sq: { m: 'root-melody', pl: 4, lk: false, rm: 'ascending', cf: 'clockwise', vlo: 'smooth' }
};

test('settings the page itself saves come back unchanged', () => {
    assert.deepEqual(clean(DEFAULTS), DEFAULTS);
    assert.equal(clean({ key: '7' }).key, 7, 'the key is saved as the dropdown\'s string');
});

test('every template and mode name of the catalogue is let through', () => {
    for (const { value } of Object.values(progressions).flat()) assert.equal(clean({ prog: value }).prog, value);
    for (const mode of Object.values(modes).flat()) assert.equal(clean({ mode }).mode, mode);
});

test('markup never reaches the velocity and gate panels', () => {
    // Regression: these objects were merged as they came and written into
    // innerHTML, so a link could run a script on the page's origin.
    const evil = '<img src=x onerror=alert(1)>';
    const fields = ['mode', 'fixed', 'randomMin', 'randomMax', 'curveType', 'curveMin', 'curveMax'];
    const all = Object.fromEntries(fields.map(f => [f, evil]));
    const result = clean({ vel: all, gate: all, sq: { m: evil, rm: evil, cf: evil, vlo: evil }, sd: evil, vl: evil, com: evil, pm: evil, gm: evil });
    assert.deepEqual(result, { vel: {}, gate: {}, sq: {} });
    assert.deepEqual(clean({ vel: { fixed: { toString: 'x' }, extra: evil } }).vel, {}, 'neither objects nor unknown fields');
});

test('numbers are held within their control\'s range', () => {
    // Regression: ten million steps, or a tempo of zero, hung the tab.
    const high = clean({ st: 1e7, oct: 1e6, bpm: 1e5, css: 1e7, hum: 999, ss: 999, sw: 999, tr: 40, sq: { pl: 1e6 }, vel: { fixed: 999 }, gate: { fixed: 50 } });
    assert.deepEqual([high.st, high.oct, high.bpm, high.css, high.hum, high.ss, high.sw, high.tr, high.sq.pl, high.vel.fixed, high.gate.fixed],
        [32, 4, 240, 32, 50, 100, 100, 3, 16, 127, 1]);
    const low = clean({ st: -4, oct: 0, bpm: 0, css: 0, tr: -40, sq: { pl: 0 }, vel: { fixed: 0 }, gate: { fixed: 0 } });
    assert.deepEqual([low.st, low.oct, low.bpm, low.css, low.tr, low.sq.pl, low.vel.fixed, low.gate.fixed], [1, 1, 40, 1, -3, 2, 1, 0.1]);
});

test('what is not a number is dropped, and leaves the present value alone', () => {
    for (const bad of ['', 'fast', null, NaN, Infinity, [], {}, true]) {
        assert.equal('bpm' in clean({ bpm: bad }), false, String(bad));
    }
    assert.equal('bpc' in clean({ bpc: 3 }), false, 'three bars per chord is not on offer');
    assert.equal(clean({ bpm: 98.7 }).bpm, 98);
});

test('hits and rotation fit the steps, whichever of the three a link gives', () => {
    const rhythm = raw => { const c = clean(raw); return [c.st, c.h, c.rot]; };
    assert.deepEqual(rhythm({ st: 4 }), [4, 4, 2], 'the present 10 hits and rotation of 10, in 4 steps');
    assert.deepEqual(rhythm({ h: 30 }), [16, 16, 10]);
    assert.deepEqual(rhythm({ rot: 18 }), [16, 10, 2], 'a rotation wraps, and sounds the same');
    assert.deepEqual(rhythm({ st: 8, h: 0, rot: -1 }), [8, 1, 7]);
    const chords = clean({ css: 8, csh: 12 });
    assert.deepEqual([chords.css, chords.csh, chords.csr], [8, 8, 0]);
    assert.equal('st' in clean({ bpm: 100 }), false, 'nothing given, nothing set');
    assert.equal(wrapRotation(-3, 8), 5);
});

test('anything that is not a settings object restores nothing', () => {
    for (const raw of [null, undefined, 0, 'x', [], [1, 2], true]) assert.deepEqual(clean(raw), {});
});
