// Pure text swapping. No DOM. Loaded as a content script and by node:test.
(() => {
  const MAX_WORDS = 4;
  const WORD = /[\p{L}\p{N}\p{M}]+(?:['’][\p{L}]+)*/gu;
  // Chunks that look like URLs, email addresses, handles, paths or identifiers.
  const CODEY = /:\/\/|@|^www\.|[\p{L}\p{N}-]\.\p{L}{2,}|^[([{<"'“‘]*[#~./\\]|localhost|[\p{L}\p{N}]:\d+\/|_|\\|\w=|\/.*\//u;
  const SENTENCE_START = /(^|[.!?…]["'”’)\]]*\s)[\s"'“‘([]*$/;
  // Capitalised by nature, so the next word decides the case.
  const PROPER_FIRST = /^(french|scotch) /;

  const plural = (w) => (/[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : w + 's');

  // vocab lines: "american=british" both ways, ">" only to British, "<" only to American,
  // trailing "!" means no plural form is added.
  function buildDictionary(spelling, vocab) {
    const gb = new Map(Object.entries(spelling.gb));
    const us = new Map(Object.entries(spelling.us));
    for (const line of vocab.split('\n')) {
      const m = line.trim().match(/^([^=<>!]+)([=<>])([^!]+)(!?)$/);
      if (!m) continue;
      const [, a, dir, b, noPlural] = m;
      const forms = noPlural
        ? [[a, b]]
        : [
            [a, b],
            [plural(a), plural(b)],
          ];
      for (const [am, br] of forms) {
        if (dir !== '<') gb.set(am, br);
        if (dir !== '>') us.set(br, am);
      }
    }
    return { gb, us };
  }

  const isUpper = (w) => w === w.toUpperCase() && w !== w.toLowerCase();
  const isLower = (w) => w === w.toLowerCase();
  const isTitle = (w) => isUpper(w[0]) && isLower(w.slice(1));
  const capitalise = (w) => w[0].toUpperCase() + w.slice(1);

  // Returns the replacement in the original's case, or null for mixed case (iPhone-like).
  function matchCase(words, key, target, sentenceStart) {
    if (words.length > 1 && PROPER_FIRST.test(key)) {
      if (sentenceStart && isTitle(words[0]) && words.slice(1).every(isLower)) return capitalise(target);
      words = words.slice(1);
    }
    if (words.every(isLower)) return target;
    if (words.every(isUpper) && words.join('').length > 1) return target.toUpperCase();
    if (words.every(isTitle)) {
      return words.length > 1 ? target.split(' ').map(capitalise).join(' ') : capitalise(target);
    }
    if (isTitle(words[0]) && words.slice(1).every(isLower)) return capitalise(target);
    return null;
  }

  function swapText(input, dict) {
    const blocked = [...input.matchAll(/\S+/g)].filter((m) => CODEY.test(m[0])).map((m) => [m.index, m.index + m[0].length]);

    const words = [...input.matchAll(WORD)].map((m) => {
      const suffix = m[0].match(/['’][sS]$/)?.[0] ?? '';
      const text = m[0].slice(0, m[0].length - suffix.length);
      return { text, suffix, start: m.index, end: m.index + m[0].length };
    });

    let out = '';
    let done = 0;
    const swaps = [];
    for (let i = 0; i < words.length; i++) {
      // Grow the candidate phrase, then try longest first.
      const candidates = [];
      let key = words[i].text.toLowerCase();
      for (let j = i; ; j++) {
        candidates.push([j, key]);
        const next = words[j + 1];
        if (!next || j - i + 1 >= MAX_WORDS || words[j].suffix) break;
        const gap = input.slice(words[j].end, next.start);
        if (gap !== '-' && !/^\s+$/.test(gap)) break;
        key += (gap === '-' ? '-' : ' ') + next.text.toLowerCase();
      }

      for (const [j, k] of candidates.reverse()) {
        const target = dict.get(k);
        if (target === undefined) continue;
        if (target === k) {
          // vocab "keep" line: leave the whole phrase alone
          i = j;
          break;
        }
        let start = words[i].start;
        const end = words[j].end;
        if (blocked.some(([a, b]) => start < b && end > a)) continue;
        let replacement = matchCase(
          words.slice(i, j + 1).map((w) => w.text),
          k,
          target,
          SENTENCE_START.test(input.slice(0, start)),
        );
        if (replacement === null) continue;
        replacement += words[j].suffix;

        const article = input.slice(done, start).match(/(?<![\p{L}\p{N}])(an?)(\s+)$/iu);
        const vowel = /^[aeiou]/i.test(replacement);
        if (article && vowel !== /^[aeiou]/i.test(input.slice(start))) {
          const a = article[1];
          // A lone "A" is all caps only if the word after it is.
          const caps = isUpper(a) && (a.length > 1 || isUpper(replacement));
          const fixed = vowel ? a + (caps ? 'N' : 'n') : a[0];
          start -= article[0].length;
          replacement = fixed + article[2] + replacement;
        }

        out += input.slice(done, start);
        swaps.push({ start: out.length, end: out.length + replacement.length, original: input.slice(start, end) });
        out += replacement;
        done = end;
        i = j;
        break;
      }
    }
    return { text: out + input.slice(done), swaps };
  }

  // The page's own text, given what it holds now and what we last saved. Text added around ours
  // keeps our original; anything else (including "colour" growing into "colourful") is new text.
  function restoreOriginal(data, { original, text }) {
    const at = text ? data.indexOf(text) : -1;
    if (at < 0) return data;
    const before = data.slice(0, at);
    const after = data.slice(at + text.length);
    const joined = (a, b) => /[\p{L}\p{N}]$/u.test(a) && /^[\p{L}\p{N}]/u.test(b);
    return joined(before, text) || joined(text, after) ? data : before + original + after;
  }

  // Every swap the data produces, for the dictionary page. direction: 'both', 'gb' or 'us' (into which only).
  function listSwaps(spelling, vocab) {
    const { gb, us } = buildDictionary(spelling, vocab);
    const rows = [];
    for (const [american, british] of gb) {
      if (american !== british) rows.push({ american, british, direction: us.get(british) === american ? 'both' : 'gb' });
    }
    for (const [british, american] of us) {
      if (american !== british && gb.get(american) !== british) rows.push({ american, british, direction: 'us' });
    }
    return rows.sort((a, b) => a.american.localeCompare(b.american) || a.british.localeCompare(b.british));
  }

  const api = { buildDictionary, swapText, restoreOriginal, listSwaps };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.Biscuits = api;
})();
