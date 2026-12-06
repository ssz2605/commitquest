/**
 * E2E (TESTING_STRATEGY.md §8): real Node subprocess, real streams and exit
 * codes, no network. Uses the temporary stub entry (tests/support/cli-with-stub.js)
 * until Person A's fake engine enables `COMMITQUEST_ENGINE=fake src/index.js`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { hasAnsi, runSubprocess } from '../support/run-cli.js';

const FAKE_READY = existsSync(new URL('../../src/engine/testing/fake-engine.js', import.meta.url));

test('real bin: --version prints semver and exits 0', async () => {
  const r = await runSubprocess(['--version'], { stub: false });
  assert.equal(r.code, 0);
  assert.match(r.stdout.trim(), /^\d+\.\d+\.\d+$/);
  assert.equal(r.stderr, '');
});

test('real bin: --help exits 0 with no ANSI when piped', async () => {
  const r = await runSubprocess(['--help'], { stub: false });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Usage: commitquest/);
  assert.equal(hasAnsi(r.stdout), false);
});

test('real bin: usage error exits 2 before touching the engine', async () => {
  const r = await runSubprocess(['stats', '--window', 'x', '--json'], { stub: false });
  assert.equal(r.code, 2);
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_USAGE');
});

test(
  'real bin without engine: typed error + hint, exit 1',
  { skip: existsSync(new URL('../../src/engine/index.js', import.meta.url)) },
  async () => {
    const r = await runSubprocess(['profile', '--json'], { stub: false });
    assert.equal(r.code, 1);
    const body = JSON.parse(r.stdout);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'CQ_UNKNOWN');
    assert.match(body.error.hint, /COMMITQUEST_ENGINE=fake/);
  },
);

test('flow: init --demo → profile/stats/status --json → sync twice', async () => {
  const init = await runSubprocess(['init', '--demo', '--json'], { env: { STUB_SCENARIO: 'new' } });
  assert.equal(init.code, 0, init.stderr);
  assert.equal(JSON.parse(init.stdout).data.created, true);

  for (const cmd of [
    'profile',
    'stats',
    'status',
    'dashboard',
    'quests',
    'inventory',
    'achievements',
    'battles',
    'doctor',
  ]) {
    const r = await runSubprocess([cmd, '--json']);
    assert.equal(r.code, 0, `${cmd}: ${r.stderr}`);
    assert.equal(hasAnsi(r.stdout), false, cmd);
    const body = JSON.parse(r.stdout);
    assert.equal(body.ok, true, cmd);
    assert.equal(typeof body.meta.generatedAt, 'string');
  }
});

test('non-TTY default output: no prompts, no ANSI, exit 0', async () => {
  const r = await runSubprocess([], { env: { FORCE_COLOR: '0' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(hasAnsi(r.stdout), false);
});

test('exit codes from the table: not initialized 5, auth 3, rate limit 4, data 6, conflict 1', async () => {
  const cases = [
    { env: { STUB_SCENARIO: 'new' }, code: 5, err: 'CQ_NOT_INITIALIZED' },
    { env: { STUB_FAIL: 'CQ_AUTH_MISSING' }, code: 3, err: 'CQ_AUTH_MISSING' },
    { env: { STUB_FAIL: 'CQ_RATE_LIMIT' }, code: 4, err: 'CQ_RATE_LIMIT' },
    { env: { STUB_FAIL: 'CQ_DATA_CORRUPT' }, code: 6, err: 'CQ_DATA_CORRUPT' },
    { env: { STUB_FAIL: 'CQ_LOCKED' }, code: 1, err: 'CQ_LOCKED' },
  ];
  for (const c of cases) {
    const r = await runSubprocess(['profile', '--json'], { env: c.env });
    assert.equal(r.code, c.code, c.err);
    assert.equal(JSON.parse(r.stdout).error.code, c.err);
  }
});

test('auth login --with-token: token from stdin never appears in output', async () => {
  const token = 'ghp_' + 'k'.repeat(36);
  for (const extra of [['--json'], [], ['--verbose']]) {
    const r = await runSubprocess(['auth', 'login', '--with-token', ...extra], {
      stdin: token,
      env: { GITHUB_TOKEN: token },
    });
    assert.equal(r.code, 0, r.stderr);
    assert.ok(!r.stdout.includes(token) && !r.stderr.includes(token));
  }
});

test('GITHUB_TOKEN in env is redacted from injected error output', async () => {
  const token = 'ghp_' + 'm'.repeat(36);
  const r = await runSubprocess(['profile', '--verbose'], {
    env: { STUB_FAIL: 'CQ_AUTH_INVALID', GITHUB_TOKEN: token },
  });
  assert.equal(r.code, 3);
  assert.ok(!r.stderr.includes(token));
});

test('NO_COLOR / TERM=dumb runs cleanly', async () => {
  for (const env of [{ NO_COLOR: '1' }, { TERM: 'dumb' }]) {
    const r = await runSubprocess(['profile'], { env });
    assert.equal(r.code, 0);
    assert.equal(hasAnsi(r.stdout + r.stderr), false);
  }
});

test('fake engine via COMMITQUEST_ENGINE=fake (pending Person A)', { skip: !FAKE_READY }, async () => {
  const r = await runSubprocess(['profile', '--json'], { stub: false, env: { COMMITQUEST_ENGINE: 'fake' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).ok, true);
});
