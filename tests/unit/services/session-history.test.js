import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionHistory } from '../../../web/js/services/session-history.js';
import { STORAGE_KEYS } from '../../../web/js/config.js';

function fakeStorage(initial = {}) {
    const data = { ...initial };
    return {
        data,
        get: (key, fallback = null) => data[key] ?? fallback,
        set: (key, value) => { data[key] = value; return true; },
    };
}

const ok = body => ({ ok: true, json: async () => body });

let storage;
let fetchFn;
let history;

beforeEach(() => {
    storage = fakeStorage();
    fetchFn = vi.fn(async () => ok([]));
    history = new SessionHistory({ storage, fetchFn });
});

describe('load', () => {
    it('reads sessions from the server and notifies', async () => {
        const sessions = [{ id: '1', ts: 't', text: 'zapisane' }];
        fetchFn.mockResolvedValue(ok(sessions));
        const onChange = vi.fn();
        history.on('change', onChange);
        await history.load();
        expect(history.items).toEqual(sessions);
        expect(fetchFn).toHaveBeenCalledWith('/api/sessions');
        expect(onChange).toHaveBeenCalled();
    });

    it.each([
        ['the server is down', () => fetchFn.mockRejectedValue(new TypeError('Failed to fetch'))],
        ['the server answers with an error', () => fetchFn.mockResolvedValue({ ok: false, status: 500 })],
    ])('falls back to the localStorage copy when %s', async (_, breakServer) => {
        storage.data[STORAGE_KEYS.sessions] = JSON.stringify([{ id: 'b', ts: 't', text: 'z kopii' }]);
        breakServer();
        await history.load();
        expect(history.items[0].text).toBe('z kopii');
    });

    it.each([['not json', 'nie-json'], ['not a list', '{"a":1}'], ['missing', undefined]])(
        'starts empty when the backup is %s', async (_, backup) => {
            if (backup !== undefined) storage.data[STORAGE_KEYS.sessions] = backup;
            fetchFn.mockRejectedValue(new Error('down'));
            await history.load();
            expect(history.items).toEqual([]);
        });
});

describe('add', () => {
    it('puts the newest session first, trimmed, with an id and timestamp', () => {
        history.add('  pierwsza notatka  ');
        history.startNote();
        history.add('druga notatka');
        expect(history.items.map(s => s.text)).toEqual(['druga notatka', 'pierwsza notatka']);
        expect(history.items[0].id).toBeTruthy();
        expect(history.items[0].id).not.toBe(history.items[1].id);
        expect(new Date(history.items[0].ts).toString()).not.toBe('Invalid Date');
    });

    it('refuses short text and a repeat of the last save', () => {
        expect(history.add('abc')).toBe(false);
        expect(history.add('wystarczająco długa')).toBe(true);
        expect(history.add('wystarczająco długa')).toBe(false);
        expect(history.items).toHaveLength(1);
    });

    it('saves to localStorage and to the server', () => {
        history.add('notatka do zapisu');
        expect(JSON.parse(storage.data[STORAGE_KEYS.sessions])[0].text).toBe('notatka do zapisu');
        const [url, options] = fetchFn.mock.calls.at(-1);
        expect(url).toBe('/api/sessions');
        expect(options.method).toBe('POST');
        expect(JSON.parse(options.body)[0].text).toBe('notatka do zapisu');
    });

    it('keeps working when the server cannot be reached', async () => {
        fetchFn.mockRejectedValue(new Error('down'));
        expect(() => history.add('notatka bez serwera')).not.toThrow();
        await Promise.resolve();
        expect(history.items).toHaveLength(1);
    });
});

describe('revisions', () => {
    it('keeps further saves of the same note as revisions of one entry', () => {
        history.add('pierwsza wersja notatki');
        history.add('pierwsza wersja notatki i dalszy ciąg');
        expect(history.items).toHaveLength(1);
        expect(history.items[0].text).toBe('pierwsza wersja notatki i dalszy ciąg');
        expect(history.items[0].revisions.map(r => r.text)).toEqual(['pierwsza wersja notatki']);
    });

    it('starts a new entry after startNote and moves a continued entry to the top', () => {
        history.add('pierwsza notatka');
        history.startNote();
        history.add('druga notatka');
        const first = history.items[1].id;
        history.continueNote(first);
        history.add('pierwsza notatka rozszerzona');
        expect(history.items.map(s => s.text)).toEqual(['pierwsza notatka rozszerzona', 'druga notatka']);
        expect(history.items[0].revisions).toHaveLength(1);
    });

    it('forgets the active note when it is removed', () => {
        history.add('notatka do usunięcia');
        history.remove(history.items[0].id);
        history.add('nowa notatka po usunięciu');
        expect(history.items).toHaveLength(1);
        expect(history.items[0].revisions).toEqual([]);
    });
});

describe('revision limit', () => {
    const save = (limit, count) => {
        history = new SessionHistory({ storage, fetchFn, revisionLimit: () => limit });
        for (let i = 0; i <= count; i++) history.add(`wersja numer ${i}`);
        return history.items[0].revisions.map(r => r.text);
    };

    it('drops the oldest versions beyond the limit', () => {
        expect(save(3, 6)).toEqual(['wersja numer 5', 'wersja numer 4', 'wersja numer 3']);
    });

    it('keeps no versions at all with a limit of 0', () => {
        expect(save(0, 4)).toEqual([]);
    });

    it('never keeps more than 100 however high the setting is', () => {
        expect(save(5000, 130)).toHaveLength(100);
    });

    it('falls back to the default of 20 when the setting is unusable', () => {
        expect(save(undefined, 30)).toHaveLength(20);
        expect(save('abc', 30)).toHaveLength(20);
    });

    it('applies a changed limit to the next save', () => {
        let limit = 5;
        history = new SessionHistory({ storage, fetchFn, revisionLimit: () => limit });
        for (let i = 0; i < 6; i++) history.add(`wersja numer ${i}`);
        expect(history.items[0].revisions).toHaveLength(5);
        limit = 2;
        history.add('wersja numer 6');
        expect(history.items[0].revisions.map(r => r.text)).toEqual(['wersja numer 5', 'wersja numer 4']);
    });
});

describe('remove and clear', () => {
    it('removes one session', () => {
        history.add('pierwsza notatka');
        history.startNote();
        history.add('druga notatka');
        history.remove(history.items[0].id);
        expect(history.items.map(s => s.text)).toEqual(['pierwsza notatka']);
    });

    it('allows saving the same text again once the history is empty', () => {
        history.add('powtarzana notatka');
        history.remove(history.items[0].id);
        expect(history.add('powtarzana notatka')).toBe(true);
    });

    it('clears everything and allows saving the same text again', () => {
        history.add('powtarzana notatka');
        history.clear();
        expect(history.items).toEqual([]);
        expect(history.add('powtarzana notatka')).toBe(true);
    });

    it('notifies on every change', () => {
        const onChange = vi.fn();
        history.on('change', onChange);
        history.add('jakaś notatka');
        history.remove(history.items[0].id);
        history.clear();
        expect(onChange).toHaveBeenCalledTimes(3);
    });
});
