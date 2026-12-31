const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../../extension/manifest.json');

test('store title and toolbar name', () => {
  assert.deepEqual(
    [manifest.name, manifest.short_name, manifest.action.default_title],
    ["Biscuits: the spelling you're used to", 'Biscuits', 'Biscuits'],
  );
});
