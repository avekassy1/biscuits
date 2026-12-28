const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDictionary, swapText, restoreOriginal, listSwaps } = require('../../extension/src/swap.js');

const spelling = { gb: { color: 'colour', organize: 'organise' }, us: { colour: 'color', metre: 'meter' } };
const vocab = `
cookie=biscuit
eggplant=aubergine
french fries>chips
elevator>lift
apartment>flat
trash>rubbish
trash can=dustbin
acetaminophen=paracetamol
all-purpose flour=plain flour
sneakers>trainers!
`;
const dicts = buildDictionary(spelling, vocab);
const gb = (s) => swapText(s, dicts.gb).text;
const us = (s) => swapText(s, dicts.us).text;

test('swaps spelling and vocabulary in both directions', () => {
  assert.equal(gb('the color of an eggplant'), 'the colour of an aubergine');
  assert.equal(us('a colour biscuit'), 'a color cookie');
});

test('one-way pairs leave the ambiguous direction alone', () => {
  assert.equal(us('chips in a lift'), 'chips in a lift');
  assert.equal(gb('french fries'), 'chips');
});

test('preserves case, plurals and possessives', () => {
  assert.equal(gb("Color COLOR Cookies cookie’s cookies' COOKIE'S"), "Colour COLOUR Biscuits biscuit’s biscuits' BISCUIT'S");
  assert.equal(gb('Trash Can'), 'Dustbin');
  assert.equal(us('Plain Flour'), 'All-purpose Flour');
  assert.equal(gb('I like French fries. French Fries!'), 'I like chips. Chips!');
});

test('whole words only, longest phrase first', () => {
  assert.equal(gb('colorado discolor'), 'colorado discolor');
  assert.equal(gb('trash can and trash'), 'dustbin and rubbish');
  assert.equal(gb('trash. Can you'), 'rubbish. Can you');
  assert.equal(gb('color-blind all-purpose flour'), 'colour-blind plain flour');
});

test('leaves URLs, email addresses and code-like tokens', () => {
  const s = 'see https://x.org/color www.color.com color.io/a a.color@x.com @color #color /usr/color my_color';
  assert.equal(gb(s), s);
  assert.equal(gb('color/cookie. Color.'), 'colour/biscuit. Colour.');
});

test('fixes a/an when the swap changes the initial sound', () => {
  assert.equal(gb('an elevator, An apartment'), 'a lift, A flat');
});

test('reports spans in the output text with the originals', () => {
  const { text, swaps } = swapText('a color, an elevator', dicts.gb);
  assert.deepEqual(
    swaps.map((s) => [text.slice(s.start, s.end), s.original]),
    [
      ['colour', 'color'],
      ['a lift', 'an elevator'],
    ],
  );
});

test('never changes ports, paths or bracketed fragments', () => {
  const s = 'open localhost:3000/color or localhost/color, see (#color) and [./color]';
  assert.equal(gb(s), s);
});

test('keeps a sentence-initial capital on proper-adjective phrases', () => {
  assert.equal(gb('French fries are good.'), 'Chips are good.');
  assert.equal(gb('Yes. French fries are good.'), 'Yes. Chips are good.');
  assert.equal(gb('some French fries'), 'some chips');
});

test('all-caps article stays all caps', () => {
  assert.equal(us('A PARACETAMOL'), 'AN ACETAMINOPHEN');
  assert.equal(us('A paracetamol'), 'An acetaminophen');
});

test('recovers the original after the page adds text around ours', () => {
  const state = { original: 'color', text: 'colour' };
  assert.equal(restoreOriginal('colour, more', state), 'color, more');
  assert.equal(restoreOriginal('More colour', state), 'More color');
  assert.equal(restoreOriginal('colourful', state), 'colourful');
  assert.equal(restoreOriginal('multicolour', state), 'multicolour');
});

test('lists every swap with its direction, leaving out "keep" lines', () => {
  const rows = listSwaps(
    { gb: { color: 'colour' }, us: { colour: 'color', metre: 'meter' } },
    'elevator>lift!\ntuxedo cat>tuxedo cat\nbeet<beetroot!',
  );
  assert.deepEqual(rows, [
    { american: 'beet', british: 'beetroot', direction: 'us' },
    { american: 'color', british: 'colour', direction: 'both' },
    { american: 'elevator', british: 'lift', direction: 'gb' },
    { american: 'meter', british: 'metre', direction: 'us' },
  ]);
});
