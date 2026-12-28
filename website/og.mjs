// Preview images for links shared in social media, one per language: node website/og.mjs
import fs from 'node:fs';
import { chromium } from 'playwright';
import { STRINGS } from './src/i18n.js';

const file = path => fs.readFileSync(new URL(path, import.meta.url));
const font = weight => `data:font/woff2;base64,${file(`../web/fonts/ubuntu-${weight}.woff2`).toString('base64')}`;
const logo = file('../marketing/sp9ak-logo.svg').toString();

const browser = await chromium.launch({ channel: 'chrome-beta' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const t of Object.values(STRINGS)) {
    await page.setContent(`<style>
        @font-face { font-family: U; font-weight: 400; src: url(${font('regular')}); }
        @font-face { font-family: U; font-weight: 700; src: url(${font('bold')}); }
        body { margin: 0; width: 1200px; height: 630px; box-sizing: border-box; padding: 70px 80px; color: #f4f1ff;
            font-family: U; background: radial-gradient(circle at 12% 0%, #fb8c0055, transparent 55%),
            radial-gradient(circle at 100% 100%, #a855f755, transparent 55%), #0e0b1a; }
        svg { width: 230px; height: auto; display: block; }
        h1 { font-size: 112px; line-height: 1.02; margin: 46px 0 34px; letter-spacing: -3px; }
        em { font-style: normal; color: #fb8c00; }
        p { font-size: 36px; color: #b9b2d6; margin: 0; }
        </style>${logo}
        <h1>${t.headline[0]}<br>${t.headline[1]} <em>${t.headline[2]}</em>.</h1>
        <p>${t.eyebrow} · Linux, macOS</p>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: new URL(`public/og-${t.lang}.png`, import.meta.url).pathname });
}
await browser.close();
