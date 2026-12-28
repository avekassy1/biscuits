const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('packaging fails when a listed path is missing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-package-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, '../store/package.sh'), path.join(dir, 'store/package.sh'));
  fs.writeFileSync(path.join(dir, 'manifest.json'), '{"version":"0"}');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '.'], { cwd: dir }); // only manifest.json of the shipped paths exists
  const run = spawnSync('sh', ['store/package.sh'], { cwd: dir, encoding: 'utf8' });
  assert.notEqual(run.status, 0, run.stdout);
  assert.match(run.stderr, /VARCON-LICENSE\.txt/);
});
