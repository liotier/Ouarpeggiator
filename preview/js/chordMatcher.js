/**
 * Chord Matcher & Generation Mode Toggle
 *
 * The Chord Matcher takes chords the user already has, lists every key and
 * mode in which all of them can be played, and loads one on click. The test
 * is the generator's (generation.js, inherited: see README "Inherited code"),
 * reached through palette.js; the entered chords also go to the palette, where
 * the generator puts them on pads and flags them. Touches appState and the DOM.
 */

import { appState } from './appState.js';
import { generateProgression, triggerSparkle } from './chordProgression.js';
import { matcherQualities, matcherSuggestions, requirementName } from './palette.js';
import { t, has } from './locale.js';

// As the generator's LIMITS.MAX_CHORD_REQUIREMENTS
const MAX_CHORDS = 16;

const say = (key, fallback) => (has(key) ? t(key) : fallback);

export function toggleChordMatcher() {
    const matcher = document.getElementById('chordMatcher');
    const expanded = matcher.classList.toggle('expanded');
    document.getElementById('chordMatcherToggle')?.setAttribute('aria-expanded', String(expanded));
}

/**
 * Wire the panel: the header is a native <button>, so Enter and Space already
 * fire 'click'. Fills the quality menu from the generator's list; call after
 * the locale has loaded.
 */
export function initChordMatcherToggle() {
    document.getElementById('chordMatcherToggle')?.addEventListener('click', toggleChordMatcher);
    document.getElementById('addChordBtn')?.addEventListener('click', addChordRequirement);
    document.getElementById('clearChordsBtn')?.addEventListener('click', clearChordRequirements);
}

export function populateQualityOptions() {
    const select = document.getElementById('chordQuality');
    if (!select) return;
    const placeholder = select.options[0];
    select.replaceChildren(placeholder, ...matcherQualities().map(q => new Option(q.text, q.value)));
}

function showMatcherMessage(text) {
    const el = document.getElementById('chordMatcherMessage');
    if (el) el.textContent = text;
}

/** The entered chords changed: list, suggestions and palette follow. */
function chordsChanged() {
    renderSelectedChords();
    updateSuggestions();
    if (appState.hasGeneratedOnce) generateProgression();
}

export function addChordRequirement() {
    const noteSelect = document.getElementById('chordNote');
    const qualitySelect = document.getElementById('chordQuality');
    if (!noteSelect.value || !qualitySelect.value) {
        showMatcherMessage('Choose a note and a quality first.');
        return;
    }

    const chord = { note: noteSelect.value, quality: qualitySelect.value };
    chord.display = requirementName(chord);
    noteSelect.value = '';
    qualitySelect.value = '';

    if (appState.selectedChords.some(c => c.display === chord.display)) {
        showMatcherMessage(`${chord.display} is already in the list.`);
        return;
    }
    if (appState.selectedChords.length >= MAX_CHORDS) {
        showMatcherMessage(`At most ${MAX_CHORDS} chords.`);
        return;
    }
    showMatcherMessage('');
    appState.selectedChords.push(chord);
    chordsChanged();
}

export function removeChordRequirement(index) {
    appState.selectedChords.splice(index, 1);
    showMatcherMessage('');
    chordsChanged();
}

export function clearChordRequirements() {
    appState.selectedChords = [];
    showMatcherMessage('');
    chordsChanged();
}

export function renderSelectedChords() {
    const container = document.getElementById('selectedChords');
    if (!container) return;
    if (appState.selectedChords.length === 0) {
        const none = document.createElement('span');
        none.className = 'no-chords';
        none.textContent = say('chordMatcher.noChordsSelected', 'No chords selected');
        container.replaceChildren(none);
        return;
    }
    container.replaceChildren(...appState.selectedChords.map((chord, index) => {
        const tag = document.createElement('span');
        tag.className = 'chord-tag';
        tag.append(chord.display);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', `Remove ${chord.display}`);
        remove.addEventListener('click', () => removeChordRequirement(index));
        tag.append(remove);
        return tag;
    }));
}

/**
 * List the keys and modes that hold every entered chord, one line per key,
 * each mode a button that loads that key and mode.
 */
export function updateSuggestions() {
    const container = document.getElementById('suggestionList');
    const suggestionsContainer = document.getElementById('keyModeSuggestions');
    if (!container || !suggestionsContainer) return;

    if (appState.selectedChords.length === 0) {
        suggestionsContainer.style.display = 'none';
        container.replaceChildren();
        return;
    }
    suggestionsContainer.style.display = 'block';

    const groups = matcherSuggestions(appState.selectedChords);
    if (groups.length === 0) {
        const none = document.createElement('div');
        none.className = 'suggestion-item incompatible';
        none.textContent = say('messages.noCompatibleKeysFound', 'No compatible keys found. Try fewer or different chords.');
        container.replaceChildren(none);
        return;
    }

    container.replaceChildren(...groups.map(group => {
        const row = document.createElement('div');
        row.className = 'suggestion-group';
        const label = document.createElement('strong');
        label.textContent = `${group.name}:`;
        row.append(label);
        for (const mode of group.modes) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'suggestion-item compatible';
            button.textContent = mode;
            const current = appState.key === group.key && appState.mode === mode;
            button.classList.toggle('current', current);
            button.setAttribute('aria-pressed', String(current));
            button.title = `Load ${group.name} ${mode}`;
            button.addEventListener('click', () => applySuggestion(group.key, mode));
            row.append(button);
        }
        return row;
    }));
}

/** Load a suggested key and mode, and rebuild the palette in them. */
export function applySuggestion(key, mode) {
    const keySelect = document.getElementById('keySelect');
    const modeSelect = document.getElementById('modeSelect');
    keySelect.value = String(key);
    modeSelect.value = mode;
    appState.key = key;
    appState.mode = mode;
    triggerSparkle();
    generateProgression();
    updateSuggestions();
}

// ============================================================================
// Generation Mode Toggle
// ============================================================================

export function switchGenerationMode(mode) {
    appState.generationMode = mode;

    const paletteContainer = document.getElementById('paletteModeContainer');
    const scaleContainer = document.getElementById('scaleModeContainer');

    if (mode === 'template') {
        paletteContainer.classList.add('active');
        scaleContainer.classList.remove('active');
    } else {
        paletteContainer.classList.remove('active');
        scaleContainer.classList.add('active');
    }
}
