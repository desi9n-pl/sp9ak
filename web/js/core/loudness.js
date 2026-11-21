// Phrase boundaries come from the recognizer and the level of ordinary speech varies a lot,
// so only a clear shout may switch capitals on: better to miss one than to shout at a normal voice.
const MIN_SEGMENTS = 5;
const LOUD_RATIO = 2;
const BASELINE_WEIGHT = 0.2;
// Shouting is brief. A second loud phrase in a row means the usual level moved (closer to the mic, a louder room).
const MAX_LOUD_RUN = 1;

/**
 * Learns the speaker's usual voice level and flags phrases that stand out above it.
 * `record(level)` takes one audio frame; `takeSegment()` closes the phrase heard since the last call.
 */
export class LoudnessTracker {
    #sum = 0;
    #frames = 0;
    #baseline = 0;
    #segments = 0;
    #loudRun = 0;

    constructor({ speechLevel }) {
        this.speechLevel = speechLevel;
    }

    /** Only frames above the speech level count: silence between words must not lower the average. */
    record(level) {
        if (level <= this.speechLevel) return;
        this.#sum += level;
        this.#frames++;
    }

    /** True when the phrase since the last call was clearly louder than the learned baseline. */
    takeSegment() {
        if (this.#frames === 0) return false;
        const mean = this.#sum / this.#frames;
        this.#sum = 0;
        this.#frames = 0;
        let loud = this.#segments >= MIN_SEGMENTS && mean > this.#baseline * LOUD_RATIO;
        if (loud && this.#loudRun >= MAX_LOUD_RUN) {
            // the level shifted for good: relearn it instead of writing everything in capitals
            loud = false;
            this.#baseline = mean;
            this.#loudRun = 0;
            return false;
        }
        this.#loudRun = loud ? this.#loudRun + 1 : 0;
        // a shout must not drag the baseline up, or the next one would no longer stand out
        if (!loud) {
            this.#baseline = this.#segments === 0 ? mean : this.#baseline * (1 - BASELINE_WEIGHT) + mean * BASELINE_WEIGHT;
            this.#segments++;
        }
        return loud;
    }

    /** Forgets the phrase in progress (the dictation stopped), keeping the learned baseline. */
    discardSegment() {
        this.#sum = 0;
        this.#frames = 0;
    }
}
