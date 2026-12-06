import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { assertEngineCompatible, loadEngine } from '../../../src/cli/engine.js';
import { createStubEngine } from '../../support/stub-engine.js';

test('stub engine satisfies the CLI compatibility guard', () => {
  assert.doesNotThrow(() => assertEngineCompatible(createStubEngine()));
});

test('apiVersion mismatch is rejected', () => {
  const e = { ...createStubEngine(), apiVersion: 2 };
  assert.throws(() => assertEngineCompatible(e), /API version mismatch/);
});

test('missing methods are reported', () => {
  const e = { ...createStubEngine(), getBattle: undefined, auth: {} };
  assert.throws(
    () => assertEngineCompatible(e),
    (err) => {
      assert.match(err.message, /getBattle/);
      assert.match(err.message, /auth\.login/);
      return true;
    },
  );
});

test('unknown COMMITQUEST_ENGINE / scenario → CQ_USAGE', async () => {
  await assert.rejects(loadEngine({ env: { COMMITQUEST_ENGINE: 'mock' } }), { code: 'CQ_USAGE' });
  await assert.rejects(loadEngine({ env: { COMMITQUEST_ENGINE: 'fake', COMMITQUEST_FAKE_SCENARIO: 'x' } }), {
    code: 'CQ_USAGE',
  });
});

// Until Person A delivers src/engine/**, loading must fail with a clear,
// typed error rather than a raw ERR_MODULE_NOT_FOUND.
const realExists = existsSync(new URL('../../../src/engine/index.js', import.meta.url));
const fakeExists = existsSync(new URL('../../../src/engine/testing/fake-engine.js', import.meta.url));

test('missing real engine → typed CQ_UNKNOWN with hint', { skip: realExists }, async () => {
  await assert.rejects(loadEngine({ env: {} }), (err) => {
    assert.equal(err.code, 'CQ_UNKNOWN');
    assert.match(err.hint, /COMMITQUEST_ENGINE=fake/);
    return true;
  });
});

test('missing fake engine → typed CQ_UNKNOWN', { skip: fakeExists }, async () => {
  await assert.rejects(loadEngine({ env: { COMMITQUEST_ENGINE: 'fake' } }), { code: 'CQ_UNKNOWN' });
});

test('fake engine (when delivered) passes the compatibility guard', { skip: !fakeExists }, async () => {
  const engine = await loadEngine({ env: { COMMITQUEST_ENGINE: 'fake' } });
  assert.equal(engine.apiVersion, 1);
});
