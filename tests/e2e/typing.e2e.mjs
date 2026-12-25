/* E2E: speech arriving word by word while the user presses Enter, punctuation and Backspace. */
import assert from 'node:assert/strict';
import { start, finish, check, dictPage, toggleDictation } from './helpers.mjs';

const WORD_MS = 60;

/* The engine's way with one phrase: it grows word by word, then turns final. `during` maps the number
   of words heard so far to the keys pressed at that moment. */
async function speak(page, phrase, during = {}, lead = '') {
    const words = phrase.split(' ');
    for (let i = 1; i <= words.length; i++) {
        await page.evaluate(([text]) => window.__hear(text), [lead + words.slice(0, i).join(' ')]);
        for (const key of during[i] ?? []) await page.keyboard.press(key);
        await page.waitForTimeout(WORD_MS);
    }
    await page.evaluate(([text]) => window.__hear(text, true), [lead + phrase]);
}

const press = async (page, ...keys) => { for (const key of keys) await page.keyboard.press(key); };

async function scenario(run) {
    const { page, errors, ctx } = await dictPage();
    await page.click('#typeBtn');
    await toggleDictation(page);
    await run(page);
    await toggleDictation(page);
    const value = await page.inputValue('#output');
    assert.deepEqual(errors, []);
    await ctx.close();
    return value;
}

await start();
try {
    for (const [key, shown] of [['!', '!'], ['?', '?'], [',', ','], ['.', '.'], ['-', ' -'], ['Enter', '\n']]) {
        const next = shown === '\n' ? 'i psa' : ' i psa';
        await check(`${key} pressed in the middle of a phrase goes behind it`, async () => {
            const value = await scenario(async page => {
                await speak(page, 'ala ma kota', { 2: [key] });
                await speak(page, 'i psa', {}, ' ');
            });
            assert.equal(value, `ala ma kota${shown}${next} `);
        });
        await check(`${key} pressed after a phrase sticks to its last word`, async () => {
            const value = await scenario(async page => {
                await speak(page, 'ala ma kota');
                await press(page, key);
                await speak(page, 'i psa', {}, ' ');
            });
            assert.equal(value, `ala ma kota${shown}${next} `);
        });
    }

    await check('a dictated list: Enter and dash while speaking', async () => {
        const value = await scenario(async page => {
            await speak(page, 'na zakupy', { 2: [':', 'Enter', '-'] });
            await speak(page, 'mleko', {}, ' ');
            await press(page, 'Enter', '-');
            await speak(page, 'chleb razowy', { 1: ['Enter'] }, ' ');
            await press(page, '-');
            await speak(page, 'masło', {}, ' ');
        });
        assert.equal(value, 'na zakupy:\n- mleko\n- chleb razowy\n- masło ');
    });

    await check('several keys in a row, with Backspace, during one phrase', async () => {
        const value = await scenario(async page => {
            await speak(page, 'czy to naprawdę działa', { 1: ['!'], 2: ['Backspace', '?'], 3: ['!'] });
        });
        assert.equal(value, 'czy to naprawdę działa?! ');
    });

    await check('the bar and the caret sit at the end of what is shown, so typing lands where it is seen', async () => {
        await scenario(async page => {
            await page.evaluate(() => window.__hear('słowa w toku'));
            await page.waitForTimeout(100);
            const state = await page.evaluate(() => {
                const field = document.getElementById('output');
                return { caret: field.selectionStart, length: field.value.length };
            });
            assert.equal(state.caret, state.length);
            await page.evaluate(() => window.__hear('słowa w toku', true));
        });
    });

    await check('dictation stopped mid-phrase keeps the typed mark behind it', async () => {
        const value = await scenario(async page => {
            await page.evaluate(() => window.__hear('urwane zdanie'));
            await press(page, '!');
        });
        assert.equal(value, 'urwane zdanie! ');
    });
} finally {
    await finish();
}
