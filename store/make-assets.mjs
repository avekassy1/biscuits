// Renders the store icon, screenshots and promo tile from the real extension.
// 1-cookies.png and 2-recipes.png are not rendered here: they are before/after crops of real websites.
// Usage: node store/make-assets.mjs "<Chrome for Testing binary>"
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const root = fs.realpathSync(path.join(import.meta.dirname, '..'));
const extension = path.join(root, 'extension');
const out = path.join(root, 'store', 'images');
fs.mkdirSync(out, { recursive: true });
const svg =
  'data:image/svg+xml;base64,' + fs.readFileSync(path.join(extension, 'media/hendi-perkasa-QdXCpGTDtbU-unsplash.svg')).toString('base64');

// A copy that also requires host access, because the permission prompt cannot be clicked from DevTools.
const copy = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-shots-')));
for (const part of ['manifest.json', 'src', 'pages', 'popup', 'ui', 'media'])
  fs.cpSync(path.join(extension, part), path.join(copy, part), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(copy, 'manifest.json')));
manifest.host_permissions = ['*://*/*'];
fs.writeFileSync(path.join(copy, 'manifest.json'), JSON.stringify(manifest));
const id = [...createHash('sha256').update(copy).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
const ext = (file) => `chrome-extension://${id}/${file}`;

const ARTICLE = `<!doctype html><html lang="en"><meta charset="utf-8"><style>
  body{margin:0;background:#f6f4f1;color:#222;font:24px/1.6 Georgia,serif}
  article{max-width:760px;margin:0 auto;padding:44px 48px 0;background:#fff;min-height:600px}
  h1{font-size:40px;line-height:1.2;margin:0 0 18px}
  .bar{position:fixed;left:50%;bottom:24px;translate:-50% 0;width:800px;box-sizing:border-box;background:#222;color:#fff;border-radius:12px;padding:18px 24px;font:20px/1.5 system-ui;display:flex;gap:20px;align-items:center}
  .bar button{font:600 18px system-ui;padding:10px 18px;border-radius:8px;border:0;white-space:nowrap}
</style><article><h1>Our favorite fall recipes</h1>
<p id="p">Roast the eggplant and zucchini until they turn a deep golden color.</p>
<p>While the vegetables cool, bake a tray of cookies and take the elevator down to tell your neighbors.</p></article>
<div class="bar"><span>We use cookies to personalize your experience.</span><button>Accept all cookies</button></div>`;
const server = http.createServer((_req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(ARTICLE);
});
await new Promise((done) => server.listen(0, done));
const site = `http://127.0.0.1:${server.address().port}/`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-shots-profile-'));
const chrome = spawn(
  process.argv[2],
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--load-extension=${copy}`,
    `--disable-extensions-except=${copy}`,
    '--no-first-run',
    '--use-mock-keychain',
    '--password-store=basic',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
const portFile = path.join(profile, 'DevToolsActivePort');
while (!fs.existsSync(portFile)) await sleep(100);
await sleep(1500);
const debug = `http://127.0.0.1:${fs.readFileSync(portFile, 'utf8').split('\n')[0]}`;

async function open(url, { width = 960, height = 600, scale = 4 / 3, before } = {}) {
  const target = await (await fetch(`${debug}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => ws.addEventListener('open', done));
  const pending = new Map();
  let next = 0;
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) pending.get(m.id)(m);
  });
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      pending.set(++next, (m) => (m.error ? fail(new Error(m.error.message)) : done(m.result)));
      ws.send(JSON.stringify({ id: next, method, params }));
    });
  const run = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result.value;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  await send('Page.navigate', { url });
  await sleep(1500);
  const shot = async (file) => {
    await send('Page.bringToFront');
    await sleep(300);
    const data = Buffer.from((await send('Page.captureScreenshot')).data, 'base64');
    if (file) fs.writeFileSync(path.join(root, file), data);
    return data;
  };
  return { send, run, shot };
}
const render = async (html, width, height, file, transparent) => {
  const page = await open('about:blank', { width, height, scale: 1 });
  if (transparent) await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await page.run(`document.open(); document.write(${JSON.stringify(html)}); document.close()`);
  await sleep(500);
  await page.shot(file);
};

try {
  // Store icon: 112px artwork centred in 128px (roughly round artwork, per the image guidelines).
  await render(
    `<body style="margin:0"><img src="${svg}" style="display:block;width:112px;height:112px;padding:8px">`,
    128,
    128,
    'extension/media/128.png',
    true,
  );

  await render(
    `<body style="margin:0;width:440px;height:280px;background:#edab6f;color:#212024;font-family:ui-rounded,system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px">
    <img src="${svg}" style="width:130px;height:130px"><b style="font-size:46px;line-height:1">Biscuits</b><span style="font-size:28px;font-weight:600">color → colour</span>`,
    440,
    280,
    'store/images/promo-440x280.png',
  );

  const onboarding = await open(ext('pages/onboarding.html'), { width: 1024, height: 640, scale: 1.25 });
  await onboarding.run(`document.querySelector('input[value=except]').click(); document.querySelector('input[value=gb]').click()`);
  await onboarding.run('go.click()');
  await sleep(1500);

  const article = await open(site);
  const { x, y } = await article.run(`(() => { const n = p.firstChild, r = new Range(), i = n.data.indexOf('aubergine');
    r.setStart(n, i); r.setEnd(n, i + 9); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  await article.send('Page.bringToFront');
  await article.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const page = await article.shot();

  const popup = await open(ext('popup/popup.html'), {
    width: 320,
    height: 600,
    scale: 1.5,
    before: `chrome.tabs.query = async () => [{ url: 'https://example.com/' }]`,
  });
  const height = await popup.run('Math.floor(document.body.getBoundingClientRect().height) - 1');
  await popup.send('Emulation.setDeviceMetricsOverride', { width: 320, height, deviceScaleFactor: 1.5, mobile: false });
  const panel = await popup.shot();
  const png = (data) => 'data:image/png;base64,' + data.toString('base64');
  await render(
    `<body style="margin:0;width:1280px;height:800px;overflow:hidden;position:relative;background:url(${png(page)}) 0 0/1280px 800px">
    <img src="${png(panel)}" style="position:absolute;top:16px;right:16px;width:400px;border-radius:12px;box-shadow:0 10px 40px #0006">`,
    1280,
    800,
    'store/images/3-popup.png',
  );

  const settings = await open(ext('pages/settings.html'), { width: 1024, height: 640, scale: 1.25 });
  await settings.run(`chrome.storage.local.set({ excluded: ['example.com', 'wikipedia.org'] })`);
  await sleep(800);
  await settings.shot('store/images/4-settings.png');

  const dictionary = await open(ext('pages/dictionary.html'));
  await dictionary.run(`query.value = 'colo'; query.dispatchEvent(new Event('input'))`);
  await dictionary.shot('store/images/5-dictionary.png');
} finally {
  chrome.kill();
  server.close();
  await sleep(500);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  fs.rmSync(copy, { recursive: true, force: true });
}
process.exit(0);
