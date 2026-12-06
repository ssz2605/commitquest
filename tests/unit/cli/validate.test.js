import test from 'node:test';
import assert from 'node:assert/strict';
import { InvalidArgumentError } from 'commander';
import { contentId, githubUsername, intInRange, journalId, oneOf, periodKey } from '../../../src/cli/validate.js';
import { buildConfigPatch, getConfigValue, parseConfigValue } from '../../../src/cli/config-keys.js';

const rejects = (fn, value) => assert.throws(() => fn(value), InvalidArgumentError, String(value));

test('intInRange', () => {
  const p = intInRange(0, 365);
  assert.equal(p('0'), 0);
  assert.equal(p('365'), 365);
  for (const bad of ['-1', '366', '1.5', 'abc', '', '1e3']) rejects(p, bad);
});

test('oneOf normalizes case and rejects others', () => {
  const p = oneOf(['week', 'month']);
  assert.equal(p('WEEK'), 'week');
  rejects(p, 'year');
});

test('contentId accepts kebab slugs and rejects path-like input', () => {
  const p = contentId('quest');
  assert.equal(p('first-blood'), 'first-blood');
  for (const bad of ['../../etc', 'First-Blood', 'a--b', '-a', 'a_b', '', 'a'.repeat(101)]) rejects(p, bad);
});

test('journalId allows namespaced ids, rejects traversal', () => {
  assert.equal(journalId('battle:PR_kwDO1'), 'battle:PR_kwDO1');
  for (const bad of ['', '../x', 'a b', 'x'.repeat(201)]) rejects(journalId, bad);
});

test('periodKey', () => {
  for (const ok of ['2026-12-06', '2026-W49', '2026-12', '2026-Q4']) assert.equal(periodKey(ok), ok);
  for (const bad of ['2026/12/06', 'W49', 'today']) rejects(periodKey, bad);
});

test('githubUsername', () => {
  for (const ok of ['octo', 'octo-dev', 'a', 'A1-b2']) assert.equal(githubUsername(ok), ok);
  for (const bad of ['-octo', 'octo-', 'oc--to', 'a'.repeat(40), 'oc to']) rejects(githubUsername, bad);
});

test('config: parse values', () => {
  assert.equal(parseConfigValue('true'), true);
  assert.equal(parseConfigValue('false'), false);
  assert.equal(parseConfigValue('null'), null);
  assert.equal(parseConfigValue('42'), 42);
  assert.equal(parseConfigValue('1.5'), 1.5);
  assert.deepEqual(parseConfigValue('["a","b"]'), ['a', 'b']);
  assert.equal(parseConfigValue('Asia/Kolkata'), 'Asia/Kolkata');
  assert.throws(() => parseConfigValue('{bad'), { code: 'CQ_USAGE' });
});

test('config: build patch from dotted key', () => {
  assert.deepEqual(buildConfigPatch('sync.auto', 'false'), { sync: { auto: false } });
  assert.deepEqual(buildConfigPatch('timezone', 'UTC'), { timezone: 'UTC' });
  assert.throws(() => buildConfigPatch('auth.token', 'x'), { code: 'CQ_USAGE' }, 'secrets rejected');
  assert.throws(() => buildConfigPatch('schemaVersion', '2'), { code: 'CQ_USAGE' }, 'read-only');
  assert.throws(() => buildConfigPatch('a..b', '1'), { code: 'CQ_USAGE' });
  assert.throws(() => buildConfigPatch('__proto__.x', '1'), { code: 'CQ_USAGE' });
});

test('config: get value by key', () => {
  const cfg = { sync: { auto: true }, timezone: 'system' };
  assert.equal(getConfigValue(cfg, 'sync.auto'), true);
  assert.deepEqual(getConfigValue(cfg, 'sync'), { auto: true });
  assert.throws(() => getConfigValue(cfg, 'sync.nope'), { code: 'CQ_USAGE' });
  assert.throws(() => getConfigValue(cfg, 'timezone.x'), { code: 'CQ_USAGE' });
});
