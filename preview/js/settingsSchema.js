/**
 * What a saved or shared settings object may hold.
 *
 * Settings come from outside: a ?c= link can be written by anyone, and
 * localStorage keeps whatever an earlier link put there. sanitizeSettings()
 * is the only way in. It copies the known fields into a new object, each one
 * checked against what its control can produce: numbers become numbers within
 * the control's range, choices must be on the list, anything else is dropped
 * and leaves the current value alone. No DOM, so it runs under node --test.
 *
 * Two reasons for the strictness. The velocity and gate panels write their
 * values into HTML, so a string there was a script injection. And the
 * sequencer trusts its state: ten million steps or a tempo of zero hung the tab.
 */

const CURVES = ['linear-ascending', 'linear-descending', 'exponential', 'logarithmic', 'sinusoidal', 'triangle'];
const VALUE_MODES = ['fixed', 'random', 'curve'];

/** A finite number, from a number or a numeric string; undefined otherwise. */
function number(value) {
    if (typeof value === 'string' && value.trim() !== '') value = Number(value);
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const real = (min, max) => value => {
    const n = number(value);
    return n === undefined ? undefined : clamp(n, min, max);
};
const integer = (min, max) => value => {
    const n = number(value);
    return n === undefined ? undefined : clamp(Math.trunc(n), min, max);
};
const oneOf = choices => value => (choices.includes(value) ? value : undefined);
const oneOfNumbers = choices => value => oneOf(choices)(number(value));
const boolean = value => (value == null ? undefined : Boolean(value));
// Names of catalogue entries, ports and waveforms: the control they are for
// refuses a value it does not list (persistence.js, setVal).
const text = value => (typeof value === 'string' && value.length <= 200 ? value : undefined);

/** Apply a field-by-field schema, leaving out what is missing or refused. */
function pick(source, schema) {
    const out = {};
    for (const [field, check] of Object.entries(schema)) {
        const value = check(source[field]);
        if (value !== undefined) out[field] = value;
    }
    return out;
}

const group = schema => value =>
    (value && typeof value === 'object' && !Array.isArray(value) ? pick(value, schema) : undefined);

const MAX_STEPS = 32;
const velocity = integer(1, 127);
const gate = real(0.1, 1);
const gateCurve = real(0.05, 1);

const SCHEMA = {
    // Generator
    gm: oneOf(['template', 'scale']),
    key: integer(0, 11), mode: text, prog: text, pg: text,
    // Pattern
    st: integer(1, MAX_STEPS), h: integer(1, MAX_STEPS), rot: number,
    oct: integer(1, 4), ano: text, fr: boolean, tr: integer(-3, 3),
    // Timing
    bpm: integer(40, 240), bpc: oneOfNumbers([1, 2, 4, 8]), hum: integer(0, 50), sw: integer(0, 100),
    // Playback and variation
    pm: oneOf(['arpeggio', 'stab']),
    ha: integer(0, 100), hv: integer(0, 100), rv: integer(0, 100),
    vl: oneOf(['smooth', 'far', 'none']), com: oneOf(['harmonic', 'inOrder']),
    ss: integer(0, 100), sd: oneOf(['up', 'down', 'alternating']),
    // Chord changes (stab mode)
    cse: boolean, csl: boolean,
    css: integer(1, MAX_STEPS), csh: integer(1, MAX_STEPS), csr: number,
    // Velocity and gate
    vel: group({
        mode: oneOf(VALUE_MODES), fixed: velocity, randomMin: velocity, randomMax: velocity,
        curveType: oneOf(CURVES), curveMin: velocity, curveMax: velocity
    }),
    gate: group({
        mode: oneOf(VALUE_MODES), fixed: gate, randomMin: gate, randomMax: gate,
        curveType: oneOf(CURVES), curveMin: gateCurve, curveMax: gateCurve
    }),
    sync: boolean,
    // Output
    out: text, wave: text,
    // Chord sequencer
    sq: group({
        m: oneOf(['random', 'circle-fifths', 'functional', 'root-melody', 'voice-leading']),
        pl: integer(2, 16), lk: boolean,
        rm: oneOf(['ascending', 'descending', 'up-down', 'down-up', 'converging', 'diverging', 'random-walk']),
        cf: oneOf(['clockwise', 'counter-clockwise', 'random']),
        vlo: oneOf(['smooth', 'interesting', 'contrasting'])
    })
};

/** A rotation within the pattern. It wraps, as the pattern does: 18 of 16 is 2. */
export function wrapRotation(rotation, steps) {
    return ((Math.trunc(rotation) % steps) + steps) % steps;
}

/**
 * Keep a pattern's three numbers consistent: a link may give any one of them
 * without the others, so each is checked against the steps that will apply.
 */
function fitPattern(clean, fields, current) {
    if (fields.every(field => clean[field] === undefined)) return;
    const [steps, hits, rotation] = fields;
    clean[steps] ??= current.steps;
    clean[hits] = clamp(clean[hits] ?? current.hits, 1, clean[steps]);
    clean[rotation] = wrapRotation(clean[rotation] ?? current.rotation, clean[steps]);
}

/**
 * @param {*} raw - The parsed link or saved object, whatever it is
 * @param {{pattern: Object, chordPattern: Object}} current - The steps, hits and
 *   rotation in force, for a link that gives only some of them
 * @returns {Object} Only known fields, each within its control's range
 */
export function sanitizeSettings(raw, current) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const clean = pick(raw, SCHEMA);
    fitPattern(clean, ['st', 'h', 'rot'], current.pattern);
    fitPattern(clean, ['css', 'csh', 'csr'], current.chordPattern);
    return clean;
}
