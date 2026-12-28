const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('packaging fails when a listed path is missing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-package-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../../store/package.sh'), path.join(dir, 'store/package.sh'));
  fs.mkdirSync(path.join(dir, 'extension'));
  fs.writeFileSync(path.join(dir, 'extension/manifest.json'), '{"version":"0"}');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '.'], { cwd: dir }); // only manifest.json of the shipped paths exists
  const run = spawnSync('sh', ['store/package.sh'], { cwd: dir, encoding: 'utf8' });
  assert.notEqual(run.status, 0, run.stdout);
  assert.match(run.stderr, /VARCON-LICENSE\.txt/);
});

test('one build gives the Chrome/Edge zip and a Firefox zip that differs only in the manifest', (t) => {
  const root = path.join(__dirname, '../..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-package-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const file of execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)) {
    fs.cpSync(path.join(root, file), path.join(dir, file));
  }
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '.'], { cwd: dir });
  execFileSync('sh', ['store/package.sh'], { cwd: dir });
  const source = fs.readFileSync(path.join(root, 'extension/manifest.json'), 'utf8');
  const { version } = JSON.parse(source);
  const unzip = (...args) => execFileSync('unzip', args, { cwd: dir, encoding: 'utf8' });
  const chrome = `dist/biscuits-${version}.zip`;
  const firefox = `dist/biscuits-${version}-firefox.zip`;

  assert.equal(unzip('-p', chrome, 'manifest.json'), source);
  const manifest = JSON.parse(unzip('-p', firefox, 'manifest.json'));
  // Firefox has no extension service worker, so the event page loads what importScripts would.
  assert.deepEqual(manifest.background, { scripts: ['src/sites.js', 'src/background.js'] });
  assert.equal(manifest.minimum_chrome_version, undefined);
  assert.deepEqual(manifest.browser_specific_settings.gecko, {
    id: 'biscuits@avekassy1.github.io',
    strict_min_version: '148.0', // location.ancestorOrigins
    data_collection_permissions: { required: ['none'] },
  });
  assert.equal(unzip('-Z1', firefox).split('\n').sort().join(), unzip('-Z1', chrome).split('\n').sort().join());
});
