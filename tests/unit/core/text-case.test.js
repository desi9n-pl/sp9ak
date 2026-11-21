import { describe, expect, it } from 'vitest';
import { TEXT_CASES } from '../../../web/js/core/text-case.js';

const run = (id, text, language = 'pl-PL') => TEXT_CASES.find(c => c.id === id).apply(text, language);

describe('text cases', () => {
    it('changes letters to capitals and to small ones, with Polish letters', () => {
        expect(run('upper', 'zażółć gęślą jaźń')).toBe('ZAŻÓŁĆ GĘŚLĄ JAŹŃ');
        expect(run('lower', 'ŻÓŁTA Łódź')).toBe('żółta łódź');
    });

    it('writes sentences with a capital at each start', () => {
        expect(run('sentence', 'TO JEST TEST. a TO DRUGIE zdanie! łódź płynie')).toBe('To jest test. A to drugie zdanie! Łódź płynie');
        expect(run('sentence', 'pierwsza linia\ndruga linia')).toBe('Pierwsza linia\nDruga linia');
    });

    it('capitalizes the English "I" only in English', () => {
        expect(run('sentence', 'SO i think i\'m right', 'en-US')).toBe('So I think I\'m right');
        expect(run('sentence', 'ala i kot', 'pl-PL')).toBe('Ala i kot');
    });

    it('capitalizes every word in title case', () => {
        expect(run('title', 'ala MA kota, a łukasz psa')).toBe('Ala Ma Kota, A Łukasz Psa');
    });

    it('builds identifiers from the words', () => {
        expect(run('snake', 'Hello big World')).toBe('hello_big_world');
        expect(run('kebab', 'Hello big World')).toBe('hello-big-world');
        expect(run('pascal', 'hello big world')).toBe('HelloBigWorld');
        expect(run('camel', 'Hello big World')).toBe('helloBigWorld');
    });

    it('converts between identifier styles', () => {
        expect(run('snake', 'helloBigWorld')).toBe('hello_big_world');
        expect(run('camel', 'hello_big_world')).toBe('helloBigWorld');
        expect(run('pascal', 'hello-big-world')).toBe('HelloBigWorld');
        expect(run('kebab', 'HelloBigWorld')).toBe('hello-big-world');
    });

    it('drops punctuation from identifiers but keeps the whitespace around the text', () => {
        expect(run('snake', ' ala, ma kota. ')).toBe(' ala_ma_kota ');
        expect(run('camel', 'żółta łódź')).toBe('żółtaŁódź');
    });

    it('leaves a text without words alone', () => {
        expect(run('camel', ' ... ')).toBe(' ... ');
    });

    it('removes special characters but keeps Latin letters, digits and spaces', () => {
        expect(run('plain', 'Zażółć, gęślą (jaźń) #12 — ok! «x» ф é_ñ')).toBe('Zażółć gęślą jaźń 12  ok x  éñ');
        expect(run('plain', 'a\nb\tc')).toBe('a\nb\tc');
    });
});
