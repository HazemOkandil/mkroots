// C1 (Task A6): the typed-signature name rule as cases, shared by the unit test (nameKey in public/js/format.js) and the API test
// (the same rule inside server.js). [account name, typed name, accepted?]. The rule: trim, collapse spaces, ignore case and Latin accents,
// drop invisible direction marks, Arabic diacritics and tatweel, and read أ إ آ ٱ as ا, ى and ی as ي, ک as ك and ة as ه; curly apostrophes and
// quotes count as ', hyphen and dash variants as -, and compatibility forms are unfolded (NFKC). Nothing else is forgiven.
export const NAME_CASES = [
  ['Nour (Designer)', 'Nour (Designer)', true],
  ['Nour (Designer)', '  nour   (DESIGNER) ', true], // spaces at the ends and inside, and case
  ['Nour (Designer)', 'Nour\t(Designer)', true], // a tab is a space
  ['Nour (Designer)', 'Nour Designer', false], // the brackets are part of the name
  ['Nour (Designer)', 'Taher (Design lead)', false], // someone else's name
  ['Nour (Designer)', 'Nour', false], // part of the name
  ['José Núñez', 'jose nunez', true], // Latin accents
  ['Nour', '\u200fNour\u200e', true], // invisible direction marks (pasted text)
  ['أحمد عبد الله', 'احمد عبد الله', true], // أ -> ا
  ['إيمان', 'ايمان', true], // إ -> ا
  ['آمال', 'امال', true], // آ -> ا
  ['أحمد', 'أَحْمَدُ', true], // harakat
  ['أحمد', 'أحـــمد', true], // tatweel
  ['مصطفى', 'مصطفي', true], // ى / ي
  ['فاطمة', 'فاطمه', true], // ة / ه
  ['أحمد عبد الله', '  أحمد   عبد  الله ', true], // spaces in Arabic
  ['أحمد عبد الله', 'أحمد عبدالله', false], // a missing space is another spelling
  ['أحمد', 'محمد', false],
  ['سارة', 'ساره', true],
  ['Nour', '', false],
  // fix round 1 (M1): what real keyboards and other apps type
  ["Sa'ad Ali", 'Sa’ad Ali', true], // iPhone Smart Punctuation: ’ for '
  ["Sa'ad Ali", 'Saʼad Ali', true], // modifier-letter apostrophe
  ['O’Brien', "o'brien", true], // a curly apostrophe in the account name
  ['"Sam" Ali', '“Sam” Ali', true], // curly quotes
  ['Al-Sayed', 'Al‐Sayed', true], // U+2010 hyphen
  ['Al-Sayed', 'Al‑Sayed', true], // U+2011 non-breaking hyphen
  ['Al-Sayed', 'Al–Sayed', true], // en dash
  ['Al-Sayed', 'Al Sayed', false], // a space is not a hyphen
  ['علي', 'علی', true], // Persian ی for ي
  ['كريم', 'کریم', true], // Persian ک for ك (and ی)
  ['Nour', 'Ｎｏｕｒ', true], // fullwidth letters (NFKC)
  ['علاء', 'عﻼء', true], // the lam-alef ligature (an Arabic presentation form, NFKC)
  ['مؤمن', 'مومن', false], // the hamza letters stay strict
];
