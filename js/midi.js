/**
 * MIDI Controller Module
 *
 * WebMIDI devices, notes, and the clock and transport messages of a clock
 * master. Output only: inputs are listed for the diagnostics, never opened.
 * Adapted from the AkaiMPC Chord Progression Generator.
 *
 * MIDI Clock: 24 PPQN (Pulses Per Quarter Note)
 * Transport messages: Start (0xFA), Stop (0xFC)
 */

// ============================================================================
// Module State
// ============================================================================

let midiAccess = null;
let midiOutput = null;

// Track active notes for proper cleanup
const activeNotes = new Map(); // note -> { channel, timeoutId }

// ============================================================================
// WebMIDI Initialization
// ============================================================================

/**
 * Initialize WebMIDI and request access
 * @returns {Promise<MIDIAccess|null>} - MIDI access object or null if unavailable
 */
async function initMIDI() {
    if (!navigator.requestMIDIAccess) {
        console.warn('WebMIDI not supported in this browser');
        return null;
    }

    try {
        midiAccess = await navigator.requestMIDIAccess({ sysex: false });

        // Set up device change listener
        midiAccess.onstatechange = handleDeviceChange;

        console.log('WebMIDI initialized successfully');
        return midiAccess;
    } catch (error) {
        console.error('Failed to initialize WebMIDI:', error);
        return null;
    }
}

/**
 * Handle MIDI device connection/disconnection
 * @param {MIDIConnectionEvent} event
 */
function handleDeviceChange(event) {
    console.log(`MIDI device ${event.port.state}: ${event.port.name} (${event.port.type})`);

    // If the selected device was disconnected, forget it
    if (event.port.state === 'disconnected' && event.port === midiOutput) {
        midiOutput = null;
    }
}

// ============================================================================
// Device Enumeration
// ============================================================================

/**
 * Get list of available MIDI inputs
 * @returns {Array<{id: string, name: string}>}
 */
function getInputDevices() {
    if (!midiAccess) return [];

    const devices = [];
    midiAccess.inputs.forEach((input) => {
        devices.push({
            id: input.id,
            name: input.name || `Input ${input.id}`
        });
    });
    return devices;
}

/**
 * Get list of available MIDI outputs
 * @returns {Array<{id: string, name: string}>}
 */
function getOutputDevices() {
    if (!midiAccess) return [];

    const devices = [];
    midiAccess.outputs.forEach((output) => {
        devices.push({
            id: output.id,
            name: output.name || `Output ${output.id}`
        });
    });
    return devices;
}

// ============================================================================
// Device Selection
// ============================================================================

/**
 * Select a MIDI output device
 * @param {string} deviceId - The device ID to select
 * @returns {boolean} - Success
 */
function selectOutputDevice(deviceId) {
    if (!midiAccess) {
        // Nothing to deselect, and nothing wrong with that
        if (deviceId) console.warn('MIDI not initialized');
        return !deviceId;
    }

    // Leave nothing sounding on the port being left (a pad's preview, say)
    if (midiOutput && midiOutput.id !== deviceId) stopAllNotes();

    if (!deviceId) {
        midiOutput = null;
        return true;
    }

    const output = midiAccess.outputs.get(deviceId);
    if (!output) {
        console.warn(`MIDI output device not found: ${deviceId}`);
        return false;
    }

    midiOutput = output;
    console.log(`Selected MIDI output: ${output.name}`);
    return true;
}

/**
 * Get currently selected output device
 * @returns {MIDIOutput|null}
 */
function getSelectedOutput() {
    return midiOutput;
}

// ============================================================================
// Note Output
// ============================================================================

/**
 * Send a Note On message
 * @param {number} note - MIDI note number (0-127)
 * @param {number} velocity - Velocity (0-127)
 * @param {number} channel - MIDI channel (0-15)
 */
function sendNoteOn(note, velocity, channel = 0) {
    if (!midiOutput) return;

    const status = 0x90 | (channel & 0x0F);
    midiOutput.send([status, note & 0x7F, velocity & 0x7F]);
}

/**
 * Send a Note Off message
 * @param {number} note - MIDI note number (0-127)
 * @param {number} channel - MIDI channel (0-15)
 */
function sendNoteOff(note, channel = 0) {
    if (!midiOutput) return;

    const status = 0x80 | (channel & 0x0F);
    midiOutput.send([status, note & 0x7F, 0]);
}

/**
 * Play a note with automatic note-off after duration
 * @param {number} note - MIDI note number
 * @param {number} velocity - Velocity
 * @param {number} duration - Duration in milliseconds
 * @param {number} channel - MIDI channel
 * @returns {number} - Timeout ID for cancellation
 */
function playNote(note, velocity, duration, channel = 0) {
    sendNoteOn(note, velocity, channel);

    // Cancel any existing timeout for this note
    const existingEntry = activeNotes.get(note);
    if (existingEntry) {
        clearTimeout(existingEntry.timeoutId);
    }

    const timeoutId = setTimeout(() => {
        sendNoteOff(note, channel);
        activeNotes.delete(note);
    }, duration);

    activeNotes.set(note, { channel, timeoutId });
    return timeoutId;
}

/**
 * Stop all currently playing notes
 */
function stopAllNotes() {
    // Send note-off for all active notes
    activeNotes.forEach(({ channel }, note) => {
        sendNoteOff(note, channel);
    });
    activeNotes.clear();

    // Also send All Notes Off on all channels (CC 123)
    if (midiOutput) {
        for (let ch = 0; ch < 16; ch++) {
            midiOutput.send([0xB0 | ch, 123, 0]);
        }
    }
}

// ============================================================================
// Clock Output (Master Mode)
// ============================================================================

/**
 * Send a MIDI Clock tick
 */
function sendClock() {
    if (!midiOutput) return;
    midiOutput.send([0xF8]);
}

/**
 * Send Start message
 */
function sendStart() {
    if (!midiOutput) return;
    midiOutput.send([0xFA]);
}

/**
 * Send Stop message
 */
function sendStop() {
    if (!midiOutput) return;
    midiOutput.send([0xFC]);
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Check if WebMIDI is available
 * @returns {boolean}
 */
function isWebMIDIAvailable() {
    return !!navigator.requestMIDIAccess;
}

/**
 * Check if MIDI has been initialized
 * @returns {boolean}
 */
function isMIDIInitialized() {
    return midiAccess !== null;
}

/**
 * Check if an output device is selected
 * @returns {boolean}
 */
function hasOutputDevice() {
    return midiOutput !== null;
}

// ============================================================================
// Exports
// ============================================================================

export {
    // Initialization
    initMIDI,
    isWebMIDIAvailable,
    isMIDIInitialized,

    // Device management
    getInputDevices,
    getOutputDevices,
    selectOutputDevice,
    getSelectedOutput,
    hasOutputDevice,

    // Note output
    sendNoteOn,
    sendNoteOff,
    playNote,
    stopAllNotes,

    // Clock/Transport output (master mode)
    sendClock,
    sendStart,
    sendStop
};
