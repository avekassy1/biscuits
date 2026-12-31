import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, mock, test } from 'node:test';
import worker from './worker.mjs';

const env = {
  ENABLED: 'true',
  DAILY_CAP: '3',
  TURNSTILE_SITEKEY: 'site-key',
  TURNSTILE_SECRET: 'secret-key',
};
const valid = { word: 'footpath', swap: 'sidewalk track', direction: 'both', example: '', 'cf-turnstile-response': 'tok' };
const SCHEMA = readFileSync(new URL('./migrations/0001_suggestions.sql', import.meta.url), 'utf8');

// D1 is SQLite, so run the real migration and SQL in memory. Only Turnstile's network call is faked.
let db;
let calls;
let net;
const DB = {
  prepare: (sql) => ({
    bind: (...args) => ({ first: async () => db.prepare(sql).get(...args) ?? null }),
  }),
};
beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  calls = [];
  net = { human: true, hostname: 's.example' };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    calls.push({ url: String(url), ...init });
    return Response.json({ success: net.human, hostname: net.hostname });
  });
});

const get = (over = {}, path = '/') => worker.fetch(new Request('https://s.example' + path), { ...env, DB, ...over });
const post = (fields = {}, over = {}) =>
  worker.fetch(new Request('https://s.example/', { method: 'POST', body: new URLSearchParams({ ...valid, ...fields }) }), {
    ...env,
    DB,
    ...over,
  });
const rows = () => db.prepare('SELECT * FROM suggestions ORDER BY created_at, word').all();

test('GET serves the form with the Turnstile widget and a locked-down CSP', async () => {
  const res = await get();
  const html = await res.text();
  assert.equal(res.status, 200);
  for (const name of ['word', 'swap', 'direction', 'example']) assert.match(html, new RegExp(`name="${name}"`));
  assert.doesNotMatch(html, /name="(name|email)"/);
  assert.doesNotMatch(html, /GitHub/);
  assert.match(html, /data-sitekey="site-key"/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
});

test('unknown paths are 404', async () => {
  assert.equal((await get({}, '/nope')).status, 404);
  assert.equal((await get({}, '/s/')).status, 404);
  assert.equal((await get({}, '/s/00000000-0000-4000-8000-000000000000')).status, 404);
});

for (const [why, over] of [
  ['switched off', { ENABLED: 'false' }],
  ['the switch is unset', { ENABLED: undefined }],
  ['no sitekey is configured', { TURNSTILE_SITEKEY: '' }],
]) {
  test(`closed when ${why}: no form, no network`, async () => {
    for (const res of [await get(over), await post({}, over)]) {
      assert.equal(res.status, 503);
      assert.doesNotMatch(await res.text(), /<form/);
    }
    assert.equal(calls.length, 0);
  });
}

test('a valid suggestion is stored and redirects to its unguessable status page', async () => {
  const res = await post({ example: 'Stay on the footpath.' });
  assert.equal(res.status, 303);
  const [row] = rows();
  assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(res.headers.get('location'), `/s/${row.id}`);
  assert.deepEqual(
    [row.word, row.swap, row.direction, row.example, row.status, row.votes],
    ['footpath', 'sidewalk track', 'both', 'Stay on the footpath.', 'suggestion', 1],
  );
  const verify = calls.find((c) => c.url.includes('siteverify'));
  assert.deepEqual(JSON.parse(verify.body), { secret: 'secret-key', response: 'tok' });
});

test('the status page shows the current status, is not indexed and leaves out the example', async () => {
  const path = (await post({ word: "o'footpath", example: 'Private words.' })).headers.get('location');
  for (const status of ['suggestion', 'in progress', 'done', 'declined']) {
    db.prepare('UPDATE suggestions SET status = ?').run(status);
    const res = await get({}, path);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.match(html, new RegExp(`Status: <strong>${status}</strong>`));
    assert.match(html, /o&#39;footpath/);
    assert.doesNotMatch(html, /o'footpath|Private words/);
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  }
});

test('status pages stay readable when the form is switched off', async () => {
  const path = (await post()).headers.get('location');
  assert.equal((await get({ ENABLED: 'false' }, path)).status, 200);
});

test('the schema refuses an unknown status', async () => {
  await post();
  assert.throws(() => db.exec("UPDATE suggestions SET status = 'spam'"), /CHECK/);
});

test('a repeat, whatever its case or spacing, adds a vote instead of a row', async () => {
  const first = await post({ word: "farmer's path" });
  const again = await post({ word: '  Farmer’s   PATH ', swap: 'Sidewalk  Track', example: 'other' });
  assert.equal(again.headers.get('location'), first.headers.get('location'));
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].votes, 2);
  await post({ word: "farmer's path", direction: 'gb' });
  assert.equal(rows().length, 2);
});

for (const [word, swap, direction] of [
  ['Faucet', 'tap', 'gb'],
  ['faucet', 'tap', 'both'], // one-way in the dictionary, see below
  ['color', 'colour', 'both'],
  ['colour', 'color', 'both'],
  ['colour', 'color', 'us'],
  ['cookies', 'biscuits', 'gb'],
]) {
  const known = !(word === 'faucet' && direction === 'both');
  test(`${word} → ${swap} (${direction}) is ${known ? 'already in the dictionary' : 'new'}`, async () => {
    const res = await post({ word, swap, direction });
    assert.equal(res.status, known ? 409 : 303);
    assert.equal(rows().length, known ? 0 : 1);
    if (known) assert.match(await res.text(), /already in Biscuits/);
  });
}

for (const [why, fields] of [
  ['a missing word', { word: '  ' }],
  ['a long word', { word: 'a'.repeat(41) }],
  ['a long example', { example: 'a'.repeat(201) }],
  ['a mention', { example: 'hi @octocat' }],
  ['a markdown link', { example: '[x](http://a.example)' }],
  ['HTML', { swap: '<img src=x>' }],
  ['a code fence', { example: '```' }],
  ['a bidi control', { word: 'tap\u202e' }],
  ['an issue reference', { example: 'fixes #1' }],
  ['an unknown direction', { direction: 'up' }],
]) {
  test(`rejects ${why} before any network call`, async () => {
    const res = await post(fields);
    assert.equal(res.status, 400);
    assert.match(await res.text(), /role="alert"/);
    assert.equal(calls.length, 0);
  });
}

test('a rejected form keeps the input, escaped', async () => {
  const html = await (await post({ word: '"><script>' })).text();
  assert.match(html, /value="&quot;&gt;&lt;script&gt;"/);
  assert.doesNotMatch(html, /"><script>/);
});

test('an oversized request is refused', async () => {
  assert.equal((await post({ junk: 'a'.repeat(20000) })).status, 413);
  assert.equal(calls.length, 0);
});

test('without Content-Length, reading stops at the cap', { timeout: 2000 }, async () => {
  let sent = 0;
  let cancelled = false;
  const body = new ReadableStream({
    // Stops at 1 MB so a Worker that reads everything fails instead of hanging.
    pull(c) {
      if (sent >= 1e6) return c.close();
      sent += 1000;
      c.enqueue(new Uint8Array(1000).fill(97));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request('https://s.example/', { method: 'POST', body, duplex: 'half' });
  assert.equal((await worker.fetch(request, env)).status, 413);
  assert.ok(sent < 20_000, `read ${sent} bytes`);
  assert.ok(cancelled);
  assert.equal(calls.length, 0);
});

test('no Turnstile token, or a failed check, stores nothing', async () => {
  assert.equal((await post({ 'cf-turnstile-response': '' })).status, 400);
  assert.equal(calls.length, 0);
  net.human = false;
  assert.equal((await post()).status, 400);
  assert.equal(rows().length, 0);
});

test('a token solved on another hostname stores nothing', async () => {
  net.hostname = 'other.example';
  assert.equal((await post()).status, 400);
  assert.equal(rows().length, 0);
});

test('the test secret may answer example.com, a real secret may not', async () => {
  net.hostname = 'example.com';
  assert.equal((await post()).status, 400);
  assert.equal((await post({}, { TURNSTILE_SECRET: '1x0000000000000000000000000000000AA' })).status, 303);
});

test('the daily cap limits new rows today (UTC), not votes', async () => {
  for (const word of ['aa', 'bb', 'cc']) assert.equal((await post({ word })).status, 303);
  assert.equal((await post({ word: 'dd' })).status, 429);
  assert.equal((await post({ word: 'aa' })).status, 303);
  assert.equal(rows().length, 3);
  db.exec("UPDATE suggestions SET created_at = datetime('now', '-1 day') WHERE word = 'aa'");
  assert.equal((await post({ word: 'dd' })).status, 303);
});

test('a daily cap of 0 accepts nothing', async () => {
  assert.equal((await post({}, { DAILY_CAP: '0' })).status, 429);
  assert.equal(rows().length, 0);
});

test('a database failure shows an error', async () => {
  db.exec('DROP TABLE suggestions');
  assert.equal((await post()).status, 502);
  assert.equal((await get({}, '/s/00000000-0000-4000-8000-000000000000')).status, 502);
});

test('a rejected field is marked invalid and tied to the error message', async () => {
  const html = await (await post({ swap: '@x' })).text();
  assert.match(html, /id="swap"[^>]*aria-invalid="true" aria-describedby="swap-hint error"/);
  assert.match(html, /id="error"/);
  assert.doesNotMatch(html, /id="word"[^>]*aria-invalid/);
});
