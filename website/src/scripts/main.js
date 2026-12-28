import { TEXT_CASES } from '../../../web/js/core/text-case.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const t = JSON.parse($('#strings').textContent);
const setAccent = color => root.style.setProperty('--accent', color);
const press = (buttons, active) => buttons.forEach(b => b.setAttribute('aria-pressed', String(b === active)));

// content slides in once, the accent colour follows the section in the middle of the screen
const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('in');
    reveal.unobserve(entry.target);
}), { threshold: 0.12 });
$$('.reveal').forEach(element => reveal.observe(element));

const middle = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const section = entry.target;
    const chosen = section.id === 'motywy' && $('.themes [aria-pressed="true"]');
    setAccent(chosen ? chosen.dataset.color : section.dataset.accent);
    $$('#menu a[href^="#"]').forEach(link => {
        if (link.hash === `#${section.id}`) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
    });
}), { rootMargin: '-50% 0px -50% 0px' });
$$('section').forEach(section => middle.observe(section));

addEventListener('scroll', () => {
    const range = root.scrollHeight - innerHeight;
    root.style.setProperty('--scroll', String(range > 0 ? scrollY / range : 0));
}, { passive: true });

// looping animations run only in the sections on screen: the rest would cost time for nothing
const onScreen = new IntersectionObserver(entries => entries.forEach(entry =>
    entry.target.classList.toggle('off', !entry.isIntersecting)));
$$('section').forEach(section => onScreen.observe(section));

// ── menu: a button opens it on narrow screens ──
const burger = $('.burger');
const openMenu = open => {
    burger.setAttribute('aria-expanded', String(open));
    $('nav').classList.toggle('open', open);
};
burger.addEventListener('click', () => openMenu(burger.getAttribute('aria-expanded') !== 'true'));
$('#menu').addEventListener('click', event => event.target.closest('a') && openMenu(false));
addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !$('nav').classList.contains('open')) return;
    openMenu(false);
    burger.focus();
});
document.addEventListener('click', event => event.target.closest('nav') || openMenu(false));

// ── hero demo: words arrive as interim text, keys land behind the phrase ──
const typed = $('#typed');
const interim = $('#interim');
const keycap = $('.keycap');
// a pause holds the demo between two steps and freezes the CSS animations
let resume = null;
let paused = Promise.resolve();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms)).then(() => paused);
$('.pause').addEventListener('click', event => {
    const stop = !resume;
    if (stop) paused = new Promise(resolve => { resume = resolve; });
    else { resume(); resume = null; }
    root.classList.toggle('paused', stop);
    event.target.setAttribute('aria-pressed', String(stop));
    event.target.textContent = stop ? t.play : t.pause;
});
const gap = () => (/(^|\s)$/.test(typed.textContent) ? '' : ' ');

async function demo() {
    for (;;) {
        typed.textContent = '';
        for (const [kind, text, label] of t.demo) {
            if (kind === 'say') {
                const words = text.split(' ');
                for (let i = 1; i <= words.length; i++) {
                    interim.textContent = gap() + words.slice(0, i).join(' ');
                    await sleep(230);
                }
                typed.textContent += interim.textContent;
                interim.textContent = '';
            } else {
                keycap.textContent = label;
                keycap.classList.remove('hit');
                void keycap.offsetWidth; // restarts the animation
                keycap.classList.add('hit');
                await sleep(260);
                typed.textContent += text;
                await sleep(380);
            }
        }
        await sleep(3200);
    }
}
if (still) {
    typed.textContent = t.demo.reduce((text, [kind, part]) => text + (kind === 'say' && /[^\s]$/.test(text) ? ' ' : '') + part, '');
    $('.pause').hidden = true;
} else demo();

const wave = $('.wave');
for (let i = 0; i < 48; i++) {
    const bar = document.createElement('i');
    bar.style.setProperty('--d', `${-(i * 137) % 1100}ms`);
    bar.style.setProperty('--h', String(0.25 + 0.75 * Math.abs(Math.sin(i * 0.7))));
    wave.append(bar);
}

// ── online / offline diagram ──
const modes = $$('[data-mode][type="button"]');
function setMode(button) {
    press(modes, button);
    $('.flow').dataset.mode = button.dataset.mode;
    $('.sides').dataset.mode = button.dataset.mode;
    $('.status').textContent = t.status[button.dataset.mode];
}
modes.forEach(button => button.addEventListener('click', () => setMode(button)));
setMode(modes[0]);

// ── themes: the screenshot and the page's leading colour change together ──
const themes = $$('.themes button');
themes.forEach(button => button.addEventListener('click', () => {
    press(themes, button);
    setAccent(button.dataset.color);
    $$('[data-shot]').forEach(img => img.classList.toggle('shown', img.dataset.shot === button.dataset.themeShot));
}));

// ── text styles, rewritten by the app's own code ──
const styled = $('#styled');
const original = styled.textContent;
// the programmers' styles of the app are left out here
const buttons = [{ id: 'none', apply: text => text }, ...TEXT_CASES]
    .filter(style => style.id in t.cases)
    .map(style => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = t.cases[style.id];
        button.setAttribute('aria-pressed', String(style.id === 'none'));
        button.addEventListener('click', () => {
            press(buttons, button);
            styled.textContent = style.apply(original, t.locale);
        });
        return button;
    });
$('.cases').append(...buttons);
