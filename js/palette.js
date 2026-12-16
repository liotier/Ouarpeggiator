/**
 * Palettes from the Chord Progression Generator, in Ouarpeggiator's shape.
 *
 * generation.js (inherited verbatim, see README "Inherited code") builds the
 * generator's 16-pad grids: one per voicing style for a template, one for a
 * scale. This module turns them into what the sequencer and the chord grid
 * read: chords with notes, name, numeral and description, plus the template as
 * written, repeats included, for "in order" playback. No DOM, so it runs under
 * node --test.
 */

import {
    keys,
    progressions,
    modes,
    getKeyOffset,
    getScaleDegrees,
    resolveTemplate,
    templateTonality,
    templateSpelling,
    generateProgressionChords,
    chordRoleKey,
    chordPhraseKeys,
    getChordFamily,
    getInversionNotation
} from './modules/musicTheory.js';
import { generateVariants } from './modules/generation.js';
import { t, has } from './locale.js';

/** The generator's name for a key index 0-11 ('C', 'C♯/D♭', ...). */
export function keyName(keyIndex) {
    return keys[keyIndex] ?? keys[0];
}

/**
 * The colour family of a chord type, for the pad's quality class. The
 * generator files dominants under major; Ouarpeggiator gives them their own
 * colour, as it always has.
 */
function colourFamily(chordType) {
    return /^dom/.test(chordType) ? 'dominant' : getChordFamily(chordType);
}

/**
 * The text for a key, or the fallback when it does not resolve: if
 * locales/en.json failed to load, the page shows plain names and no
 * descriptions instead of raw keys.
 */
function say(key, fallback = '', params = {}) {
    return has(key) ? t(key, params) : fallback;
}

function roleText(pad, tonality) {
    return say(chordRoleKey(pad.romanNumeral, pad.chordType, tonality, has));
}

function phraseText(pad) {
    const keysOf = chordPhraseKeys(pad);
    if (!keysOf || !has(keysOf.name) || !has(keysOf.degree)) return '';
    return `${t(keysOf.name)} ${t(keysOf.degree)}`;
}

/** One generator pad as one of Ouarpeggiator's chords. */
export function padToChord(pad, tonality) {
    return {
        notes: pad.notes.slice(),
        name: pad.chordName,
        inversion: getInversionNotation(pad.spelling),
        symbol: pad.romanNumeral,
        type: pad.chordType,
        quality: pad.quality,
        family: colourFamily(pad.chordType),
        noteNames: pad.spelling?.notes ?? [],
        description: roleText(pad, tonality),
        phrase: phraseText(pad),
        isProgressionChord: Boolean(pad.isProgressionChord),
        extrapolated: !pad.isProgressionChord
    };
}

/**
 * The template as written, one entry per chord, repeats kept: the 12-bar
 * blues is twelve entries. Each takes the voicing of the pad that holds its
 * numeral, a progression pad first, so "in order" playback sounds the
 * variant's voicings; a numeral with no pad keeps the generator's own voicing.
 */
function writtenProgression(progression, key, mode, tonality, chords) {
    const written = generateProgressionChords(
        progression, getKeyOffset(key), getScaleDegrees('Major'), mode, templateSpelling(key, tonality)
    );
    return written.map(chord => {
        const symbol = chord.romanNumeral;
        const pad = chords.find(c => c.isProgressionChord && c.symbol === symbol) ||
                    chords.find(c => c.symbol === symbol);
        return { notes: (pad ? pad.notes : chord.notes).slice(), symbol };
    });
}

/**
 * The palettes for the current settings.
 *
 * @param {Object} settings
 * @param {number} settings.key - Key index, 0 = C
 * @param {string} settings.mode - Mode name, used by Scale Mode
 * @param {string} settings.progression - Template value
 * @param {string|null} [settings.category] - Genre the template was chosen under
 * @param {'template'|'scale'} settings.generationMode
 * @returns {Array<{name: string, description: string, chords: Object[],
 *   baseChordCount: number, progressionChords: Object[]}>}
 */
export function buildPalettes({ key, mode, progression, category = null, generationMode }) {
    const name = keyName(key);

    if (generationMode === 'scale') {
        const [variant] = generateVariants({ key: name, mode, generationMode: 'scale' });
        const chords = variant.pads.map(pad => padToChord(pad, variant.tonality));
        // The first row holds one chord per degree of the scale (up to its
        // length): those are what "in order" plays, as before.
        const degrees = Math.min(getScaleDegrees(mode).length, chords.length);
        return [{
            name: say('variants.scaleExploration.label', 'Scale'),
            description: say('variants.scaleExploration.tooltip'),
            chords,
            baseChordCount: degrees,
            progressionChords: chords.slice(0, degrees).map(c => ({ notes: c.notes.slice(), symbol: c.symbol }))
        }];
    }

    const resolved = resolveTemplate(progression, category);
    const tonality = resolved ? templateTonality(resolved.template) : 'major';
    return generateVariants({
        key: name, mode, progression, category: resolved?.category ?? category, generationMode: 'template'
    }).map(variant => {
        const chords = variant.pads.map(pad => padToChord(pad, tonality));
        const styles = variant.styles || [variant.name];
        return {
            name: styles.join(' + '),
            description: styles.map(style => say(`variants.${style}.tooltip`)).filter(Boolean).join(' '),
            chords,
            baseChordCount: chords.filter(c => c.isProgressionChord).length,
            progressionChords: writtenProgression(progression, name, mode, tonality, chords)
        };
    });
}

/** '1-4', '7', '9-12' from sorted pad numbers. */
function ranges(numbers) {
    const out = [];
    for (let i = 0; i < numbers.length; i++) {
        let j = i;
        while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
        out.push(i === j ? `${numbers[i]}` : `${numbers[i]}-${numbers[j]}`);
        i = j;
    }
    return out.join(', ');
}

/**
 * Which pads hold what, for the line under the grid.
 * @param {Object} variant - One of buildPalettes()' results
 * @param {'template'|'scale'} generationMode
 * @returns {string}
 */
export function describePads(variant, generationMode) {
    const total = variant.chords.length;
    let text = '';
    if (generationMode === 'scale') {
        const n = variant.baseChordCount;
        if (n > 0 && n < total) text = `Pads ${ranges([...Array(n).keys()].map(i => i + 1))}: one chord on each degree of the scale, ${ranges([...Array(total - n).keys()].map(i => i + n + 1))}: more chords from it. `;
    } else {
        const flagged = variant.chords.map((c, i) => (c.isProgressionChord ? i + 1 : 0)).filter(Boolean);
        const contiguous = flagged.every((n, i) => n === i + 1);
        if (flagged.length > 0 && contiguous && has('variants.progressionClarification')) {
            text = t('variants.progressionClarification', { count: flagged.length, next: flagged.length + 1 });
        } else if (flagged.length > 0) {
            text = `Pads ${ranges(flagged)} from progression, the others extrapolated. `;
        }
    }
    return text + say('variants.chordDistanceHint');
}

/**
 * The template dropdown's entries, grouped by genre as in the generator, with
 * its labels: 'I—V—vi—IV (Axis of Awesome)', the description as a tooltip.
 * @returns {Array<{genre: string, label: string, options: Array<{value: string, text: string, title: string}>}>}
 */
export function progressionGroups() {
    return Object.entries(progressions).map(([genre, list]) => ({
        genre,
        label: say(`progressionCategories.${genre}`, genre),
        options: list.map(template => {
            const base = `progressions.${genre}.${template.value}`;
            const label = say(`${base}.name`, template.value);
            const nickname = say(`${base}.nickname`);
            return {
                value: template.value,
                text: nickname ? `${label} (${nickname})` : label,
                title: say(`${base}.description`)
            };
        })
    }));
}

/**
 * The mode dropdown's entries, grouped by category as in the generator.
 * @returns {Array<{category: string, label: string, options: Array<{value: string, text: string, title: string}>}>}
 */
export function modeGroups() {
    return Object.entries(modes).map(([category, list]) => ({
        category,
        label: say(`modeCategories.${category}`, category),
        options: list.map(mode => ({
            value: mode,
            text: say(`modes.${mode}.name`, mode),
            title: say(`modes.${mode}.description`)
        }))
    }));
}
