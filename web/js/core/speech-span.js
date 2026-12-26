/**
 * The slice of the text field currently owned by the speech recognizer: the final words, the words
 * still being recognized and whatever the user typed behind those (the `tail`).
 * Updating it rewrites only that slice, so text typed before or after it survives.
 */
export class SpeechSpan {
    start = 0;
    length = 0;
    final = '';
    interim = '';
    /** Typed behind the unfinished phrase; it stays behind it until the phrase is final. */
    tail = '';
    // where the unfinished phrase lies within the slice, as last written
    #interimFrom = 0;
    #interimTo = 0;

    /** Starts a fresh span at `position`. */
    begin(position) {
        this.start = position;
        this.length = 0;
        this.final = '';
        this.interim = '';
        this.tail = '';
        this.#interimFrom = 0;
        this.#interimTo = 0;
    }

    /** Field positions of the unfinished phrase. */
    get interimRange() {
        return [this.start + this.#interimFrom, this.start + this.#interimTo];
    }

    /**
     * Returns the field value with the span replaced, and where the caret belongs (behind everything
     * said and typed). Chrome starts later phrases with a space, so doubled spaces are collapsed, and
     * a space is put in where the span would otherwise stick to the word before it.
     */
    apply(currentValue, final, interim) {
        const end = Math.min(this.start + this.length, currentValue.length);
        const head = currentValue.slice(0, this.start);
        const said = spaced(head, collapseBreaks(final));
        let speech = said;
        this.#interimFrom = said.length;
        this.#interimTo = said.length;
        if (interim) {
            speech = spaced(head, collapseBreaks(said + interim));
            if (this.tail) speech = speech.trimEnd();
            this.#interimTo = speech.length;
            speech += attached(speech, this.tail);
        }
        this.length = speech.length;
        this.final = said;
        this.interim = interim;
        return {
            value: head + speech + currentValue.slice(end),
            caret: this.start + speech.length,
        };
    }

    /** Joins the typed tail to the final text once no phrase is unfinished any more. */
    settle() {
        if (this.interim || !this.tail) return;
        const said = this.final.replace(/ +$/, '');
        const joined = said + attached(said, this.tail);
        this.final = /\s$/.test(joined) ? joined : `${joined} `;
        this.tail = '';
    }

    /** Turns the pending interim result into final text. Returns false if there was none. */
    commitInterim() {
        if (!this.interim) return false;
        this.final += `${this.interim} `;
        this.interim = '';
        return true;
    }
}

/** A typed dash stands apart from the word before it, as it does when typed after a finished phrase. */
function attached(before, tail) {
    return /^[-–—]/.test(tail) && /\S$/.test(before) ? ` ${tail}` : tail;
}

/** Fits the space in front of `speech` to the text it follows. */
function spaced(head, speech) {
    if (!speech) return speech;
    if (head === '' || /\s$/.test(head)) return speech.replace(/^ +/, '');
    // no space after an opening bracket or quote, or a dash glued to a word ("e-")
    if (/(\S-|[([{„"'/])$/.test(head) || /^[\s.,;:!?)\]}]/.test(speech)) return speech;
    return ` ${speech}`;
}

/** As collapseSpaces, and no space at the start of a line. */
function collapseBreaks(text) {
    return collapseSpaces(text).replace(/\n +/g, '\n');
}

/** Text as the field shows it: runs of spaces become one. */
export function collapseSpaces(text) {
    return text.replace(/ {2,}/g, ' ');
}

/**
 * Where a new dictation begins. The live caret wins (it survives focus loss);
 * the remembered one is only a fallback when the caret is unknown.
 */
export function resolveStartPosition(caret, remembered, valueLength) {
    const position = Number.isInteger(caret) ? caret : remembered;
    return Math.max(0, Math.min(Number.isInteger(position) ? position : valueLength, valueLength));
}
