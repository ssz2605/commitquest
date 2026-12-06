import test from 'node:test';
import assert from 'node:assert/strict';
import { CommitQuestError, EXIT_CODES, ErrorCode, isCommitQuestError } from '../../../src/shared/errors.js';
import { formatErrorText, formatVerbose, fromCommanderError, toErrorDTO } from '../../../src/cli/errors.js';

test('EXIT_CODES match PRD §13 / MODULE_CONTRACTS §4', () => {
  const expected = {
    CQ_USAGE: 2,
    CQ_NOT_INITIALIZED: 5,
    CQ_ALREADY_INITIALIZED: 5,
    CQ_AUTH_MISSING: 3,
    CQ_AUTH_INVALID: 3,
    CQ_SCOPE_MISSING: 3,
    CQ_RATE_LIMIT: 4,
    CQ_NETWORK: 4,
    CQ_GITHUB_ERROR: 4,
    CQ_DATA_CORRUPT: 6,
    CQ_SCHEMA_MIGRATION: 6,
    CQ_CONTENT_INVALID: 1,
    CQ_LOCKED: 1,
    CQ_STATE_CONFLICT: 1,
    CQ_NOT_FOUND: 1,
    CQ_CANCELLED: 130,
    CQ_UNKNOWN: 1,
  };
  assert.deepEqual({ ...EXIT_CODES }, expected);
  assert.deepEqual(Object.keys(ErrorCode).sort(), Object.keys(expected).sort());
});

test('CommitQuestError derives exitCode; unknown code falls back', () => {
  const e = new CommitQuestError('CQ_AUTH_MISSING', 'no token', { hint: 'h' });
  assert.equal(e.exitCode, 3);
  assert.equal(e.hint, 'h');
  assert.equal(new CommitQuestError(/** @type {any} */ ('NOPE'), 'x').code, 'CQ_UNKNOWN');
  assert.ok(isCommitQuestError({ code: 'CQ_LOCKED', message: 'x' }), 'duck-typed');
  assert.ok(!isCommitQuestError(new Error('x')));
});

test('toErrorDTO: typed error, no cause/stack, redacted', () => {
  const token = 'ghp_' + 'a'.repeat(36);
  const err = new CommitQuestError('CQ_AUTH_INVALID', `bad token ${token}`, {
    hint: 'relogin',
    details: { status: 401, token, nested: { url: `x?t=${token}` } },
    cause: new Error('inner'),
  });
  const dto = toErrorDTO(err, {});
  assert.equal(dto.code, 'CQ_AUTH_INVALID');
  assert.equal(dto.exitCode, 3);
  assert.equal(dto.hint, 'relogin');
  const json = JSON.stringify(dto);
  assert.ok(!json.includes(token));
  assert.ok(!json.includes('inner'));
  assert.ok(!('cause' in dto));
});

test('toErrorDTO: unexpected errors → CQ_UNKNOWN exit 1', () => {
  const dto = toErrorDTO(new TypeError('boom'), {});
  assert.equal(dto.code, 'CQ_UNKNOWN');
  assert.equal(dto.exitCode, 1);
  assert.match(dto.message, /boom/);
  assert.ok(dto.hint);
  assert.equal(toErrorDTO('str', {}).code, 'CQ_UNKNOWN');
});

test('toErrorDTO redacts env token values', () => {
  const dto = toErrorDTO(new CommitQuestError('CQ_NETWORK', 'failed with s3cretvalue123'), {
    GITHUB_TOKEN: 's3cretvalue123',
  });
  assert.ok(!dto.message.includes('s3cretvalue123'));
});

test('formatErrorText is plain and includes code + hint', () => {
  const s = formatErrorText({ code: 'CQ_LOCKED', message: 'busy', hint: 'wait', exitCode: 1 });
  assert.equal(s, 'Error: busy (CQ_LOCKED)\nHint: wait\n');
  assert.ok(!/\u001b\[/.test(s));
});

test('formatVerbose prints cause chain, redacted', () => {
  const token = 'gho_' + 'b'.repeat(36);
  const err = new Error('outer', { cause: new Error(`inner ${token}`) });
  const s = formatVerbose(err, {});
  assert.match(s, /caused by/);
  assert.ok(!s.includes(token));
});

test('fromCommanderError: help/version are not errors; others → CQ_USAGE', () => {
  assert.equal(fromCommanderError({ code: 'commander.helpDisplayed', message: '' }, 'cq'), null);
  assert.equal(fromCommanderError({ code: 'commander.version', message: '' }, 'cq'), null);
  const e = fromCommanderError(
    { code: 'commander.unknownOption', message: "error: unknown option '--x'" },
    'commitquest stats',
  );
  assert.equal(e?.code, 'CQ_USAGE');
  assert.equal(e?.exitCode, 2);
  assert.equal(e?.message, "unknown option '--x'");
  assert.match(e?.hint ?? '', /commitquest stats --help/);
});
