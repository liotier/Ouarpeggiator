/**
 * Chord Progression Generation & Rendering
 *
 * Asks palette.js for the palettes of the current settings (the Chord
 * Progression Generator's, see README "Inherited code"), fills the template and
 * mode dropdowns from the generator's catalogue, renders the 16-pad chord grid
 * with per-chord mini-keyboards, and handles pad interaction.
 */

import { appState, TIMING } from './appState.js';
import { analyzeVoiceLeading } from './modules/harmony.js';
import { buildPalettes, describePads, progressionGroups, modeGroups } from './palette.js';
import { t, has } from './locale.js';
import * as Audio from './modules/audio.js';
import * as MIDI from './midi.js';
import { sendToJuno106, syncChordProgressionToWorker, jumpToChord } from './transport.js';
import { applyTranspose } from './sequencerCore.js';

function triggerSparkle() {
    const btn = document.getElementById('generateBtn');
    if (btn) {
        btn.classList.add('sparkle');
        setTimeout(() => btn.classList.remove('sparkle'), TIMING.SPARKLE_DURATION);
    }
}

// Keyboard SVG Generation (from Chord Progression Generator)
// ============================================================================

function generateKeyboardSVG(notes) {
    if (!notes || notes.length === 0) return '';

    // Determine octave range to display - start at the lowest note's octave
    const minNote = Math.min(...notes);
    const startOctave = Math.floor(minNote / 12);
    const startNote = startOctave * 12;

    // Create set of active notes (absolute, not modulo)
    const activeNotes = new Set(notes);

    // Two octaves = 14 white keys
    const whiteKeyPattern = [0, 2, 4, 5, 7, 9, 11];
    const blackKeyPattern = [1, 3, 6, 8, 10];

    let svg = '<svg viewBox="0 0 196 35" xmlns="http://www.w3.org/2000/svg">';

    // Draw two octaves of white keys
    for (let octave = 0; octave < 2; octave++) {
        whiteKeyPattern.forEach((note, i) => {
            const x = (octave * 7 + i) * 14;
            const absoluteNote = startNote + (octave * 12) + note;
            const active = activeNotes.has(absoluteNote);
            svg += `<rect x="${x}" y="0" width="13" height="35" fill="${active ? '#f59e0b' : 'white'}" stroke="#333" stroke-width="1"/>`;
        });
    }

    // Draw two octaves of black keys
    const whiteKeyIndices = [0, 1, 3, 4, 5];
    for (let octave = 0; octave < 2; octave++) {
        blackKeyPattern.forEach((note, i) => {
            const x = (octave * 7 + whiteKeyIndices[i]) * 14 + 8.5;
            const absoluteNote = startNote + (octave * 12) + note;
            const active = activeNotes.has(absoluteNote);
            svg += `<rect x="${x}" y="0" width="10" height="21" fill="${active ? '#dc2626' : '#333'}" stroke="#000" stroke-width="1"/>`;
        });
    }

    svg += '</svg>';
    return svg;
}

// ============================================================================
// Dropdowns, from the generator's catalogue
// ============================================================================

function fillGroups(select, groups, dataKey) {
    select.replaceChildren(...groups.map(group => {
        const optgroup = document.createElement('optgroup');
        optgroup.label = group.label;
        group.options.forEach(entry => {
            const option = document.createElement('option');
            option.value = entry.value;
            option.textContent = entry.text;
            if (entry.title) option.title = entry.title;
            if (dataKey) option.dataset[dataKey] = group[dataKey];
            optgroup.appendChild(option);
        });
        return optgroup;
    }));
}

/**
 * Fill the template and mode dropdowns from the generator's catalogue, then
 * select the current state. Called once at start-up, before saved settings
 * are restored into them.
 */
function populateSelects() {
    const progressionSelect = document.getElementById('progressionSelect');
    const modeSelect = document.getElementById('modeSelect');
    fillGroups(progressionSelect, progressionGroups(), 'genre');
    fillGroups(modeSelect, modeGroups(), null);
    if (has('tooltips.paletteMode')) progressionSelect.title = t('tooltips.paletteMode');
    if (has('tooltips.scaleMode')) modeSelect.title = t('tooltips.scaleMode');
    selectProgression(appState.progressionTemplate, appState.progressionCategory);
    modeSelect.value = appState.mode;
}

/**
 * Select a template in the dropdown, under its genre when given: the same
 * template is listed under several genres, and the genre chooses the
 * extrapolated pads. Updates the state to what is selected.
 * @returns {boolean} false if no entry has that value
 */
function selectProgression(value, genre = null) {
    const select = document.getElementById('progressionSelect');
    const options = [...select.options];
    const match = options.find(o => o.value === value && o.dataset.genre === genre) ||
                  options.find(o => o.value === value);
    if (!match) return false;
    select.selectedIndex = options.indexOf(match);
    appState.progressionTemplate = match.value;
    appState.progressionCategory = match.dataset.genre || null;
    return true;
}

// ============================================================================
// Chord Progression Generation
// ============================================================================

function generateProgression() {
    appState.key = Number.parseInt(document.getElementById('keySelect').value);

    if (appState.generationMode === 'template') {
        const select = document.getElementById('progressionSelect');
        const option = select.options[select.selectedIndex];
        appState.progressionTemplate = select.value;
        appState.progressionCategory = option?.dataset.genre || null;
        const nickname = option?.textContent.match(/\(([^)]+)\)$/);
        appState.progressionName = nickname ? nickname[1] : '';
    } else {
        appState.mode = document.getElementById('modeSelect').value;
    }

    try {
        appState.variants = buildPalettes({
            key: appState.key,
            mode: appState.mode,
            progression: appState.progressionTemplate,
            category: appState.progressionCategory,
            generationMode: appState.generationMode,
            chordRequirements: appState.selectedChords
        });
    } catch (error) {
        console.error('[Ouarpeggiator] Progression generation failed:', error);
        appState.variants = [];
    }
    if (appState.variants.length === 0) {
        // Keep the grid usable: a bare I-IV-V-I in the current key.
        const root = 60 + (appState.key || 0);
        const chords = [[0, 'I'], [5, 'IV'], [7, 'V'], [0, 'I']].map(([offset, symbol]) => ({
            notes: [root + offset, root + offset + 4, root + offset + 7],
            name: symbol, inversion: '', symbol, type: 'major', quality: 'Major', family: 'major',
            noteNames: [], description: '', phrase: '', isProgressionChord: true, extrapolated: false
        }));
        appState.variants = [{
            name: 'Error',
            description: 'Generation failed - see the browser console',
            chords,
            tonicIndex: 0,
            baseChordCount: chords.length,
            progressionChords: chords.map(c => ({ notes: c.notes.slice(), symbol: c.symbol }))
        }];
    }

    // Reset to first variant and update UI
    appState.currentVariantIndex = 0;
    appState.chordProgression = appState.variants[0].chords;
    appState.currentChordIndex = 0;
    // How many pads came from the template (drives "play in order" looping).
    appState.progressionLength = appState.variants[0].baseChordCount || 0;
    appState.orderedProgression = appState.variants[0].progressionChords || [];
    appState.progressionPos = 0;
    appState.hasGeneratedOnce = true;

    updateVariantSelector();
    updatePaletteHint();
    renderChordGrid();
    syncChordProgressionToWorker();
    console.log('[Ouarpeggiator] generateProgression complete:', appState.generationMode, '→', appState.variants.length, 'variant(s),', appState.chordProgression.length, 'chords');
}

function updateVariantSelector() {
    const selector = document.getElementById('variantSelect');
    const description = document.getElementById('variantDescription');

    selector.replaceChildren(...appState.variants.map((v, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = v.name;
        return option;
    }));
    selector.value = String(appState.currentVariantIndex);

    const currentVariant = appState.variants[appState.currentVariantIndex];
    if (currentVariant && description) {
        description.textContent = currentVariant.description;
    }
}

function switchVariant(index) {
    if (index < 0 || index >= appState.variants.length) return;

    appState.currentVariantIndex = index;
    appState.chordProgression = appState.variants[index].chords;
    appState.currentChordIndex = 0;
    appState.progressionLength = appState.variants[index].baseChordCount || 0;
    appState.orderedProgression = appState.variants[index].progressionChords || [];
    appState.progressionPos = 0;

    const description = document.getElementById('variantDescription');
    const currentVariant = appState.variants[index];
    if (currentVariant && description) {
        description.textContent = currentVariant.description;
    }

    updatePaletteHint();
    renderChordGrid();
    syncChordProgressionToWorker();
}

/** The line under the grid: which pads hold the progression, what colours mean. */
function updatePaletteHint() {
    const el = document.getElementById('paletteHint');
    const variant = appState.variants[appState.currentVariantIndex];
    if (el && variant) el.textContent = describePads(variant, appState.generationMode);
}

// The chord grid writes these into innerHTML; the generator's names, numerals
// and texts are its own data, but escaping keeps that a matter of fact.
function escapeHtml(text) {
    return String(text ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

const DISTANCE_CLASSES = ['vl-smooth', 'vl-moderate', 'vl-leap'];

/** The class of a pad for its chord's distance from another, as in the generator. */
function distanceClass(reference, chord) {
    const voiceLeading = analyzeVoiceLeading(reference?.notes, chord?.notes);
    if (!voiceLeading) return '';
    return DISTANCE_CLASSES[voiceLeading.smoothness >= 4 ? 0 : voiceLeading.smoothness >= 2 ? 1 : 2];
}

function renderChordGrid() {
    const grid = document.getElementById('chordGrid');

    // Use DocumentFragment to batch DOM manipulations (reduces reflows from 16 to 1)
    const fragment = document.createDocumentFragment();

    // Until a pad is chosen, colours show the distance from the tonic
    const tonicIndex = appState.variants[appState.currentVariantIndex]?.tonicIndex ?? 0;
    const tonicChord = appState.chordProgression[tonicIndex];

    appState.chordProgression.forEach((chord, index) => {
        const pad = document.createElement('div');

        const voiceLeadingClass = index === tonicIndex ? '' : distanceClass(tonicChord, chord);

        // Build class list
        const classes = ['chord-pad'];
        if (chord.isProgressionChord) classes.push('progression-chord');
        if (chord.isChordMatcherChord) classes.push('chord-matcher-chord');
        if (chord.extrapolated) classes.push('extrapolated');
        if (voiceLeadingClass) classes.push(voiceLeadingClass);
        if (index === appState.currentChordIndex && appState.isPlaying) classes.push('current');
        pad.className = classes.join(' ');

        const qualityClass = `quality-${chord.family || 'major'}`;
        const displayName = (chord.name || '—') + (chord.inversion || '');

        pad.dataset.notes = chord.notes ? chord.notes.join(',') : '';
        pad.dataset.roman = chord.symbol || '';
        pad.dataset.quality = chord.quality || '';
        pad.dataset.role = chord.description || '';
        pad.dataset.padId = index + 1;
        pad.dataset.originalVlClass = voiceLeadingClass;
        if (chord.phrase) pad.title = chord.phrase;
        // One tab stop for the grid, on the first pad: see initChordGrid()
        pad.setAttribute('role', 'button');
        pad.tabIndex = index === 0 ? 0 : -1;
        pad.setAttribute('aria-label', `${displayName} (${chord.symbol}), pad ${index + 1}`);

        pad.innerHTML = `
            <div class="chord-pad-row">
                <div class="chord-text-column">
                    <div class="chord-name">${escapeHtml(displayName)}</div>
                    <div class="chord-quality ${qualityClass}">${escapeHtml(chord.quality)}</div>
                    <div class="chord-roman">${escapeHtml(chord.symbol)}</div>
                </div>
                <div class="chord-info-column">
                    <div class="chord-role">${escapeHtml(chord.description)}</div>
                    <div class="chord-notes">${escapeHtml((chord.noteNames || []).join(' '))}</div>
                </div>
            </div>
            <div class="chord-keyboard">${chord.notes ? generateKeyboardSVG(chord.notes) : ''}</div>
        `;

        // Click to play chord and show proximity coloring
        pad.addEventListener('click', () => {
            if (chord.notes) {
                playChordWithFeedback(index, pad);
                showChordProximity(index);
            }
        });

        fragment.appendChild(pad);
    });

    // The grid is drawn again at each chord change: a pad reached by keyboard
    // keeps the focus
    const focused = [...grid.children].indexOf(document.activeElement);

    // Single DOM update instead of 16 individual appendChild calls
    grid.replaceChildren(fragment);
    if (grid.children[focused]) {
        grid.children[0].tabIndex = -1;
        grid.children[focused].tabIndex = 0;
        grid.children[focused].focus({ preventScroll: true });
    }
}

function showChordProximity(referenceIndex) {
    const referenceChord = appState.chordProgression[referenceIndex];
    if (!referenceChord || !referenceChord.notes) return;

    const pads = document.querySelectorAll('.chord-pad');

    pads.forEach((pad, index) => {
        pad.classList.remove(...DISTANCE_CLASSES, 'vl-reference');
        const added = index === referenceIndex ? 'vl-reference' : distanceClass(referenceChord, appState.chordProgression[index]);
        if (added) pad.classList.add(added);
    });
}

const ARROWS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };

/**
 * Pads by keyboard, once at start-up: Tab reaches the grid, the arrows move
 * inside it, Enter and Space do what a click does.
 */
function initChordGrid() {
    document.getElementById('chordGrid').addEventListener('keydown', event => {
        const pad = event.target.closest('.chord-pad');
        if (!pad || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!event.repeat) pad.click();
            return;
        }
        const step = ARROWS[event.key];
        if (!step) return;
        event.preventDefault();
        const pads = [...pad.parentElement.children];
        const from = pads.indexOf(pad);
        const target = pads[from + step];
        const leavesRow = Math.abs(step) === 1 && Math.floor(from / 4) !== Math.floor((from + step) / 4);
        if (!target || leavesRow) return;
        pad.tabIndex = -1;
        target.tabIndex = 0;
        target.focus();
    });
}

function playChordWithFeedback(index, padElement) {
    const chord = appState.chordProgression[index];
    if (!chord || !chord.notes) return;

    // Visual feedback
    padElement.classList.add('playing');
    setTimeout(() => padElement.classList.remove('playing'), 300);

    // While playing, a pad press jumps the arpeggio/stab to that chord instead
    // of blasting a one-shot preview on top of the running sequence — the
    // sequencer voices the new chord on the next step.
    if (appState.isPlaying) {
        jumpToChord(index);
        return;
    }

    // Stopped: audition the chord as a one-shot preview, matching the live
    // transpose so the preview reflects what will actually play.
    if (!Audio.isAudioAvailable()) {
        Audio.initAudio();
    }

    const notes = chord.notes.map(note => applyTranspose(note, appState));

    if (appState.outputMode === 'audio') {
        Audio.playChord(notes, 80, 400);
    } else if (appState.outputMode === 'midi' && MIDI.hasOutputDevice()) {
        notes.forEach(note => {
            MIDI.sendNoteOn(note, 80);
            setTimeout(() => MIDI.sendNoteOff(note), 350);
        });
    } else if (appState.outputMode === 'juno106') {
        notes.forEach(note => {
            sendToJuno106({ type: 'noteOn', value: note });
            setTimeout(() => sendToJuno106({ type: 'noteOff', value: note }), 350);
        });
    }
}


export {
    triggerSparkle,
    generateProgression,
    updateVariantSelector,
    switchVariant,
    renderChordGrid,
    initChordGrid,
    playChordWithFeedback,
    populateSelects,
    selectProgression
};
