// Public suggestion form: checks Turnstile, then stores the suggestion in D1. Logs nothing and stores no
// IP address or personal details.

// The extension's own dictionary, so that the form refuses what Biscuits already swaps.
import '../extension/src/spelling-data.js';
import '../extension/src/vocab.js';
import swapper from '../extension/src/swap.js';

const dictionary = swapper.buildDictionary(globalThis.BiscuitsSpelling, globalThis.BiscuitsVocab);

const DIRECTIONS = { both: 'Both ways', gb: 'American → British', us: 'British → American' };

// Allowlists. No @ # < > [ ] ` * _ and no control or bidi characters.
const TERM = /^\p{Script=Latin}[\p{Script=Latin} '’-]*$/u;
const SENTENCE = /^[\p{Script=Latin}0-9 .,;:!?'’"“”()\-–—£$€%&/]*$/u;
const FIELDS = [
  { name: 'word', label: 'Word', max: 40, pattern: TERM, hint: 'Letters, spaces, apostrophes and hyphens.' },
  { name: 'swap', label: 'Swap it to', max: 40, pattern: TERM, hint: 'Letters, spaces, apostrophes and hyphens.' },
  { name: 'example', label: 'Example sentence (optional)', max: 200, pattern: SENTENCE, hint: 'Plain text, no @, # or brackets.' },
];
const MAX_BODY = 10_000; // room for the fields plus a 2048-character Turnstile token
// Cloudflare's public always-pass test secret. It reports example.com whatever the real hostname is.
const TEST_SECRET = '1x0000000000000000000000000000000AA';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

// Colours and shapes copied from ui/theme.css.
const CSS = `
:root{color-scheme:light dark;--font:ui-rounded,'SF Pro Rounded',system-ui,sans-serif;
--page:light-dark(#ffebd9,#1b120c);--surface:light-dark(#fffaf5,#2a1d14);--well:light-dark(#fbe3cd,#3a2a1e);--ink:light-dark(#212024,#f7e9da);--muted:light-dark(#6b4523,#d0ae8e);--link:light-dark(#764a20,#f2bb86);
--accent:#edab6f;--on-accent:#212024;--line:light-dark(#212024,#a98060);--focus:light-dark(#212024,#ffd9b0);--err:light-dark(#a1260d,#ff9d85);--border:2px solid var(--line)}
*{box-sizing:border-box;margin:0}
body{font:15px/1.55 var(--font);background:var(--page);color:var(--ink);padding:32px 16px 64px}
main{max-width:520px;margin:auto;display:grid;gap:20px;background:var(--surface);border:var(--border);border-radius:26px 22px 28px 20px;box-shadow:5px 6px 0 light-dark(#885627,#6b4422);padding:24px 16px}
h1{font:800 26px/1.15 var(--font)}
a{color:var(--link)}
form{display:grid;gap:16px}
label,legend{font-weight:600}
fieldset{border:0;padding:0;min-width:0}
legend{margin-bottom:6px}
fieldset label{display:flex;gap:8px;align-items:center;font-weight:400;min-height:32px}
input[type=radio]{accent-color:var(--link)}
input[type=text]{display:block;width:100%;font:16px var(--font);padding:8px 10px;min-height:40px;border:1px solid var(--muted);border-radius:14px;background:var(--surface);color:var(--ink)}
input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
button{font:600 15px var(--font);min-height:44px;border-radius:99px;border:var(--border);background:var(--accent);color:var(--on-accent);box-shadow:0 3px 0 var(--line);cursor:pointer}
small{display:block;color:var(--muted);font-size:13px}
.err{color:var(--err);font-weight:600}
`;

function page(status, content, head = '', headers = {}) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Suggest a word · Biscuits</title>
<style>${CSS}</style>
${head}
</head>
<body>
<main>
<h1>Suggest a word for Biscuits</h1>
${content}
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy':
        "default-src 'none'; style-src 'unsafe-inline'; script-src https://challenges.cloudflare.com; " +
        "frame-src https://challenges.cloudflare.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      ...headers,
    },
  });
}

const message = (status, text) => page(status, `<p>${text}</p><p><a href="/">Back to the form</a></p>`);
const closed = () => page(503, '<p>Suggestions are closed at the moment.</p>');

function form(env, status = 200, values = {}, error = '', invalid = []) {
  const input = ({ name, label, max, hint }) => `<div>
<label for="${name}">${label}</label>
<input type="text" id="${name}" name="${name}" maxlength="${max}"${name === 'example' ? '' : ' required'} autocomplete="off"${invalid.includes(name) ? ' aria-invalid="true"' : ''} aria-describedby="${name}-hint${invalid.includes(name) ? ' error' : ''}" value="${escapeHtml(values[name] ?? '')}">
<small id="${name}-hint">${hint}</small>
</div>`;
  const [word, swap, example] = FIELDS.map(input);
  const radios = Object.entries(DIRECTIONS)
    .map(
      ([v, text]) =>
        `<label><input type="radio" name="direction" value="${v}"${v === (values.direction || 'both') ? ' checked' : ''}> ${text}</label>`,
    )
    .join('\n');
  return page(
    status,
    `<p>Seen a British or American word that Biscuits should swap? Each suggestion gets its own status page. No account needed. Please leave out personal details.</p>
${error ? `<p class="err" id="error" role="alert">${error}</p>` : ''}
<form method="post" action="/">
${word}
${swap}
<fieldset><legend>Direction</legend>
${radios}
</fieldset>
${example}
<div class="cf-turnstile" data-sitekey="${escapeHtml(env.TURNSTILE_SITEKEY)}" data-size="flexible"></div>
<noscript><p class="err">The spam check needs JavaScript.</p></noscript>
<button type="submit">Send suggestion</button>
</form>
<small>We ask for no name or email and keep no logs. Cloudflare Turnstile checks that you are human.</small>`,
    '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>',
  );
}

const clean = (s) => (s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

async function isHuman(env, token, hostname) {
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }),
  });
  const reply = await res.json();
  return reply.success === true && reply.hostname === (env.TURNSTILE_SECRET === TEST_SECRET ? 'example.com' : hostname);
}

const inDictionary = (word, swap, direction) => {
  const gb = (a, b) => dictionary.gb.get(a) === b;
  const us = (a, b) => dictionary.us.get(a) === b;
  if (direction === 'gb') return gb(word, swap);
  if (direction === 'us') return us(word, swap);
  return (gb(word, swap) && us(swap, word)) || (us(word, swap) && gb(swap, word));
};

// Adds a row, or a vote on the same suggestion. The daily cap (UTC) limits new rows only. One statement,
// so parallel requests cannot overshoot it. Returns the row's id, or null when the cap is reached.
async function save(env, { word, swap, direction, example }) {
  const set = Number.parseInt(env.DAILY_CAP, 10);
  const cap = set >= 0 ? Math.min(set, 100) : 10;
  if (cap === 0) return null;
  const row = await env.DB.prepare(
    `INSERT INTO suggestions (id, word, swap, direction, example)
SELECT ?1, ?2, ?3, ?4, ?5
WHERE EXISTS (SELECT 1 FROM suggestions WHERE word = ?2 AND swap = ?3 AND direction = ?4)
  OR (SELECT COUNT(*) FROM suggestions WHERE created_at >= date('now')) < ?6
ON CONFLICT (word, swap, direction) DO UPDATE SET votes = votes + 1
RETURNING id`,
  )
    .bind(crypto.randomUUID(), word, swap, direction, example, cap)
    .first();
  return row?.id ?? null;
}

async function statusPage(env, id) {
  const row = await env.DB.prepare('SELECT word, swap, direction, status, votes FROM suggestions WHERE id = ?1').bind(id).first();
  if (!row) return message(404, 'Page not found.');
  // The example is left out: anyone who suggests the same swap gets this address.
  return page(
    200,
    `<p><strong>${escapeHtml(row.word)} → ${escapeHtml(row.swap)}</strong> (${DIRECTIONS[row.direction]})</p>
<p>Status: <strong>${escapeHtml(row.status)}</strong></p>
<p>Times suggested: ${Number(row.votes)}</p>
<p>Keep this page's address to check back later. <a href="/">Suggest another</a></p>`,
    '<meta name="robots" content="noindex">',
    // The address is this page's only protection, so never send it on.
    { 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' },
  );
}

// Content-Length can be missing, so count while reading. Returning early cancels the stream.
async function readCapped(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

async function submit(request, env) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) return message(413, 'That is too much text.');
  const text = await readCapped(request);
  if (text === null) return message(413, 'That is too much text.');
  const data = new URLSearchParams(text);

  const values = { direction: data.get('direction') };
  const errors = [];
  const invalid = [];
  const reject = (name, error) => {
    invalid.push(name);
    errors.push(error);
  };
  for (const { name, label, max, pattern, hint } of FIELDS) {
    values[name] = clean(data.get(name));
    const optional = name === 'example';
    if (!values[name]) {
      if (!optional) reject(name, `${label}: please fill this in.`);
    } else if (values[name].length > max) reject(name, `${label}: ${max} characters at most.`);
    else if (!pattern.test(values[name])) reject(name, `${label}: ${hint}`);
  }
  if (!Object.hasOwn(DIRECTIONS, values.direction)) errors.push('Direction: please pick one.');
  if (errors.length) return form(env, 400, values, errors.join(' '), invalid);

  // Stored in lower case with a straight apostrophe, as in the dictionary, so that repeats match.
  for (const name of ['word', 'swap']) values[name] = values[name].toLowerCase().replaceAll('’', "'");
  if (inDictionary(values.word, values.swap, values.direction))
    return form(env, 409, values, 'That swap is already in Biscuits, so there is nothing to add.');

  const token = data.get('cf-turnstile-response');
  if (!token || !(await isHuman(env, token, new URL(request.url).hostname)))
    return form(env, 400, values, 'The spam check failed. Please try again.');

  const id = await save(env, values);
  if (!id) return message(429, 'We have had enough suggestions for today. Please try again tomorrow.');
  return new Response(null, { status: 303, headers: { location: `/s/${id}` } });
}

const STATUS_PATH = /^\/s\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const id = STATUS_PATH.exec(pathname)?.[1];
    if (!id && pathname !== '/') return message(404, 'Page not found.');
    const reading = request.method === 'GET' || request.method === 'HEAD';
    try {
      // Status pages stay readable when the form is switched off.
      if (id) return reading ? await statusPage(env, id) : message(405, 'Method not allowed.');
      // Fail closed: the form is open only when explicitly switched on and configured.
      if (env.ENABLED !== 'true' || !env.TURNSTILE_SITEKEY) return closed();
      if (reading) return form(env);
      if (request.method !== 'POST') return message(405, 'Method not allowed.');
      return await submit(request, env);
    } catch {
      // Deliberately not logged: errors could carry user content.
      return message(502, 'Something went wrong. Please try again later.');
    }
  },
};
