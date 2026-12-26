import { TEXT_CASES } from '../core/text-case.js';
import { SILENT } from '../services/sound.js';
import { byId } from './dom.js';

/**
 * Tiny buttons next to the corrected pane's heading that rewrite the selected text
 * (letter case, snake_case, camelCase…). They show only while something is selected.
 */
export class CaseBar {
    constructor({ field, getLanguage, sound = SILENT }) {
        this.field = field;
        this.getLanguage = getLanguage;
        this.sound = sound;
        this.bar = byId('caseBar');
        for (const textCase of TEXT_CASES) this.bar.append(this.#button(textCase));
        // a click must not take the focus (and with it the selection) away from the text
        this.bar.addEventListener('mousedown', event => event.preventDefault());
        for (const type of ['select', 'keyup', 'mouseup', 'input']) field.addEventListener(type, () => this.update());
        document.addEventListener('selectionchange', () => document.activeElement === field && this.update());
        field.addEventListener('focusout', event => this.#leave(event));
        this.bar.addEventListener('focusout', event => this.#leave(event));
    }

    get hasSelection() {
        return this.field.selectionStart !== this.field.selectionEnd;
    }

    update() {
        this.bar.hidden = !this.hasSelection;
    }

    /** Rewrites the selection and keeps it selected, so another style can follow right away. */
    apply(textCase) {
        const { selectionStart: start, selectionEnd: end, value } = this.field;
        if (start === end) return;
        this.field.setRangeText(textCase.apply(value.slice(start, end), this.getLanguage()), start, end, 'select');
        this.sound.play('select');
    }

    #button(textCase) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-tiny case-btn';
        button.dataset.case = textCase.id;
        button.textContent = textCase.label;
        button.title = textCase.name;
        button.setAttribute('aria-label', textCase.name);
        button.addEventListener('click', () => this.apply(textCase));
        return button;
    }

    /** Keyboard users tab from the text into the bar; only leaving both hides it. */
    #leave(event) {
        const next = event.relatedTarget;
        if (next && (next === this.field || this.bar.contains(next))) return;
        this.bar.hidden = true;
    }
}
