/** Rules for what is worth keeping in the session history. */

/** Shortest text saved as a session at all. */
export const MIN_SESSION_LENGTH = 5;
/** Dictation is only auto-saved above this length, to skip accidental taps. */
export const MIN_AUTOSAVE_LENGTH = 10;

export function shouldSaveSession(text, lastSaved) {
    const trimmed = text.trim();
    return trimmed.length >= MIN_SESSION_LENGTH && trimmed !== lastSaved;
}

/** Older versions kept per note when the user has not chosen a number. */
export const DEFAULT_REVISION_LIMIT = 20;
/** Hard ceiling of the setting: every revision is a full copy of the text in the history file. */
export const MAX_REVISION_LIMIT = 100;

/** Turns whatever was typed or stored into a whole number from 0 to the ceiling; junk gives the default. */
export function clampRevisionLimit(value) {
    const blank = value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
    const number = blank ? NaN : Number(value);
    if (!Number.isFinite(number)) return DEFAULT_REVISION_LIMIT;
    return Math.min(MAX_REVISION_LIMIT, Math.max(0, Math.floor(number)));
}
