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
  const run = spawnSync('sh', [path.join(__dirname, '../../store/publish.sh'), 'x.zip'], {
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

// Same for the Edge and Firefox scripts. `replies` maps a URL ending to a JSON body; -D gets a Location header.
function run(t, script, env, replies) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'biscuits-publish-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cases = Object.entries(replies).map(([end, body]) => `  *${end}) printf '%s\\n' '${JSON.stringify(body)}' ;;`);
  const fake = `#!/bin/sh
headers=
while [ $# -gt 1 ]; do [ "$1" = -D ] && headers=$2; shift; done
[ -z "$headers" ] || printf 'HTTP/2 202\\r\\nLocation: op-1\\r\\n' > "$headers"
echo "$1" >> "${dir}/calls"
case $1 in
${cases.join('\n')}
esac
`;
  fs.writeFileSync(path.join(dir, 'curl'), fake, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  const result = spawnSync('sh', [path.join(__dirname, '../../store', script), 'x.zip'], {
    encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, ...env },
  });
  assert.doesNotMatch(result.stdout + result.stderr, /secret-key/);
  const calls = fs.readFileSync(path.join(dir, 'calls'), 'utf8').trim().split('\n');
  return { status: result.status, calls: calls.map((url) => url.replace(/^https:\/\/[^/]+/, '')) };
}

const edgeEnv = { EDGE_API_KEY: 'secret-key', EDGE_CLIENT_ID: 'c', EDGE_PRODUCT_ID: 'p' };
const draft = '/v1/products/p/submissions/draft/package';

test('Edge: uploads, waits, submits, waits', (t) => {
  const ok = { status: 'Succeeded' };
  assert.deepEqual(run(t, 'publish-edge.sh', edgeEnv, { '/operations/op-1': ok, '/package': {}, '/submissions': {} }), {
    status: 0,
    calls: [draft, `${draft}/operations/op-1`, '/v1/products/p/submissions', '/v1/products/p/submissions/operations/op-1'],
  });
});

test('Edge: a failed upload is not submitted', (t) => {
  const result = run(t, 'publish-edge.sh', edgeEnv, { '/operations/op-1': { status: 'Failed' }, '/package': {} });
  assert.deepEqual(result, { status: 1, calls: [draft, `${draft}/operations/op-1`] });
});

const amoEnv = { AMO_JWT_ISSUER: 'i', AMO_JWT_SECRET: 'secret-key' };
const upload = '/api/v5/addons/upload/';
const versions = '/api/v5/addons/addon/biscuits@avekassy1.github.io/versions/';

test('Firefox: uploads, waits for validation, creates the version', (t) => {
  const replies = {
    '/upload/': { uuid: 'u1' },
    '/upload/u1/': { processed: true, valid: true, validation: { message: 'two\nlines' } },
    '/versions/': { id: 7 },
  };
  assert.deepEqual(run(t, 'publish-amo.sh', amoEnv, replies), { status: 0, calls: [upload, `${upload}u1/`, versions] });
});

test('Firefox: an invalid upload is not submitted', (t) => {
  const replies = { '/upload/': { uuid: 'u1' }, '/upload/u1/': { processed: true, valid: false } };
  assert.deepEqual(run(t, 'publish-amo.sh', amoEnv, replies), { status: 1, calls: [upload, `${upload}u1/`] });
});
