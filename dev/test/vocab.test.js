const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDictionary, swapText } = require('../../extension/src/swap.js');
require('../../extension/src/spelling-data.js');
require('../../extension/src/vocab.js');

const { gb, us } = buildDictionary(globalThis.BiscuitsSpelling, globalThis.BiscuitsVocab);

test('shipped data swaps what it should', () => {
  assert.equal(swapText('The color of eggplants at the gray parking lot.', gb).text, 'The colour of aubergines at the grey car park.');
  assert.equal(swapText('Organise the aubergines by the lorry tyres.', us).text, 'Organize the eggplants by the truck tires.');
});

test('shipped data leaves ambiguous words alone in the relevant direction', () => {
  const british = 'pants chips football vest check tire meter curb story program practice license draft';
  assert.equal(swapText(british, gb).text, british);
  const american = 'pants chips football jumper meter check tire curb story program practice disc';
  assert.equal(swapText(american, us).text, american);
});

test('every vocabulary line parses', () => {
  for (const line of globalThis.BiscuitsVocab.trim().split('\n')) assert.match(line, /^[a-z -]+[=<>][a-z -]+!?$/);
});

const unchanged = (s, dict) => assert.equal(swapText(s, dict).text, s);

test('shipped spelling never swaps unrelated words', () => {
  unchanged('Next, Ren and Cree read Tref, Resh, ret, descendent, draughts.', us);
  unchanged('perv TERF performative gerenuk perambulatory peracid unbeknownst', gb);
});

test('shipped spelling still swaps the common pairs', () => {
  const american = 'color center organize analyze traveling defense catalog pediatric gray mold judgment plow';
  const british = 'colour centre organise analyse travelling defence catalogue paediatric grey mould judgement plough';
  assert.equal(swapText(american, gb).text, british);
  assert.equal(swapText(british, us).text, american);
});

test('shipped vocabulary leaves other meanings alone', () => {
  for (const s of [
    'broiler chicken',
    'a great comforter',
    'I truck no nonsense',
    'She drapes the cloth',
    "Don't trash the room",
    'a closet racist',
    'came out of the closet',
    'an elevator pitch',
    'crib notes',
    'a tuxedo cat',
    'garbage collection',
    'They detour to railroad him',
    'kids jump rope',
  ])
    unchanged(s, gb);
  for (const s of [
    'biscuits and gravy',
    'a game of draughts',
    'French cinema',
    'nappy hair',
    'current account deficit',
    'drainpipe trousers',
    'a hob in the woods',
  ])
    unchanged(s, us);
});

test('shipped vocabulary keeps the core swaps after narrowing', () => {
  assert.equal(swapText('a rubber eraser', gb).text, 'a rubber');
  assert.equal(
    swapText('The truck took the trash past the railroad. A truck driver.', gb).text,
    'The lorry took the rubbish past the railway. A lorry driver.',
  );
});

test('shipped spelling leaves names and unrelated words ending like -our spellings alone', () => {
  const words = 'Dora Pandora Borg bor borage forb jor lory porer stor amorist arbores';
  unchanged(words, gb);
  unchanged('doura pandoura bourg bourage loury pourer', us);
});
