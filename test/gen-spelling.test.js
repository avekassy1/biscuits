const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVarcon } = require('../tools/gen-spelling.js');

const sample = `
# color <verified> (level 35)
A Cv DV: color / B C D: colour
A Cv DV: color's / B C D: colour's

# check <verified> (level 10)
A CV: check / B C: cheque | <N> bank
A B: check | <N> verify

# meter (level 35)
A B: meter | measuring device
A Cv: meter / AV B C: metre | <N> metric meter

# organize (level 35)
A Z: organize / B: organise

# junk (level 35)
A: ren / B: ern
A: peracid / B: preacid

# zzz (level 95)
A Z: zzzize / B: zzzise
`;

test('keeps only unambiguous preferred spellings, per direction', () => {
  assert.deepEqual(parseVarcon(sample), {
    gb: { color: 'colour', organize: 'organise' },
    us: { colour: 'color', cheque: 'check', metre: 'meter', organise: 'organize' },
  });
});
