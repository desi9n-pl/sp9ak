// Screenshots of the real app in its three themes (simulated speech): node website/shots.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import * as H from '../tests/e2e/helpers.mjs';

const OUT = new URL('public/shots/', import.meta.url).pathname;
// as on a computer with Gemini Nano installed; the test browser has no model
const NANO = () => { window.LanguageModel = { availability: async () => 'available',
    create: async () => ({ prompt: async () => '', destroy() {} }) }; };

await H.start();
try {
    await H.check('zrzuty motywów', async () => {
        const { page, ctx } = await H.dictPage({ initScripts: [NANO] });
        await page.setViewportSize({ width: 600, height: 560 });
        await page.click('#typeBtn');
        await H.toggleDictation(page);
        const say = text => page.evaluate(t => window.__hear(t, true), text);
        await say('dzień dobry,');
        await page.keyboard.press('Enter');
        await say('przesyłam ustalenia po spotkaniu:');
        await page.keyboard.press('Enter');
        await page.keyboard.press('-');
        await say(' nowy termin to piątek');
        await page.keyboard.press('!');
        await H.toggleDictation(page);
        await page.waitForTimeout(3500);
        for (const theme of ['dark', 'light', 'sepia']) {
            await page.click('#settingsBtn');
            await page.click(`[data-t="${theme}"]`);
            await page.click('#settingsBtn');
            await page.mouse.move(0, 0);
            await page.waitForTimeout(600);
            const png = `${OUT}${theme}.png`;
            await page.screenshot({ path: png });
            execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-quality', '90', `${OUT}${theme}.webp`]);
            fs.rmSync(png);
        }
        await ctx.close();
    });
} finally {
    await H.finish();
}
