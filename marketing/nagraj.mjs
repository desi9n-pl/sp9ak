/* Screenshots and demo video of sp9ak: the real app, simulated speech, real key presses. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const H = await import('../tests/e2e/helpers.mjs');
// outside the repo; the path is printed at the start
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'sp9ak-media-'));
const OUT = `${WORK}/out/`, FRAMES = `${WORK}/frames/`;
fs.mkdirSync(OUT); fs.mkdirSync(FRAMES);
console.log('wynik:', WORK);

const STAGE = `<!DOCTYPE html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:radial-gradient(120% 120% at 20% 10%,#2b2f3a,#111319);font-family:system-ui,sans-serif;color:#fff;overflow:hidden}
main{display:flex;height:100%;align-items:center;justify-content:center;gap:28px}
iframe{width:590px;height:500px;border:0;border-radius:12px;box-shadow:0 18px 50px #0009;background:#fff}
aside{width:300px;display:flex;flex-direction:column;gap:14px}
h1{font-size:26px;line-height:1.2;margin:0 0 6px}
.box{background:#ffffff12;border:1px solid #ffffff22;border-radius:12px;padding:12px 14px;min-height:64px}
.box b{display:block;font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.6;margin-bottom:6px}
#say{font-size:19px;line-height:1.3}
#key{font-size:24px;font-weight:700;color:#ffb347}
small{opacity:.55;font-size:11px}
@media (orientation:portrait){main{flex-direction:column;gap:18px}iframe{width:510px;height:600px}aside{width:510px}h1{text-align:center}}
</style><main><iframe src="index.html" allow="microphone; clipboard-write"></iframe>
<aside><h1>Mówisz i piszesz<br>jednocześnie</h1>
<div class="box"><b>🎤 Mówisz</b><div id="say">…</div></div>
<div class="box"><b>⌨ Naciskasz</b><div id="key"></div></div>
<small>sp9ak · desi9n.pl — mowa w tym nagraniu jest symulowana</small></aside></main>`;

/* As on a computer with Gemini Nano installed; the headless browser has no model. */
const NANO = () => { window.LanguageModel = { availability: async () => 'available',
    create: async () => ({ prompt: async () => '', destroy() {}, clone: async () => ({ prompt: async () => '', destroy() {} }) }) }; };
const PAGE = () => H.dictPage({ sounds: true, initScripts: [NANO] });

const KEY_NAMES = { Enter: '⏎ Enter', '-': '−  myślnik', '!': '!  wykrzyknik', '?': '?  pytajnik', ':': ':  dwukropek', '.': '.  kropka', 'Control+d': 'Ctrl+D' };

async function film(name, width, height) {
    const { page, ctx, errors } = await PAGE();
    await page.route('**/stage.html', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: STAGE }));
    const scale = 2;
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    await page.goto(`${H.BASE}/stage.html`);
    const app = page.frames().find(f => f.url().endsWith('index.html'));
    await app.waitForSelector('#typeBtn');
    const list = [];
    let n = 0;
    const shot = async seconds => {
        await page.waitForTimeout(120);
        const file = `${FRAMES}${name}-${String(n++).padStart(4, '0')}.png`;
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
        list.push(`file '${file}'\nduration ${seconds}`);
    };
    const press = async key => {
        await page.keyboard.press(key);
        await page.evaluate(t => { document.getElementById('key').textContent = t; }, KEY_NAMES[key]);
        await shot(0.55);
        await page.evaluate(() => { document.getElementById('key').textContent = ''; });
    };
    const speak = async (phrase, during = {}, lead = ' ') => {
        const words = phrase.split(' ');
        for (let i = 1; i <= words.length; i++) {
            const heard = words.slice(0, i).join(' ');
            await app.evaluate(t => window.__hear(t), lead + heard);
            await page.evaluate(t => { document.getElementById('say').textContent = `„${t}…”`; }, heard);
            await shot(0.32);
            for (const key of during[i] ?? []) await press(key);
        }
        await app.evaluate(t => window.__hear(t, true), lead + phrase);
        await shot(0.5);
    };
    await app.click('#typeBtn');
    await shot(0.8);
    await press('Control+d');
    await speak('lorem ipsum dolor sit amet', { 5: [':', 'Enter', '-'] }, '');
    await speak('consectetur adipiscing elit sed', { 4: ['!'] });
    await press('Enter'); await press('-');
    await speak('quis nostrud exercitation ullamco', { 3: ['?'] });
    await press('Enter'); await press('-');
    await speak('tempor');
    await press('Enter'); await press('-');
    await speak('incididunt ut labore');
    await press('.');
    await press('Control+d');
    await page.evaluate(() => { document.getElementById('say').textContent = 'Gotowe — poprawiony tekst jest na dole.'; });
    await page.waitForTimeout(3500);
    await shot(3.5);
    console.log(name, JSON.stringify(await app.inputValue('#output')), errors);
    list.push(list.at(-1).split('\n')[0]);
    fs.writeFileSync(`${FRAMES}${name}.txt`, list.join('\n'));
    await ctx.close();
}

async function screens() {
    const { page, ctx, errors } = await PAGE();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 640, deviceScaleFactor: 2, mobile: false });
    const shot = async file => {
        await page.waitForTimeout(500);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(`${OUT}${file}`, Buffer.from(data, 'base64'));
    };
    const say = (t, final = true) => page.evaluate(([a, b]) => window.__hear(a, b), [t, final]);
    await shot('01-start.png');
    await page.click('#typeBtn');
    await H.toggleDictation(page);
    await say('lorem ipsum dolor sit amet:');
    await page.keyboard.press('Enter'); await page.keyboard.press('-');
    await say(' consectetur adipiscing elit sed eiusmod');
    await page.keyboard.press('Enter'); await page.keyboard.press('-');
    await say(' ut enim ad minim veniam quis nostrud', false);
    await shot('02-dyktowanie.png');
    await say(' ut enim ad minim veniam quis nostrud');
    await page.keyboard.press('!');
    await H.toggleDictation(page);
    await page.waitForTimeout(3500);
    await shot('03-tekst-po-korekcie.png');
    await page.click('#settingsBtn');
    await shot('05-ustawienia.png');
    await page.click('[data-t="dark"]');
    await page.click('#settingsBtn');
    await page.waitForTimeout(600);
    await shot('04-ciemny-motyw.png');
    await page.click('#historyBtn');
    await shot('06-historia.png');
    console.log('screens', errors);
    await ctx.close();
}

await H.start();
try {
    await H.check('screens', screens);
    await H.check('film 16:9', () => film('sp9ak-demo-16x9', 960, 540));
    await H.check('film 9:16', () => film('sp9ak-demo-9x16', 540, 960));
} finally {
    await H.finish();
}
