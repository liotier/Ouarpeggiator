/**
 * Audio Module
 *
 * Web Audio API implementation for sound output: the browser tone, for users
 * without a MIDI instrument.
 */

// ============================================================================
// Audio Context Management
// ============================================================================

let audioContext = null;
let masterGain = null;
let isInitialized = false;

// Active voices for polyphonic playback
const activeVoices = new Map();

// Default synth settings
const synthSettings = {
    waveform: 'triangle',  // 'sine', 'triangle', 'sawtooth', 'square'
    attack: 0.02,
    decay: 0.1,
    sustain: 0.3,
    release: 0.3,
    masterVolume: 0.5,
    filterFreq: 2000,
    filterQ: 1,
};

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize the Web Audio context
 * Must be called after user interaction (browser requirement)
 * @returns {boolean} - Success
 */
export function initAudio() {
    if (isInitialized) return true;

    try {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // Create master gain
        masterGain = audioContext.createGain();
        masterGain.gain.value = synthSettings.masterVolume;
        masterGain.connect(audioContext.destination);

        isInitialized = true;
        console.log('Web Audio initialized');
        return true;
    } catch (error) {
        console.error('Failed to initialize Web Audio:', error);
        return false;
    }
}

/**
 * Resume audio context if suspended
 * Required for browsers that suspend audio until user interaction
 */
export async function resumeAudio() {
    if (audioContext?.state === 'suspended') {
        await audioContext.resume();
    }
}

/**
 * Check if audio is available
 * @returns {boolean}
 */
export function isAudioAvailable() {
    return isInitialized && audioContext !== null;
}

/**
 * Get the current audio context time
 * Used for accurate timing that doesn't get throttled in background tabs
 * @returns {number} - Current time in seconds, or null if audio not initialized
 */
export function getCurrentTime() {
    return audioContext ? audioContext.currentTime : null;
}

// ============================================================================
// Synth Settings
// ============================================================================

/**
 * Set synthesizer waveform
 * @param {string} waveform - 'sine', 'triangle', 'sawtooth', 'square'
 */
export function setWaveform(waveform) {
    if (['sine', 'triangle', 'sawtooth', 'square'].includes(waveform)) {
        synthSettings.waveform = waveform;
    }
}

// ============================================================================
// MIDI to Frequency Conversion
// ============================================================================

/**
 * Convert MIDI note to frequency
 * @param {number} midiNote - MIDI note number (0-127)
 * @returns {number} - Frequency in Hz
 */
function midiToFrequency(midiNote) {
    return 440 * Math.pow(2, (midiNote - 69) / 12);
}

// ============================================================================
// Note Playback
// ============================================================================

/**
 * Play a note with the synthesizer
 * @param {number} midiNote - MIDI note number
 * @param {number} velocity - Velocity (0-127)
 * @param {number} duration - Duration in milliseconds (optional, for auto note-off)
 * @returns {Object} - Voice object for manual control
 */
export function playNote(midiNote, velocity = 100, duration = null) {
    if (!isInitialized || !audioContext) {
        initAudio();
    }

    if (!audioContext) return null;

    // Resume if suspended
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }

    const now = audioContext.currentTime;
    const freq = midiToFrequency(midiNote);
    const velocityGain = (velocity / 127) * 0.8;

    // Create oscillator
    const oscillator = audioContext.createOscillator();
    oscillator.type = synthSettings.waveform;
    oscillator.frequency.value = freq;

    // Create filter
    const filter = audioContext.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = synthSettings.filterFreq;
    filter.Q.value = synthSettings.filterQ;

    // Create gain for envelope
    const gainNode = audioContext.createGain();
    gainNode.gain.value = 0;

    // Connect: oscillator -> filter -> gain -> master
    oscillator.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(masterGain);

    // Apply ADSR envelope
    const { attack, decay, sustain } = synthSettings;

    // Attack
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(velocityGain, now + attack);

    // Decay to sustain
    gainNode.gain.linearRampToValueAtTime(velocityGain * sustain, now + attack + decay);

    // Start oscillator
    oscillator.start(now);

    // Store voice
    const voice = {
        oscillator,
        gainNode,
        filter,
        midiNote,
        startTime: now,
    };

    // Stop any existing voice on this note
    if (activeVoices.has(midiNote)) {
        stopNote(midiNote);
    }

    activeVoices.set(midiNote, voice);

    // Auto note-off if duration specified
    if (duration) {
        setTimeout(() => {
            stopNote(midiNote);
        }, duration);
    }

    return voice;
}

/**
 * Stop a note
 * @param {number} midiNote - MIDI note number
 */
function stopNote(midiNote) {
    const voice = activeVoices.get(midiNote);
    if (!voice || !audioContext) return;

    const now = audioContext.currentTime;
    const { release } = synthSettings;

    // Release envelope
    voice.gainNode.gain.cancelScheduledValues(now);
    voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
    voice.gainNode.gain.linearRampToValueAtTime(0, now + release);

    // Stop oscillator after release
    voice.oscillator.stop(now + release + 0.1);

    // Remove from active voices
    activeVoices.delete(midiNote);
}

/**
 * Stop all notes immediately
 */
export function stopAllNotes() {
    activeVoices.forEach(voice => {
        if (voice.oscillator) {
            try {
                voice.gainNode.gain.setValueAtTime(0, audioContext.currentTime);
                voice.oscillator.stop(audioContext.currentTime + 0.01);
            } catch {
                // Oscillator may already be stopped
            }
        }
    });
    activeVoices.clear();
}

// ============================================================================
// Chord Playback
// ============================================================================

/**
 * Play a chord (multiple notes)
 * @param {number[]} notes - Array of MIDI note numbers
 * @param {number} velocity - Velocity (0-127)
 * @param {number} duration - Duration in milliseconds
 */
export function playChord(notes, velocity = 100, duration = 500) {
    if (!notes || notes.length === 0) return;

    notes.forEach(note => {
        playNote(note, velocity, duration);
    });
}
