// No vowels, so a code can never spell anything rude. No look-alikes either.
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const makeCode = (random = Math.random) => Array.from({ length: 4 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');
export const isCode = (c) => /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/.test(c);
