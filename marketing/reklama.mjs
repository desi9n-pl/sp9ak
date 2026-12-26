/* The sp9ak ad: the real app on an animated stage, rendered frame by frame at 60 fps (time stands still
   between frames). Speech is simulated, the key presses are real.
   node reklama.mjs [16x9|9x16]      env: SP9AK (app repo), FFMPEG, CHROME_PATH, OUT (directory) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const HERE = new URL('.', import.meta.url).pathname;
const APP = path.resolve(process.env.SP9AK ?? new URL('..', import.meta.url).pathname);
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const OUT = path.resolve(process.env.OUT ?? fs.mkdtempSync(path.join(os.tmpdir(), 'sp9ak-ad-')));
const H = await import(`${APP}/tests/e2e/helpers.mjs`);
const FPS = 60;
const BEAT = 60 / 128;
fs.mkdirSync(OUT, { recursive: true });
console.log('wynik:', OUT);

/* In the app: Gemini Nano as installed, the on-device engine present, and a microphone level
   that follows the simulated speech (window.__level) so the waveform dances to the words. */
const FAKES = () => {
    const prompt = async () => (document.getElementById('output')?.value ?? '')
        .replace('tygodnie', '[[tygodnie|tygodnia]]');
    window.LanguageModel = { availability: async () => 'available', create: async () => ({ prompt, destroy() {} }) };
    Object.defineProperty(window.SpeechRecognition.prototype, 'processLocally', { configurable: true,
        get() { return this.local ?? false; }, set(value) { this.local = value; } });
    window.SpeechRecognition.available = async () => 'available';
    window.__level = 0;
    window.AudioContext = class {
        createAnalyser() {
            return { frequencyBinCount: 128, getByteFrequencyData(bins) {
                const t = performance.now() / 1000;
                for (let i = 0; i < bins.length; i++) {
                    const shape = .55 + .45 * Math.sin(i * .41 + t * 9) * Math.sin(i * .13 - t * 5);
                    bins[i] = Math.min(255, (14 + window.__level * 235 * (1 - i / 150)) * shape);
                }
            } };
        }
        createMediaStreamSource() { return { connect() {} }; }
        async close() {}
    };
};

const asJs = file => JSON.stringify(fs.readFileSync(`${HERE}${file}`, 'utf8').trim());

async function film(format) {
    const [width, height] = format === '9x16' ? [540, 960] : [960, 540];
    const { page, ctx, errors } = await H.dictPage({ initScripts: [FAKES] });
    await page.route('**/scena.html', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(`${HERE}scena.html`, 'utf8').replace('<script>', () => `<script>window.WORDMARK = ${asJs('sp9ak-logo.svg')}; window.DESI9N = ${asJs('desi9n-logo.svg')};</script>\n<script>`) }));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
    // the pin button shows only where the desktop can do it; the ad stands in for that desktop
    let pinned = false;
    await page.route('**/api/window', route => {
        if (route.request().method() === 'POST') pinned = route.request().postDataJSON().alwaysOnTop;
        return route.fulfill({ json: { supported: true, alwaysOnTop: pinned } });
    });
    await page.clock.install({ time: new Date('2026-12-24T12:00:00') });
    await page.goto(`${H.BASE}/scena.html`);
    const app = page.frames().find(f => f.url().endsWith('index.html'));
    await app.waitForSelector('#typeBtn');
    for (const where of [page, app]) await where.evaluate(() => Promise.all(['400', '500', '700'].map(w => document.fonts.load(`${w} 20px Ubuntu`, 'ąę'))));
    await page.waitForTimeout(500);
    await page.clock.pauseAt(new Date('2026-12-24T12:01:00'));

    const video = `${OUT}/${format}-bez-dzwieku.mp4`;
    const ff = spawn('nice', [FFMPEG, '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video], { stdio: ['pipe', 'inherit', 'inherit'] });
    const events = [];
    let frames = 0;
    let level = 0;
    const now = () => frames / FPS;
    const sound = kind => events.push([now(), kind]);

    async function frame() {
        const dt = 1000 / FPS;
        level *= .9;
        await app.evaluate(v => { window.__level = v; }, level);
        await page.clock.runFor(dt);
        // CSS transitions and animations of the app are stepped by hand, like the clock
        await app.evaluate(step => {
            for (const a of document.getAnimations()) {
                if (!a.__ad) { a.pause(); a.__ad = true; a.currentTime = 0; }
                a.currentTime += step;
            }
        }, dt);
        await page.evaluate(step => window.S.tick(step), dt / 1000);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
        if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise(resolve => ff.stdin.once('drain', resolve));
        frames++;
    }
    const wait = async seconds => { for (let i = Math.round(seconds * FPS); i > 0; i--) await frame(); };
    const toBeat = async () => { while ((now() % BEAT) > 1 / FPS) await frame(); };
    const stage = (fn, arg) => page.evaluate(fn, arg);
    const home = await stage(() => window.HOME);
    const size = await stage(() => window.APP);
    const portrait = size.portrait;

    const rect = selector => app.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, selector);
    const caretPoint = () => app.evaluate(() => {
        const bar = document.querySelector('.thick-caret');
        const r = (bar && !bar.hidden ? bar : document.getElementById('output')).getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const look = (to, duration, ease) => stage(([t, d, e]) => window.S.look(t, d, e), [to, duration, ease]);
    // the scene list is written from what was really shown, so it cannot drift from the film
    const scenes = [];
    const mark = (title, sub = '') => { if (title) scenes.push([now(), title.replace(/\*/g, ''), sub]); };
    const headline = (title, sub) => { mark(title, sub); return stage(([a, b]) => window.S.headline(a, b), [title, sub]); };
    const banner = (title, sub) => { mark(title, sub); return stage(([a, b]) => window.S.banner(a, b), [title, sub]); };
    const card = (title, line, chips) => { mark(title || line, title ? line : ''); return stage(a => window.S.card(...a), [title, line, chips]); };
    const tween = (name, values, duration, ease, delay) => stage(([n, v, d, e, l]) => window.S.to(window.S[n], v, d, e, l), [name, values, duration, ease, delay ?? 0]);

    /* A cut between scenes: the app whips away, `change` happens while it is gone, and it flies back in. */
    let onDesktop = false;
    const corner = portrait ? { cx: width - 175, cy: height - 235, s: .62 } : { cx: width - 215, cy: height - 225, s: .68 };
    async function cut(title, sub, change = async () => {}, desktop = null) {
        await toBeat();
        sound('whoosh');
        await tween('cam', { cx: -420, ry: 34, rz: -5, blur: 14 }, .28, 'in');
        await tween('cursor', { o: 0 }, .15);
        await headline('', '');
        await stage(() => window.S.banner(''));
        if (onDesktop && !desktop) await tween('os', { o: 0 }, .25);
        await wait(.28);
        if (desktop) await stage(kind => window.S.desktop(kind), desktop);
        await change();
        onDesktop = Boolean(desktop);
        if (desktop) {
            await tween('os', { o: 1 }, .25);
            await stage(([c, w, s]) => Object.assign(window.S.cam, { cx: w + 260, cy: c.cy, fx: s.w / 2, fy: s.h / 2, s: c.s, ry: -20, rz: 3, blur: 8, o: 1 }), [corner, width, size]);
            await look(corner, .45, 'out');
            await tween('cam', { blur: 0 }, .3, 'out');
            await banner(title, sub);
            await wait(.2);
            return;
        }
        await stage(([w, h, s]) => Object.assign(window.S.cam, { cx: w + 440, cy: h.cy, fx: s.w / 2, fy: s.h / 2, s: h.s, ry: -34, rz: 5, blur: 14, o: 1 }), [width, home, size]);
        await look({}, .45, 'out');
        await tween('cam', { blur: 0 }, .35, 'out');
        await headline(title, sub);
        await wait(.2);
    }

    async function press(key, labels, { zoom = true, hold = .42 } = {}) {
        sound('key');
        await stage(l => window.S.keycaps(l), labels);
        await wait(.2);
        if (key) await page.keyboard.press(key);
        await frame();
        const p = await caretPoint();
        if (!onDesktop) await stage(([x, y]) => window.S.burst(x, y), [p.x, p.y]);
        if (zoom) await look({ fx: size.w / 2 + (p.x - size.w / 2) * .45, fy: p.y + 40, s: home.s * 1.34 }, .3, 'out');
        await wait(hold);
    }

    let spoken = 0;
    async function speak(phrase, during = {}, { lead = ' ', pace = .17, fromFilm = false } = {}) {
        const words = phrase.split(' ');
        for (let i = 1; i <= words.length; i++) {
            await app.evaluate(t => window.__hear(t), lead + words.slice(0, i).join(' '));
            // a film is heard, not acted: no flying words and no pops over it
            if (!fromFilm) {
                await stage(([w, n]) => window.S.word(w, n), [words[i - 1], spoken++]);
                sound('pop');
            }
            level = .65 + .35 * ((i * 7) % 3) / 2;
            await wait(pace);
            for (const [key, labels] of during[i] ?? []) await press(key, labels);
        }
        await app.evaluate(t => window.__hear(t, true), lead + phrase);
        await wait(.12);
    }

    /* The mouse cursor glides to a button of the app and clicks it. */
    async function click(selector, { travel = .3, after = .3 } = {}) {
        const p = await rect(selector);
        await tween('cursor', { x: p.x, y: p.y, o: 1 }, travel, 'inOut');
        await wait(travel);
        await tween('cursor', { s: .78 }, .07, 'out');
        await tween('cursor', { s: 1 }, .12, 'out', .07);
        sound('key');
        await app.evaluate(s => document.querySelector(s).click(), selector);
        await stage(([x, y]) => window.S.burst(x, y), [p.x, p.y]);
        await wait(after);
    }
    const act = selector => app.evaluate(s => document.querySelector(s).click(), selector);
    const newNote = async (text = '') => {
        await act('#newNoteBtn');
        await act('#typeBtn');
        await app.evaluate(() => document.getElementById('output').focus());
        if (text) await page.keyboard.insertText(text);
    };
    const enter = ['Enter', ['⏎ Enter']];
    const dash = ['-', ['−']];

    const lead0 = { lead: '' };
    const comma = [',', [',']];
    const bang = ['!', ['!']];
    const ask = ['?', ['?']];
    const toEditor = () => app.evaluate(() => document.getElementById('output').focus());
    const written = () => app.evaluate(() => (document.getElementById('corrected').value.trim() || document.getElementById('output').value.trim()));
    /* Ctrl+C in sp9ak, Ctrl+V in the other program. */
    async function copyAndPaste() {
        const text = await written();
        await click('#copyBtn', { travel: .45, after: .5 });
        sound('key');
        await stage(() => window.S.keycaps(['Ctrl', 'V']));
        await wait(.4);
        sound('hit');
        await stage(t => window.S.paste(t), text);
        await tween('cursor', { o: 0 }, .2);
        await wait(2.0);
    }
    async function hotkey(action, labels) {
        sound('key');
        await stage(l => window.S.keycaps(l), labels);
        await wait(.35);
        await page.request.post(`${H.BASE}/api/hotkey`, { data: { action } });
        const on = action === 'start';
        for (let i = 0; i < 90 && (await app.evaluate(() => document.getElementById('dictBtn').classList.contains('on'))) !== on; i++) await frame();
    }

    // ── intro ──
    await card('sp9ak', 'Pomocnik do pisania głosem');
    sound('hit');
    await wait(2.6);

    // ── Polish dictation, corrected with the keyboard while talking ──
    await toBeat();
    sound('whoosh');
    await stage(() => { window.S.hideCard(); window.S.flash.o = .85; window.S.to(window.S.flash, { o: 0 }, .35, 'out'); });
    await stage(([h, hh]) => Object.assign(window.S.cam, { cy: hh + 420, rx: 48, s: h.s * .8, o: 1 }), [home, height]);
    await look({ rx: 0 }, .7, 'back');
    await headline('Ty *mówisz.', 'Tekst pisze się sam, po polsku.');
    await act('#typeBtn');
    await toEditor();
    await wait(.5);
    await press('Control+d', ['Ctrl', 'D'], { zoom: false, hold: .15 });
    await look({ fx: size.w * .4, fy: 130, s: home.s * 1.35 }, 1.0);
    await speak('dzień dobry', {}, lead0);
    await headline('I *piszesz.', 'Klawiatura działa w trakcie mówienia: przecinek, Enter, myślnik.');
    await press(...comma, { hold: .25 });
    await press(...enter, { hold: .2 });
    await speak('przesyłam ustalenia po spotkaniu');
    await press(':', [':'], { hold: .15 });
    await press(...enter, { hold: .15 });
    await press(...dash, { hold: .1 });
    await speak('nowy termin to piątek', { 4: [bang] });
    await press(...enter, { hold: .12 });
    await press(...dash, { hold: .1 });
    await speak('wyślę fakturę do końca tygodnie');
    await press(...enter, { hold: .12 });
    await press(...dash, { hold: .1 });
    await speak('czy możesz to potwierdzić', { 4: [ask] });
    await press('Control+d', ['Ctrl', 'D'], { zoom: false, hold: .1 });

    // ── AI correction ──
    await look({}, .6);
    await headline('Korekcja *AI', 'Wielkie litery i interpunkcja same, a Gemini Nano wyłapuje przejęzyczenia.');
    await wait(1.6);
    await look({ fy: size.h * .55, fx: size.w * .42, s: home.s * 1.2 }, .8);
    await wait(1.4);
    await look({}, .4);
    await click('#semanticBtn', { after: .4 });
    const panel = await rect('#semanticPanel');
    await look({ fx: size.w / 2, fy: panel.y - 40, s: home.s * 1.3 }, .6);
    await wait(1.0);
    await click('#semanticAcceptAllBtn', { after: .6 });
    await click('#semanticApplyBtn', { after: .2 });
    await look({}, .5);
    // the lower field follows the accepted words
    await wait(3.4);

    // ── paste into a web form ──
    await cut('Kopiuj i *wklej gdzie chcesz', 'Na przykład do formularza na stronie.', async () => {}, 'web');
    await wait(.8);
    await copyAndPaste();

    // ── English ──
    await cut('Po *polsku i po *angielsku', 'Język przełączasz jednym przyciskiem.', async () => { await newNote(); });
    const lang = await rect('#langToggle');
    await look({ fx: lang.x, fy: lang.y - 40, s: home.s * 1.4 }, .5);
    await click('#langToggle', { after: .5 });
    await tween('cursor', { o: 0 }, .2);
    await look({ fx: size.w * .4, fy: 130, s: home.s * 1.35 }, .6);
    await act('#typeBtn');
    await toEditor();
    await press('Control+d', ['Ctrl', 'D'], { zoom: false, hold: .15 });
    await speak('hi team', {}, lead0);
    await press(...comma, { hold: .15 });
    await press(...enter, { hold: .15 });
    await speak('the new version is ready for testing');
    await press('.', ['.'], { hold: .15 });
    await speak('please send your feedback by Monday');
    await press(...bang, { hold: .2 });
    await press('Control+d', ['Ctrl', 'D'], { zoom: false, hold: .1 });
    await look({}, .6);
    await wait(3.0);
    await act('#langToggle');

    // ── global shortcuts, then into the office program ──
    await cut('Globalne *skróty', 'Piszesz raport? Ctrl+F11 i mówisz, nie szukając okna.', async () => {
        await newNote();
        await stage(() => { window.S.cam.o = 0; });
    }, 'writer');
    await stage(() => { window.S.cam.o = 0; });
    await wait(1.2);
    await stage(c => Object.assign(window.S.cam, { ...c, s: .05, rz: -16, ry: 0, blur: 0, o: 1 }), corner);
    await hotkey('start', ['Ctrl', 'F11']);
    sound('hit');
    await look(corner, .5, 'back');
    await wait(.4);
    await speak('w tym tygodniu zamknęliśmy wszystkie zadania', {}, lead0);
    await press('.', ['.'], { zoom: false, hold: .2 });
    await speak('kolejne wydanie planujemy na przyszły piątek');
    await press('.', ['.'], { zoom: false, hold: .2 });
    await hotkey('stop', ['Ctrl', 'Shift', 'F11']);
    await wait(3.4);
    await copyAndPaste();

    // ── a small window on top, listening to a film ──
    await cut('Małe okno *zawsze *na *wierzchu', 'Siedzi w rogu ekranu, nad innymi programami.', async () => {
        await newNote();
    }, 'film');
    await wait(.6);
    await click('#pinBtn', { after: .9 });
    await tween('cursor', { o: 0 }, .2);
    await banner('Spisuje *dialog z filmu', 'Mikrofon słyszy głośniki, tekst pojawia się na bieżąco.');
    await act('#typeBtn');
    await toEditor();
    await act('#dictBtn');
    await wait(.3);
    const lines = [
        ['a', 'długo tu czekasz', '?', 'Długo tu czekasz?'],
        ['b', 'od ostatniego pociągu', '.', 'Od ostatniego pociągu.'],
        ['a', 'więc już o wszystkim wiesz', '?', 'Więc już o wszystkim wiesz?'],
        ['b', 'wiem dlatego wróciłam', '.', 'Wiem, dlatego wróciłam.'],
    ];
    for (const [i, [who, heard, mark, subtitle]] of lines.entries()) {
        await stage(([w, t]) => window.S.subtitle(w, t), [who, subtitle]);
        await speak(heard, {}, { lead: i ? ' ' : '', pace: .26, fromFilm: true });
        await stage(() => { window.S.talking = null; });
        await page.keyboard.press(mark);
        await page.keyboard.press('Enter');
        await wait(.35);
    }
    await act('#dictBtn');
    await wait(1.0);

    // ── text styles ──
    await cut('Styl *jednym *kliknięciem', 'WIELKIE, snake_case, camelCase i więcej.', async () => {
        await newNote();
        // the lower field is shown as after a dictation, so the app renders into it itself
        await app.evaluate(() => { document.getElementById('correctedSection').hidden = false; });
        await page.keyboard.insertText('nowa wersja raportu');
        // the app's own correction fills the lower field; it must be done before anything is selected there
        for (let i = 0; i < 30; i++) await page.clock.runFor(100);
    });
    await app.evaluate(() => { const f = document.getElementById('corrected'); f.focus(); f.setSelectionRange(0, f.value.trimEnd().length); f.dispatchEvent(new Event('select')); });
    await frame();
    if (await app.evaluate(() => document.getElementById('caseBar').hidden)) throw new Error('pasek stylów ukryty');
    const bar = await rect('#caseBar');
    await look({ fx: size.w / 2 + 30, fy: bar.y + 30, s: home.s * 1.08 }, .6);
    await wait(.3);
    for (const id of ['upper', 'snake', 'pascal']) {
        await toBeat();
        await click(`.case-btn[data-case="${id}"]`, { travel: .25, after: .42 });
    }
    await look({}, .4);

    // ── themes ──
    await cut('*Twoje *kolory', 'Jasny, sepia, ciemny.', async () => {
        await newNote('Dzień dobry,\nprzesyłam ustalenia po spotkaniu.');
    });
    await click('#settingsBtn', { after: .2 });
    for (const [theme, hue] of [['light', 215], ['sepia', 30], ['dark', 270]]) {
        await toBeat();
        await click(`[data-t="${theme}"]`, { travel: .22, after: .2 });
        await stage(h => window.S.to(window.S.hue, { h }, .3, 'out'), hue);
        await look({ s: home.s * 1.07, ry: theme === 'light' ? 9 : -9 }, .14, 'out');
        await wait(.14);
        await look({}, .3);
        await wait(.3);
    }
    await act('#settingsBtn');

    // ── history ──
    await cut('Nic nie *ginie', 'Każda notatka zostaje w historii, z wersjami.', async () => { await newNote(); });
    await click('#historyBtn', { after: .4 });
    const history = await rect('#historyPanel');
    await look({ fx: size.w / 2, fy: history.y, s: home.s * 1.25, rx: 6 }, .8);
    await wait(1.2);
    await act('#historyBtn');

    // ── offline ──
    await cut('Albo *całkiem *offline', 'Jeden przycisk: dźwięk i tekst zostają na komputerze.', async () => { await newNote(); });
    const chip = await rect('#offlineToggle');
    await look({ fx: chip.x, fy: chip.y - 30, s: home.s * 1.4 }, .7);
    await wait(.6);
    await click('#offlineToggle', { after: .2 });
    sound('hit');
    await stage(() => { window.S.to(window.S.hue, { h: 150 }, .4, 'out'); window.S.flash.o = .5; window.S.to(window.S.flash, { o: 0 }, .4, 'out'); });
    await wait(1.4);

    // ── what it is built on ──
    await toBeat();
    sound('whoosh');
    await tween('cam', { cy: height + 460, rx: -40, o: 0 }, .35, 'in');
    await tween('cursor', { o: 0 }, .1);
    await headline('', '');
    await tween('hue', { h: 215 }, .5);
    await wait(.4);
    sound('hit');
    await card('', 'Pod spodem silnik mowy Chrome', ['Linux', 'Chrome Beta', 'okno przeglądarki']);
    await wait(2.8);

    // ── outro ──
    await toBeat();
    sound('hit');
    await tween('hue', { h: 268 }, .5);
    await card('sp9ak', 'desi9n.pl', ['dyktowanie + klawiatura', 'korekcja AI', 'polski i angielski', 'globalne skróty', 'wklejasz gdzie chcesz', 'tryb offline']);
    await wait(4.4);

    ff.stdin.end();
    const code = await new Promise(resolve => ff.on('close', resolve));
    if (code !== 0) throw new Error(`ffmpeg: ${code}`);
    fs.writeFileSync(`${OUT}/${format}.json`, JSON.stringify(events));
    execFileSync('python3', [`${HERE}muzyka.py`, String(now()), `${OUT}/${format}.json`, `${OUT}/${format}.wav`]);
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', video, '-i', `${OUT}/${format}.wav`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
        '-shortest', '-movflags', '+faststart', `${OUT}/sp9ak-reklama-${format}.mp4`]);
    for (const file of [video, `${OUT}/${format}.wav`, `${OUT}/${format}.json`]) fs.rmSync(file);
    const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    fs.writeFileSync(`${OUT}/sceny-${format}.md`, `# Sceny reklamy ${format} (${now().toFixed(1)} s)\n\nPlik generowany przez reklama.mjs, nie edytować.\n\n| od | tytuł | podtytuł |\n|---|---|---|\n${scenes.map(([t, a, b]) => `| ${clock(t)} | ${a} | ${b} |`).join('\n')}\n`);
    console.log(format, `${now().toFixed(1)} s`, errors);
    await ctx.close();
    // an error in the app means the film shows something broken
    if (errors.length) throw new Error(`błędy w aplikacji: ${errors.join('; ')}`);
}

await H.start();
try {
    for (const format of process.argv[2] ? [process.argv[2]] : ['16x9', '9x16']) await H.check(format, () => film(format));
} finally {
    await H.finish();
}
