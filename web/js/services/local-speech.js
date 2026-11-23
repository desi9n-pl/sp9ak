/**
 * On-device speech recognition (Chrome's `processLocally`): needs no network, so the cloud
 * engine's "network" drops cannot happen. The language pack is downloaded once; until it is
 * there (or when the browser cannot do it) dictation keeps using the cloud engine.
 */
const SILENT_LOG = { info() {}, warn() {}, err() {} };

/** Languages (of `langs`) that are ready to recognize on the device, installing the missing packs. */
export async function prepareLocalSpeech(Recognition, langs, log = SILENT_LOG) {
    const ready = new Set();
    if (!Recognition || !('processLocally' in Recognition.prototype) || typeof Recognition.available !== 'function') {
        log.info('Silnik lokalny: przeglądarka go nie obsługuje, używam chmury');
        return ready;
    }
    for (const lang of langs) {
        const options = { langs: [lang], processLocally: true };
        try {
            let state = await Recognition.available(options);
            if (state === 'downloadable' && typeof Recognition.install === 'function') {
                log.info(`Silnik lokalny: pobieram pakiet ${lang}…`);
                state = (await Recognition.install(options)) ? 'available' : 'unavailable';
            }
            log.info(`Silnik lokalny ${lang}: ${state}`);
            if (state === 'available') ready.add(lang);
        } catch (error) {
            log.warn(`Silnik lokalny ${lang}: ${error?.message ?? error}`);
        }
    }
    return ready;
}
