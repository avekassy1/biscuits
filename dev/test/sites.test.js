const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSite, pattern, matches, ruleFor, runsOn, topHost } = require('../../extension/src/sites.js');

test('turns typed text or a URL into a site', () => {
  assert.equal(parseSite('  HTTPS://www.BBC.co.uk:443/news?x=1 '), 'bbc.co.uk');
  assert.equal(parseSite('docs.google.com'), 'docs.google.com');
  assert.equal(parseSite('localhost:3000/a'), 'localhost');
  assert.equal(parseSite('127.0.0.1'), '127.0.0.1');
  assert.equal(parseSite('bücher.de'), 'xn--bcher-kva.de');
  for (const bad of [
    '',
    'hello',
    'two words.com',
    '*.example.com',
    'chrome://extensions',
    'file:///tmp/a',
    'me@example.com',
    '.com',
    'a..com',
  ]) {
    assert.equal(parseSite(bad), null, bad);
  }
});

test('a site covers its subdomains, not look-alikes', () => {
  assert.equal(matches('news.bbc.co.uk', 'bbc.co.uk'), true);
  assert.equal(matches('notbbc.co.uk', 'bbc.co.uk'), false);
  assert.equal(pattern('bbc.co.uk'), '*://*.bbc.co.uk/*');
  assert.equal(pattern('127.0.0.1'), '*://127.0.0.1/*');
  assert.equal(pattern('localhost'), '*://localhost/*');
});

test('nothing runs before a choice, or without access to all sites', () => {
  assert.equal(ruleFor({ picked: ['a.com'], excluded: [] }, ['a.com'], true), null);
  assert.equal(ruleFor({ siteMode: 'except', excluded: [] }, [], false), null);
});

test('pick-only runs on picked sites that Chrome still allows', () => {
  const rule = ruleFor({ siteMode: 'pick', picked: ['a.com', 'b.com'] }, ['a.com'], false);
  assert.equal(runsOn(rule, 'www.a.com'), true);
  assert.equal(runsOn(rule, 'b.com'), false);
  assert.equal(runsOn(rule, 'c.com'), false);
});

test('all-except runs everywhere but excluded sites and unknown tops', () => {
  const rule = ruleFor({ siteMode: 'except', excluded: ['a.com'] }, [], true);
  assert.equal(runsOn(rule, 'c.com'), true);
  assert.equal(runsOn(rule, 'x.a.com'), false);
  assert.equal(runsOn(rule, ''), false);
  assert.equal(runsOn(null, 'c.com'), false);
});

test('a frame follows the top site', () => {
  assert.equal(topHost('https://ads.net', ['https://mid.org', 'https://top.com']), 'top.com');
  assert.equal(topHost('https://top.com', []), 'top.com');
  assert.equal(topHost('https://ads.net', ['null']), '');
  assert.equal(topHost('null', []), '');
});

test('never widens beyond the host’s own site', () => {
  assert.equal(parseSite('www.gov.uk'), 'www.gov.uk');
  assert.equal(parseSite('https://www.co.uk/x'), 'www.co.uk');
  assert.equal(parseSite('www.gov.uk.'), 'www.gov.uk');
  assert.equal(parseSite('someone.github.io'), 'someone.github.io');
  assert.equal(parseSite('news.bbc.co.uk'), 'news.bbc.co.uk');
  for (const suffix of ['co.uk', 'gov.uk', 'ac.jp', 'com.au', 'nhs.uk', 'github.io', 'pages.dev', 'co.uk.']) {
    assert.equal(parseSite(suffix), null, suffix);
  }
});

test('a trailing dot is the same site', () => {
  assert.equal(topHost('https://example.com.', []), 'example.com');
  assert.equal(topHost('https://ads.net', ['https://example.com.']), 'example.com');
});

test('hosts with underscores and IPv6 addresses can be listed', () => {
  assert.equal(parseSite('https://my_app.example.com/x'), 'my_app.example.com');
  assert.equal(parseSite('http://[::1]:3000/'), '[::1]');
  assert.equal(pattern('[::1]'), '*://[::1]/*');
});
