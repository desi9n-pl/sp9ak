import { STORAGE_KEYS } from '../config.js';
import { clampRevisionLimit } from '../core/sessions.js';
import { byId } from './dom.js';

/** Settings field: how many older versions one note keeps in the history (0 to the hard ceiling). */
export class RevisionLimit {
    constructor({ storage }) {
        this.input = byId('revisionLimit');
        this.input.value = String(clampRevisionLimit(storage.get(STORAGE_KEYS.revisionLimit)));
        this.input.addEventListener('change', () => {
            // typing "500" or leaving it empty must not store nonsense: show what will really be used
            const limit = clampRevisionLimit(this.input.value);
            this.input.value = String(limit);
            storage.set(STORAGE_KEYS.revisionLimit, String(limit));
        });
    }

    get limit() {
        return clampRevisionLimit(this.input.value);
    }
}
