// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { CaseBar } from '../../../web/js/ui/case-bar.js';
import { $, click, mountPage } from './fixture.js';

const button = id => document.querySelector(`[data-case="${id}"]`);
const select = (field, start, end) => {
    field.setSelectionRange(start, end);
    field.dispatchEvent(new Event('select', { bubbles: true }));
};

describe('CaseBar', () => {
    let field;
    let language;

    beforeEach(() => {
        mountPage();
        language = 'pl-PL';
        field = $('corrected');
        new CaseBar({ field, getLanguage: () => language });
        field.value = 'ala ma kota i psa';
    });

    it('is hidden until something is selected', () => {
        expect($('caseBar').hidden).toBe(true);
        select(field, 4, 6);
        expect($('caseBar').hidden).toBe(false);
        select(field, 4, 4);
        expect($('caseBar').hidden).toBe(true);
    });

    it('has a button for every style, named for assistive technology', () => {
        const buttons = [...$('caseBar').querySelectorAll('button')];
        expect(buttons).toHaveLength(9);
        for (const b of buttons) expect(b.getAttribute('aria-label')).toBeTruthy();
    });

    it('rewrites only the selection and keeps it selected', () => {
        select(field, 4, 6);
        click(button('upper'));
        expect(field.value).toBe('ala MA kota i psa');
        expect([field.selectionStart, field.selectionEnd]).toEqual([4, 6]);
        click(button('lower'));
        expect(field.value).toBe('ala ma kota i psa');
    });

    it('changes the length of the selection along with the text', () => {
        select(field, 0, 10);
        click(button('snake'));
        expect(field.value).toBe('ala_ma_kota i psa');
        expect(field.selectionEnd).toBe(10);
        click(button('camel'));
        expect(field.value).toBe('alaMaKota i psa');
    });

    it('follows the dictation language', () => {
        field.value = 'so i think';
        language = 'en-US';
        select(field, 0, 10);
        click(button('sentence'));
        expect(field.value).toBe('So I think');
    });

    it('does nothing without a selection', () => {
        click(button('upper'));
        expect(field.value).toBe('ala ma kota i psa');
    });

    it('keeps the focus in the text when a button is pressed', () => {
        const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        button('upper').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
    });
});
