/**
 * UI Bindings & Control Rendering
 *
 * Wires up all DOM controls (sliders, buttons, selects) to appState + transport,
 * and renders the dynamic control panels (velocity/gate, sequence method,
 * chord-change circle, playback-mode UI). This is the top of the UI layer:
 * nothing imports it except main.js and (for view-update callbacks) transport.js.
 */

import { appState } from './appState.js';
import { euclidean, rotatePattern } from './euclidean.js';
import * as MIDI from './midi.js';
import * as Audio from './modules/audio.js';
import * as PianoRoll from './pianoRoll.js';
import * as EuclideanCircle from './euclideanCircle.js';
import ChordProgressionSequencer from './chordProgressionSequencer.js';
import { generateProgression, switchVariant, triggerSparkle } from './chordProgression.js';
import { switchGenerationMode, updateSuggestions } from './chordMatcher.js';
import { wrapRotation } from './settingsSchema.js';
import {
    startPlayback,
    stopPlayback,
    regeneratePattern,
    syncWorkerParam,
    syncSequencerSettings,
    applyTempoChange,
    setChordOrderMode,
    switchOutput,
    launchJuno106,
    clearJunoStatus
} from './transport.js';

// ============================================================================
// UI Bindings
// ============================================================================

function bindControls() {
    // Generation mode toggle
    document.getElementById('paletteModeRadio').addEventListener('change', function() {
        if (this.checked) {
            switchGenerationMode('template');
            if (appState.hasGeneratedOnce) {
                triggerSparkle();
                generateProgression();
            }
        }
    });

    document.getElementById('scaleModeRadio').addEventListener('change', function() {
        if (this.checked) {
            switchGenerationMode('scale');
            if (appState.hasGeneratedOnce) {
                triggerSparkle();
                generateProgression();
            }
        }
    });

    // Key select - auto-regenerate on change
    document.getElementById('keySelect').addEventListener('change', function() {
        appState.key = Number.parseInt(this.value);
        updateSuggestions();
        if (appState.hasGeneratedOnce) {
            triggerSparkle();
            generateProgression();
        }
    });

    // Progression select - auto-regenerate on change
    document.getElementById('progressionSelect').addEventListener('change', function() {
        appState.progressionTemplate = this.value;
        appState.progressionCategory = this.selectedOptions[0]?.dataset.genre || null;
        if (appState.hasGeneratedOnce) {
            triggerSparkle();
            generateProgression();
        }
    });

    // Mode select - auto-regenerate on change
    document.getElementById('modeSelect').addEventListener('change', function() {
        appState.mode = this.value;
        updateSuggestions();
        if (appState.hasGeneratedOnce) {
            triggerSparkle();
            generateProgression();
        }
    });

    // Generate button
    document.getElementById('generateBtn').addEventListener('click', generateProgression);

    // Variant selector
    document.getElementById('variantSelect').addEventListener('change', function() {
        switchVariant(Number.parseInt(this.value));
    });

    // Output mode - now directly includes MIDI devices
    document.getElementById('outputMode').addEventListener('change', function() {
        const value = this.value;
        const audioConfig = document.getElementById('audioConfig');

        switchOutput(() => {
            if (value === 'audio') {
                // Browser tone selected
                appState.outputMode = 'audio';
                MIDI.selectOutputDevice(''); // Deselect MIDI device
                audioConfig.style.display = 'block';
                Audio.initAudio();
                clearJunoStatus();
            } else if (value.startsWith('midi:')) {
                // MIDI device selected
                const deviceId = value.substring(5);
                appState.outputMode = 'midi';
                MIDI.selectOutputDevice(deviceId);
                audioConfig.style.display = 'none';
                clearJunoStatus();
            } else if (value === 'juno106') {
                // Juno-106 selected
                appState.outputMode = 'juno106';
                MIDI.selectOutputDevice('');
                audioConfig.style.display = 'none';
                launchJuno106();
            }
        });
    });

    // Synth waveform
    document.getElementById('synthWaveform').addEventListener('change', function() {
        Audio.setWaveform(this.value);
    });

    // Pattern controls
    document.getElementById('hitsSlider').addEventListener('input', function() {
        appState.euclidean.hits = Number.parseInt(this.value);
        document.getElementById('hitsValue').textContent = this.value;
        regeneratePattern();
        regenerateChordChangePattern();
    });

    document.getElementById('stepsSlider').addEventListener('input', function() {
        appState.euclidean.steps = Number.parseInt(this.value);
        document.getElementById('stepsValue').textContent = this.value;
        fitToSteps(appState.euclidean, 'hits', 'rotation');

        // Sync chord progression steps ONLY if locked
        if (appState.chordSequencing.stepsLocked) lockChordSteps();

        regeneratePattern();
        regenerateChordChangePattern();
    });

    document.getElementById('rotationSlider').addEventListener('input', function() {
        appState.euclidean.rotation = Number.parseInt(this.value);
        document.getElementById('rotationValue').textContent = this.value;
        regeneratePattern();
    });

    document.getElementById('octaveSpread').addEventListener('input', function() {
        appState.octaveSpread = Number.parseInt(this.value);
        document.getElementById('octaveValue').textContent = this.value;
        // Update piano roll pitch range if initialized
        if (appState.pianoRollInitialized) {
            PianoRoll.setOctaveSpread(appState.octaveSpread);
        }
        syncWorkerParam({ octaveSpread: appState.octaveSpread });
    });

    // Arpeggio note order (up/down/updown/... — applied per step in the core)
    document.getElementById('noteOrder').addEventListener('change', function() {
        appState.arpNoteOrder = this.value;
        syncWorkerParam({ arpNoteOrder: appState.arpNoteOrder });
    });

    // Free-running polymeter: read live by the core each tick (no restart), just
    // keep the worker's copy in sync for the Juno-106 path.
    document.getElementById('freeRunning').addEventListener('change', function() {
        appState.freeRunning = this.checked;
        syncWorkerParam({ freeRunning: appState.freeRunning });
        // The piano roll's hit overlay spaces its bars by the same rule the
        // sequencer uses, so it has to be told the mode changed.
        regeneratePattern();
    });

    // Timing
    document.getElementById('bpmSlider').addEventListener('input', function() {
        appState.bpm = Number.parseInt(this.value);
        document.getElementById('bpmValue').textContent = this.value;

        // Update piano roll BPM
        PianoRoll.setBPM(appState.bpm);

        // Live on every clock path: no restart, so no lost position, no MIDI
        // Stop/Start burst on each slider movement.
        applyTempoChange();
    });

    // Live transpose (whole octaves). Applied per-note in sequencerCore, so no
    // restart is needed in either playback path — just keep the worker's copy
    // of the value in sync.
    document.getElementById('transposeSlider').addEventListener('input', function() {
        appState.transposeOctaves = Number.parseInt(this.value);
        const v = appState.transposeOctaves;
        document.getElementById('transposeValue').textContent = v > 0 ? `+${v}` : String(v);
        syncWorkerParam({ transposeOctaves: appState.transposeOctaves });
    });

    document.querySelectorAll('input[name="barsPerChord"]').forEach(radio => {
        radio.addEventListener('change', function() {
            appState.barsPerChord = Number.parseInt(this.value);
            syncWorkerParam({ barsPerChord: appState.barsPerChord });
        });
    });

    document.getElementById('swing').addEventListener('input', function() {
        appState.swing = Number.parseInt(this.value);
        document.getElementById('swingValue').textContent = this.value;
        syncWorkerParam({ swing: appState.swing });
    });

    document.getElementById('humanization').addEventListener('input', function() {
        appState.humanization = Number.parseInt(this.value);
        document.getElementById('humanizationValue').textContent = this.value;
        syncWorkerParam({ humanization: appState.humanization });
    });

    // Transport
    document.getElementById('startBtn').addEventListener('click', startPlayback);
    document.getElementById('stopBtn').addEventListener('click', stopPlayback);

    // Panic: stopPlayback() already flushes MIDI (per-note off + broadcast All
    // Notes Off CC123), Audio, and Juno-106 unconditionally — safe to call even
    // when not currently playing, so it doubles as a general all-notes-off.
    document.getElementById('panicBtn').addEventListener('click', stopPlayback);

    // Playback Mode Toggle (Arpeggio/Chord Stab)
    document.getElementById('arpeggioModeRadio').addEventListener('change', function() {
        if (this.checked) {
            appState.playbackMode = 'arpeggio';
            updatePlaybackModeUI();
            syncWorkerParam({ playbackMode: appState.playbackMode });
        }
    });

    document.getElementById('stabModeRadio').addEventListener('change', function() {
        if (this.checked) {
            appState.playbackMode = 'stab';
            updatePlaybackModeUI();
            syncWorkerParam({ playbackMode: appState.playbackMode });
        }
    });

    // Chord Order — harmonic wander vs play the progression in order
    document.querySelectorAll('input[name="chordOrderMode"]').forEach(radio => {
        radio.addEventListener('change', function() {
            setChordOrderMode(this.value);
        });
    });

    // Chord Variation - Harmonic Adherence
    document.getElementById('harmonicAdherence').addEventListener('input', function() {
        appState.harmonicAdherence = Number.parseInt(this.value);
        document.getElementById('harmonicAdherenceValue').textContent = this.value + '%';
        syncWorkerParam({ harmonicAdherence: appState.harmonicAdherence });
    });

    // Note Variation
    document.getElementById('harmonicVariation').addEventListener('input', function() {
        appState.harmonicVariation = Number.parseInt(this.value);
        document.getElementById('harmonicValue').textContent = this.value + '%';
        syncWorkerParam({ harmonicVariation: appState.harmonicVariation });
    });

    // Strum controls (for Chord Stab mode)
    document.getElementById('strumSpeed')?.addEventListener('input', function() {
        appState.strumSpeed = Number.parseInt(this.value);
        document.getElementById('strumSpeedValue').textContent = this.value;
        syncWorkerParam({ strumSpeed: appState.strumSpeed });
    });

    document.querySelectorAll('input[name="strumDirection"]').forEach(radio => {
        radio.addEventListener('change', function() {
            appState.strumDirection = this.value;
            syncWorkerParam({ strumDirection: appState.strumDirection });
        });
    });

    document.getElementById('rhythmicVariation').addEventListener('input', function() {
        appState.rhythmicVariation = Number.parseInt(this.value);
        document.getElementById('rhythmicValue').textContent = this.value + '%';
        syncWorkerParam({ rhythmicVariation: appState.rhythmicVariation });
    });

    document.querySelectorAll('input[name="voiceLeading"]').forEach(radio => {
        radio.addEventListener('change', function() {
            appState.voiceLeading = this.value;
            // Now consumed by the bar-based chord advance (sequencerCore) — keep
            // the worker's copy in sync so the Juno-106 path honors it too.
            syncWorkerParam({ voiceLeading: appState.voiceLeading });
        });
    });

    // Velocity/Gate modes
    document.getElementById('velocityMode').addEventListener('change', function() {
        appState.velocity.mode = this.value;
        renderVelocityControls();
        syncWorkerParam({ velocity: appState.velocity });
    });

    document.getElementById('gateMode').addEventListener('change', function() {
        appState.gate.mode = this.value;
        renderGateControls();
        syncWorkerParam({ gate: appState.gate });
    });

    // Delegated sync for the dynamically-rendered velocity/gate sub-controls.
    // These containers persist across innerHTML re-renders, so a listener added
    // once here catches every inner slider/select change (which mutate
    // appState.velocity/appState.gate in place) and pushes them to the worker.
    ['input', 'change'].forEach(evt => {
        document.getElementById('velocityControls').addEventListener(evt, function() {
            syncWorkerParam({ velocity: appState.velocity });
        });
        document.getElementById('gateControls').addEventListener(evt, function() {
            syncWorkerParam({ gate: appState.gate });
        });
    });

    // Curve rotation sync
    document.getElementById('curveSyncRotation').addEventListener('change', function() {
        appState.curveSyncRotation = this.checked;
        syncWorkerParam({ curveSyncRotation: appState.curveSyncRotation });
    });

    // Chord Progression Controls (Stab Mode)
    bindChordProgressionControls();
}

/**
 * After a change of steps, keep hits and rotation within them: ranges, values,
 * labels and state. The rotation wraps, as the pattern does.
 * @param {{hits: number, steps: number, rotation: number}} rhythm - In state
 * @param {string} hitsId - The hits control: slider 'x' or 'xSlider', label 'xValue'
 * @param {string} rotationId - The rotation control, likewise
 */
function fitToSteps(rhythm, hitsId, rotationId) {
    rhythm.hits = Math.min(rhythm.hits, rhythm.steps);
    rhythm.rotation = wrapRotation(rhythm.rotation, rhythm.steps);
    for (const [id, max, value] of [[hitsId, rhythm.steps, rhythm.hits], [rotationId, rhythm.steps - 1, rhythm.rotation]]) {
        const slider = document.getElementById(`${id}Slider`) || document.getElementById(id);
        if (!slider) continue;
        slider.max = max;
        slider.value = value;
        document.getElementById(`${id}Value`).textContent = value;
    }
}

/** Give the chord changes the main pattern's step count. */
function lockChordSteps() {
    const rhythm = appState.chordSequencing.euclidean;
    rhythm.steps = appState.euclidean.steps;
    const slider = document.getElementById('chordChangeSteps');
    if (slider) {
        slider.value = rhythm.steps;
        document.getElementById('chordChangeStepsValue').textContent = rhythm.steps;
    }
    fitToSteps(rhythm, 'chordChangePulses', 'chordChangeRotation');
}

/**
 * Bind chord progression sequencing controls
 */
function bindChordProgressionControls() {
    // Steps lock toggle
    const unlockCheckbox = document.getElementById('unlockChordSteps');
    const stepsSliderContainer = document.getElementById('chordStepsSliderContainer');

    if (unlockCheckbox) {
        unlockCheckbox.addEventListener('change', function() {
            appState.chordSequencing.stepsLocked = !this.checked;

            // Show/hide independent steps slider
            if (stepsSliderContainer) {
                stepsSliderContainer.style.display = this.checked ? 'block' : 'none';
            }

            // If locking, sync steps back to main
            if (!this.checked) {
                lockChordSteps();
                regenerateChordChangePattern();
                renderChordChangeCircle();
            }
        });
    }

    // Chord change steps slider (independent mode)
    const stepsSlider = document.getElementById('chordChangeSteps');
    const stepsValue = document.getElementById('chordChangeStepsValue');

    if (stepsSlider) {
        stepsSlider.addEventListener('input', function() {
            appState.chordSequencing.euclidean.steps = Number.parseInt(this.value);
            stepsValue.textContent = this.value;

            fitToSteps(appState.chordSequencing.euclidean, 'chordChangePulses', 'chordChangeRotation');

            regenerateChordChangePattern();
            renderChordChangeCircle();
        });
    }

    // Chord change Euclidean controls
    const pulsesSlider = document.getElementById('chordChangePulses');
    const pulsesValue = document.getElementById('chordChangePulsesValue');
    const rotationSlider = document.getElementById('chordChangeRotation');
    const rotationValue = document.getElementById('chordChangeRotationValue');

    if (pulsesSlider) {
        pulsesSlider.addEventListener('input', function() {
            appState.chordSequencing.euclidean.hits = Number.parseInt(this.value);
            pulsesValue.textContent = this.value;
            regenerateChordChangePattern();
            renderChordChangeCircle();
        });
    }

    if (rotationSlider) {
        rotationSlider.addEventListener('input', function() {
            appState.chordSequencing.euclidean.rotation = Number.parseInt(this.value);
            rotationValue.textContent = this.value;
            regenerateChordChangePattern();
            renderChordChangeCircle();
        });
    }

    // Sequence method selector
    const methodSelect = document.getElementById('sequenceMethod');
    if (methodSelect) {
        methodSelect.addEventListener('change', function() {
            ChordProgressionSequencer.method = this.value;
            renderSequenceMethodControls();
            updateProgressionPreview();
            syncSequencerSettings();
        });
    }

    // Pattern length
    const lengthSlider = document.getElementById('patternLength');
    const lengthValue = document.getElementById('patternLengthValue');
    if (lengthSlider) {
        lengthSlider.addEventListener('input', function() {
            ChordProgressionSequencer.patternLength = Number.parseInt(this.value);
            lengthValue.textContent = this.value;
            if (!ChordProgressionSequencer.lockPattern) {
                updateProgressionPreview();
            }
            syncSequencerSettings();
        });
    }

    // Lock pattern checkbox
    const lockCheckbox = document.getElementById('lockPattern');
    if (lockCheckbox) {
        lockCheckbox.addEventListener('change', function() {
            ChordProgressionSequencer.lockPattern = this.checked;
            showProgressionPreview();
            syncSequencerSettings();
        });
    }

    // Regenerate button
    const regenerateBtn = document.getElementById('regeneratePattern');
    if (regenerateBtn) {
        regenerateBtn.addEventListener('click', function() {
            ChordProgressionSequencer.regenerate(appState.chordProgression);
            showProgressionPreview();
            syncSequencerSettings();
        });
    }

    // Initial render of method-specific controls
    renderSequenceMethodControls();
}

/**
 * Regenerate chord change Euclidean pattern
 */
function regenerateChordChangePattern() {
    const { hits, steps, rotation } = appState.chordSequencing.euclidean;
    const pattern = euclidean(hits, steps);
    appState.chordSequencing.euclidean.pattern = rotatePattern(pattern, rotation);

    // Update main circle with new chord pattern
    renderChordChangeCircle();
    // Push the up-to-date chord sequencing struct (including freshly computed
    // pattern) to the worker for live update during playback.
    syncWorkerParam({ chordSequencing: appState.chordSequencing });
}

/**
 * Render chord change Euclidean circle visualization
 * NOTE: Chord rhythm now shown on main circle as outer gold diamonds!
 */
function renderChordChangeCircle() {
    // Update main Euclidean circle with chord rhythm data
    const { hits, steps, pattern } = appState.chordSequencing.euclidean;
    const currentStep = appState.chordSequencing.stepIndex;

    // Call main circle's updateChordPattern function
    EuclideanCircle.updateChordPattern(steps, hits, pattern, currentStep);
}

/** The setting of each sequencing method that has one, named as in the sequencer. */
const METHOD_SETTINGS = {
    'root-melody': {
        setting: 'rootMelodyPattern', label: 'Pattern',
        options: { 'ascending': 'Ascending', 'descending': 'Descending', 'up-down': 'Up-Down', 'down-up': 'Down-Up', 'converging': 'Converging', 'diverging': 'Diverging', 'random-walk': 'Random Walk' }
    },
    'circle-fifths': {
        setting: 'circleFifthsDirection', label: 'Direction',
        options: { 'clockwise': 'Clockwise', 'counter-clockwise': 'Counter-clockwise', 'random': 'Random' }
    },
    'voice-leading': {
        setting: 'voiceLeadingOptimization', label: 'Optimization',
        options: { 'smooth': 'Smooth (Minimal)', 'interesting': 'Interesting (Moderate)', 'contrasting': 'Contrasting (Maximal)' }
    }
};

/** Draw the selected sequencing method's own setting, if it has one. */
function renderSequenceMethodControls() {
    const container = document.getElementById('sequenceMethodControls');
    if (!container) return;

    const method = METHOD_SETTINGS[ChordProgressionSequencer.method];
    if (!method) {
        container.innerHTML = '<div class="control-row"><div class="filter-group"><small style="color: var(--muted);">No additional parameters</small></div></div>';
        return;
    }

    const { setting, label, options } = method;
    container.innerHTML = `
        <div class="control-row">
            <div class="filter-group">
                <label for="${setting}">${label}</label>
                <select id="${setting}">
                    ${Object.entries(options).map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}
                </select>
            </div>
        </div>
    `;
    const select = document.getElementById(setting);
    select.value = ChordProgressionSequencer[setting];
    select.addEventListener('change', () => {
        ChordProgressionSequencer[setting] = select.value;
        updateProgressionPreview();
        syncSequencerSettings();
    });
}

/** Generate a new chord pattern, unless the present one is locked, and show it. */
function updateProgressionPreview() {
    if (!ChordProgressionSequencer.lockPattern || ChordProgressionSequencer.sequence.length === 0) {
        ChordProgressionSequencer.regenerate(appState.chordProgression);
    }
    showProgressionPreview();
}

/** Show the chord pattern as it stands. */
function showProgressionPreview() {
    const previewEl = document.getElementById('progressionPreviewText');
    if (previewEl) previewEl.textContent = ChordProgressionSequencer.getPreviewString(appState.chordProgression);
}

/**
 * Show the controls that the playback mode uses. A stab plays all of a chord's
 * notes at once: note order and substitution mean nothing there, while strum
 * and the chord sequencer do. Octave spread serves both.
 */
function updatePlaybackModeUI() {
    const stab = appState.playbackMode === 'stab';
    document.getElementById('noteVariationSection').classList.toggle('disabled', stab);
    document.getElementById('noteOrderGroup').style.display = stab ? 'none' : '';
    for (const id of ['stabControls', 'chordProgressionSection', 'chordRhythmControls']) {
        document.getElementById(id).style.display = stab ? 'block' : 'none';
    }

    if (stab) {
        renderChordChangeCircle();
    } else {
        // No chord rhythm on the main circle
        EuclideanCircle.updateChordPattern(0, 0, [], -1);
    }
}

const CURVE_NAMES = {
    'linear-ascending': 'Linear Ascending', 'linear-descending': 'Linear Descending',
    'exponential': 'Exponential', 'logarithmic': 'Logarithmic', 'sinusoidal': 'Sinusoidal', 'triangle': 'Triangle'
};

/** Which sliders each way of varying velocity or gate has: the setting and its label. */
const MODE_SLIDERS = {
    fixed: { fixed: 'Value' },
    random: { randomMin: 'Min', randomMax: 'Max' },
    curve: { curveMin: 'Min', curveMax: 'Max' }
};

/**
 * Draw the controls of a velocity or gate setting for its current mode. Each
 * writes to the setting; bindControls() passes that on to the worker.
 * @param {HTMLElement} container
 * @param {string} prefix - Of the controls' ids: 'velocity' gives 'velocityFixed'
 * @param {Object} setting - In state: mode, and a value for each control
 * @param {Object} scale
 * @param {(mode: string) => string} scale.range - The sliders' attributes
 * @param {(value: number) => string} scale.format - How a value reads
 */
function renderVariationControls(container, prefix, setting, { range, format }) {
    const idOf = name => prefix + name[0].toUpperCase() + name.slice(1);
    const sliders = Object.entries(MODE_SLIDERS[setting.mode]);

    const curveType = setting.mode === 'curve' ? `
        <label>
            Curve Type:
            <select id="${idOf('curveType')}">
                ${Object.entries(CURVE_NAMES).map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}
            </select>
        </label>` : '';
    container.innerHTML = curveType + sliders.map(([name, label]) => `
        <label>
            ${label}: <span id="${idOf(name)}Value">${format(setting[name])}</span>
            <input type="range" id="${idOf(name)}" ${range(setting.mode)} value="${setting[name]}">
        </label>`).join('');

    for (const [name] of sliders) {
        document.getElementById(idOf(name)).addEventListener('input', function() {
            setting[name] = Number.parseFloat(this.value);
            document.getElementById(`${idOf(name)}Value`).textContent = format(setting[name]);
        });
    }
    if (curveType) {
        const select = document.getElementById(idOf('curveType'));
        select.value = setting.curveType;
        select.addEventListener('change', () => { setting.curveType = select.value; });
    }
}

function renderVelocityControls() {
    renderVariationControls(document.getElementById('velocityControls'), 'velocity', appState.velocity, {
        range: () => 'min="1" max="127"',
        format: String
    });
}

function renderGateControls() {
    renderVariationControls(document.getElementById('gateControls'), 'gate', appState.gate, {
        range: mode => (mode === 'curve' ? 'min="0.05" max="1" step="0.01"' : 'min="0.1" max="1" step="0.05"'),
        format: value => `${Math.round(value * 100)}%`
    });
}

export {
    bindControls,
    regenerateChordChangePattern,
    renderChordChangeCircle,
    renderSequenceMethodControls,
    updateProgressionPreview,
    showProgressionPreview,
    updatePlaybackModeUI,
    renderVelocityControls,
    renderGateControls
};
