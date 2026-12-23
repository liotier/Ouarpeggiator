/**
 * Transport / Clock / Playback + Juno-106 output
 *
 * Owns the sequencer clock (main-thread clock worker + the off-thread note
 * scheduler worker used for Juno-106), playback start/stop, per-step output
 * routing (MIDI / Audio / Juno-106), and the note-off queue. Note-generation
 * decisions are delegated to sequencerCore; this module is the "host" that
 * schedules and outputs the notes and drives view updates.
 *
 * NOTE: this module has runtime-safe circular imports with chordProgression
 * (renderChordGrid) and ui (renderChordChangeCircle / regenerateChordChangePattern
 * / updateProgressionPreview / showProgressionPreview) — the sequencer notifies the view. These are only
 * ever called at runtime (never during module evaluation), which ESM supports.
 */

import { appState } from './appState.js';
import {
    isChordChangeTick,
    isStepTick,
    isStabSequencerActive,
    advanceBarChord,
    advanceStabChord,
    restartProgression,
    computeStepNotes
} from './sequencerCore.js';
import { euclidean, rotatePattern } from './euclidean.js';
import * as MIDI from './midi.js';
import * as Audio from './modules/audio.js';
import * as PianoRoll from './pianoRoll.js';
import * as EuclideanCircle from './euclideanCircle.js';
import ChordProgressionSequencer from './chordProgressionSequencer.js';
import { renderChordGrid } from './chordProgression.js';
import { renderChordChangeCircle, regenerateChordChangePattern, updateProgressionPreview, showProgressionPreview } from './ui.js';

// Juno-106 window integration. The emulator only accepts messages from, and
// only answers to, this origin (see README, "Juno-106 protocol").
const JUNO_ORIGIN = 'https://liotier.github.io';
const JUNO_WINDOW_NAME = 'juno106';
let junoWindow = null;
let junoReady = false;          // true once we've received 'juno106:ready'
let junoDisconnectNotified = false;  // avoid spamming the status on every dropped note
let junoReconnectTimer = null;
let junoAudio = 'unknown';         // 'unknown' | 'running' | 'suspended', as last reported
let junoControlsHidden = false;    // the emulator withheld its panel: screen too small
// "Juno Pluck Arp" preset (permalink-encoded patch) as the default sound for
// a freshly opened Juno-106 window — suits arpeggiated chord playback better
// than the emulator's own default patch.
const JUNO_URL = JUNO_ORIGIN + '/Juno-106_maintenance-and-performance-improvements/' +
    '#patch/Juno%20Pluck%20Arp?vca-level=0.75?env-attack=0?env-decay=0.32?env-sustain=0?env-release=0.12' +
    '?vca-envEnabled=1?dco-sawtooth=1?dco-pulse=1?dco-noise=0?dco-pwm=0.35?dco-range=2?dco-sub=0.15' +
    '?dco-lfoPwmEnabled=1?cho-chorusOff=0?cho-chorusI=0?cho-chorusII=1?vcf-cutoff=0.38?vcf-res=0.65' +
    '?vcf-envMod=0.45?vcf-invert=1?vcf-keyFollow=0.3?lfo-pitchMod=0?lfo-rate=0.55?lfo-delay=0' +
    '?lfo-freqMod=0?hpf-cutoff=0?prt-time=0?uni-enabled=0';
const activeJunoNotes = new Set();

// ============================================================================
// Pattern Management
// ============================================================================

function regeneratePattern() {
    const basePattern = euclidean(appState.euclidean.hits, appState.euclidean.steps);
    appState.euclidean.pattern = rotatePattern(basePattern, appState.euclidean.rotation);
    renderPattern();
    // Push Euclidean changes to the worker for live update (worker regenerates
    // its own pattern from hits/steps/rotation).
    syncWorkerParam({
        euclidean: {
            hits: appState.euclidean.hits,
            steps: appState.euclidean.steps,
            rotation: appState.euclidean.rotation
        }
    });
}

function renderPattern() {
    // Update Euclidean circle visualization
    EuclideanCircle.updatePattern(
        appState.euclidean.steps,
        appState.euclidean.hits,
        appState.euclidean.rotation,
        appState.euclidean.pattern
    );
    // Update current step if playing
    if (appState.isPlaying) {
        EuclideanCircle.setCurrentStep(appState.euclideanStepIndex);
    }
    // Update piano roll Euclidean hit indicators
    if (appState.pianoRollInitialized) {
        PianoRoll.setEuclideanPattern(
            appState.euclidean.pattern,
            appState.euclidean.steps,
            appState.freeRunning
        );
    }
}

// ============================================================================
// Clock / Transport
// ============================================================================

// ============================================================================
// Timing & Clock (Web Worker based for CPU isolation)
// ============================================================================

let clockWorker = null;
let noteSchedulerWorker = null;  // off-thread sequencer, used for the Juno-106 path
let masterClockInterval = null;
let nextTickTime = 0;
let scheduleAheadTime = 0.2;
let schedulerLookahead = 25;
let currentTick = 0;

// Tick-driven note-off queue (immune to setTimeout throttling in background tabs)
const pendingNoteOffs = [];

// Initialize clock worker
function initClockWorker() {
    if (clockWorker) return;

    try {
        clockWorker = new Worker('js/clockWorker.js');
        clockWorker.onmessage = function(e) {
            if (e.data.type === 'tick' && appState.isPlaying) {
                if (MIDI.hasOutputDevice()) {
                    MIDI.sendClock();
                }
                handleClockTick();
            }
        };
        console.log('Clock worker initialized');
    } catch (error) {
        console.warn('Clock worker unavailable, falling back to main thread:', error);
        clockWorker = null;
    }
}

// Initialize the note scheduler worker (sequencer clock for the Juno-106 path)
function initNoteSchedulerWorker() {
    if (noteSchedulerWorker) return;

    try {
        noteSchedulerWorker = new Worker('js/noteSchedulerWorker.js', { type: 'module' });
        noteSchedulerWorker.onmessage = function(e) {
            const { type, note, velocity, gateLength, chordIndex } = e.data;

            // Messages still under way when the output was changed. Note-offs
            // go through all the same: the Juno-106 may be holding the note.
            if (appState.outputMode !== 'juno106' && type !== 'noteOff') return;

            if (type === 'noteOn') {
                sendToJuno106({ type: 'noteOn', value: note });
                // Update piano roll visualization
                PianoRoll.addNote(note, velocity, gateLength, chordIndex);
            } else if (type === 'noteOff') {
                sendToJuno106({ type: 'noteOff', value: note });
                // Remove from piano roll
                PianoRoll.removeNote(note);
            } else if (type === 'chordUpdate') {
                // Worker advanced the chord progression — mirror it for the UI.
                // chordSequencingStepIndex is only present when the Stab Mode
                // Euclidean chord sequencer fired (vs. the bar-based advance).
                appState.currentChordIndex = e.data.currentChordIndex;
                renderChordGrid();
                if (e.data.chordSequencingStepIndex !== undefined) {
                    appState.chordSequencing.stepIndex = e.data.chordSequencingStepIndex;
                    renderChordChangeCircle();
                }
                if (e.data.sequence) {
                    ChordProgressionSequencer.sequence = e.data.sequence;
                    showProgressionPreview();
                }
            } else if (type === 'tick') {
                // Mirror the worker's step position so the Euclidean circle's
                // current-step highlight actually advances (previously left
                // stuck at its startPlayback() value).
                appState.euclideanStepIndex = e.data.euclideanStepIndex;
                renderPattern();
            }
        };
    } catch (error) {
        console.warn('Note scheduler worker unavailable:', error);
        noteSchedulerWorker = null;
    }
}

function startPlayback() {
    if (appState.isPlaying) return;


    // Initialize audio if browser tone is selected
    if (appState.outputMode === 'audio') {
        if (!Audio.isAudioAvailable()) {
            Audio.initAudio();
        }
        Audio.resumeAudio().catch(err => console.warn('[Audio] could not resume the audio context:', err));
    }

    // Initialize chord progression sequencing (Stab Mode only)
    if (appState.playbackMode === 'stab' && appState.chordSequencing.enabled) {
        regenerateChordChangePattern();
        ChordProgressionSequencer.reset();
        appState.chordSequencing.stepIndex = 0;
        updateProgressionPreview();
    }

    appState.isPlaying = true;
    appState.tickCount = 0;
    appState.euclideanStepIndex = 0;
    restartProgression(appState);
    renderChordGrid();

    regeneratePattern();

    // Start piano roll
    PianoRoll.startPianoRoll();
    PianoRoll.setBPM(appState.bpm);

    // Start Euclidean circle animation
    EuclideanCircle.setPlaying(true);

    document.getElementById('startBtn').disabled = true;
    document.getElementById('stopBtn').disabled = false;
    document.getElementById('clockStatus').textContent = 'Playing';
    document.getElementById('clockStatus').classList.add('playing');
    document.getElementById('clockStatus').classList.remove('stopped');

    if (MIDI.hasOutputDevice()) {
        MIDI.sendStart();
    }

    // Juno-106: run the sequencer in its own worker, so its clock is not at the
    // mercy of main-thread load or background-tab timer throttling.
    if (appState.outputMode === 'juno106') {
        // Ensure the Juno-106 window is open (idempotent). Covers the case where
        // juno106 was restored from persistence without going through the
        // output-mode change handler — this Start click is a valid user gesture,
        // so the popup won't be blocked.
        launchJuno106();

        initNoteSchedulerWorker();

        if (noteSchedulerWorker) {
            // Send full state to worker
            noteSchedulerWorker.postMessage({
                type: 'updateState',
                data: {
                    bpm: appState.bpm,
                    euclidean: appState.euclidean,
                    euclideanStepIndex: appState.euclideanStepIndex,
                    arpNoteOrder: appState.arpNoteOrder,
                    freeRunning: appState.freeRunning,
                    swing: appState.swing,
                    chordProgression: appState.chordProgression,
                    currentChordIndex: appState.currentChordIndex,
                    barsPerChord: appState.barsPerChord,
                    harmonicAdherence: appState.harmonicAdherence,
                    voiceLeading: appState.voiceLeading,
                    chordOrderMode: appState.chordOrderMode,
                    progressionLength: appState.progressionLength,
                    orderedProgression: appState.orderedProgression,
                    progressionPos: appState.progressionPos,
                    chordOverrideIndex: appState.chordOverrideIndex,
                    playbackMode: appState.playbackMode,
                    octaveSpread: appState.octaveSpread,
                    transposeOctaves: appState.transposeOctaves,
                    harmonicVariation: appState.harmonicVariation,
                    rhythmicVariation: appState.rhythmicVariation,
                    humanization: appState.humanization,
                    velocity: appState.velocity,
                    gate: appState.gate,
                    curveSyncRotation: appState.curveSyncRotation,
                    strumSpeed: appState.strumSpeed,
                    strumDirection: appState.strumDirection,
                    outputMode: appState.outputMode,
                    chordSequencing: appState.chordSequencing,
                    sequencerSettings: ChordProgressionSequencer.exportSettings()
                }
            });

            // Start worker
            noteSchedulerWorker.postMessage({ type: 'start' });
            return;  // Don't start clock worker
        }
    }

    // Fallback: use regular clock worker for timing (unaffected by main thread CPU load)
    initClockWorker();

    if (clockWorker) {
        // Web Worker available - best option for CPU isolation
        clockWorker.postMessage({
            type: 'start',
            data: { bpm: appState.bpm }
        });
    } else {
        // Fallback: setTimeout-based scheduling
        const audioTime = Audio.getCurrentTime();
        if (audioTime !== null) {
            nextTickTime = audioTime;
            currentTick = 0;
        }

        masterClockInterval = setInterval(() => {
            const audioTime = Audio.getCurrentTime();

            if (audioTime === null) {
                if (MIDI.hasOutputDevice()) {
                    MIDI.sendClock();
                }
                handleClockTick();
                return;
            }

            while (nextTickTime < audioTime + scheduleAheadTime) {
                scheduleTickAtTime(nextTickTime);
                nextTickTime += 60 / (appState.bpm * 24);
                currentTick++;
            }
        }, schedulerLookahead);
    }
}

/**
 * Schedule a tick to execute at a specific time
 * Uses setTimeout with calculated delay from Web Audio time
 */
function scheduleTickAtTime(time) {
    const audioTime = Audio.getCurrentTime();
    if (audioTime === null) {
        // No Web Audio - execute immediately
        if (MIDI.hasOutputDevice()) MIDI.sendClock();
        handleClockTick();
        return;
    }

    const delay = Math.max(0, (time - audioTime) * 1000);  // Convert to ms

    setTimeout(() => {
        if (!appState.isPlaying) return;
        if (MIDI.hasOutputDevice()) {
            MIDI.sendClock();
        }
        handleClockTick();
    }, delay);
}

function stopPlayback() {
    // Stop note scheduler worker if using it
    if (noteSchedulerWorker) {
        noteSchedulerWorker.postMessage({ type: 'stop' });
    }

    // Stop clock worker if using it
    if (clockWorker) {
        clockWorker.postMessage({ type: 'stop' });
    }

    // Stop fallback timer
    if (masterClockInterval) {
        clearInterval(masterClockInterval);
        masterClockInterval = null;
    }

    appState.isPlaying = false;
    nextTickTime = 0;
    currentTick = 0;

    // Stop piano roll
    PianoRoll.stopPianoRoll();

    // Stop Euclidean circle animation
    EuclideanCircle.setPlaying(false);

    // Stop all pending notes immediately
    pendingNoteOffs.forEach(noff => {
        if (noff.outputMode === 'midi' && MIDI.hasOutputDevice()) {
            MIDI.sendNoteOff(noff.note);
        } else if (noff.outputMode === 'juno106') {
            sendToJuno106({ type: 'noteOff', value: noff.note });
        }
        PianoRoll.removeNote(noff.note);
    });
    pendingNoteOffs.length = 0;

    if (MIDI.hasOutputDevice()) {
        MIDI.sendStop();
        MIDI.stopAllNotes();
    }
    Audio.stopAllNotes();

    // Flush any notes stuck on in Juno-106
    activeJunoNotes.forEach(note => sendToJuno106({ type: 'noteOff', value: note }));
    activeJunoNotes.clear();

    document.getElementById('startBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;
    document.getElementById('clockStatus').textContent = 'Stopped';
    document.getElementById('clockStatus').classList.remove('playing');
    document.getElementById('clockStatus').classList.add('stopped');
}

/**
 * Process pending note-offs based on elapsed time.
 * Called from the tick handler so it works even when setTimeout is throttled.
 */
function processPendingNoteOffs() {
    const now = performance.now();
    for (let i = pendingNoteOffs.length - 1; i >= 0; i--) {
        if (now >= pendingNoteOffs[i].offTime) {
            const noff = pendingNoteOffs.splice(i, 1)[0];
            if (noff.outputMode === 'midi' && MIDI.hasOutputDevice()) {
                MIDI.sendNoteOff(noff.note);
            } else if (noff.outputMode === 'juno106') {
                sendToJuno106({ type: 'noteOff', value: noff.note });
            }
            PianoRoll.removeNote(noff.note);
        }
    }
}

function handleClockTick() {
    if (!appState.isPlaying) return;

    // Process note-offs on every tick (not dependent on setTimeout)
    processPendingNoteOffs();

    // tickCount is processed 0-based (incremented at the end), so the first
    // tick is the downbeat (step 0).

    // Bar-based chord advancement (must run before the step trigger so a chord
    // change takes effect on the same tick as the step). Skipped when the
    // Stab-mode chord sequencer is driving chord changes (gold-ring pattern),
    // so the two don't fight for control of the progression.
    if (isChordChangeTick(appState) && !isStabSequencerActive(appState)) {
        if (advanceBarChord(appState)) renderChordGrid();
    }

    if (isStepTick(appState)) {
        executeStep();
    }

    appState.tickCount++;
}

function executeStep() {
    // Stab-mode chord sequencer advancement (shared core decides; host renders)
    const stab = advanceStabChord(appState, ChordProgressionSequencer);
    if (stab.ran) {
        if (stab.changed) {
            renderChordGrid();
            showProgressionPreview();
        }
        renderChordChangeCircle();
    }

    // Shared core computes the notes for this step and advances the position.
    const result = computeStepNotes(appState);
    if (!result.isRest) {
        result.notes.forEach(scheduleNote);
    }
    renderPattern();
}

/**
 * Schedule a single note event (from the core) for output. Honors the per-note
 * timing offset (humanization + strum). When the tab is hidden, setTimeout is
 * throttled to ~1s, so play immediately and let the offsets collapse.
 */
function scheduleNote(ev) {
    if (document.hidden || ev.offset <= 0) {
        playNote(ev.note, ev.velocity, ev.gateLength);
    } else {
        setTimeout(() => {
            if (!appState.isPlaying) return;
            playNote(ev.note, ev.velocity, ev.gateLength);
        }, ev.offset);
    }
}

// ============================================================================
// Juno-106 Helper Functions
// ============================================================================

/**
 * Show/update the Juno-106 connection status message near the output selector.
 * @param {string} text
 * @param {'pending'|'connected'|'error'} type
 */
function setJunoStatus(text, type) {
    const el = document.getElementById('junoStatus');
    if (!el) return;
    el.textContent = text;
    el.className = 'juno-status ' + type;
    el.hidden = false;
}

function clearJunoStatus() {
    const el = document.getElementById('junoStatus');
    if (el) el.hidden = true;
}

// Opening the window is a gesture on *this* tab, not the Juno-106 tab: its
// AudioContext starts suspended per browser autoplay policy and stays silent
// until the user interacts with that tab, so the click is surfaced as an
// explicit next step until the emulator reports that its audio is running.
const JUNO_STATUS_CLICK = 'Juno-106 connected - click its tab once to enable sound';

/**
 * Compose the connected-state status line from what the emulator last
 * reported. On a screen below its 1024x768 minimum the emulator shows an
 * explanation instead of its control panel but keeps playing, so say so here
 * too: the user may never look at that tab, or may not understand why it is
 * empty of controls.
 */
function renderJunoStatus() {
    let text = junoAudio === 'running' ? 'Juno-106 connected - sound on.' : JUNO_STATUS_CLICK + '.';
    if (junoControlsHidden) {
        text += ` Its controls are hidden: they need a screen at least 1024 pixels wide and 768 high, and this one reports ${screen.width}×${screen.height}. It still plays your notes, with its preset sound.`;
        if (window.matchMedia?.('(pointer: coarse)').matches) {
            text += ' On a phone or tablet, Browser tone is more dependable: the browser may pause the Juno-106 tab while it is not in front.';
        }
    }
    setJunoStatus(text, junoAudio === 'suspended' ? 'pending' : 'connected');
}

/**
 * Messages from the Juno-106 window (plain strings, see README "Juno-106
 * protocol"): 'juno106:ready' on load or in answer to 'juno106:ping', then
 * 'juno106:audio:running' / 'juno106:audio:suspended' whenever its audio
 * state changes, and 'juno106:ui:unsupported' when the screen is too small
 * for its controls. Emulator builds older than these messages only ever send
 * 'juno106:ready', which leaves the click hint in place.
 */
function handleJunoMessage(e) {
    if (e.origin !== JUNO_ORIGIN || typeof e.data !== 'string') return;
    if (!junoWindow || e.source !== junoWindow) return;

    if (e.data === 'juno106:ready') {
        junoReady = true;
        junoDisconnectNotified = false;
        clearTimeout(junoReconnectTimer);
    } else if (e.data === 'juno106:audio:running') {
        junoAudio = 'running';
    } else if (e.data === 'juno106:audio:suspended') {
        junoAudio = 'suspended';
    } else if (e.data === 'juno106:ui:unsupported') {
        junoControlsHidden = true;
    } else {
        return;
    }
    renderJunoStatus();
}
window.addEventListener('message', handleJunoMessage);

function launchJuno106() {
    if (junoWindow && !junoWindow.closed) return;

    // Starting a fresh window session — any notes tracked against the old
    // session are moot (nothing left to send an off to) and must not be
    // carried over, or we'd send bogus note-offs to the next window.
    activeJunoNotes.clear();
    junoReady = false;
    junoDisconnectNotified = false;
    junoAudio = 'unknown';
    junoControlsHidden = false;
    clearTimeout(junoReconnectTimer);

    // window.open('', name) hands back a Juno-106 window left open by an
    // earlier visit to this page (a reload, typically) without navigating it,
    // or else a new about:blank window that we then point at the emulator.
    // Opening JUNO_URL directly would reload an existing window, discarding
    // the user's patch edits and re-locking its audio.
    const w = window.open('', JUNO_WINDOW_NAME);

    if (!w) {
        setJunoStatus('Juno-106 popup blocked - allow pop-ups for this site and try again', 'error');
        console.warn('[Juno-106] window.open() returned null — popup likely blocked');
        return;
    }
    junoWindow = w;

    let isNewWindow;
    try {
        isNewWindow = w.location.href === 'about:blank';
    } catch {
        isNewWindow = false;  // cross-origin, hence already the emulator
    }

    if (isNewWindow) {
        w.location.href = JUNO_URL;
        setJunoStatus('Opening Juno-106…', 'pending');
        return;
    }

    // Existing window: ask it to announce itself again. Emulator builds that
    // predate 'juno106:ping' stay silent, but they do accept notes, so after a
    // short wait we assume the connection rather than leave the status pending.
    setJunoStatus('Reconnecting to the open Juno-106 window…', 'pending');
    w.postMessage('juno106:ping', JUNO_ORIGIN);
    junoReconnectTimer = setTimeout(() => {
        if (!junoReady && junoWindow && !junoWindow.closed) {
            junoReady = true;
            renderJunoStatus();
        }
    }, 1500);
}

// Leaving or reloading the page mid-phrase would otherwise strand notes on
// every output: the note-offs live in this page's queue. stopPlayback() sends
// them all (plus MIDI Stop and All Notes Off).
window.addEventListener('pagehide', () => {
    if (appState.isPlaying) stopPlayback();
});

/**
 * Apply a BPM change without restarting playback. The main-thread fallback
 * timer and the note scheduler worker read the tempo on every tick; only the
 * clock worker caches its tick interval and needs telling.
 */
function applyTempoChange() {
    syncWorkerParam({ bpm: appState.bpm });
    if (clockWorker) {
        clockWorker.postMessage({ type: 'setBPM', data: { bpm: appState.bpm } });
    }
}

/**
 * Push a live parameter change to the note scheduler worker while playing.
 * Only sends user-facing params — never playback-position fields (tickCount,
 * euclideanStepIndex, currentChordIndex), which the worker owns and advances
 * on its own. Lets parameter tweaks take effect without stop/start.
 */
function syncWorkerParam(data) {
    if (appState.isPlaying && noteSchedulerWorker) {
        noteSchedulerWorker.postMessage({ type: 'updateState', data });
    }
}

/**
 * Push a freshly generated/switched chord progression to the worker, with a new
 * Stab Mode pattern — the old one, locked or not, holds indices into the OLD
 * palette, which would point at the wrong chords once swapped in.
 */
function syncChordProgressionToWorker() {
    // A pad-click override holds a palette *index*; after a regeneration that
    // index addresses a different chord, so it must not survive the swap.
    appState.chordOverrideIndex = null;
    ChordProgressionSequencer.regenerate(appState.chordProgression);
    showProgressionPreview();
    syncWorkerParam({
        chordProgression: appState.chordProgression,
        currentChordIndex: appState.currentChordIndex,
        progressionLength: appState.progressionLength,
        orderedProgression: appState.orderedProgression,
        progressionPos: appState.progressionPos,
        chordOverrideIndex: null,
        sequencerSettings: ChordProgressionSequencer.exportSettings()
    });
    // Clear the piano roll's rolling history so it doesn't show a blend of the
    // old and new progressions' notes for the ~6s until the old ones scroll off.
    if (appState.isPlaying) {
        PianoRoll.clearNotes();
    }
}

/**
 * Jump the arpeggio to a specific chord immediately (e.g. clicking a pad while
 * playing). Overrides the sequencer's current position until the next scheduled
 * chord change. The worker owns currentChordIndex during playback, so push the
 * override to it explicitly.
 */
function jumpToChord(index) {
    if (index < 0 || index >= appState.chordProgression.length) return;
    appState.currentChordIndex = index;
    // In-order mode sounds the literal progression entry rather than the pad at
    // currentChordIndex, so moving the index alone would leave the click
    // audibly inert. The override makes the pad win in every mode until the
    // sequencer's next scheduled chord change.
    appState.chordOverrideIndex = index;
    if (appState.isPlaying && noteSchedulerWorker) {
        noteSchedulerWorker.postMessage({
            type: 'updateState',
            data: { currentChordIndex: index, chordOverrideIndex: index }
        });
    }
    renderChordGrid();
}

/**
 * Push the Stab Mode chord sequencer's settings (method, pattern length, etc.)
 * and pattern to the worker's own ChordProgressionSequencer instance.
 */
function syncSequencerSettings() {
    syncWorkerParam({ sequencerSettings: ChordProgressionSequencer.exportSettings() });
}

/** The Chord Motion buttons: "in order" starts from the first chord. */
function setChordOrderMode(mode) {
    appState.chordOrderMode = mode;
    restartProgression(appState);
    renderChordGrid();
    syncWorkerParam({
        chordOrderMode: mode,
        progressionPos: appState.progressionPos,
        currentChordIndex: appState.currentChordIndex,
        chordOverrideIndex: null
    });
}

/**
 * Change the output. While playing, playback stops on the old output and starts
 * again on the new one: the old one gets its note-offs and Stop, and the new one
 * a Start on our first beat, without which a clock follower would run out of
 * phase. The Juno-106 also runs on another clock (its worker) than the others.
 * @param {() => void} select - Makes the new output current
 */
function switchOutput(select) {
    const wasPlaying = appState.isPlaying;
    if (wasPlaying) stopPlayback();
    select();
    if (wasPlaying) startPlayback();
}

function sendToJuno106(msg) {
    if (!junoWindow || junoWindow.closed) {
        // The window was open (or never opened) and is now gone. Any notes
        // still tracked as "on" can't be turned off there anymore, and must
        // not be replayed against a future window, so drop them.
        if (activeJunoNotes.size > 0) activeJunoNotes.clear();
        const wasReady = junoReady;
        junoReady = false;

        if (!junoDisconnectNotified && appState.outputMode === 'juno106') {
            junoDisconnectNotified = true;
            setJunoStatus(
                wasReady
                    ? 'Juno-106 window was closed — reselect Juno-106 in Output to reconnect'
                    : 'Juno-106 window not available — reselect Juno-106 in Output to retry',
                'error'
            );
        }
        console.warn('[Juno-106] sendToJuno106: window not available, msg dropped:', msg);
        return;
    }
    if (msg.type === 'noteOn') activeJunoNotes.add(msg.value);
    else if (msg.type === 'noteOff') activeJunoNotes.delete(msg.value);
    junoWindow.postMessage(msg, JUNO_ORIGIN);
}

/**
 * Play a single note via MIDI or Audio
 */
function playNote(note, velocity, gateLength) {
    // Retrigger: if this pitch is still sounding from an earlier step, release
    // it now instead of leaving its note-off queued — otherwise that stale
    // note-off lands mid-way through the new note and cuts it short. Reachable
    // whenever gate + swing/humanize offset exceeds one step, or when a chord
    // repeats. (Piano-roll entry is closed out by removeNote in the same way.)
    for (let i = pendingNoteOffs.length - 1; i >= 0; i--) {
        if (pendingNoteOffs[i].note !== note) continue;
        const stale = pendingNoteOffs.splice(i, 1)[0];
        if (stale.outputMode === 'midi' && MIDI.hasOutputDevice()) {
            MIDI.sendNoteOff(stale.note);
        } else if (stale.outputMode === 'juno106') {
            sendToJuno106({ type: 'noteOff', value: stale.note });
        }
        PianoRoll.removeNote(stale.note);
    }

    // Add to piano roll visualization
    PianoRoll.addNote(note, velocity, gateLength, appState.currentChordIndex);

    if (appState.outputMode === 'midi' && MIDI.hasOutputDevice()) {
        MIDI.sendNoteOn(note, velocity);
    } else if (appState.outputMode === 'audio') {
        Audio.playNote(note, velocity, gateLength);
    } else if (appState.outputMode === 'juno106') {
        sendToJuno106({ type: 'noteOn', value: note });
    }

    // Schedule note-off via tick-driven queue (immune to background tab throttling).
    // For 'audio' mode the engine handles its own note-off, but we still need
    // to remove the piano roll entry.
    pendingNoteOffs.push({
        note,
        offTime: performance.now() + gateLength,
        outputMode: appState.outputMode
    });
}

export {
    startPlayback,
    stopPlayback,
    regeneratePattern,
    sendToJuno106,
    syncWorkerParam,
    syncChordProgressionToWorker,
    syncSequencerSettings,
    jumpToChord,
    applyTempoChange,
    setChordOrderMode,
    switchOutput,
    launchJuno106,
    clearJunoStatus
};
