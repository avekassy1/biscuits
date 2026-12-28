// The chrome.* half of sites.js, against an in-memory stand-in for storage and permissions.
const test = require('node:test');
const assert = require('node:assert/strict');
const sites = require('../../extension/src/sites.js');

const host = (pattern) => pattern.slice('*://'.length, -'/*'.length);
const contains = (outer, inner) =>
  outer === inner ||
  outer === '*://*/*' ||
  (host(outer).startsWith('*.') && `.${host(inner).replace('*.', '')}`.endsWith(host(outer).slice(1)));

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
      contains: async ({ origins }) => origins.every((o) => granted.some((g) => contains(g, o))),
      request: async ({ origins }) => (
        fake.calls.push(['request', ...origins]), granted.push(...origins.filter((o) => !granted.includes(o))), true
      ),
      remove: async ({ origins }) => {
        fake.calls.push(['remove', ...origins]);
        granted.splice(0, granted.length, ...granted.filter((g) => !origins.some((o) => contains(o, g))));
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

const B = '*://*.b.com/*';
const NEWS = '*://*.news.a.com/*';
const picking = (...picked) => ({ siteMode: 'pick', picked });

test('editing a picked site asks for the new host and drops the old grant', async () => {
  const fake = fakeChrome({ picked: ['a.com'] }, [A]);
  assert.equal(await sites.editSite(picking('a.com'), 'picked', 'a.com', 'b.com'), true);
  assert.deepEqual([fake.store.picked, fake.granted, fake.store.pending], [['b.com'], [B], undefined]);
});

test('a refused edit keeps the old site and its grant', async () => {
  const fake = fakeChrome({ picked: ['a.com'] }, [A]);
  chrome.permissions.request = async () => false;
  assert.equal(await sites.editSite(picking('a.com'), 'picked', 'a.com', 'b.com'), false);
  assert.deepEqual([fake.store.picked, fake.granted, fake.store.pending], [['a.com'], [A], undefined]);
});

test('an edit allowed after the page went away is finished by the service worker', async () => {
  const pending = { origins: [B], set: {}, site: 'b.com', replaces: 'a.com', at: Date.now() };
  const fake = fakeChrome({ picked: ['a.com'], pending }, [A, B]);
  await sites.commit();
  assert.deepEqual([fake.store.picked, fake.granted, fake.store.pending], [['b.com'], [B], undefined]);
});

test('narrowing a site to a subdomain drops the parent grant and asks for the child in the same click', async () => {
  const fake = fakeChrome({ picked: ['a.com'] }, [A]);
  const done = sites.editSite(picking('a.com'), 'picked', 'a.com', 'news.a.com');
  assert.deepEqual(fake.calls, [
    ['remove', A],
    ['request', NEWS],
  ]);
  assert.equal(await done, true);
  assert.deepEqual([fake.store.picked, fake.granted], [['news.a.com'], [NEWS]]);
});

test('widening a subdomain to its parent leaves no child grant behind', async () => {
  const fake = fakeChrome({ picked: ['news.a.com'] }, [NEWS]);
  await sites.editSite(picking('news.a.com'), 'picked', 'news.a.com', 'a.com');
  assert.deepEqual([fake.store.picked, fake.granted], [['a.com'], [A]]);
});

test('editing a site into one already listed leaves one entry', async () => {
  const fake = fakeChrome({ picked: ['a.com', 'b.com'] }, [A, B]);
  await sites.editSite(picking('a.com', 'b.com'), 'picked', 'a.com', 'b.com');
  assert.deepEqual([fake.store.picked, fake.granted], [['b.com'], [B]]);
});

test('editing an excluded site asks for no access', async () => {
  const fake = fakeChrome({ excluded: ['a.com'] }, ['*://*/*']);
  await sites.editSite({ siteMode: 'except', excluded: ['a.com'] }, 'excluded', 'a.com', 'b.com');
  assert.deepEqual([fake.store.excluded, fake.calls], [['b.com'], []]);
});

test('editing My sites in all-sites mode asks for nothing and drops the old grant', async () => {
  const fake = fakeChrome({ picked: ['a.com'] }, [A]);
  await sites.editSite({ siteMode: 'except', picked: ['a.com'] }, 'picked', 'a.com', 'b.com');
  assert.deepEqual([fake.store.picked, fake.calls], [['b.com'], [['remove', A]]]);
});

test('saving a site unchanged touches nothing', async () => {
  const fake = fakeChrome({ picked: ['a.com'] }, [A]);
  assert.equal(await sites.editSite(picking('a.com'), 'picked', 'a.com', 'a.com'), true);
  assert.deepEqual(fake.calls, []);
});

test('narrowing a site that has no access yet keeps the grant just given', async () => {
  const fake = fakeChrome({ picked: ['a.com'] });
  await sites.editSite(picking('a.com'), 'picked', 'a.com', 'news.a.com');
  assert.deepEqual([fake.store.picked, fake.granted], [['news.a.com'], [NEWS]]);
});

test('narrowing keeps access to another listed subdomain, asked for in the same click', async () => {
  const fake = fakeChrome({ picked: ['a.com', 'mail.a.com'] }, [A]);
  const done = sites.editSite(picking('a.com', 'mail.a.com'), 'picked', 'a.com', 'news.a.com');
  assert.deepEqual(fake.calls, [
    ['remove', A],
    ['request', NEWS, '*://*.mail.a.com/*'],
  ]);
  await done;
  assert.deepEqual(fake.store.picked, ['mail.a.com', 'news.a.com']);
  assert.deepEqual(fake.granted, [NEWS, '*://*.mail.a.com/*']);
});

test('localhost does not cover its subdomains, so a refused edit keeps it', async () => {
  const fake = fakeChrome({ picked: ['localhost'] }, ['*://localhost/*']);
  chrome.permissions.request = async () => false;
  await sites.editSite(picking('localhost'), 'picked', 'localhost', 'app.localhost');
  assert.deepEqual([fake.store.picked, fake.granted], [['localhost'], ['*://localhost/*']]);
});

test('an unanswered edit is explained as leaving the old site alone', async () => {
  const pending = { origins: [B], set: {}, site: 'b.com', replaces: 'a.com', at: Date.now() };
  fakeChrome({ picked: ['a.com'], pending });
  assert.equal(await sites.refusal('b.com'), 'Access to b.com wasn’t allowed, so a.com is unchanged.');
});
