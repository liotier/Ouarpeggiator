/**
 * Text inherited from the Chord Progression Generator.
 *
 * The generator keeps every name and description (templates, modes, voicing
 * styles, what each chord does) in locales/en.json, copied here verbatim with
 * its theory modules (see README, "Inherited code"). Ouarpeggiator is English
 * only, so this is the generator's lookup reduced to one language: the same
 * dot-separated keys and {{param}} placeholders, without language switching.
 */

let strings = null;

/**
 * Load locales/en.json. Call once before anything renders text from it.
 * @param {string} [url] - Where the file is served
 * @returns {Promise<void>}
 */
export async function loadLocale(url = 'locales/en.json') {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`could not load ${url}: HTTP ${response.status}`);
    strings = await response.json();
}

/**
 * Use an already parsed locale object (tests, or a caller that loaded it).
 * @param {Object} data - The parsed contents of en.json
 */
export function setLocale(data) {
    strings = data;
}

function lookup(key) {
    return key.split('.').reduce((node, part) => node?.[part], strings);
}

/**
 * Does a key resolve ?
 * @param {string} key - Dot-separated key, e.g. 'chordRoles.V7'
 * @returns {boolean}
 */
export function has(key) {
    return lookup(key) !== undefined;
}

/**
 * The text for a key, with {{param}} placeholders filled in; the key itself
 * when it does not resolve, as in the generator.
 * @param {string} key - Dot-separated key
 * @param {Object} [params] - Placeholder values
 * @returns {string}
 */
export function t(key, params = {}) {
    const value = lookup(key);
    if (value === undefined) return key;
    if (typeof value !== 'string') return value;
    return value.replaceAll(/\{\{(\w+)\}\}/g, (_, name) => params[name] ?? `{{${name}}}`);
}
