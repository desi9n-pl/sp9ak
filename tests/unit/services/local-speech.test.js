import { describe, expect, it, vi } from 'vitest';
import { prepareLocalSpeech } from '../../../web/js/services/local-speech.js';

function engine({ states, install = async () => true } = {}) {
    class Recognition {
        get processLocally() { return false; }
        set processLocally(value) {}
        static available = vi.fn(async ({ langs }) => states[langs[0]]);
        static install = vi.fn(install);
    }
    return Recognition;
}

describe('prepareLocalSpeech', () => {
    it('uses the cloud when the browser cannot recognize on the device', async () => {
        expect((await prepareLocalSpeech(null, ['pl-PL'])).size).toBe(0);
        expect((await prepareLocalSpeech(class {}, ['pl-PL'])).size).toBe(0);
    });

    it('keeps the languages that are ready and skips the unavailable ones', async () => {
        const Recognition = engine({ states: { 'pl-PL': 'available', 'en-US': 'unavailable' } });
        expect([...(await prepareLocalSpeech(Recognition, ['pl-PL', 'en-US']))]).toEqual(['pl-PL']);
        expect(Recognition.install).not.toHaveBeenCalled();
    });

    it('downloads a missing language pack and uses it once installed', async () => {
        const Recognition = engine({ states: { 'pl-PL': 'downloadable' } });
        expect([...(await prepareLocalSpeech(Recognition, ['pl-PL']))]).toEqual(['pl-PL']);
        expect(Recognition.install).toHaveBeenCalledWith({ langs: ['pl-PL'], processLocally: true });
    });

    it('falls back to the cloud when the download fails or throws', async () => {
        const failed = engine({ states: { 'pl-PL': 'downloadable' }, install: async () => false });
        expect((await prepareLocalSpeech(failed, ['pl-PL'])).size).toBe(0);
        const broken = engine({ states: { 'pl-PL': 'downloadable' }, install: async () => { throw new Error('boom'); } });
        const log = { info: vi.fn(), warn: vi.fn(), err: vi.fn() };
        expect((await prepareLocalSpeech(broken, ['pl-PL'], log)).size).toBe(0);
        expect(log.warn).toHaveBeenCalledWith(expect.stringContaining('boom'));
    });
});
