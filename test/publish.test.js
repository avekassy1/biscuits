const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Runs store/publish.sh against a fake curl that answers by API method.
function publish(t, upload, submit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-publish-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fake = `#!/bin/sh
for url; do :; done
echo "$url" >> "${dir}/calls"
case $url in
  *:upload) echo '{"uploadState":"${upload}"}' ;;
  *:fetchStatus) echo '{"lastAsyncUploadState":"SUCCEEDED"}' ;;
  *:publish) echo '{"state":"${submit}"}' ;;
esac
`;
  fs.writeFileSync(path.join(dir, 'curl'), fake, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  const run = spawnSync('sh', [path.join(__dirname, '../store/publish.sh'), 'x.zip'], {
    encoding: 'utf8',
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      CWS_TOKEN: 'secret-token',
      CWS_PUBLISHER_ID: 'p',
      CWS_EXTENSION_ID: 'e',
    },
  });
  assert.doesNotMatch(run.stdout + run.stderr, /secret-token/);
  const calls = fs.readFileSync(path.join(dir, 'calls'), 'utf8').trim().split('\n');
  return { status: run.status, calls: calls.map((url) => url.split(':').pop()) };
}

test('publishing uploads, then submits', (t) => {
  assert.deepEqual(publish(t, 'SUCCEEDED', 'PENDING_REVIEW'), {
    status: 0,
    calls: ['upload', 'publish'],
  });
});

test('publishing waits for an asynchronous upload', (t) => {
  assert.deepEqual(publish(t, 'IN_PROGRESS', 'PENDING_REVIEW'), {
    status: 0,
    calls: ['upload', 'fetchStatus', 'publish'],
  });
});

test('a failed upload is not submitted', (t) => {
  assert.deepEqual(publish(t, 'FAILED', 'PENDING_REVIEW'), { status: 1, calls: ['upload'] });
});

test('a rejected submission fails', (t) => {
  assert.equal(publish(t, 'SUCCEEDED', 'REJECTED').status, 1);
});
