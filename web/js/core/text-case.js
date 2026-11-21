/** Rewrites of a piece of text: letter case and identifier styles. `language` is a BCP 47 code like 'pl-PL'. */

const WORD = /[\p{L}\p{N}]+/gu;
// "camelCase" and "PascalCase" carry their word borders as a lower→upper step
const CAMEL_BORDER = /([\p{Ll}\p{N}])(\p{Lu})/gu;
const SENTENCE_START = /(^|[.!?…]\s+|\n\s*)(\p{L})/gu;
// everything but Latin letters (Polish ones included), digits and whitespace
const SPECIAL = /[^\p{Script=Latin}\p{Nd}\s]/gu;
const ENGLISH_I = /(?<![\p{L}\p{N}])i(?![\p{L}\p{N}])/gu;

const capitalize = (word, language) =>
    word.charAt(0).toLocaleUpperCase(language) + word.slice(1).toLocaleLowerCase(language);

const wordsOf = text => text.replace(CAMEL_BORDER, '$1 $2').match(WORD) ?? [];

/** Applies `join` to the words, leaving the whitespace around the selection where it was. */
function rewordKeepingEdges(text, join) {
    const [, head, core, tail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const words = wordsOf(core);
    return words.length ? head + join(words) + tail : text;
}

const sentenceCase = (text, language) => {
    const lower = text.toLocaleLowerCase(language);
    const withI = language.startsWith('en') ? lower.replace(ENGLISH_I, 'I') : lower;
    return withI.replace(SENTENCE_START, (_, lead, letter) => lead + letter.toLocaleUpperCase(language));
};

export const TEXT_CASES = [
    { id: 'upper', label: 'ABC', name: 'WIELKIE LITERY', apply: (text, language) => text.toLocaleUpperCase(language) },
    { id: 'lower', label: 'abc', name: 'małe litery', apply: (text, language) => text.toLocaleLowerCase(language) },
    { id: 'sentence', label: 'Abc', name: 'Normalna wielkość liter (zdania)', apply: sentenceCase },
    {
        id: 'title',
        label: 'Ab Cd',
        name: 'Każde Słowo Wielką Literą',
        apply: (text, language) => text.replace(WORD, word => capitalize(word, language)),
    },
    {
        id: 'snake',
        label: 'a_b',
        name: 'snake_case',
        apply: (text, language) => rewordKeepingEdges(text, words => words.map(w => w.toLocaleLowerCase(language)).join('_')),
    },
    {
        id: 'kebab',
        label: 'a-b',
        name: 'kebab-case',
        apply: (text, language) => rewordKeepingEdges(text, words => words.map(w => w.toLocaleLowerCase(language)).join('-')),
    },
    {
        id: 'pascal',
        label: 'AbCd',
        name: 'PascalCase',
        apply: (text, language) => rewordKeepingEdges(text, words => words.map(w => capitalize(w, language)).join('')),
    },
    {
        id: 'camel',
        label: 'abCd',
        name: 'camelCase',
        apply: (text, language) => rewordKeepingEdges(text, words =>
            words.map((w, i) => (i === 0 ? w.toLocaleLowerCase(language) : capitalize(w, language))).join('')),
    },
    {
        id: 'plain',
        label: 'Ab1',
        name: 'Usuń znaki specjalne (zostają litery łacińskie, cyfry i odstępy)',
        apply: text => text.replace(SPECIAL, ''),
    },
];
