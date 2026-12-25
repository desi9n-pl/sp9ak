import { STORAGE_KEYS } from '../config.js';
import { prepareLocalSpeech } from '../services/local-speech.js';
import { SILENT } from '../services/sound.js';
import { byId } from './dom.js';

const LANGUAGES = ['pl-PL', 'en-US'];
const HINTS = {
    online: 'Online: mowę rozpoznaje serwer Google (przez Chrome). Kliknij, aby nic nie wychodziło z komputera.',
    offline: 'Offline: mowa i tekst zostają na komputerze, zewnętrzne AI jest wyłączone. Kliknij, aby wrócić do sieci.',
};

/** The Online / Offline chip. Offline: speech is recognized on the device and no external AI is called. */
export class OfflineToggle {
    constructor({ storage, dictation, ai, Recognition, toast, log, sound = SILENT }) {
        Object.assign(this, { storage, dictation, ai, Recognition, toast, log, sound });
        this.chip = byId('offlineToggle');
        this.offline = storage.get(STORAGE_KEYS.offline) === 'on';
        this.preparing = null;
        this.chip.addEventListener('click', () => this.toggle());
        // a click on Dyktuj is a chance to fetch the pack that could not be fetched before
        dictation.on('unready', () => this.#prepare());
        this.#apply();
    }

    toggle() {
        this.offline = !this.offline;
        this.storage.set(STORAGE_KEYS.offline, this.offline ? 'on' : 'off');
        this.sound.play(this.offline ? 'on' : 'off');
        this.#apply();
        this.toast.show(this.offline
            ? 'Tryb offline: mowa i tekst zostają na komputerze'
            : 'Tryb online: mowę rozpoznaje serwer Google', 3000);
    }

    #apply() {
        this.chip.textContent = this.offline ? 'Offline' : 'Online';
        this.chip.setAttribute('aria-pressed', String(this.offline));
        this.chip.title = HINTS[this.offline ? 'offline' : 'online'];
        this.dictation.setOffline(this.offline);
        this.ai.setOffline(this.offline);
        if (this.offline) this.#prepare();
    }

    /** Checks (and if needed downloads) the device's language packs. */
    #prepare() {
        this.preparing ??= prepareLocalSpeech(this.Recognition, LANGUAGES, this.log).then(ready => {
            this.preparing = null;
            this.dictation.useLocal(ready);
            if (this.offline && !ready.size) {
                this.toast.show('Offline: ta przeglądarka nie ma rozpoznawania mowy na komputerze – dyktowanie wyłączone', 5000);
            }
        });
        return this.preparing;
    }
}
