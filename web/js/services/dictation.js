import { Emitter } from '../core/emitter.js';
import { SpeechSpan, collapseSpaces, resolveStartPosition } from '../core/speech-span.js';
import { nextRetryDelay } from '../core/retry.js';
import { DEFAULT_LANGUAGE } from '../config.js';

const ERROR_MESSAGES = {
    'not-allowed': 'Brak dostępu do mikrofonu',
    'audio-capture': 'Nie znaleziono mikrofonu',
    'network': 'Silnik nie słucha – błąd połączenia',
};
// After these the recognizer cannot continue, so the dictation ends.
const FATAL_ERRORS = ['not-allowed', 'audio-capture'];
// Errors of the on-device engine after which that language goes back to the cloud.
const LOCAL_FAILURES = ['language-not-supported', 'service-not-allowed'];
// How long stop() waits for the engine to report `end` before the dictation is finished without it.
const STOP_TIMEOUT_MS = 2000;
// How long start() waits for the engine to report `start`; a mic that hangs would otherwise leave the app looking dead.
const START_TIMEOUT_MS = 3000;
// A restarted engine counts as listening again only after it has stayed up this long (it often fails again at once).
const RECOVER_MS = 1500;
// Logger stand-in when none is given.
const SILENT_LOG = { info() {}, warn() {}, err() {} };

/**
 * Speech recognition writing into a text field.
 *
 * Emits:
 *  - `status`   { text, active }   progress line for the status bar
 *  - `started`                     the recognizer is listening (again after every automatic restart)
 *  - `stopped`                     dictation ended (also on fatal errors)
 *  - `began`                       once per dictation, when the recognizer first listens
 *  - `ended`    { failed }         once per dictation, when it is over; `failed` if it broke off
 *  - `deaf`     { deaf }           the engine is not (or again) really listening; words said meanwhile are lost
 *  - `interrupted` { error }       the engine broke off mid-dictation (network, ...); speech may be lost until it listens again
 *  - `toast`    { text, ms }       something worth telling the user
 *  - `finished` { text }           final dictated text, once per dictation
 */
export class Dictation extends Emitter {
    language = DEFAULT_LANGUAGE;
    span = new SpeechSpan();
    #editor;
    #loudness;
    #recognition;
    #createRecognition;
    #listening = false;
    #rememberedCaret = 0;
    #networkFailures = 0;
    #networkError = false;
    #fatalMessage = null;
    // the network kept failing and the dictation was given up
    #gaveUp = false;
    // `began` was emitted for the current dictation
    #began = false;
    // stop() was called but the engine has not reported `end` yet; start() would throw until it does
    #stopping = false;
    #stopTimer = null;
    #startTimer = null;
    // the dictation was finished (`finished` emitted); a late `end` of its engine must not finish it again
    #settled = true;
    // waiting to start the engine again after a network error
    #retryTimer = null;
    #startRequested = false;
    // Enter was pressed in the middle of a phrase: the line break waits until the phrase is final
    #pendingBreak = false;
    #log;
    // languages recognized on the device instead of in Chrome's cloud
    #localLanguages = new Set();
    #deaf = false;
    #speechEndedAt = null;
    #recoverTimer = null;
    // when the engine last reported `start` / `end`, for the logged session length and restart gap
    #engineStartedAt = null;
    #engineEndedAt = null;

    /**
     * @param editor        text field wrapper (see ui/editor.js)
     * @param createRecognition  returns a SpeechRecognition-like object, or null when unsupported
     * @param loudness      optional { tracker, enabled() }: phrases spoken louder than usual become CAPITALS
     * @param log           optional logger (info/warn/err): the engine's sessions, gaps and phrases, to trace lost words
     */
    constructor({ editor, createRecognition, loudness = null, log = SILENT_LOG }) {
        super();
        this.#editor = editor;
        this.#loudness = loudness;
        this.#log = log;
        this.#createRecognition = createRecognition;
        this.#recognition = createRecognition();
        if (this.#recognition) this.#configure();
        editor.on('interact', () => this.rememberCaret());
        editor.on('input', () => this.#reanchor());
    }

    get supported() {
        return this.#recognition !== null;
    }

    get listening() {
        return this.#listening;
    }

    get hasInterim() {
        return this.span.interim !== '';
    }

    /** End of the words still being recognized, where the caret appears to be; null when there are none. */
    get interimEnd() {
        return this.#listening && this.hasInterim ? this.span.start + this.span.length : null;
    }

    /** Called when the user moves the caret, so a later dictation starts there. */
    rememberCaret() {
        if (!this.#listening) this.#rememberedCaret = this.#editor.caret;
    }

    /** Points the next dictation (and the remembered caret) at `position`. */
    moveTo(position) {
        this.span.begin(position);
        this.#rememberedCaret = position;
    }

    /** Languages whose recognition runs on the device (no network needed, so no network drops). */
    useLocal(languages) {
        this.#localLanguages = new Set(languages);
        this.#applyEngineMode();
    }

    /** Picks on-device or cloud recognition for the current language; never while the engine runs (Chrome refuses that);
     * `engineIdle` says the engine has just ended, so it is safe even while dictating. */
    #applyEngineMode(engineIdle = false) {
        if (!this.#recognition || !('processLocally' in this.#recognition)) return;
        if (!engineIdle && (this.#listening || this.#stopping)) return;
        try {
            this.#recognition.processLocally = this.#localLanguages.has(this.language);
        } catch (error) {
            this.#log.warn(`Silnik lokalny: nie mogę przełączyć trybu (${error?.message ?? error})`);
        }
    }

    setLanguage(language) {
        this.language = language;
        if (this.#recognition) this.#recognition.lang = language;
        this.#applyEngineMode();
    }

    toggle() {
        if (this.#listening) this.stop();
        else this.start();
    }

    start() {
        if (!this.supported || this.#listening) return;
        if (this.#stopping) {
            this.#startRequested = true;
            return;
        }
        this.#applyEngineMode();
        this.span.begin(resolveStartPosition(this.#editor.caret, this.#rememberedCaret, this.#editor.value.length));
        this.#pendingBreak = false;
        this.#began = false;
        this.#settled = false;
        this.#listening = true;
        this.#recognition.lang = this.language;
        this.#status('Uruchamiam mikrofon…', true);
        this.#log.info(`Dyktowanie: start (${this.language}, ${this.#localLanguages.has(this.language) ? 'silnik lokalny' : 'chmura'})`);
        this.#engineEndedAt = null;
        try {
            this.#recognition.start();
            this.#startTimer = setTimeout(() => this.#startStalled(), START_TIMEOUT_MS);
        } catch (error) {
            if (error?.name === 'InvalidStateError' && this.#recoverBusyEngine()) return;
            this.#listening = false;
            this.#status('Błąd uruchamiania mikrofonu');
            this.emit('ended', { failed: true });
        }
    }

    /** The engine accepted start() but never listened: abort it and try again instead of hanging silently. */
    #startStalled() {
        this.#startTimer = null;
        if (this.#listening && !this.#began && this.#retryTimer === null && !this.#recoverBusyEngine()) {
            this.#restart();
        }
    }

    /**
     * The previous session of the engine has not ended yet (it can take seconds), so start() threw.
     * Aborting makes it report `end`, and #onEnd restarts it while we are still listening; if it
     * stays silent, the restart is tried once more. Returns false when the engine cannot abort.
     */
    #recoverBusyEngine() {
        this.#status('Uruchamiam mikrofon…', true);
        if (typeof this.#recognition.abort !== 'function') return false;
        try {
            this.#recognition.abort();
        } catch {
            return false;
        }
        this.#retryTimer = setTimeout(() => {
            this.#retryTimer = null;
            if (this.#listening && !this.#began) this.#restart();
        }, STOP_TIMEOUT_MS);
        return true;
    }

    stop() {
        this.#startRequested = false;
        if (!this.#listening) return;
        this.#listening = false;
        clearTimeout(this.#startTimer);
        if (this.#retryTimer !== null) {
            // the engine already ended and is only waiting to be restarted: nothing will acknowledge stop()
            clearTimeout(this.#retryTimer);
            this.#retryTimer = null;
            this.#finish();
            return;
        }
        this.#stopping = true;
        this.#status('Zatrzymuję…', true);
        this.#stopTimer = setTimeout(() => this.#giveUpWaiting(), STOP_TIMEOUT_MS);
        this.#recognition.stop();
    }

    /** The engine never reported `end` after stop(): end the dictation anyway so the user is not left stuck. */
    #giveUpWaiting() {
        this.#stopTimer = null;
        if (!this.#stopping) return;
        this.#stopping = false;
        this.#settled = true; // the abandoned engine's `end` is ignored from now on
        this.#replaceEngine();
        this.#finish();
    }

    /**
     * The engine never reported `end` and refuses start() (InvalidStateError): it is wedged, and
     * only a fresh instance works again. The old one is detached so its late events are ignored.
     */
    #replaceEngine() {
        const old = this.#recognition;
        for (const name of ['onstart', 'onresult', 'onerror', 'onend', 'onnomatch', 'onspeechstart', 'onspeechend',
            'onaudiostart', 'onaudioend', 'onsoundstart', 'onsoundend']) old[name] = null;
        try {
            old.abort?.();
        } catch {
            // nothing left to abort
        }
        this.#log.warn('Silnik: zawieszony, tworzę nowy');
        const fresh = this.#createRecognition();
        if (!fresh) return;
        this.#recognition = fresh;
        this.#configure();
        this.#applyEngineMode(true);
    }

    #configure() {
        const rec = this.#recognition;
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = this.language;
        rec.onstart = () => {
            clearTimeout(this.#startTimer);
            this.#logEngineStart();
            if (this.#deaf) {
                this.#status('Wznawiam nasłuch…', true);
                this.#recoverTimer = setTimeout(() => this.#setDeaf(false), RECOVER_MS);
            } else this.#status('Słucham…', true);
            this.emit('started');
            if (!this.#began) {
                this.#began = true;
                this.emit('began');
            }
        };
        rec.onresult = event => this.#onResult(event);
        rec.onerror = event => this.#onError(event);
        rec.onend = () => this.#onEnd();
        rec.onnomatch = () => this.#log.warn('Silnik: usłyszał mowę, ale niczego nie rozpoznał (nomatch)');
        rec.onspeechstart = () => {
            this.#speechEndedAt = null;
            this.#log.info('Silnik: wykrył mowę');
            this.#setDeaf(false);
        };
        rec.onspeechend = () => {
            this.#speechEndedAt = Date.now();
            this.#log.info('Silnik: koniec mowy');
        };
        // whether audio kept flowing while the engine was failing
        rec.onaudiostart = () => this.#log.info('Silnik: audio start');
        rec.onaudioend = () => this.#log.info('Silnik: audio koniec');
        rec.onsoundstart = () => this.#log.info('Silnik: dźwięk');
        rec.onsoundend = () => this.#log.info('Silnik: koniec dźwięku');
    }

    #logEngineStart() {
        const now = Date.now();
        this.#engineStartedAt = now;
        if (this.#engineEndedAt === null) {
            this.#log.info('Silnik: słucha');
            return;
        }
        // words said in this gap never reach the recognizer
        this.#log.warn(`Silnik: wznowiony po ${now - this.#engineEndedAt} ms przerwy (mowa w tym czasie przepada)`);
    }

    #logEngineEnd() {
        const now = Date.now();
        const lasted = this.#engineStartedAt === null ? '' : ` po ${((now - this.#engineStartedAt) / 1000).toFixed(1)} s`;
        const cause = this.#listening ? 'sam (wznawiam)' : 'po zatrzymaniu';
        this.#log.info(`Silnik: koniec sesji${lasted}, ${cause}`);
        this.#engineStartedAt = null;
        this.#engineEndedAt = this.#listening ? now : null;
    }

    /** Marks the engine as not listening (or listening again) and tells the user plainly. */
    #setDeaf(deaf) {
        clearTimeout(this.#recoverTimer);
        this.#recoverTimer = null;
        if (deaf === this.#deaf) return;
        this.#deaf = deaf;
        if (this.#listening) this.#status(deaf ? 'Silnik nie słucha – chwila przerwy, nie mów jeszcze' : 'Słucham…', true);
        this.emit('deaf', { deaf });
    }

    #status(text, active = false) {
        this.emit('status', { text, active });
    }

    #write(final, interim) {
        const { value, caret } = this.span.apply(this.#editor.value, final, interim);
        this.#editor.setText(value);
        this.#editor.setCaret(caret);
    }

    /** The user typed while dictating: the recognizer's text now continues from the caret. */
    #reanchor() {
        if (!this.#listening) return;
        if (this.#deferBreak()) return;
        const caret = this.#dropInterim(this.#editor.caret);
        this.#editor.setCaret(caret);
        this.span.begin(caret);
    }

    /**
     * Enter pressed right before the unfinished phrase would split it across two lines. The break
     * is taken back out of the field and re-applied once the phrase is final. Returns true if so.
     */
    #deferBreak() {
        const interim = this.span.interim.trim();
        const { value, caret } = this.#editor;
        if (!interim || value[caret - 1] !== '\n' || !value.slice(caret).trimStart().startsWith(interim)) return false;
        this.#editor.setText(value.slice(0, caret - 1) + value.slice(caret));
        this.#editor.setCaret(caret - 1);
        this.#pendingBreak = true;
        return true;
    }

    /** Ends the line of a finished phrase when Enter was pressed while it was still being spoken. */
    #applyPendingBreak() {
        if (!this.#pendingBreak || this.span.interim) return;
        this.#pendingBreak = false;
        this.span.final = `${this.span.final.trimEnd()}\n`;
    }

    /**
     * The unfinished phrase is no longer owned by any span once the user edits, yet the recognizer
     * will report it again from the new anchor; leaving it in the field would write it twice.
     * Returns the caret, moved back if the phrase stood before it.
     */
    #dropInterim(caret) {
        const { start } = this.span;
        // The field holds the phrase with doubled spaces collapsed (see SpeechSpan.apply), so match it that way.
        const interim = collapseSpaces(this.span.interim).trim();
        if (!interim) return caret;
        const value = this.#editor.value;
        const at = value.indexOf(interim, start);
        if (at === -1) {
            this.#log.warn(`Edycja w trakcie frazy: nie znalazłem jej w polu, zostaje: «${interim}»`);
            return caret;
        }
        // the recognizer should report it again; if it does not, this is where it went
        this.#log.warn(`Edycja w trakcie frazy: zdjęta z pola, czeka na ponowienie: «${interim}»`);
        this.#editor.setText(value.slice(0, at) + value.slice(at + interim.length));
        return at < caret ? caret - interim.length : caret;
    }

    #onResult(event) {
        this.#networkFailures = 0;
        this.#setDeaf(false);
        let finals = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const { transcript } = event.results[i][0];
            if (event.results[i].isFinal) {
                finals += `${this.#shout() ? transcript.toUpperCase() : transcript} `;
                this.#log.info(`Fraza: «${transcript.trim()}»${this.#phraseDetails(event.results[i][0])}`);
            } else interim += transcript;
        }
        this.span.final += finals;
        this.span.interim = interim;
        this.#applyPendingBreak();
        this.#write(this.span.final, interim);
    }

    /** Confidence, delay after the end of speech and engine kind of a final phrase, to compare engines. */
    #phraseDetails({ confidence }) {
        const parts = [this.#localLanguages.has(this.language) ? 'lokalny' : 'chmura'];
        if (typeof confidence === 'number') parts.push(`pewność ${confidence.toFixed(2)}`);
        if (this.#speechEndedAt !== null) parts.push(`${Date.now() - this.#speechEndedAt} ms po końcu mowy`);
        return ` [${parts.join(', ')}]`;
    }

    /** Closes the phrase for the loudness tracker; true when it should be written in capitals. */
    #shout() {
        const loud = this.#loudness?.tracker.takeSegment() ?? false;
        return loud && this.#loudness.enabled();
    }

    #onError({ error }) {
        if (error === 'no-speech') {
            this.#log.info('Silnik: cisza (no-speech)');
            return;
        }
        if (LOCAL_FAILURES.includes(error) && this.#localLanguages.delete(this.language)) {
            this.#log.warn(`Silnik lokalny ${this.language} zawiódł (${error}), wracam do chmury`);
        }
        this.#log.err(`Silnik: błąd ${error} (przeglądarka ${navigator.onLine === false ? 'offline' : 'online'}, ${this.#localLanguages.has(this.language) ? 'lokalny' : 'chmura'}${error === 'network' ? `, ${this.#networkFailures + 1}. z rzędu` : ''})`);
        // fatal errors end the dictation with their own error cue; the others leave the user talking into a dead engine
        if (this.#listening && !FATAL_ERRORS.includes(error)) {
            this.emit('interrupted', { error });
            this.#setDeaf(true);
        }
        this.#status(ERROR_MESSAGES[error] ?? `Błąd: ${error}`);
        if (error === 'network') {
            this.#networkError = true;
            this.#networkFailures++;
            this.emit('toast', { text: 'Dyktowanie wymaga internetu (silnik mowy Chrome działa w chmurze)', ms: 3500 });
        }
        if (FATAL_ERRORS.includes(error)) {
            // The recognizer still fires `end` afterwards; keep the message instead of "Gotowy".
            this.#fatalMessage = ERROR_MESSAGES[error];
            this.#listening = false;
            this.emit('stopped');
        }
    }

    #onEnd() {
        this.#stopping = false;
        clearTimeout(this.#stopTimer);
        this.#stopTimer = null;
        this.#logEngineEnd();
        if (!this.#listening) {
            if (!this.#settled) this.#finish();
            return;
        }
        // Chrome ends the session on its own (silence, network). Freeze what was heard so the
        // restarted engine, which begins from scratch, cannot overwrite it.
        const unfinished = this.span.interim.trim();
        if (this.span.commitInterim()) {
            this.#log.warn(`Silnik skończył przed końcem frazy, zapisuję ją taką, jak była: «${unfinished}»`);
            this.#applyPendingBreak();
            this.#write(this.span.final, '');
        }
        if (this.#networkError) this.#retryAfterNetworkError();
        else this.#restart();
    }

    #retryAfterNetworkError() {
        this.#networkError = false;
        const delay = nextRetryDelay(this.#networkFailures - 1);
        if (delay === null) {
            this.#listening = false;
            this.#networkFailures = 0;
            this.#gaveUp = true;
            this.emit('toast', { text: 'Dyktowanie przerwane – brak stabilnego połączenia. Tekst zachowany.', ms: 4000 });
            this.#finish();
            return;
        }
        this.#status('Silnik nie słucha – brak połączenia, ponawiam…', true);
        this.#log.warn(`Ponawiam po błędzie sieci za ${delay} ms`);
        this.#retryTimer = setTimeout(() => {
            this.#retryTimer = null;
            if (this.#listening) this.#restart();
        }, delay);
    }

    #restart() {
        this.#applyEngineMode(true);
        try {
            this.#recognition.start();
        } catch (error) {
            // already running: the engine restarted by itself, or it is wedged and needs replacing
            this.#log.info(`Silnik: start() odrzucony (${error?.name ?? error})`);
            if (error?.name !== 'InvalidStateError' || !this.#listening) return;
            this.#replaceEngine();
            try {
                this.#recognition.start();
            } catch (retryError) {
                this.#log.warn(`Silnik: nowy też odrzucił start() (${retryError?.name ?? retryError})`);
            }
        }
    }

    #finish() {
        this.#setDeaf(false);
        this.#settled = true;
        this.#log.info('Dyktowanie: koniec');
        clearTimeout(this.#startTimer);
        this.span.commitInterim();
        this.#applyPendingBreak();
        // nothing was said: a bare start/stop must not leave a space behind
        const { final } = this.span;
        const raw = final === '' || /[ \n]$/.test(final) ? final : `${final} `;
        this.#write(raw, '');
        this.emit('stopped');
        this.emit('finished', { text: this.span.final });
        this.emit('ended', { failed: this.#fatalMessage !== null || this.#gaveUp });
        this.#status(this.#fatalMessage ?? 'Gotowy');
        this.#fatalMessage = null;
        this.#gaveUp = false;
        this.#rememberedCaret = this.#editor.caret;
        this.#editor.focus();
        if (this.#startRequested) {
            this.#startRequested = false;
            this.start();
        }
    }
}
