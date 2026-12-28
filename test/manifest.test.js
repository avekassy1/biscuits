const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../manifest.json');

test('store title and toolbar name', () => {
  assert.deepEqual([manifest.name, manifest.short_name], ['Biscuits: British/American words', 'Biscuits']);
});
