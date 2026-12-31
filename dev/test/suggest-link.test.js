const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../../extension/pages/dictionary.html'), 'utf8');

// The URL is fixed: nothing from a page (text or address) may ride along to the form.
test('dictionary links to the bare suggestion form and explains one-way swaps', () => {
  assert.match(html, /<a href="https:\/\/biscuits-suggest\.oldal\.workers\.dev\/" target="_blank" rel="noreferrer">Suggest a swap<\/a>/);
  assert.match(html, /Some swaps go one way only/);
});
