// The chrome.* half of sites.js, against an in-memory stand-in for storage and permissions.
const test = require('node:test');
const assert = require('node:assert/strict');
const sites = require('../src/sites.js');

function fakeChrome(store = {}, granted = []) {
  const fake = { store, granted, calls: [] };
  globalThis.chrome = {
    storage: {
      local: {
        get: async (defaults) =>
          structuredClone({ ...defaults, ...Object.fromEntries(Object.entries(store).filter(([k]) => k in defaults)) }),
        set: async (values) => void Object.assign(store, values),
        remove: async (key) => void delete store[key],
      },
    },
    permissions: {
      contains: async ({ origins }) => origins.every((o) => granted.includes(o)),
      request: async ({ origins }) => (fake.calls.push(['request', ...origins]), granted.push(...origins), true),
      remove: async ({ origins }) => {
        fake.calls.push(['remove', ...origins]);
        for (const o of origins) if (granted.includes(o)) granted.splice(granted.indexOf(o), 1);
      },
    },
  };
  return fake;
}
const A = '*://*.a.com/*';
const pendingA = (age) => ({ origins: [A], set: {}, site: 'a.com', at: Date.now() - age });
const HOUR = 3_600_000;

test('a grant arriving long after the prompt does not apply a stale change', async () => {
  const { store } = fakeChrome({ picked: [], pending: pendingA(HOUR) }, [A]);
  await sites.commit();
  assert.deepEqual(store.picked, []);
});

test('a grant arriving soon after the prompt is applied', async () => {
  const { store } = fakeChrome({ picked: [], pending: pendingA(1000) }, [A]);
  await sites.commit();
  assert.deepEqual([store.picked, store.pending], [['a.com'], undefined]);
});

test('the answer to our own request is applied however long the prompt stayed up', async () => {
  const fake = fakeChrome({ picked: [] });
  const now = Date.now;
  const request = chrome.permissions.request;
  chrome.permissions.request = async (what) => ((Date.now = () => now() + HOUR), request(what));
  try {
    await sites.grant([A], {}, 'a.com');
  } finally {
    Date.now = now;
  }
  assert.deepEqual(fake.store.picked, ['a.com']);
});

test('reopening the popup explains but keeps a change whose prompt may still be up', async () => {
  const { store } = fakeChrome({ picked: [], pending: pendingA(1000) });
  assert.equal(await sites.refusal('www2.a.com'), 'Access to a.com wasn’t allowed, so it wasn’t added.');
  assert.ok(store.pending);
});

test('a stale refusal is explained once and cleared', async () => {
  const { store } = fakeChrome({ picked: ['a.com'], pending: pendingA(HOUR) });
  assert.equal(await sites.refusal('a.com'), 'Access to a.com wasn’t allowed, so Biscuits still can’t run there.');
  assert.equal(store.pending, undefined);
  assert.equal(await sites.refusal('a.com'), null);
});

test('removing a site forgets any change still waiting for access', async () => {
  const fake = fakeChrome({ picked: ['b.com'], pending: pendingA(1000) });
  await sites.removeSites({ siteMode: 'pick', picked: ['b.com'] }, 'picked', ['b.com']);
  assert.equal(fake.store.pending, undefined);
});

test('removing a parent site asks again for a listed child, within the same click', async () => {
  const fake = fakeChrome({ picked: ['a.com', 'news.a.com'] }, [A]);
  const done = sites.removeSites({ siteMode: 'pick', picked: ['a.com', 'news.a.com'] }, 'picked', ['a.com']);
  // Both calls go out before any await, or Chrome no longer counts the request as the user's click.
  assert.deepEqual(fake.calls, [
    ['remove', A],
    ['request', '*://*.news.a.com/*'],
  ]);
  await done;
  assert.deepEqual(fake.store.picked, ['news.a.com']);
});

test('removing a child drops its own grant and leaves the parent’s', async () => {
  const fake = fakeChrome({}, [A, '*://*.news.a.com/*']);
  await sites.removeSites({ siteMode: 'pick', picked: ['a.com', 'news.a.com'] }, 'picked', ['news.a.com']);
  assert.deepEqual(fake.granted, [A]);
});

test('choosing pick-only drops all-sites access and any waiting change', async () => {
  const fake = fakeChrome({ pending: pendingA(1000) }, ['*://*/*']);
  await sites.pickOnly({ siteMode: 'pick' }, []);
  assert.deepEqual([fake.granted, fake.store.siteMode, fake.store.pending], [[], 'pick', undefined]);
});

test('choosing pick-only asks again for the sites already picked', async () => {
  const fake = fakeChrome({}, ['*://*/*']);
  const done = sites.pickOnly({ siteMode: 'pick' }, ['a.com']);
  assert.deepEqual(fake.calls, [
    ['remove', '*://*/*'],
    ['request', A],
  ]);
  assert.equal(await done, true);
});

test('hovers in two tabs at once are both counted and offer only once', async () => {
  const { store } = fakeChrome({ hovers: 29 });
  const offers = await Promise.all([sites.countHover(true), sites.countHover(true)]);
  assert.deepEqual([offers, store.hovers, store.offered], [[true, false], 30, true]);
});

test('hover counting does not count as a settings change', () => {
  assert.equal(sites.shows({ hovers: {}, offered: {}, pending: {} }), false);
  assert.equal(sites.shows({ hovers: {}, underline: {} }), true);
});
