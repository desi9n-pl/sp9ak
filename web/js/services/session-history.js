import { Emitter } from '../core/emitter.js';
import { shouldSaveSession, clampRevisionLimit } from '../core/sessions.js';
import { STORAGE_KEYS } from '../config.js';

/**
 * Saved dictation sessions. One note is one entry: while it is being worked on, each save
 * becomes a revision of it (`revisions` holds the older versions, newest first) instead of
 * another entry repeating the same text; only the newest `revisionLimit()` of them are kept.
 * The server file is the source of truth;
 * localStorage is a backup for when the server cannot be reached.
 */
export class SessionHistory extends Emitter {
    items = [];
    #lastSaved = '';
    #activeId = null;
    #storage;
    #fetch;
    #revisionLimit;

    /** `revisionLimit` returns how many older versions one note may keep (read on every save, so it can change at runtime). */
    constructor({ storage, fetchFn = (...args) => globalThis.fetch(...args), revisionLimit = () => undefined }) {
        super();
        this.#revisionLimit = revisionLimit;
        this.#storage = storage;
        this.#fetch = fetchFn;
    }

    async load() {
        try {
            const response = await this.#fetch('/api/sessions');
            if (!response.ok) throw new Error(String(response.status));
            this.items = await response.json();
        } catch {
            this.items = this.#loadBackup();
        }
        this.emit('change');
    }

    /** Returns true when the text was saved (long enough and not a repeat of the last save). */
    add(text) {
        const trimmed = text.trim();
        if (!shouldSaveSession(trimmed, this.#lastSaved)) return false;
        this.#lastSaved = trimmed;
        const ts = new Date().toISOString();
        const current = this.items.find(s => s.id === this.#activeId);
        if (current) {
            const older = [{ ts: current.ts, text: current.text }, ...(current.revisions ?? [])];
            current.revisions = older.slice(0, clampRevisionLimit(this.#revisionLimit()));
            Object.assign(current, { ts, text: trimmed });
            this.items = [current, ...this.items.filter(s => s !== current)];
        } else {
            this.#activeId = crypto.randomUUID();
            this.items.unshift({ id: this.#activeId, ts, text: trimmed, revisions: [] });
        }
        this.#changed();
        return true;
    }

    /** The next `add` starts a new entry (a fresh note). */
    startNote() {
        this.#activeId = null;
    }

    /** The next `add` becomes a revision of this entry (a saved note was reopened). */
    continueNote(id) {
        this.#activeId = id;
    }

    remove(id) {
        this.items = this.items.filter(s => s.id !== id);
        if (id === this.#activeId) this.#activeId = null;
        if (!this.items.length) this.#lastSaved = '';
        this.#changed();
    }

    clear() {
        this.items = [];
        this.#activeId = null;
        this.#lastSaved = '';
        this.#changed();
    }

    #loadBackup() {
        try {
            const backup = JSON.parse(this.#storage.get(STORAGE_KEYS.sessions, '[]'));
            return Array.isArray(backup) ? backup : [];
        } catch {
            return [];
        }
    }

    #changed() {
        this.#persist();
        this.emit('change');
    }

    async #persist() {
        const body = JSON.stringify(this.items);
        this.#storage.set(STORAGE_KEYS.sessions, body);
        try {
            await this.#fetch('/api/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            });
        } catch {
            // server unreachable: the localStorage copy above is what remains
        }
    }
}
