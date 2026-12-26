"""Own synthetic soundtrack for the sp9ak ad (nothing sampled): muzyka.py SECONDS EVENTS.json OUT.wav.
EVENTS: [[seconds, "key"|"whoosh"|"pop"|"hit"], ...]. 128 BPM; the drums come in after the intro."""
import array
import json
import math
import random
import sys
import wave

RATE = 44100
BEAT = 60 / 128
seconds = float(sys.argv[1])
with open(sys.argv[2]) as source:
    events = json.load(source)
data = [0.0] * int(seconds * RATE)
noise = random.Random(7)
CHORDS = [(220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (261.63, 329.63, 392.0), (196.0, 246.94, 293.66)]


def add(start, length, fn):
    first = int(start * RATE)
    for i in range(max(0, min(int(length * RATE), len(data) - first))):
        data[first + i] += fn(i / RATE)


def kick(at):
    def sample(t):
        sweep = 90 * 0.035 * (1 - math.exp(-t / 0.035))
        return 0.55 * math.exp(-t / 0.08) * math.sin(2 * math.pi * (48 * t + sweep))
    add(at, 0.22, sample)


def hat(at, volume):
    last = [0.0]

    def sample(t):
        value = noise.uniform(-1, 1)
        high, last[0] = value - last[0], value
        return volume * math.exp(-t / 0.018) * high
    add(at, 0.08, sample)


def clap(at):
    def sample(t):
        gate = 1 if t > 0.012 or int(t * 250) % 2 == 0 else 0.3
        return 0.17 * math.exp(-t / 0.045) * noise.uniform(-1, 1) * gate
    add(at, 0.18, sample)


def typing(at):
    def sample(t):
        click = 0.4 * math.exp(-t / 0.007) * noise.uniform(-1, 1)
        return click + 0.18 * math.exp(-t / 0.02) * math.sin(2 * math.pi * 1800 * t)
    add(at, 0.05, sample)


def whoosh(at):
    low = [0.0]

    def sample(t):
        low[0] += (0.02 + 0.5 * t) * (noise.uniform(-1, 1) - low[0])
        return 0.5 * math.sin(math.pi * min(1.0, t / 0.45)) ** 2 * low[0]
    add(max(0.0, at - 0.25), 0.45, sample)


def note(at, length, freq, volume, decay, harmonics=(1.0, 0.0, 0.0)):
    def sample(t):
        envelope = min(1.0, t / 0.004) * math.exp(-t / decay) * min(1.0, (length - t) / 0.02)
        phase = 2 * math.pi * freq * t
        return volume * envelope * sum(h * math.sin(phase * (k + 1)) for k, h in enumerate(harmonics))
    add(at, length, sample)


beat = 0
while beat * BEAT < seconds - 0.3:
    at = beat * BEAT
    chord = CHORDS[(beat // 8) % len(CHORDS)]
    drums = beat >= 6 and at < seconds - 3.5
    if beat % 8 == 0:
        for freq in chord:
            note(at, 8 * BEAT, freq, 0.035, 6.0)
    if drums:
        kick(at)
        hat(at + BEAT / 2, 0.11)
        hat(at + BEAT / 4, 0.04)
        hat(at + 3 * BEAT / 4, 0.04)
        if beat % 2:
            clap(at)
        note(at + BEAT / 2, BEAT / 2, chord[0] / 4, 0.2, 0.3, (1.0, 0.45, 0.2))
    for step in range(4):
        order = (0, 1, 2, 1, 2, 0, 1, 2)[(beat * 4 + step) % 8]
        freq = chord[order] * (4 if step == 2 else 2)
        note(at + step * BEAT / 4, BEAT / 4, freq, 0.05 if drums else 0.03, 0.07, (1.0, 0.3, 0.12))
    beat += 1

for at, kind in events:
    if kind == 'key':
        typing(at)
    elif kind == 'pop':
        add(at, 0.09, lambda t: 0.16 * math.exp(-t / 0.025) * math.sin(2 * math.pi * (520 * t + 2400 * t * t)))
    elif kind == 'whoosh':
        whoosh(at)
    elif kind == 'hit':
        kick(at)
        note(at, 1.6, 110.0, 0.22, 0.7, (1.0, 0.5, 0.3))
        note(at, 1.6, 659.25, 0.07, 0.5)

fade = int(0.8 * RATE)
for i in range(fade):
    data[-1 - i] *= i / fade
# soft clipping keeps the drums loud without the peaks tearing
samples = array.array('h', (int(math.tanh(v * 1.25) * 0.86 * 32767) for v in data))
with wave.open(sys.argv[3], 'wb') as f:
    f.setnchannels(1)
    f.setsampwidth(2)
    f.setframerate(RATE)
    f.writeframes(samples.tobytes())
