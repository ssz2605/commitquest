import test from 'node:test';
import assert from 'node:assert/strict';
import { REDACTED, redactString, redactValue } from '../../../src/cli/redact.js';

test('redacts every GitHub token format', () => {
  const tokens = [
    'ghp_' + 'A1'.repeat(18),
    'gho_' + 'b'.repeat(36),
    'ghu_' + 'c'.repeat(36),
    'ghs_' + 'd'.repeat(36),
    'ghr_' + 'e'.repeat(36),
    'github_pat_' + '1'.repeat(22) + '_' + 'f'.repeat(59),
  ];
  for (const t of tokens) {
    const out = redactString(`token is ${t}.`);
    assert.ok(!out.includes(t), t.slice(0, 11));
    assert.ok(out.includes(REDACTED));
  }
});

test('redacts Authorization headers but keeps the prefix', () => {
  const out = redactString('Authorization: token abcdefghijklmnopqrstuvwxyz123');
  assert.equal(out, `Authorization: token ${REDACTED}`);
  assert.equal(redactString('Authorization: Bearer xyz.abc'), `Authorization: Bearer ${REDACTED}`);
});

test('redacts literal env secrets (GITHUB_TOKEN, GH_TOKEN)', () => {
  const env = { GITHUB_TOKEN: 'plainsecret99', GH_TOKEN: 'othersecret88', SHORT: 'abc' };
  const out = redactString('a plainsecret99 b othersecret88 c', env);
  assert.equal(out, `a ${REDACTED} b ${REDACTED} c`);
  assert.equal(redactString('abc', { GITHUB_TOKEN: 'abc' }), 'abc', 'short values are not treated as secrets');
});

test('leaves ordinary text untouched', () => {
  const s = 'Rate limit resets at 10:00. Run `commitquest sync`.';
  assert.equal(redactString(s), s);
});

test('redactValue: deep, secret-named keys, drops undefined/functions', () => {
  const out = redactValue({
    token: 'anything',
    password: 'p',
    list: ['ghp_' + 'x'.repeat(36), 1, true, null],
    nested: { authorization: 'Bearer z', ok: 'fine' },
    skip: undefined,
    fn: () => 1,
  });
  assert.deepEqual(out, {
    token: REDACTED,
    password: REDACTED,
    list: [REDACTED, 1, true, null],
    nested: { authorization: REDACTED, ok: 'fine' },
  });
});
