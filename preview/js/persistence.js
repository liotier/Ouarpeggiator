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
const setActive = (selector, val) =>
    document.querySelectorAll(selector).forEach(b => {
        const isActive = b.dataset.value === String(val);
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-checked', String(isActive));
    });

// ============================================================================
// Collect
// ============================================================================

export function collectSettings() {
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

export function applySettings(raw) {
    const s = sanitizeSettings(raw, {
        pattern: appState.euclidean,
        chordPattern: appState.chordSequencing.euclidean
    });

    // Generation inputs (read at generate time from the DOM controls)
    if (s.gm === 'template' || s.gm === 'scale') {
        appState.generationMode = s.gm;
        setChecked('paletteModeRadio', s.gm === 'template');
        setChecked('scaleModeRadio', s.gm === 'scale');
        const pc = $('paletteModeContainer'), sc = $('scaleModeContainer');
        if (pc) pc.classList.toggle('active', s.gm === 'template');
        if (sc) sc.classList.toggle('active', s.gm === 'scale');
    }
    if (s.key != null && setVal('keySelect', String(s.key))) appState.key = s.key;
    if (s.mode != null && setVal('modeSelect', s.mode)) appState.mode = s.mode;
    if (s.prog != null && setVal('progressionSelect', s.prog)) {
        const sel = $('progressionSelect');
        const underGenre = [...sel.options].find(o => o.value === s.prog && o.dataset.genre === s.pg);
        if (underGenre) sel.selectedIndex = underGenre.index;
        appState.progressionTemplate = sel.value;
        appState.progressionCategory = sel.selectedOptions[0]?.dataset.genre || null;
    }

    // Euclidean pattern
    if (s.st != null) {
        appState.euclidean.steps = s.st;
        setVal('stepsSlider', appState.euclidean.steps); setSpan('stepsValue', appState.euclidean.steps);
        setMax('hitsSlider', appState.euclidean.steps);
        setMax('rotationSlider', appState.euclidean.steps - 1);
    }
    if (s.h != null) { appState.euclidean.hits = s.h; setVal('hitsSlider', appState.euclidean.hits); setSpan('hitsValue', appState.euclidean.hits); }
    if (s.rot != null) { appState.euclidean.rotation = s.rot; setVal('rotationSlider', appState.euclidean.rotation); setSpan('rotationValue', appState.euclidean.rotation); }
    if (s.oct != null) { appState.octaveSpread = s.oct; setVal('octaveSpread', appState.octaveSpread); setSpan('octaveValue', appState.octaveSpread); }
    if (s.ano != null && setVal('noteOrder', s.ano)) appState.arpNoteOrder = s.ano;
    if (s.fr != null) { appState.freeRunning = !!s.fr; setChecked('freeRunning', s.fr); }
    if (s.tr != null) {
        appState.transposeOctaves = s.tr;
        setVal('transposeSlider', appState.transposeOctaves);
        setSpan('transposeValue', appState.transposeOctaves > 0 ? `+${appState.transposeOctaves}` : String(appState.transposeOctaves));
    }

    // Timing
    if (s.bpm != null) { appState.bpm = s.bpm; setVal('bpmSlider', appState.bpm); setSpan('bpmValue', appState.bpm); }
    if (s.bpc != null) { appState.barsPerChord = s.bpc; setActive('.bars-btn', appState.barsPerChord); }
    if (s.hum != null) { appState.humanization = s.hum; setVal('humanization', appState.humanization); setSpan('humanizationValue', appState.humanization); }
    if (s.sw != null) { appState.swing = s.sw; setVal('swing', appState.swing); setSpan('swingValue', appState.swing); }

    // Playback mode
    if (s.pm === 'arpeggio' || s.pm === 'stab') {
        appState.playbackMode = s.pm;
        setChecked('arpeggioModeRadio', s.pm === 'arpeggio');
        setChecked('stabModeRadio', s.pm === 'stab');
    }

    // Variation
    if (s.ha != null) { appState.harmonicAdherence = s.ha; setVal('harmonicAdherence', appState.harmonicAdherence); setSpan('harmonicAdherenceValue', appState.harmonicAdherence + '%'); }
    if (s.hv != null) { appState.harmonicVariation = s.hv; setVal('harmonicVariation', appState.harmonicVariation); setSpan('harmonicValue', appState.harmonicVariation + '%'); }
    if (s.rv != null) { appState.rhythmicVariation = s.rv; setVal('rhythmicVariation', appState.rhythmicVariation); setSpan('rhythmicValue', appState.rhythmicVariation + '%'); }
    if (s.vl != null) { appState.voiceLeading = s.vl; setActive('.voice-btn', s.vl); }
    if (s.com != null) { appState.chordOrderMode = s.com; setActive('.chord-order-btn', s.com); }

    // Stab / strum
    if (s.ss != null) { appState.strumSpeed = s.ss; setVal('strumSpeed', appState.strumSpeed); setSpan('strumSpeedValue', appState.strumSpeed); }
    if (s.sd != null) { appState.strumDirection = s.sd; setActive('.strum-btn', s.sd); }

    // Chord sequencing (stab mode)
    if (s.cse != null) appState.chordSequencing.enabled = !!s.cse;
    if (s.csl != null) {
        appState.chordSequencing.stepsLocked = !!s.csl;
        setChecked('unlockChordSteps', !s.csl);
        const cont = $('chordStepsSliderContainer');
        if (cont) cont.style.display = s.csl ? 'none' : 'block';
    }
    if (s.css != null) {
        appState.chordSequencing.euclidean.steps = s.css;
        setVal('chordChangeSteps', appState.chordSequencing.euclidean.steps); setSpan('chordChangeStepsValue', appState.chordSequencing.euclidean.steps);
        setMax('chordChangePulses', appState.chordSequencing.euclidean.steps);
        setMax('chordChangeRotation', appState.chordSequencing.euclidean.steps - 1);
    }
    if (s.csh != null) { appState.chordSequencing.euclidean.hits = s.csh; setVal('chordChangePulses', appState.chordSequencing.euclidean.hits); setSpan('chordChangePulsesValue', appState.chordSequencing.euclidean.hits); }
    if (s.csr != null) { appState.chordSequencing.euclidean.rotation = s.csr; setVal('chordChangeRotation', appState.chordSequencing.euclidean.rotation); setSpan('chordChangeRotationValue', appState.chordSequencing.euclidean.rotation); }

    // Velocity / gate (objects) — merge so missing fields keep defaults
    if (s.vel) { Object.assign(appState.velocity, s.vel); setVal('velocityMode', appState.velocity.mode); }
    if (s.gate) { Object.assign(appState.gate, s.gate); setVal('gateMode', appState.gate.mode); }
    if (s.sync != null) { appState.curveSyncRotation = !!s.sync; setChecked('curveSyncRotation', appState.curveSyncRotation); }

    // Output + waveform. The selector is restored once MIDI ports are known
    // (restoreOutputSelection); until then state stays on its default, so the
    // two cannot disagree.
    if (s.out != null) savedOutput = s.out;
    if (s.wave != null && setVal('synthWaveform', s.wave)) Audio.setWaveform(s.wave);

    // Chord progression sequencer settings
    if (s.sq) {
        const q = s.sq;
        if (q.m != null && setVal('sequenceMethod', q.m)) ChordProgressionSequencer.method = q.m;
        if (q.pl != null) { ChordProgressionSequencer.patternLength = q.pl; setVal('patternLength', ChordProgressionSequencer.patternLength); setSpan('patternLengthValue', ChordProgressionSequencer.patternLength); }
        if (q.lk != null) { ChordProgressionSequencer.lockPattern = !!q.lk; setChecked('lockPattern', q.lk); }
        if (q.rm != null) ChordProgressionSequencer.rootMelodyPattern = q.rm;
        if (q.cf != null) ChordProgressionSequencer.circleFifthsDirection = q.cf;
        if (q.vlo != null) ChordProgressionSequencer.voiceLeadingOptimization = q.vlo;
    }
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
