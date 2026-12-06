import test from 'node:test';
import assert from 'node:assert/strict';
import { EXIT_CODES } from '../../../src/shared/errors.js';
import { createStubEngine } from '../../support/stub-engine.js';
import { hasAnsi, runInProcess } from '../../support/run-cli.js';

/** Last engine call recorded by the stub. */
const lastCall = (engine) => engine.calls[engine.calls.length - 1];

// argv → the ONE engine call it must make, with the exact contract input.
const ROUTES = [
  { argv: [], method: 'getDashboard' },
  { argv: ['dashboard'], method: 'getDashboard' },
  { argv: ['init', '--demo'], method: 'init', input: { demo: true }, scenario: 'new' },
  {
    argv: ['init', '--username', 'octo-dev', '--backfill-days', '30', '--include-private', '--force'],
    method: 'init',
    input: { username: 'octo-dev', backfillDays: 30, includePrivate: true, overwrite: true },
  },
  { argv: ['sync'], method: 'sync', input: {} },
  {
    argv: ['sync', '--mode', 'backfill', '--backfill-days', '365', '--include-private', '--force'],
    method: 'sync',
    input: { mode: 'backfill', backfillDays: 365, includePrivate: true, force: true },
  },
  { argv: ['profile'], method: 'getProfile' },
  { argv: ['stats'], method: 'getStats', input: {} },
  { argv: ['stats', '--explain', '--window', '7'], method: 'getStats', input: { explain: true, windowDays: 7 } },
  { argv: ['status'], method: 'getStatus', input: {} },
  { argv: ['status', '--period', 'month'], method: 'getStatus', input: { period: 'month' } },
  { argv: ['quests'], method: 'listQuests', input: {} },
  {
    argv: ['quests', 'list', '--type', 'Daily', '--status', 'active', '--all'],
    method: 'listQuests',
    input: { type: 'daily', status: 'active', includeLocked: true },
  },
  { argv: ['quests', 'claim', 'review-a-pr'], method: 'claimQuest', input: { questId: 'review-a-pr' } },
  {
    argv: ['quests', 'claim', 'review-a-pr', '--period', '2026-12-06', '--dry-run'],
    method: 'claimQuest',
    input: { questId: 'review-a-pr', periodKey: '2026-12-06', dryRun: true },
  },
  { argv: ['inventory'], method: 'listInventory' },
  { argv: ['inventory', 'list'], method: 'listInventory' },
  { argv: ['inventory', 'inspect', 'debuggers-lens'], method: 'getItem', input: { id: 'debuggers-lens' } },
  { argv: ['inventory', 'equip', 'debuggers-lens'], method: 'equipItem', input: { itemId: 'debuggers-lens' } },
  {
    argv: ['inventory', 'equip', 'debuggers-lens', '--slot', 'trinket'],
    method: 'equipItem',
    input: { itemId: 'debuggers-lens', slot: 'trinket' },
  },
  { argv: ['inventory', 'unequip', 'trinket'], method: 'unequipItem', input: { slot: 'trinket' } },
  { argv: ['achievements'], method: 'listAchievements', input: {} },
  { argv: ['achievements', '--unlocked'], method: 'listAchievements', input: { unlocked: true } },
  { argv: ['achievements', '--locked'], method: 'listAchievements', input: { unlocked: false } },
  { argv: ['achievements', 'first-blood'], method: 'getAchievement', input: { id: 'first-blood' } },
  { argv: ['battles'], method: 'listBattles', input: {} },
  {
    argv: ['battles', '--limit', '200', '--outcome', 'win'],
    method: 'listBattles',
    input: { limit: 200, outcome: 'win' },
  },
  { argv: ['battles', 'battle:PR_kwDOAAA1'], method: 'getBattle', input: { id: 'battle:PR_kwDOAAA1' } },
  { argv: ['auth', 'status'], method: 'auth.status' },
  { argv: ['auth', 'login'], method: 'auth.login', input: {} },
  { argv: ['auth', 'login', '--no-keychain'], method: 'auth.login', input: { useKeychain: false } },
  { argv: ['auth', 'logout'], method: 'auth.logout' },
  { argv: ['config'], method: 'getConfig' },
  { argv: ['config', 'get'], method: 'getConfig' },
  { argv: ['config', 'get', 'sync.auto'], method: 'getConfig' },
  { argv: ['config', 'set', 'sync.auto', 'false'], method: 'updateConfig', input: { sync: { auto: false } } },
  { argv: ['doctor'], method: 'doctor' },
  { argv: ['export'], method: 'exportData' },
];

for (const route of ROUTES) {
  test(`routes \`${route.argv.join(' ') || '(none)'}\` → ${route.method}`, async () => {
    const engine = createStubEngine({ scenario: route.scenario });
    const r = await runInProcess([...route.argv, '--json'], { engine });
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const body = JSON.parse(r.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.error, null);
    assert.equal(body.meta.schemaVersion, 1);
    assert.equal(engine.calls.length, 1, 'exactly one engine call');
    assert.equal(lastCall(engine).method, route.method);
    if ('input' in route) assert.deepEqual(lastCall(engine).input, route.input);
    assert.equal(hasAnsi(r.stdout), false);
    assert.equal(r.stderr, '');
  });
}

test('config get <key> returns { key, value }', async () => {
  const r = await runInProcess(['config', 'get', 'backfill.days', '--json']);
  assert.deepEqual(JSON.parse(r.stdout).data, { key: 'backfill.days', value: 90 });
});

test('every contract error code maps to its exit code (JSON + plain)', async () => {
  for (const [code, exit] of Object.entries(EXIT_CODES)) {
    const engine = createStubEngine();
    engine.failNext(code);
    const json = await runInProcess(['profile', '--json'], { engine });
    assert.equal(json.code, exit, code);
    const body = JSON.parse(json.stdout);
    assert.equal(body.ok, false);
    assert.equal(body.data, null);
    assert.deepEqual(body.error, { code, message: `Injected ${code}`, hint: 'injected by stub', exitCode: exit });

    const engine2 = createStubEngine();
    engine2.failNext(code);
    const plain = await runInProcess(['profile'], { engine: engine2 });
    assert.equal(plain.code, exit, code);
    assert.equal(plain.stdout, '', 'errors go to stderr in human modes');
    assert.match(plain.stderr, new RegExp(`\\(${code}\\)`));
  }
});

test('uninitialized read → exit 5 with init hint', async () => {
  const r = await runInProcess(['dashboard', '--json'], { engine: createStubEngine({ scenario: 'new' }) });
  assert.equal(r.code, 5);
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_NOT_INITIALIZED');
});

test('mutation conflict: second quest claim → CQ_STATE_CONFLICT exit 1', async () => {
  const engine = createStubEngine();
  assert.equal((await runInProcess(['quests', 'claim', 'review-a-pr', '--json'], { engine })).code, 0);
  const second = await runInProcess(['quests', 'claim', 'review-a-pr', '--json'], { engine });
  assert.equal(second.code, 1);
  assert.equal(JSON.parse(second.stdout).error.code, 'CQ_STATE_CONFLICT');
});

test('init on existing state → exit 5', async () => {
  const r = await runInProcess(['init', '--demo', '--json']);
  assert.equal(r.code, 5);
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_ALREADY_INITIALIZED');
});

const USAGE_CASES = [
  ['stats', '--window', '0'],
  ['status', '--period', 'year'],
  ['sync', '--mode', 'turbo'],
  ['init', '--backfill-days', '366'],
  ['init', '--username', '-bad-'],
  ['quests', 'claim'],
  ['quests', 'claim', '../../etc/passwd'],
  ['quests', 'claim', 'review-a-pr', '--period', 'today'],
  ['inventory', 'unequip', 'cape'],
  ['inventory', 'equip', 'x', '--slot', 'cape'],
  ['battles', '--limit', '201'],
  ['battles', 'battle:1', '--limit', '5'],
  ['achievements', '--locked', '--unlocked'],
  ['achievements', 'first-blood', '--locked'],
  ['config', 'set', 'auth.token', 'x'],
  ['config', 'set', 'schemaVersion', '2'],
  ['config', 'get', 'nope.key'],
  ['config', 'set', 'onlykey'],
  ['doctor', '--repair'],
  ['doctor', '--redact'],
  ['export', '--out', 'x.json'],
  ['profile', '--bogus'],
  ['bogus'],
];

for (const argv of USAGE_CASES) {
  test(`usage error: \`${argv.join(' ')}\` → CQ_USAGE exit 2`, async () => {
    const r = await runInProcess([...argv, '--json']);
    assert.equal(r.code, 2, r.stdout + r.stderr);
    const body = JSON.parse(r.stdout);
    assert.equal(body.error.code, 'CQ_USAGE');
    assert.ok(body.error.hint, 'usage errors carry a hint');
    const writes = r.engine.calls.filter((c) => !['getConfig'].includes(c.method));
    assert.deepEqual(writes, [], 'no mutating engine call on usage errors');
  });
}

test('usage hint names the failing command, not option values', async () => {
  const r = await runInProcess(['stats', '--window', '0', '--json']);
  assert.match(JSON.parse(r.stdout).error.hint, /`commitquest stats --help`/);
});

test('group command without subcommand defaults sensibly', async () => {
  const r = await runInProcess(['auth', '--json']);
  assert.equal(r.code, 2, 'auth has no default subcommand');
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_USAGE');
});

test('--help and --version exit 0 and never create the engine', async () => {
  for (const argv of [['--help'], ['-h'], ['quests', '--help'], ['--version'], ['-v']]) {
    const r = await runInProcess(argv);
    assert.equal(r.code, 0, argv.join(' '));
    assert.ok(r.stdout.length > 0);
    assert.equal(r.factoryCalls(), 0, 'engine is lazy');
  }
  const v = await runInProcess(['--version']);
  assert.match(v.stdout.trim(), /^\d+\.\d+\.\d+/);
});

test('help lists every PRD §10 command', async () => {
  const r = await runInProcess(['--help']);
  for (const cmd of [
    'dashboard',
    'init',
    'sync',
    'profile',
    'stats',
    'status',
    'quests',
    'inventory',
    'achievements',
    'battles',
    'auth',
    'config',
    'doctor',
    'export',
  ]) {
    assert.match(r.stdout, new RegExp(`\\n  ${cmd}\\b`), cmd);
  }
  for (const flag of ['--json', '--plain', '--no-color', '--no-animation', '--yes', '--verbose', '--version']) {
    assert.ok(r.stdout.includes(flag), flag);
  }
});

test('human mode (interim) prints data without ANSI; json not wrapped', async () => {
  const r = await runInProcess(['profile', '--plain']);
  assert.equal(r.code, 0);
  assert.equal(hasAnsi(r.stdout), false);
  assert.equal(JSON.parse(r.stdout).username, 'octo-dev');
});

test('dashboard auto-syncs only when interactive + stale + config.sync.auto', async () => {
  const stale = () => createStubEngine({ stale: true });

  let engine = stale();
  await runInProcess([], { engine, isTTY: true });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard', 'getConfig', 'sync', 'getDashboard'],
  );

  engine = stale();
  await runInProcess(['--json'], { engine, isTTY: true });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard'],
    'never in --json',
  );

  engine = stale();
  await runInProcess(['--plain'], { engine, isTTY: true });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard'],
    'never in --plain',
  );

  engine = stale();
  await runInProcess([], { engine, isTTY: false });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard'],
    'never when piped',
  );

  engine = stale();
  await engine.updateConfig({ sync: { auto: false } });
  engine.calls.length = 0;
  await runInProcess([], { engine, isTTY: true });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard', 'getConfig'],
    'respects sync.auto=false',
  );

  engine = createStubEngine();
  await runInProcess([], { engine, isTTY: true });
  assert.deepEqual(
    engine.calls.map((c) => c.method),
    ['getDashboard'],
    'fresh data: no sync',
  );
});

test('dashboard auto-sync network failure falls back to cached data with a warning', async () => {
  const engine = createStubEngine({ stale: true });
  const origSync = engine.sync;
  engine.sync = async (input) => {
    engine.failNext('CQ_NETWORK');
    return origSync(input);
  };
  const r = await runInProcess([], { engine, isTTY: true });
  assert.equal(r.code, 0);
  assert.match(r.stderr, /Warning: Auto-sync skipped \(CQ_NETWORK\)/);
  assert.ok(r.stdout.includes('octo-dev'));
});

test('dashboard auto-sync non-recoverable failure is surfaced', async () => {
  const engine = createStubEngine({ stale: true });
  const origSync = engine.sync;
  engine.sync = async (input) => {
    engine.failNext('CQ_DATA_CORRUPT');
    return origSync(input);
  };
  const r = await runInProcess([], { engine, isTTY: true });
  assert.equal(r.code, 6);
});

test('auth login --with-token reads stdin and never echoes the token', async () => {
  const token = 'ghp_' + 'z'.repeat(36);
  const r = await runInProcess(['auth', 'login', '--with-token', '--json'], { stdin: `${token}\n`, stdinIsTTY: false });
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.deepEqual(lastCall(r.engine).input, { token });
  assert.ok(!r.stdout.includes(token) && !r.stderr.includes(token));
});

test('auth login --with-token validation', async () => {
  const tty = await runInProcess(['auth', 'login', '--with-token', '--json'], { stdinIsTTY: true });
  assert.equal(tty.code, 2, 'refuses to wait on a TTY');
  const empty = await runInProcess(['auth', 'login', '--with-token', '--json'], { stdin: '  \n', stdinIsTTY: false });
  assert.equal(empty.code, 2);
  const two = await runInProcess(['auth', 'login', '--with-token', '--json'], { stdin: 'a b', stdinIsTTY: false });
  assert.equal(two.code, 2);
  assert.ok(!two.stdout.includes('a b'));
});

test('engine errors containing tokens are redacted on every path', async () => {
  const token = 'ghp_' + 'q'.repeat(36);
  const engine = createStubEngine();
  engine.getProfile = async () => {
    const { CommitQuestError } = await import('../../../src/shared/errors.js');
    throw new CommitQuestError('CQ_AUTH_INVALID', `Bad credentials for ${token}`, {
      hint: `token ${token}`,
      details: { header: `Authorization: token ${token}` },
      cause: new Error(token),
    });
  };
  for (const argv of [
    ['profile', '--json'],
    ['profile'],
    ['profile', '--verbose'],
    ['profile', '--json', '--verbose'],
  ]) {
    const r = await runInProcess(argv, { engine });
    assert.equal(r.code, 3);
    assert.ok(!r.stdout.includes(token) && !r.stderr.includes(token), argv.join(' '));
  }
});

test('--verbose prints cause chain to stderr only; JSON stays clean', async () => {
  const engine = createStubEngine();
  engine.getProfile = async () => {
    throw new Error('outer', { cause: new Error('root cause') });
  };
  const r = await runInProcess(['profile', '--json', '--verbose'], { engine });
  assert.equal(r.code, 1);
  const body = JSON.parse(r.stdout);
  assert.equal(body.error.code, 'CQ_UNKNOWN');
  assert.ok(!r.stdout.includes('root cause'));
  assert.match(r.stderr, /caused by: .*root cause/);
});

test('abort signal → CQ_CANCELLED exit 130', async () => {
  const engine = createStubEngine();
  const controller = new AbortController();
  engine.sync = () => {
    setImmediate(() => controller.abort());
    return new Promise(() => {}); // never resolves
  };
  const r = await runInProcess(['sync', '--json'], { engine, signal: controller.signal });
  assert.equal(r.code, 130);
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_CANCELLED');
});

test('engine factory failure is reported as a typed error', async () => {
  const r = await runInProcess(['profile', '--json'], {
    engineFactory: () => {
      throw Object.assign(new Error('nope'), {});
    },
  });
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).error.code, 'CQ_UNKNOWN');
});
