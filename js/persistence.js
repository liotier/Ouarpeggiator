/**
 * Persistence - localStorage + shareable URL
 *
 * Serializes the user's configuration (generator settings, Euclidean pattern,
 * timing, playback params, velocity/gate curves, chord sequencer settings) so
 * it survives reloads (localStorage) and can be shared via a link (?c=<json>).
 *
 * Runtime/position fields (isPlaying, tickCount, chordProgression, variants,
 * currentChordIndex, ...) are deliberately NOT persisted — only the "patch".
 *
 * applySettings() only writes state + control values (no heavy re-render); the
 * caller (main.initialize) runs the normal render sequence afterwards so the
 * restored values are drawn. Loading precedence: URL > localStorage > defaults.
 */

import { appState } from './appState.js';
import ChordProgressionSequencer from './chordProgressionSequencer.js';
import * as Audio from './modules/audio.js';
import * as MIDI from './midi.js';
import { sanitizeSettings } from './settingsSchema.js';

const LS_KEY = 'ouarpeggiator:settings:v1';
const SCHEMA_VERSION = 1;

// The output selector's saved value ('audio' | 'juno106' | 'midi:<port id>'),
// held until restoreOutputSelection() can match it against the device list.
let savedOutput = null;

// --- tiny DOM helpers (all null-safe) ---
const $ = id => document.getElementById(id);
// A <select> given a value that none of its options has shows nothing and
// reads back as '', which later becomes NaN (a crafted or corrupted link made
// chord voicing loop forever). Such a value is refused: the control keeps its
// current value and the caller is told, so state is not set to it either.
const setVal = (id, v) => {
    const e = $(id);
    if (!e || v == null) return false;
    if (e.tagName === 'SELECT' && ![...e.options].some(o => o.value === String(v))) return false;
    e.value = v;
    return true;
};
const setSpan = (id, v) => { const e = $(id); if (e && v != null) e.textContent = v; };
const setChecked = (id, v) => { const e = $(id); if (e) e.checked = !!v; };
const setMax = (id, v) => { const e = $(id); if (e && v != null) e.max = v; };
const setRadio = (name, val) =>
    document.querySelectorAll(`input[name="${name}"]`).forEach(e => { e.checked = e.value === String(val); });

// ============================================================================
// Collect
// ============================================================================

function collectSettings() {
    const s = appState;
    return {
        v: SCHEMA_VERSION,
        gm: s.generationMode,
        key: $('keySelect')?.value ?? s.key,
        mode: $('modeSelect')?.value ?? s.mode,
        prog: $('progressionSelect')?.value ?? s.progressionTemplate,
        // The genre it was chosen under: one template can head several
        // genres, and the genre chooses the extrapolated pads.
        pg: $('progressionSelect')?.selectedOptions[0]?.dataset.genre ?? s.progressionCategory,
        h: s.euclidean.hits, st: s.euclidean.steps, rot: s.euclidean.rotation,
        oct: s.octaveSpread,
        ano: s.arpNoteOrder, fr: s.freeRunning,
        tr: s.transposeOctaves,
        bpm: s.bpm, bpc: s.barsPerChord, hum: s.humanization, sw: s.swing,
        pm: s.playbackMode,
        ha: s.harmonicAdherence, hv: s.harmonicVariation, rv: s.rhythmicVariation, vl: s.voiceLeading,
        com: s.chordOrderMode,
        ss: s.strumSpeed, sd: s.strumDirection,
        cse: s.chordSequencing.enabled, csl: s.chordSequencing.stepsLocked,
        csh: s.chordSequencing.euclidean.hits, css: s.chordSequencing.euclidean.steps, csr: s.chordSequencing.euclidean.rotation,
        vel: s.velocity, gate: s.gate, sync: s.curveSyncRotation,
        // The selector value, not appState.outputMode: for MIDI only the
        // former names the port ('midi:<id>' vs. a bare 'midi').
        out: $('outputMode')?.value ?? s.outputMode,
        wave: $('synthWaveform')?.value,
        sq: {
            m: ChordProgressionSequencer.method,
            pl: ChordProgressionSequencer.patternLength,
            lk: ChordProgressionSequencer.lockPattern,
            rm: ChordProgressionSequencer.rootMelodyPattern,
            cf: ChordProgressionSequencer.circleFifthsDirection,
            vlo: ChordProgressionSequencer.voiceLeadingOptimization
        }
    };
}

// ============================================================================
// Apply (every field optional; only what sanitizeSettings() let through)
// ============================================================================

/** Each slider's field: the state it sets, its control, its label and how that reads. */
const SLIDER_FIELDS = [
    ['oct', 'octaveSpread', 'octaveSpread', 'octaveValue'],
    ['tr', 'transposeOctaves', 'transposeSlider', 'transposeValue', v => (v > 0 ? `+${v}` : String(v))],
    ['bpm', 'bpm', 'bpmSlider', 'bpmValue'],
    ['hum', 'humanization', 'humanization', 'humanizationValue'],
    ['sw', 'swing', 'swing', 'swingValue'],
    ['ha', 'harmonicAdherence', 'harmonicAdherence', 'harmonicAdherenceValue', v => `${v}%`],
    ['hv', 'harmonicVariation', 'harmonicVariation', 'harmonicValue', v => `${v}%`],
    ['rv', 'rhythmicVariation', 'rhythmicVariation', 'rhythmicValue', v => `${v}%`],
    ['ss', 'strumSpeed', 'strumSpeed', 'strumSpeedValue']
];

/** Each radio group's field and the state it sets. */
const RADIO_FIELDS = [
    ['bpc', 'barsPerChord'], ['vl', 'voiceLeading'], ['com', 'chordOrderMode'], ['sd', 'strumDirection']
];

function applySlider(value, target, property, control, label, format = v => v) {
    if (value == null) return;
    target[property] = value;
    setVal(control, value);
    setSpan(label, format(value));
}

/** Key, mode and template: read from the controls when the palette is generated. */
function applyGenerator(s) {
    if (s.gm != null) {
        appState.generationMode = s.gm;
        setChecked('paletteModeRadio', s.gm === 'template');
        setChecked('scaleModeRadio', s.gm === 'scale');
        $('paletteModeContainer')?.classList.toggle('active', s.gm === 'template');
        $('scaleModeContainer')?.classList.toggle('active', s.gm === 'scale');
    }
    if (setVal('keySelect', s.key)) appState.key = s.key;
    if (setVal('modeSelect', s.mode)) appState.mode = s.mode;
    if (setVal('progressionSelect', s.prog)) {
        const sel = $('progressionSelect');
        const underGenre = [...sel.options].find(o => o.value === s.prog && o.dataset.genre === s.pg);
        if (underGenre) sel.selectedIndex = underGenre.index;
        appState.progressionTemplate = sel.value;
        appState.progressionCategory = sel.selectedOptions[0]?.dataset.genre || null;
    }
}

/**
 * One Euclidean rhythm. The steps come first: they bound the other two
 * sliders, which would refuse a value beyond their range.
 * @param {{steps: number, hits: number, rotation: number}} values - All three or none
 * @param {Object} rhythm - In state
 * @param {Object} ids - Each control's id and its label's
 */
function applyRhythm(values, rhythm, ids) {
    if (values.steps == null) return;
    applySlider(values.steps, rhythm, 'steps', ...ids.steps);
    setMax(ids.hits[0], values.steps);
    setMax(ids.rotation[0], values.steps - 1);
    applySlider(values.hits, rhythm, 'hits', ...ids.hits);
    applySlider(values.rotation, rhythm, 'rotation', ...ids.rotation);
}

function applyChordChanges(s) {
    if (s.cse != null) appState.chordSequencing.enabled = s.cse;
    if (s.csl != null) {
        appState.chordSequencing.stepsLocked = s.csl;
        setChecked('unlockChordSteps', !s.csl);
        const container = $('chordStepsSliderContainer');
        if (container) container.style.display = s.csl ? 'none' : 'block';
    }
    applyRhythm({ steps: s.css, hits: s.csh, rotation: s.csr }, appState.chordSequencing.euclidean, {
        steps: ['chordChangeSteps', 'chordChangeStepsValue'],
        hits: ['chordChangePulses', 'chordChangePulsesValue'],
        rotation: ['chordChangeRotation', 'chordChangeRotationValue']
    });
}

function applySequencer(q) {
    if (!q) return;
    if (setVal('sequenceMethod', q.m)) ChordProgressionSequencer.method = q.m;
    applySlider(q.pl, ChordProgressionSequencer, 'patternLength', 'patternLength', 'patternLengthValue');
    if (q.lk != null) {
        ChordProgressionSequencer.lockPattern = q.lk;
        setChecked('lockPattern', q.lk);
    }
    // Their controls are drawn afterwards, from these values
    if (q.rm != null) ChordProgressionSequencer.rootMelodyPattern = q.rm;
    if (q.cf != null) ChordProgressionSequencer.circleFifthsDirection = q.cf;
    if (q.vlo != null) ChordProgressionSequencer.voiceLeadingOptimization = q.vlo;
}

export function applySettings(raw) {
    const s = sanitizeSettings(raw, {
        pattern: appState.euclidean,
        chordPattern: appState.chordSequencing.euclidean
    });

    applyGenerator(s);
    applyRhythm({ steps: s.st, hits: s.h, rotation: s.rot }, appState.euclidean, {
        steps: ['stepsSlider', 'stepsValue'],
        hits: ['hitsSlider', 'hitsValue'],
        rotation: ['rotationSlider', 'rotationValue']
    });
    for (const [field, ...slider] of SLIDER_FIELDS) applySlider(s[field], appState, ...slider);
    for (const [field, property] of RADIO_FIELDS) {
        if (s[field] == null) continue;
        appState[property] = s[field];
        setRadio(property, s[field]);
    }

    if (setVal('noteOrder', s.ano)) appState.arpNoteOrder = s.ano;
    if (s.fr != null) {
        appState.freeRunning = s.fr;
        setChecked('freeRunning', s.fr);
    }
    if (s.pm != null) {
        appState.playbackMode = s.pm;
        setChecked('arpeggioModeRadio', s.pm === 'arpeggio');
        setChecked('stabModeRadio', s.pm === 'stab');
    }
    applyChordChanges(s);

    // Velocity / gate (objects) - merge so missing fields keep defaults
    Object.assign(appState.velocity, s.vel);
    setVal('velocityMode', appState.velocity.mode);
    Object.assign(appState.gate, s.gate);
    setVal('gateMode', appState.gate.mode);
    if (s.sync != null) {
        appState.curveSyncRotation = s.sync;
        setChecked('curveSyncRotation', s.sync);
    }

    // Output + waveform. The selector is restored once MIDI ports are known
    // (restoreOutputSelection); until then state stays on its default, so the
    // two cannot disagree.
    if (s.out != null) savedOutput = s.out;
    if (setVal('synthWaveform', s.wave)) Audio.setWaveform(s.wave);

    applySequencer(s.sq);
}

/**
 * Restore the output-device selector after MIDI devices have been populated
 * (the juno106 / midi:* options don't exist until then).
 */
export function restoreOutputSelection() {
    const sel = $('outputMode');
    if (!sel || savedOutput == null) return;

    // A MIDI port that is no longer present (unplugged, or a save from before
    // port ids were stored) falls back to Browser tone, so that what the
    // selector shows is what Start plays through.
    const value = [...sel.options].some(o => o.value === savedOutput) ? savedOutput : 'audio';
    sel.value = value;
    if (value.startsWith('midi:')) {
        appState.outputMode = 'midi';
        MIDI.selectOutputDevice(value.slice(5));
    } else {
        // 'juno106' opens its window on Start: a popup needs a user gesture.
        appState.outputMode = value;
    }
    const audioConfig = $('audioConfig');
    if (audioConfig) audioConfig.style.display = appState.outputMode === 'audio' ? 'block' : 'none';
}

// ============================================================================
// Load / save
// ============================================================================

function safeParse(json) {
    try { return json ? JSON.parse(json) : null; } catch { return null; }
}

export function loadSettings() {
    // URL takes precedence (shared link), then localStorage.
    try {
        const c = new URLSearchParams(location.search).get('c');
        const fromUrl = safeParse(c);
        if (fromUrl) return fromUrl;
    } catch { /* ignore */ }
    try {
        return safeParse(localStorage.getItem(LS_KEY));
    } catch { return null; }
}

function saveNow() {
    const settings = collectSettings();
    try { localStorage.setItem(LS_KEY, JSON.stringify(settings)); } catch { /* quota / privacy mode */ }
    try {
        const p = new URLSearchParams();
        p.set('c', JSON.stringify(settings));
        history.replaceState(null, '', location.pathname + '?' + p.toString() + location.hash);
    } catch { /* ignore */ }
}

let saveTimer = null;
function schedulePersist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
}

/**
 * Wire up autosave: any control interaction (input/change/click) debounce-saves
 * the current settings to localStorage + URL. Also flushes on page hide.
 */
export function startAutosave() {
    ['input', 'change', 'click'].forEach(evt => document.addEventListener(evt, schedulePersist, true));
    window.addEventListener('beforeunload', saveNow);
    saveNow();  // reflect restored/default state in the URL immediately
}
