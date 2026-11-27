import { STORAGE_KEYS } from '../config.js';
import { byId } from './dom.js';

/** Settings checkbox: start with the last saved note instead of the empty start screen (off by default). */
export class StartupToggle {
    constructor({ storage }) {
        this.toggle = byId('startLastToggle');
        this.toggle.checked = storage.get(STORAGE_KEYS.startWith) === 'last';
        this.toggle.addEventListener('change', () => {
            storage.set(STORAGE_KEYS.startWith, this.toggle.checked ? 'last' : 'empty');
        });
    }

    get lastNote() {
        return this.toggle.checked;
    }
}
