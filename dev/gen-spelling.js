// Dev-only: regenerates extension/src/spelling-data.js from VarCon's varcon.txt. The input is parsed as
// data only. Usage: node dev/gen-spelling.js path/to/varcon.txt
const fs = require('node:fs');

// Hand-checked exclusions: the two words differ in meaning or unit, not only in spelling.
const BLOCK = new Set(
  `ton tonne tons tonnes gage gauge gages gauges gaged gauged gaging gauging
vice vise vices vises mom mum moms mums ass arse asses arses bum butt groin groins groined groining
hippie hippies fagot fagots fagoted fagoting dike dikes diked diking sweepstakes matts formulae lupine lupines
gibe gibes gibed gibing jibe jibes jibed jibing seizer seizers mater maters venter venters
dora doura pandora pandoura bor bour borage bourage borg bourg forb fourb jor jour lory loury porer porers pourer pourers
stor stour amorist amorists amourist amourists arbores arboures`.split(/\s+/),
);
const MAX_LEVEL = 70; // SCOWL level: 70 and below "can be found in the dictionary"

// The only letter changes accepted as US -> UK spelling. VarCon also lists variants that are
// different words or misspellings (Ren/Ern, peracid/preacid), so anything else is dropped.
// [US, UK, what must precede (in the US word), what must follow]
const SUFFIX = /^(e[drn]|ers|ings?|est|or|ors|ous|ery|ist|ists|able|ably|y|ity|ities|iz|is)/;
const PATTERNS = [
  ['or', 'our'],
  ['er', 're', /.[bcgtv]$/, /^(s|'s)?$/],
  ['er', 'r', /[bcgtv]$/, /^(ed|ing|ings)$/],
  ['iz', 'is', /./, /^(e|a|i)/],
  ['yz', 'ys', /./, /^(e|i)/],
  ['l', 'll', /[aeiou]$/, SUFFIX],
  ['ll', 'l', /[aiou]$/, /^(s|ment|ments|ful|fully|fulness|ness|dom|doms)?$/],
  ['ens', 'enc', /./, /^(e|es|ed|ing|eless)$/],
  ['og', 'ogue', /l$/, /^s?$/],
  ['og', 'ogu', /l$/, /^(ed|ing)$/],
  ['e', 'ae', /^/, /./], // never word-final: forme/formae is a Latin plural
  ['e', 'oe', /^/, /./],
  ['o', 'ou', /./, /^l[dt]/], // mould, moult, smoulder
  ['', 'e', /(dg|ag)$/, /^(m|ing)/], // judgement, ageing
  ['', 'e', /(siz|lik|liv|sal|shak|blam)$/, /^ab/], // sizeable, likeable
];
// ae/oe are only taken in these roots; elsewhere VarCon is full of Latin plurals and oddities.
const GREEK =
  /aem|aest|aeth|aeon|aedia|haem|paed|palae|gynae|rhoea|oestr|oedem|oesoph|foet|faec|coel|amoeb|archae|mediaev|pnoea|caes|oenolo|aetio|taenia/;
// Hand-checked one-offs, as [US, UK] replacements on the whole word.
const ALLOW = [
  [/^gray/, 'grey'],
  [/^tire(s?)$/, 'tyre$1'],
  [/^plow/, 'plough'],
  [/^aluminum/, 'aluminium'],
  [/^pajama/, 'pyjama'],
  [/^coz(?=[iy])/, 'cos'],
  [/^skeptic/, 'sceptic'],
  [/^mustache/, 'moustache'],
  [/^sulf/, 'sulph'],
  [/^jewelry$/, 'jewellery'],
  [/^maneuver(?=s?$)/, 'manoeuvre'],
  [/^maneuver(?=ed|ing)/, 'manoeuvr'],
  [/^maneuver(?=ab)/, 'manoeuvr'],
  [/^artifact/, 'artefact'],
  [/^airplane/, 'aeroplane'],
  [/^airfoil/, 'aerofoil'],
  [/^(cent|fib|theat|lust)er(?=\w)/, '$1re'],
  [/^(meag|somb)er(?=ly|ness)/, '$1re'],
  [/^sepulcher/, 'sepulchre'],
  [/^ambiance/, 'ambience'],
  [/^check(?=s?$)/, 'cheque'],
  [/^curb(?=s?$)/, 'kerb'],
  [/^stor(y|ies)$/, 'store'],
  [/^ax$/, 'axe'],
  [/^asshole/, 'arsehole'],
  [/^behoov/, 'behov'],
  [/^brier/, 'briar'],
  [/^carburetor/, 'carburettor'],
  [/^chili/, 'chilli'],
  [/^checkbook/, 'chequebook'],
  [/^checkered/, 'chequered'],
  [/^checkerboard/, 'chequerboard'],
  [/^clarinetist/, 'clarinettist'],
  [/^flutist/, 'flautist'],
  [/^draft(?=sm|sw|y|i)/, 'draught'],
  [/^(up|down|in)draft/, '$1draught'],
  [/^dryly$/, 'drily'],
  [/^epaulet/, 'epaulette'],
  [/^furor/, 'furore'],
  [/^glycerin/, 'glycerine'],
  [/^licorice/, 'liquorice'],
  [/^heme$/, 'haem'],
  [/^mollusk/, 'mollusc'],
  [/^ocher(?=s?$)/, 'ochre'],
  [/^omelet/, 'omelette'],
  [/^phony/, 'phoney'],
  [/^phonies$/, 'phoneys'],
  [/^(un)?practic(?=ed|ing|er)/, '$1practis'],
  [/^ruble/, 'rouble'],
  [/^specialty$/, 'speciality'],
  [/^specialties$/, 'specialities'],
  [/^snowplow/, 'snowplough'],
  [/^tidbit/, 'titbit'],
  [/^whir(?=s?$)/, 'whirr'],
  [/^worship(?=ed|ing|er)/, 'worshipp'],
];

function isSpellingPair(us, uk) {
  if (ALLOW.some(([from, to]) => from.test(us) && us.replace(from, to) === uk)) return true;
  const patterns = GREEK.test(uk) ? PATTERNS : PATTERNS.filter(([, to]) => to !== 'ae' && to !== 'oe');
  const match = (i, j) => {
    if (i === us.length && j === uk.length) return true;
    if (us[i] === uk[j] && match(i + 1, j + 1)) return true;
    return patterns.some(
      ([from, to, before, after]) =>
        us.startsWith(from, i) &&
        uk.startsWith(to, j) &&
        (!before || before.test(us.slice(0, i))) &&
        (!after || after.test(us.slice(i + from.length))) &&
        match(i + from.length, j + to.length),
    );
  };
  return match(0, 0);
}

function parseVarcon(text) {
  const native = { A: new Set(), B: new Set() }; // words each side also accepts as its own
  const found = { gb: new Map(), us: new Map() };
  let level = Infinity;
  for (const line of text.split('\n')) {
    if (line.startsWith('# ')) {
      level = Number(line.match(/\(level (\d+)\)/)?.[1] ?? Infinity);
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (line.includes('(-)')) continue; // archaic or rare senses neither block nor map
    const entries = line
      .split(/ [|#]/)[0]
      .split(' / ')
      .map((part) => {
        const [tags, word] = part.split(': ');
        return { tags: tags.split(' '), word };
      });
    for (const { tags, word } of entries) {
      for (const side of ['A', 'B']) {
        if (tags.includes(side) || tags.includes(side + '.')) native[side].add(word);
      }
    }
    if (level > MAX_LEVEL) continue;
    const a = entries.find((e) => e.tags.includes('A'))?.word;
    const b = entries.find((e) => e.tags.includes('B'))?.word;
    const z = entries.find((e) => e.tags.includes('Z'))?.word;
    const add = (map, from, to) => {
      const [american, british] = map === found.gb ? [from, to] : [to, from];
      if (!from || !to || from === to || !/^[a-z]+$/.test(from) || !/^[a-z]+$/.test(to)) return;
      if (BLOCK.has(from) || BLOCK.has(to) || !isSpellingPair(american, british)) return;
      map.set(from, (map.get(from) ?? new Set()).add(to));
    };
    add(found.gb, a, b);
    add(found.gb, z, b);
    add(found.us, b, a);
  }
  const unambiguous = (map, own) =>
    Object.fromEntries([...map].filter(([w, to]) => to.size === 1 && !own.has(w)).map(([w, to]) => [w, [...to][0]]));
  return { gb: unambiguous(found.gb, native.B), us: unambiguous(found.us, native.A) };
}

module.exports = { parseVarcon };

if (require.main === module) {
  const data = parseVarcon(fs.readFileSync(process.argv[2], 'utf8'));
  fs.writeFileSync(
    `${__dirname}/../extension/src/spelling-data.js`,
    '// Generated by dev/gen-spelling.js from VarCon 2020.12.07. Do not edit.\n' +
      '// Copyright 2000-2019 Kevin Atkinson, 2016 Benjamin Titze. Licence: VARCON-LICENSE.txt\n' +
      `globalThis.BiscuitsSpelling = ${JSON.stringify(data)};\n`,
  );
  console.log('gb', Object.keys(data.gb).length, 'us', Object.keys(data.us).length);
}
