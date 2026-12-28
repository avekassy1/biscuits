// Browser test: loads the unpacked extension into headless Chrome and drives it over DevTools.
// Usage: node dev/e2e/run.mjs "<Chrome for Testing or Chromium binary>" [screenshot.png]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [binary, shot] = process.argv.slice(2);
const root = fs.realpathSync(path.join(import.meta.dirname, '../../extension'));
const idFor = (dir) =>
  [...createHash('sha256').update(dir).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');

const page = (port) => `<!doctype html><html lang="en"><meta charset="utf-8"><body>
<p id="main">The color of my favorite eggplant cookie.</p>
<p id="british">A colour biscuit and an aubergine.</p>
<p id="skip"><code>color</code> <span contenteditable>color</span> <a>www.color.com</a> me@color.com</p>
<input id="field" value="color"><textarea id="area">color</textarea>
<p id="fr" lang="fr">color</p>
<div id="host"></div><div id="late"></div>
<iframe id="same" srcdoc="<p>color in srcdoc</p>"></iframe><iframe id="blank"></iframe>
<iframe id="cross" src="http://localhost:${port}/frame"></iframe>
<dialog id="banner">We use cookies.</dialog>
<script>
  host.attachShadow({ mode: 'open' }).innerHTML = '<p>shadow color</p>';
  blank.contentDocument.body.innerHTML = '<p>color in blank</p>';
  setTimeout(() => { late.innerHTML = '<p>late color</p>'; }, 500);
</script>`;

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'unsafe-inline'; frame-src *");
  res.end(req.url === '/frame' ? '<p>color in cross-origin frame</p>' : page(server.address().port));
});
await new Promise((done) => server.listen(0, done));

// Chrome's permission prompt cannot be clicked from DevTools. So the second run loads a copy whose
// manifest also *requires* the host access; chrome://extensions can then withhold and grant it per site.
const copy = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-copy-')));
for (const part of ['manifest.json', 'src', 'pages', 'popup', 'ui', 'media']) {
  fs.cpSync(path.join(root, part), path.join(copy, part), { recursive: true });
}
const manifest = JSON.parse(fs.readFileSync(path.join(copy, 'manifest.json')));
manifest.host_permissions = ['*://*/*'];
fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify(manifest));

let chrome, profile;
const errors = [];
const connections = [];
// A Chrome that fails to start or stops answering must fail the run, not hang it.
setTimeout(() => {
  console.error('FAIL: timed out waiting for Chrome');
  chrome.kill('SIGKILL');
  process.exit(1);
}, 180_000).unref();

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((done) => ws.addEventListener('open', done));
  const pending = new Map();
  const events = [];
  let next = 0;
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (!msg.id) return events.push(msg);
    pending.get(msg.id)(msg);
  });
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      pending.set(++next, (m) => (m.error ? fail(new Error(m.error.message)) : done(m.result)));
      ws.send(JSON.stringify({ id: next, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const connection = { send, evaluate, events, close: () => ws.close() };
  connections.push(connection);
  return connection;
}

let debug;
const list = async () => (await fetch(`${debug}/json/list`)).json();
const open = async (url, before) => {
  const target = await (await fetch(`${debug}/json/new?about:blank`, { method: 'PUT' })).json();
  const tab = await connect(target.webSocketDebuggerUrl);
  await tab.send('Runtime.enable');
  await tab.send('Log.enable');
  await tab.send('Page.enable');
  if (before) await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  await tab.send('Page.navigate', { url });
  await sleep(1500);
  return tab;
};

async function launch(dir) {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-e2e-'));
  chrome = spawn(
    binary,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      `--load-extension=${dir}`,
      `--disable-extensions-except=${dir}`,
      '--no-first-run',
      '--use-mock-keychain',
      '--password-store=basic',
      '--window-size=900,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const portFile = path.join(profile, 'DevToolsActivePort');
  while (!fs.existsSync(portFile)) await sleep(100);
  await sleep(1500);
  debug = `http://127.0.0.1:${fs.readFileSync(portFile, 'utf8').split('\n')[0]}`;
  const id = idFor(dir);
  return { id, ext: (file) => `chrome-extension://${id}/${file}` };
}

async function quit() {
  for (const c of connections.splice(0)) {
    errors.push(
      ...c.events.filter(
        (e) =>
          (e.method === 'Runtime.exceptionThrown' || e.params?.entry?.level === 'error') && !e.params?.entry?.url?.endsWith('favicon.ico'),
      ),
    );
    c.close();
  }
  chrome.kill();
  await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}

const site = () => `http://127.0.0.1:${server.address().port}/`;
const ORIGINAL = 'The color of my favorite eggplant cookie.';
const SWAPPED = 'The colour of my favourite aubergine biscuit.';
const state = (ext) =>
  ext.evaluate(`Promise.all([
  chrome.storage.local.get(), chrome.scripting.getRegisteredContentScripts(), chrome.permissions.getAll(),
]).then(([stored, scripts, access]) => ({ picked: [], excluded: [], ...stored, matches: scripts[0]?.matches ?? [], origins: access.origins }))`);
const pick = (page, name, value) => page.evaluate(`document.querySelector('input[name=${name}][value="${value}"]').click()`);

// --- Run 1: the real manifest. Fresh install, onboarding, dictionary, theme. ---
async function realManifest() {
  const { ext } = await launch(root);
  assert.ok(
    (await list()).some((t) => t.url === ext('pages/onboarding.html')),
    'onboarding opens on install',
  );
  const tab = await open(site());
  assert.equal(await tab.evaluate('main.textContent'), ORIGINAL, 'nothing runs before a choice');

  const onboarding = await open(ext('pages/onboarding.html'));
  let now = await state(onboarding);
  assert.deepEqual([now.matches, now.origins, now.siteMode], [[], [], undefined]);
  assert.deepEqual(
    await onboarding.evaluate(
      `[...document.querySelectorAll('.choice')].map((c) => [c.querySelector('input').value, c.querySelector('input').checked, c.textContent.includes('Recommended')])`,
    ),
    [
      ['except', true, true],
      ['pick', false, false],
    ],
    'all sites is first, preselected and recommended',
  );
  assert.ok(
    await onboarding.evaluate(
      `(([a, b]) => a.getBoundingClientRect().x < b.getBoundingClientRect().x)(document.querySelectorAll('.choice'))`,
    ),
    'on the left',
  );
  assert.equal(await onboarding.evaluate('go.textContent'), 'Continue');
  assert.equal(await onboarding.evaluate('go.disabled'), true);
  const sample = () => onboarding.evaluate(`[...document.querySelectorAll('[data-swap]')].map((e) => e.textContent).join('|')`);
  const labels = (page) => page.evaluate(`[...document.querySelectorAll('input[name=mode]')].map((i) => i.parentNode.textContent.trim())`);
  assert.deepEqual(await labels(onboarding), ['American → British', 'British → American']);
  assert.match(await onboarding.evaluate('form.textContent'), /Which way should words swap\?/);
  const examples = () =>
    onboarding.evaluate(`[...document.querySelectorAll('#examples li')].filter((li) => li.checkVisibility()).map((li) => li.textContent)`);
  assert.deepEqual(await examples(), [], 'no examples before a direction');
  await pick(onboarding, 'mode', 'us');
  assert.deepEqual(await examples(), ['biscuits → cookies', 'aubergine → eggplant', 'lorry → truck']);
  await pick(onboarding, 'mode', 'gb');
  assert.deepEqual(await examples(), ['cookies → biscuits', 'eggplant → aubergine', 'elevator → lift']);
  assert.notEqual(
    await onboarding.evaluate(`getComputedStyle(document.querySelector('#examples li:last-child')).maskImage`),
    'none',
    'last one fades',
  );
  const mask = await onboarding.evaluate(`getComputedStyle(document.querySelector('#examples li:last-child')).maskImage`);
  const alphas = [...mask.matchAll(/rgba\(0, 0, 0, ([\d.]+)\)/g)].map((m) => +m[1]);
  assert.ok(alphas.length && alphas.every((a) => a >= 0.6), `faded but readable: ${mask}`);
  assert.equal(
    await onboarding.evaluate(`[...document.links].find((a) => a.textContent === 'See the full dictionary').getAttribute('href')`),
    'dictionary.html',
  );
  if (shot) {
    for (const value of ['light', 'dark']) {
      await onboarding.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
      fs.writeFileSync(
        shot.replace(/\.png$/, `-onboarding-${value}.png`),
        Buffer.from((await onboarding.send('Page.captureScreenshot', { captureBeyondViewport: true })).data, 'base64'),
      );
    }
  }
  assert.match(await sample(), /favourite.*aubergine.*Biscuits on this site.*Accept all biscuits/);
  await pick(onboarding, 'mode', 'us');
  assert.match(await sample(), /favorite.*eggplant.*Cookies on this site.*Accept all cookies/);
  assert.ok(await onboarding.evaluate(`document.querySelector('.sw').title.startsWith('Originally: ')`));

  // Declined prompt: request() is stubbed, the real dialog cannot be driven.
  await onboarding.evaluate('window.realRequest = chrome.permissions.request; chrome.permissions.request = async () => false');
  now = await state(onboarding);
  assert.deepEqual([now.matches, now.origins, now.siteMode, now.pending], [[], [], undefined, undefined], 'nothing runs before Continue');
  await onboarding.evaluate('go.click()');
  await sleep(500);
  assert.match(await onboarding.evaluate('error.textContent'), /nothing is running/);
  now = await state(onboarding);
  assert.deepEqual([now.siteMode, now.pending, now.matches], [undefined, undefined, []]);

  await pick(onboarding, 'siteMode', 'pick');
  await onboarding.evaluate('go.click()');
  await sleep(1000);
  assert.equal(await onboarding.evaluate('done.hidden'), false);
  now = await state(onboarding);
  assert.deepEqual([now.siteMode, now.mode, now.matches, now.origins], ['pick', 'us', [], []]);
  assert.equal(await tab.evaluate('main.textContent'), ORIGINAL, 'pick-only with no sites runs nowhere');

  const dictionary = await open(ext('pages/dictionary.html'));
  assert.ok((await dictionary.evaluate("document.querySelectorAll('#rows tr').length")) > 1000);
  await dictionary.evaluate(`query.value = 'aubergine'; query.dispatchEvent(new Event('input'))`);
  assert.deepEqual(
    await dictionary.evaluate(`[...document.querySelectorAll('#rows tr')].filter((r) => !r.hidden).map((r) => r.cells[0].textContent)`),
    ['eggplant', 'eggplants'],
  );

  const settings = await open(ext('pages/settings.html'));
  const background = (page) => page.evaluate('getComputedStyle(document.body).backgroundColor');
  const osDark = (page, value) => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  await osDark(dictionary, 'dark');
  assert.equal(await background(dictionary), 'rgb(27, 18, 12)', 'System follows the OS');
  await osDark(dictionary, 'light');
  assert.equal(await background(dictionary), 'rgb(255, 235, 217)');
  await pick(settings, 'theme', 'dark');
  await sleep(300);
  assert.equal(await background(dictionary), 'rgb(27, 18, 12)', 'open pages follow the setting');
  const popup = await open(ext('popup/popup.html'));
  assert.deepEqual(await labels(popup), ['American → British', 'British → American', 'Off']);
  assert.deepEqual(await labels(settings), ['American → British', 'British → American', 'Off']);
  for (const page of [settings, popup, onboarding]) assert.equal(await page.evaluate('document.documentElement.style.colorScheme'), 'dark');

  if (shot) {
    for (const [name, page] of [
      ['settings', settings],
      ['popup', popup],
      ['dictionary', dictionary],
    ]) {
      fs.writeFileSync(shot.replace(/\.png$/, `-${name}.png`), Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'));
    }
  }
  await quit();
}

// --- Run 2: the copy with grantable access. Swapping, lists, modes, revocation, update. ---
async function grantedCopy() {
  const { id, ext } = await launch(copy);
  const early = await open(site());
  assert.equal(await early.evaluate('main.textContent'), ORIGINAL);
  const onboarding = await open(ext('pages/onboarding.html'));
  await pick(onboarding, 'mode', 'gb');
  await onboarding.evaluate('go.click()');
  await sleep(1500);
  assert.equal(await early.evaluate('main.textContent'), SWAPPED, 'already open tabs are injected');
  await early.send('Page.close');

  const tab = await open(`http://127.0.0.1:${server.address().port}/`);
  const popup = await open(ext('popup/popup.html'), `chrome.tabs.query = async () => [{ url: '${site()}' }]`);
  const choose = async (mode) => {
    await popup.evaluate(`document.querySelector('input[value=${mode}]').click()`);
    await sleep(500);
  };
  const read = () =>
    tab.evaluate(`({
      main: main.textContent, british: british.textContent, skip: skip.textContent,
      field: field.value + area.value, fr: fr.textContent, late: late.textContent,
      shadow: host.shadowRoot.querySelector('p').textContent, banner: banner.textContent,
      same: same.contentDocument.body.textContent, blank: blank.contentDocument.body.textContent,
      underlines: CSS.highlights.get('biscuits-swap')?.size,
    })`);
  // The cross-origin iframe runs in its own process, so it is a separate DevTools target.
  const targets = await list();
  const frame = await connect(targets.find((t) => t.url.endsWith('/frame')).webSocketDebuggerUrl);
  const readCross = () => frame.evaluate('document.body.textContent');

  const british = await read();
  assert.equal(british.main, 'The colour of my favourite aubergine biscuit.');
  assert.equal(british.skip, 'color color www.color.com me@color.com');
  assert.equal(british.field, 'colorcolor');
  assert.equal(british.fr, 'color');
  assert.equal(british.late, 'late colour');
  assert.equal(british.shadow, 'shadow colour');
  assert.equal(british.same, 'colour in srcdoc');
  assert.equal(british.blank, 'colour in blank');
  assert.equal(await readCross(), 'colour in cross-origin frame');
  assert.ok(british.underlines >= 6, 'underline ranges registered');

  // Hover, including over a modal dialog (cookie-banner case).
  const hover = async (nodeExpression, word) => {
    const { x, y } = await tab.evaluate(`(() => {
      const node = ${nodeExpression}; const r = document.createRange();
      const i = node.data.indexOf('${word}'); r.setStart(node, i); r.setEnd(node, i + ${word.length});
      const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    })()`);
    await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await sleep(200);
    return tab.evaluate(`document.querySelector('[role=tooltip]:popover-open')?.textContent`);
  };
  assert.equal(await hover('main.firstChild', 'colour'), 'Originally: color');
  assert.equal(await hover("host.shadowRoot.querySelector('p').firstChild", 'colour'), 'Originally: color');
  assert.equal(await tab.evaluate("getComputedStyle(document.querySelector('[role=tooltip]')).backgroundColor"), 'rgb(34, 34, 34)');
  await tab.evaluate('banner.showModal()');
  const note = await hover('banner.firstChild', 'biscuits');
  assert.equal(note, 'Originally: cookies. Web cookies are still “cookies” in British English.');
  if (shot) fs.writeFileSync(shot, Buffer.from((await tab.send('Page.captureScreenshot')).data, 'base64'));
  await tab.evaluate('banner.close()');

  // Underline and hover settings: on by default, independent, live on open pages.
  const prefs = await open(ext('pages/settings.html'));
  const toggle = async (name) => {
    await prefs.evaluate(`document.querySelector('input[name=${name}]').click()`);
    await sleep(500);
  };
  const underlined = () => tab.evaluate(`CSS.highlights.has('biscuits-swap')`);
  assert.deepEqual(
    await prefs.evaluate(`['underline', 'hover'].map((n) => {
    const i = document.querySelector('input[name=' + n + ']'); return [i.parentNode.textContent.trim(), i.checked];
  })`),
    [
      ['Underline swapped words', true],
      ['Show original on hover', true],
    ],
  );
  await tab.send('Page.bringToFront');
  assert.equal(await underlined(), true);
  await toggle('underline');
  assert.equal(await underlined(), false);
  assert.equal(await hover('main.firstChild', 'colour'), 'Originally: color', 'hover works without underlines');
  await toggle('hover');
  await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  assert.equal(await hover('main.firstChild', 'colour'), undefined);
  await toggle('underline');
  assert.equal(await underlined(), true, 'underlines without hover');
  await toggle('hover');
  assert.equal(await hover('main.firstChild', 'colour'), 'Originally: color');

  // After 30 hovers the tooltip offers, once ever, to hide the underlines.
  const stored = (expression) => prefs.evaluate(`chrome.storage.local.${expression}`);
  const away = () => tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  const offers = () => tab.evaluate(`[...document.querySelectorAll('[role=tooltip] button')].map((b) => b.textContent)`);
  const visit = async (word = 'colour') => {
    await tab.send('Page.bringToFront');
    await away();
    await hover('main.firstChild', word);
    return offers();
  };
  const press30 = async (label) => {
    const { x, y } = await tab.evaluate(`(() => {
      const b = [...document.querySelectorAll('[role=tooltip] button')].find((e) => e.textContent === '${label}').getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
    await sleep(500);
  };
  const OFFER = ['Hide underlines', 'Keep them'];
  await away();
  await stored(`set({ hovers: 28 })`);
  assert.deepEqual(await visit(), [], 'not before the 30th');
  await tab.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    ...(await tab.evaluate(`(() => {
    const r = document.createRange(); r.setStart(main.firstChild, 5); r.setEnd(main.firstChild, 6);
    const b = r.getBoundingClientRect(); return { x: b.x + 1, y: b.y + b.height / 2 }; })()`)),
  });
  assert.equal((await stored(`get('hovers')`)).hovers, 29, 'moving within one word counts once');
  await toggle('underline');
  assert.deepEqual(await visit(), [], 'not offered with underlines already off');
  await toggle('underline');
  assert.deepEqual(await visit(), OFFER);
  await away();
  assert.deepEqual(await offers(), OFFER, 'stays so it can be reached');
  await press30('Keep them');
  assert.deepEqual([await offers(), await underlined()], [[], true]);
  assert.deepEqual(await visit(), [], 'offered once only');
  await stored(`set({ hovers: 29, offered: false })`);
  assert.deepEqual(await visit(), OFFER);
  await press30('Hide underlines');
  assert.deepEqual([await offers(), await underlined()], [[], false]);
  assert.deepEqual(await stored(`get(['underline', 'hover'])`), { underline: false, hover: true });
  await toggle('underline');
  await prefs.send('Page.close');

  // Page edits after the first pass: streaming append, rewrite, move, detach and re-insert.
  await tab.evaluate(`main.firstChild.data += ' More color.'; window.kept = late; late.remove();`);
  await sleep(300);
  assert.equal(await tab.evaluate('main.textContent'), 'The colour of my favourite aubergine biscuit. More colour.');

  await choose('off');
  const off = await tab.evaluate(`[main.textContent, british.textContent, banner.textContent,
    host.shadowRoot.querySelector('p').textContent, same.contentDocument.body.textContent]`);
  assert.deepEqual(off, [
    'The color of my favorite eggplant cookie. More color.',
    'A colour biscuit and an aubergine.',
    'We use cookies.',
    'shadow color',
    'color in srcdoc',
  ]);
  assert.equal(await readCross(), 'color in cross-origin frame');
  assert.equal(await tab.evaluate(`CSS.highlights.get('biscuits-swap').size`), 0);
  await tab.evaluate('document.body.append(kept)'); // detached while British, re-inserted while Off
  await sleep(300);
  assert.equal(await tab.evaluate('late.textContent'), 'late color');

  await choose('us');
  assert.equal(await tab.evaluate('british.textContent'), 'A color cookie and an eggplant.');
  assert.equal(await tab.evaluate('main.textContent'), 'The color of my favorite eggplant cookie. More color.');

  await choose('gb');
  await tab.evaluate(`document.querySelector('#british').setAttribute('contenteditable', '');
    window.mutations = 0; new MutationObserver((r) => mutations += r.length)
      .observe(document, { subtree: true, childList: true, characterData: true })`);
  await sleep(1000);
  assert.equal(await tab.evaluate('mutations'), 0, 'no edit loop');

  // --- excluding sites: the top page's rule covers its frames ---
  const press = async () => {
    await popup.evaluate('action.click()');
    await sleep(1000);
  };
  await tab.send('Page.reload');
  await sleep(1500);
  let cross = await connect((await list()).find((t) => t.url.endsWith('/frame')).webSocketDebuggerUrl);
  const top = async () => [await tab.evaluate('main.textContent'), await cross.evaluate('document.body.textContent')];
  assert.deepEqual(await top(), [SWAPPED, 'colour in cross-origin frame']);
  assert.equal(await popup.evaluate('action.textContent'), 'Exclude this site');
  await press();
  assert.deepEqual(await top(), [ORIGINAL, 'color in cross-origin frame']);
  assert.equal(await popup.evaluate('action.textContent'), 'Stop excluding this site');
  await press();
  assert.deepEqual(await top(), [SWAPPED, 'colour in cross-origin frame']);

  const settings = await open(ext('pages/settings.html'));
  const add = async (listName, value) => {
    await settings.evaluate(`(() => { const s = document.querySelector('[data-list=${listName}]');
      s.querySelector('input').value = '${value}'; s.querySelector('button:not([type=button])').click(); })()`);
    await sleep(1000);
  };
  const message = (listName) => settings.evaluate(`document.querySelector('[data-list=${listName}] .err').textContent`);
  await add('excluded', 'not a site');
  assert.match(await message('excluded'), /Enter a site/);
  for (const host of ['my_app.example.com', '[::1]']) {
    await add('excluded', host);
    assert.equal(await message('excluded'), '', host);
  }
  const focused = () => settings.evaluate(`document.activeElement.getAttribute('aria-label')`);
  await settings.evaluate(`document.querySelector('[aria-label="Remove [::1]"]').focus()`);
  await settings.evaluate(`chrome.storage.local.set({ mode: 'us' })`);
  await sleep(500);
  assert.equal(await focused(), 'Remove [::1]', 're-rendering keeps keyboard focus');
  await settings.evaluate(`chrome.storage.local.set({ mode: 'gb' })`);
  await settings.evaluate(`document.activeElement.click()`);
  await sleep(500);
  assert.equal(await focused(), 'Add a site to Excluded sites', 'focus lands on the input after removing');
  await settings.evaluate(`document.querySelector('[aria-label="Remove my_app.example.com"]').click()`);
  await sleep(500);
  await add('excluded', 'https://www.localhost/x');
  assert.equal(await message('excluded'), '');
  assert.deepEqual(await top(), [SWAPPED, 'colour in cross-origin frame'], 'an excluded site framed elsewhere follows the top page');
  const local = await open(`http://localhost:${server.address().port}/`);
  assert.equal(await local.evaluate('main.textContent'), ORIGINAL, 'excluded site untouched');
  await local.send('Page.close');

  // --- seeing and editing the lists ---
  assert.deepEqual(await popup.evaluate('[sites.textContent, sites.getAttribute("href"), sites.checkVisibility()]'), [
    'See and edit excluded sites (1)',
    '../pages/settings.html',
    true,
  ]);
  const click = async (label) => {
    await settings.evaluate(`document.querySelector('[aria-label="${label}"]').click()`);
    await sleep(500);
  };
  const submit = async (value) => {
    await settings.evaluate(`document.activeElement.value = '${value}'; document.activeElement.form.requestSubmit()`);
    await sleep(700);
  };
  const excluded = async () => (await state(settings)).excluded;
  await click('Edit localhost');
  assert.equal(await focused(), 'New address for localhost');
  await submit('not a site');
  assert.match(await message('excluded'), /Enter a site/);
  await settings.evaluate(`document.activeElement.value = 'half-typed'; chrome.storage.local.set({ mode: 'us' })`);
  await sleep(500);
  assert.deepEqual(
    [await focused(), await settings.evaluate('document.activeElement.value')],
    ['New address for localhost', 'half-typed'],
    're-rendering keeps the edit',
  );
  await settings.evaluate(`chrome.storage.local.set({ mode: 'gb' })`);
  await settings.send('Page.bringToFront');
  await settings.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
  assert.deepEqual([await focused(), await message('excluded'), await excluded()], ['Edit localhost', '', ['localhost']]);
  await click('Edit localhost');
  await submit('https://www.example.com/page');
  assert.deepEqual([await focused(), await excluded()], ['Edit example.com', ['example.com']]);
  const unexcluded = await open(`http://localhost:${server.address().port}/`);
  assert.equal(await unexcluded.evaluate('main.textContent'), SWAPPED, 'the old address is no longer excluded');
  await unexcluded.send('Page.close');
  await click('Edit example.com');
  await submit('localhost');
  assert.deepEqual(await excluded(), ['localhost']);

  // --- access withheld from chrome://extensions ---
  const manage = await open('chrome://extensions');
  const developer = async (method, args) => {
    await manage.evaluate(`chrome.developerPrivate.${method}(${args})`);
    await sleep(1000);
  };
  const access = (hostAccess) => developer('updateExtensionConfiguration', `{ extensionId: '${id}', hostAccess: '${hostAccess}' }`);
  await access('ON_SPECIFIC_SITES');
  assert.equal((await top())[0], ORIGINAL, 'revoked all-sites access restores the page');
  let now = await state(settings);
  assert.deepEqual([now.rule, now.matches], [null, []]);
  assert.equal(await settings.evaluate('revoked.hidden'), false);

  // --- pick-only ---
  const local127 = `'${id}', '*://127.0.0.1/*'`;
  await developer('addHostPermission', local127);
  await pick(settings, 'siteMode', 'pick');
  await sleep(1000);
  now = await state(settings);
  assert.deepEqual([now.siteMode, now.picked, now.excluded, now.matches], ['pick', [], ['localhost'], []]);
  await add('picked', '127.0.0.1');
  // Frames injected earlier stay injected until a reload; a fresh load shows what pick-only reaches.
  await tab.send('Page.reload');
  await sleep(1500);
  cross = await connect((await list()).find((t) => t.url.endsWith('/frame')).webSocketDebuggerUrl);
  assert.deepEqual(await top(), [SWAPPED, 'color in cross-origin frame'], 'only the picked site is swapped');
  now = await state(settings);
  assert.deepEqual(now.matches, ['*://127.0.0.1/*']);
  assert.equal(await popup.evaluate('action.textContent'), 'Remove this site');
  assert.equal(await popup.evaluate('sites.textContent'), 'See and edit my sites (1)');
  await developer('addHostPermission', `'${id}', '*://*.example.org/*'`);
  await click('Edit 127.0.0.1');
  await submit('example.org');
  now = await state(settings);
  assert.deepEqual([now.picked, now.matches, now.pending], [['example.org'], ['*://*.example.org/*'], undefined]);
  await click('Edit example.org');
  await submit('127.0.0.1');
  now = await state(settings);
  assert.deepEqual([now.picked, now.matches], [['127.0.0.1'], ['*://127.0.0.1/*']]);
  const odd = [
    ['my_app.example.com', '*://*.my_app.example.com/*'],
    ['[::1]', '*://[::1]/*'],
  ];
  for (const [host, origin] of odd) {
    await developer('addHostPermission', `'${id}', '${origin}'`);
    await add('picked', host);
  }
  assert.deepEqual((await state(settings)).matches.sort(), ['*://*.my_app.example.com/*', '*://127.0.0.1/*', '*://[::1]/*']);
  for (const [host, origin] of odd) {
    await settings.evaluate(`document.querySelector('[data-list=picked] [aria-label="Remove ${host}"]').click()`);
    await sleep(500);
    await developer('removeHostPermission', `'${id}', '${origin}'`);
  }
  await press();
  assert.equal((await top())[0], ORIGINAL, 'removing restores the originals');
  assert.deepEqual((await state(settings)).matches, []);
  assert.equal(await popup.evaluate('action.textContent'), 'Add this site');
  await press();
  assert.equal((await top())[0], SWAPPED, 'adding the current site swaps the open tab');

  await developer('removeHostPermission', local127);
  await settings.evaluate(
    `chrome.storage.local.set({ pending: { origins: ['*://127.0.0.1/*'], set: {}, site: '127.0.0.1', at: Date.now() } })`,
  );
  const reopened = await open(ext('popup/popup.html'), `chrome.tabs.query = async () => [{ url: '${site()}' }]`);
  assert.match(await reopened.evaluate('error.textContent'), /still can’t run there/, 'a refusal is explained on the next open');
  assert.ok((await state(settings)).pending, 'kept: the prompt may still be up');
  await developer('addHostPermission', local127);

  // The popup can die at Chrome's prompt: the service worker finishes the pending change on grant.
  await developer('removeHostPermission', local127);
  await settings.evaluate(
    `chrome.storage.local.set({ picked: [], pending: { origins: ['*://127.0.0.1/*'], set: {}, site: '127.0.0.1', at: Date.now() } })`,
  );
  await developer('addHostPermission', local127);
  now = await state(settings);
  assert.deepEqual([now.picked, now.pending, (await top())[0]], [['127.0.0.1'], undefined, SWAPPED]);

  await developer('removeHostPermission', local127);
  assert.equal((await top())[0], ORIGINAL);
  now = await state(settings);
  assert.deepEqual([now.picked, now.matches], [['127.0.0.1'], []]);
  assert.match(await settings.evaluate(`document.querySelector('[data-list=picked] li').textContent`), /no access/);
  await developer('addHostPermission', local127);
  assert.equal((await top())[0], SWAPPED);

  // --- extension update clears registrations; they come back ---
  await access('ON_ALL_SITES');
  await pick(settings, 'siteMode', 'except');
  await sleep(1000);
  now = await state(settings);
  assert.deepEqual([now.siteMode, now.picked, now.excluded], ['except', ['127.0.0.1'], ['localhost']], 'switching keeps both lists');
  const stays = await open(site());
  assert.equal(await stays.evaluate('main.textContent'), SWAPPED);
  await developer('updateProfileConfiguration', '{ inDeveloperMode: true }'); // else reload disables unpacked ones
  await developer('reload', `'${id}'`);
  await sleep(1000);
  const after = await open(ext('pages/settings.html'));
  assert.deepEqual((await state(after)).matches, ['*://*/*']);
  const fresh = await open(site());
  assert.equal(await fresh.evaluate('main.textContent'), SWAPPED);

  // A tab left open across the update: the new script must not take the old one's swaps for the page's words.
  const set = async (mode) => {
    await after.evaluate(`chrome.storage.local.set({ mode: '${mode}' })`);
    await sleep(700);
    return stays.evaluate('main.textContent');
  };
  assert.equal(await set('off'), ORIGINAL, 'open tab restores after an update');
  assert.equal(await set('gb'), SWAPPED);
  assert.equal(await set('off'), ORIGINAL);
  // Swaps left by an instance that cannot hand them back (v1): leave the page alone until reload.
  const v1 = await open(
    site(),
    `addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('british')) return; // frames get this script too
    const range = new Range(); range.selectNodeContents(document.getElementById('british'));
    CSS.highlights.set('biscuits-swap', new Highlight(range));
  })`,
  );
  await set('gb');
  assert.equal(await v1.evaluate('main.textContent'), ORIGINAL, 'leftover swaps: not touched');
  await quit();
}

try {
  await realManifest();
  await grantedCopy();
  assert.deepEqual(errors, []);
  console.log('PASS');
} finally {
  chrome?.kill();
  server.close();
  fs.rmSync(copy, { recursive: true, force: true });
}
