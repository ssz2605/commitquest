import test from 'node:test';
import assert from 'node:assert/strict';
import { errorEnvelope, formatJson, resolveOutputMode, successEnvelope } from '../../../src/cli/output.js';
import { APP_VERSION } from '../../../src/shared/version.js';

const tty = { isTTY: true, env: {} };

test('resolveOutputMode: mode precedence', () => {
  const cases = [
    { name: 'TTY default → interactive', input: tty, mode: 'interactive' },
    { name: '--json wins over TTY', input: { ...tty, json: true }, mode: 'json' },
    { name: '--json wins over --plain', input: { ...tty, json: true, plain: true }, mode: 'json' },
    { name: '--plain on TTY', input: { ...tty, plain: true }, mode: 'plain' },
    { name: 'non-TTY → plain', input: { isTTY: false, env: {} }, mode: 'plain' },
    { name: 'TERM=dumb → plain', input: { isTTY: true, env: { TERM: 'dumb' } }, mode: 'plain' },
    { name: 'CI=true → plain', input: { isTTY: true, env: { CI: 'true' } }, mode: 'plain' },
    { name: 'CI=0 ignored', input: { isTTY: true, env: { CI: '0' } }, mode: 'interactive' },
  ];
  for (const c of cases) assert.equal(resolveOutputMode(c.input).mode, c.mode, c.name);
});

test('resolveOutputMode: color', () => {
  assert.equal(resolveOutputMode(tty).color, true);
  assert.equal(resolveOutputMode({ ...tty, color: false }).color, false, '--no-color');
  assert.equal(resolveOutputMode({ isTTY: true, env: { NO_COLOR: '1' } }).color, false, 'NO_COLOR');
  assert.equal(resolveOutputMode({ isTTY: true, env: { NO_COLOR: '' } }).color, true, 'empty NO_COLOR ignored');
  assert.equal(resolveOutputMode({ isTTY: true, env: { TERM: 'dumb' } }).color, false, 'dumb');
  assert.equal(resolveOutputMode({ isTTY: false, env: {} }).color, false, 'pipe');
  assert.equal(resolveOutputMode({ isTTY: false, env: { FORCE_COLOR: '1' } }).color, true, 'FORCE_COLOR');
  assert.equal(
    resolveOutputMode({ isTTY: true, json: true, env: { FORCE_COLOR: '1' } }).color,
    false,
    'json never colored',
  );
});

test('resolveOutputMode: animation', () => {
  assert.equal(resolveOutputMode(tty).animation, true);
  assert.equal(resolveOutputMode({ ...tty, animation: false }).animation, false);
  assert.equal(resolveOutputMode({ isTTY: true, env: { NO_ANIMATION: '1' } }).animation, false);
  assert.equal(resolveOutputMode({ isTTY: false, env: {} }).animation, false);
  assert.equal(resolveOutputMode({ ...tty, plain: true }).animation, false);
});

test('success envelope matches MODULE_CONTRACTS §5', () => {
  const env = successEnvelope({ a: 1 }, new Date('2026-12-06T10:00:00.000Z'));
  assert.deepEqual(env, {
    ok: true,
    data: { a: 1 },
    meta: { appVersion: APP_VERSION, schemaVersion: 1, generatedAt: '2026-12-06T10:00:00.000Z' },
    error: null,
  });
  assert.equal(successEnvelope(undefined, new Date()).data, null);
});

test('error envelope matches MODULE_CONTRACTS §5', () => {
  const error = { code: 'CQ_RATE_LIMIT', message: 'm', hint: 'h', exitCode: 4 };
  assert.deepEqual(errorEnvelope(/** @type {any} */ (error)), {
    ok: false,
    data: null,
    meta: { appVersion: APP_VERSION },
    error,
  });
});

test('formatJson is one parseable document with trailing newline', () => {
  const s = formatJson({ ok: true, x: undefined });
  assert.ok(s.endsWith('\n'));
  assert.deepEqual(JSON.parse(s), { ok: true });
});
