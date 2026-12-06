// @ts-check
/**
 * TEMPORARY Person B stub engine for CLI tests (TWO_PERSON_WORK_SPLIT.md §7:
 * "B can then delete any temporary local stub"). It is NOT the fake engine:
 * Person A owns `src/engine/testing/fake-engine.js` (MODULE_CONTRACTS.md §7).
 * Delete this file once that lands and point tests at COMMITQUEST_ENGINE=fake.
 *
 * Contains no game rules: values are canned, DTO-shaped fixtures. Mutations
 * only toggle flags so the CLI's mutation paths and error mapping can be tested.
 */
import { CommitQuestError } from '../../src/shared/errors.js';
import { ENGINE_API_VERSION } from '../../src/shared/contracts.js';

const NOW = '2026-12-06T10:00:00.000Z';

/** @returns {import('../../src/shared/contracts.js').CoverageDTO} */
const coverage = () => ({
  mode: 'event',
  eventWindowDays: 30,
  backfillDays: 90,
  earliestEventAt: '2026-11-06T00:00:00.000Z',
  backfillThrough: '2026-11-05',
  privateIncluded: false,
  lastFullSyncAt: NOW,
  labels: { events: 'event', backfill: 'aggregate' },
});

/** @returns {import('../../src/shared/contracts.js').ItemDTO} */
const lens = () => ({
  id: 'debuggers-lens',
  name: "Debugger's Lens",
  description: 'Reveals hidden bugs.',
  rarity: 'rare',
  slot: 'trinket',
  statBonus: { int: 3 },
  effects: [],
  flavor: null,
  unique: true,
});

/** @returns {import('../../src/shared/contracts.js').AchievementDTO} */
const firstBlood = () => ({
  id: 'first-blood',
  name: 'First Blood',
  description: 'Merge your first PR.',
  hidden: false,
  unlocked: true,
  unlockedAt: '2026-11-20T12:00:00.000Z',
  progress: { current: 1, target: 1 },
  reward: { xp: 50, itemId: null },
});

/** @returns {import('../../src/shared/contracts.js').BattleSummaryDTO} */
const battleSummary = () => ({
  id: 'battle:PR_kwDOAAA1',
  occurredAt: '2026-12-01T09:00:00.000Z',
  monsterName: 'Null Pointer Phantom',
  tier: 'medium',
  outcome: 'win',
  pullRequestTitle: 'Fix race in cache',
  repository: 'acme/widgets',
  xpEarned: 40,
  itemId: null,
});

/**
 * @param {boolean} claimed
 * @returns {import('../../src/shared/contracts.js').QuestDTO}
 */
const quest = (claimed) => ({
  id: 'review-a-pr',
  title: 'Second Pair of Eyes',
  description: 'Review one pull request.',
  type: 'daily',
  status: claimed ? 'claimed' : 'completed',
  progress: { current: 1, target: 1, percent: 100 },
  objectives: [{ metric: 'reviews', current: 1, target: 1 }],
  reward: { xp: 30, itemId: null },
  periodKey: '2026-12-06',
  expiresAt: '2026-12-07T00:00:00.000Z',
  claimable: !claimed,
  claimedAt: claimed ? NOW : null,
});

/** @returns {import('../../src/shared/contracts.js').CharacterDTO} */
const character = () => ({
  username: 'octo-dev',
  className: 'Backend Mage',
  classId: 'backend-mage',
  classProvisional: false,
  level: 7,
  xp: { total: 2400, currentLevelXp: 2152, nextLevelXp: 2644, intoLevel: 248, span: 492, percent: 50 },
  stats: {
    str: { base: 8, bonus: 0, effective: 8 },
    int: { base: 12, bonus: 3, effective: 15 },
    dex: { base: 9, bonus: 0, effective: 9 },
    con: { base: 10, bonus: 0, effective: 10 },
  },
  streak: {
    currentDays: 5,
    longestDays: 12,
    multiplier: 1.25,
    lastActiveDate: '2026-12-06',
    timezone: 'UTC',
    activeToday: true,
    label: 'On fire',
  },
  buffs: [],
  equipped: [{ slot: 'trinket', itemId: 'debuggers-lens', name: "Debugger's Lens", rarity: 'rare' }],
  achievements: { unlocked: 1, total: 4, recent: [firstBlood()] },
  season: { id: '2026-Q4', start: '2026-10-01', end: '2026-12-31' },
  coverage: coverage(),
  updatedAt: NOW,
});

/** @returns {import('../../src/shared/contracts.js').ConfigDTO} */
const defaultConfig = () => ({
  schemaVersion: 1,
  username: 'octo-dev',
  timezone: 'system',
  scope: { includePrivate: false, repos: { mode: 'all', list: [] } },
  backfill: { days: 90 },
  sync: { auto: true, staleAfterMinutes: 60, maxPages: 3 },
  gameplay: {
    streakActivity: 'any',
    commitDailySoftCap: 20,
    commitDailyHardCap: 40,
    focusedAt: 7,
    maxStreakMultiplier: 2,
  },
  display: { color: 'auto', unicode: 'auto', animation: true, width: 'auto' },
});

/**
 * @param {Record<string, any>} target
 * @param {Record<string, any>} patch
 */
function deepMerge(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in target)) throw new CommitQuestError('CQ_USAGE', `Unknown config key "${k}".`);
    if (v && typeof v === 'object' && !Array.isArray(v)) deepMerge(target[k], v);
    else target[k] = v;
  }
}

/**
 * @param {{ scenario?: 'new'|'mid-game', stale?: boolean }} [options]
 */
export function createStubEngine(options = {}) {
  let initialized = options.scenario !== 'new';
  let stale = Boolean(options.stale);
  let synced = 0;
  let questClaimed = false;
  let lensEquipped = true;
  const config = defaultConfig();
  /** @type {string[]} */
  const queue = [];
  /** @type {{ method: string, input: unknown }[]} */
  const calls = [];

  /**
   * @param {string} method
   * @param {unknown} [input]
   * @param {{ preInit?: boolean }} [opts]
   */
  const enter = (method, input, opts = {}) => {
    calls.push({ method, input: input === undefined ? undefined : structuredClone(stripFns(input)) });
    const next = queue.shift();
    if (next) throw new CommitQuestError(/** @type {any} */ (next), `Injected ${next}`, { hint: 'injected by stub' });
    if (!opts.preInit && !initialized) {
      throw new CommitQuestError('CQ_NOT_INITIALIZED', 'No character yet.', { hint: 'Run `commitquest init`.' });
    }
  };

  /** @returns {import('../../src/shared/contracts.js').InventoryDTO} */
  const inventory = () => ({
    items: [
      {
        item: lens(),
        quantity: 1,
        acquiredAt: '2026-11-21T00:00:00.000Z',
        equippedIn: lensEquipped ? 'trinket' : null,
        source: 'battle',
      },
    ],
    equipped: { weapon: null, offhand: null, head: null, body: null, trinket: lensEquipped ? lens() : null },
    slots: ['weapon', 'offhand', 'head', 'body', 'trinket'],
    capacity: 50,
    used: 1,
  });

  /** @returns {import('../../src/shared/contracts.js').SyncResult} */
  const syncResult = () => {
    const first = synced === 0;
    synced += 1;
    stale = false;
    return {
      runId: `run-${synced}`,
      startedAt: NOW,
      finishedAt: NOW,
      fetched: { events: first ? 12 : 0, contributionDays: first ? 90 : 0, pages: 1 },
      newActivities: first ? 12 : 0,
      duplicatesSkipped: first ? 0 : 12,
      xpAwarded: first ? 180 : 0,
      levelUps: [],
      battles: [],
      achievements: [],
      items: [],
      questsCompleted: [],
      character: character(),
      coverage: coverage(),
    };
  };

  /** @type {import('../../src/shared/contracts.js').Engine & { failNext(code: string): void, calls: typeof calls }} */
  const engine = {
    apiVersion: ENGINE_API_VERSION,
    calls,
    failNext(code) {
      queue.push(code);
    },

    async init(input) {
      enter('init', input, { preInit: true });
      if (initialized && !input.overwrite) {
        throw new CommitQuestError('CQ_ALREADY_INITIALIZED', 'A character already exists.', {
          hint: 'Use --force to overwrite.',
        });
      }
      initialized = true;
      return { ...syncResult(), created: true };
    },
    async sync(input) {
      enter('sync', input);
      return syncResult();
    },
    async getDashboard() {
      enter('getDashboard');
      return {
        character: character(),
        recentActivity: [
          {
            id: 'act:1',
            kind: 'pr_merged',
            repository: 'acme/widgets',
            title: 'Fix race in cache',
            occurredAt: '2026-12-01T09:00:00.000Z',
            localDate: '2026-12-01',
            xpAwarded: 60,
            coverage: 'event',
          },
        ],
        lastBattle: battleSummary(),
        quests: { daily: [quest(questClaimed)], weekly: [] },
        sync: { lastSyncAt: stale ? '2026-12-05T00:00:00.000Z' : NOW, stale, staleAfterMinutes: 60 },
        hints: [],
      };
    },
    async getProfile() {
      enter('getProfile');
      return character();
    },
    async getStats(input) {
      enter('getStats', input);
      return {
        stats: [
          {
            key: 'int',
            label: 'Intelligence',
            value: 15,
            base: 12,
            bonus: 3,
            formula: 'reviews*0.5',
            inputs: { reviews: 24 },
            descriptor: 'Sharp',
          },
        ],
        totals: {
          commits: 120,
          prsOpened: 14,
          prsMerged: 11,
          reviews: 24,
          issuesClosed: 6,
          repos: 4,
          xp: 2400,
          battlesWon: 9,
        },
        window: { from: '2026-11-06', to: '2026-12-06' },
      };
    },
    async getStatus(input) {
      enter('getStatus', input);
      return {
        period: { from: '2026-11-30', to: '2026-12-06', label: input?.period ?? 'week' },
        totals: {
          commits: 20,
          prsOpened: 3,
          prsMerged: 2,
          reviews: 5,
          issuesOpened: 1,
          issuesClosed: 2,
          repos: 2,
          xpEarned: 310,
          battlesWon: 2,
          battlesLost: 0,
          questsCompleted: 3,
        },
        deltas: null,
        streak: character().streak,
        level: 7,
        coverage: coverage(),
        generatedAt: NOW,
      };
    },
    async listQuests(input) {
      enter('listQuests', input);
      return [quest(questClaimed)];
    },
    async getQuest(id, input) {
      enter('getQuest', { id, ...input });
      if (id !== 'review-a-pr') throw new CommitQuestError('CQ_NOT_FOUND', `Quest "${id}" not found.`);
      return quest(questClaimed);
    },
    async listInventory() {
      enter('listInventory');
      return inventory();
    },
    async getItem(id) {
      enter('getItem', { id });
      if (id !== 'debuggers-lens') throw new CommitQuestError('CQ_NOT_FOUND', `Item "${id}" not found.`);
      return lens();
    },
    async listAchievements(input) {
      enter('listAchievements', input);
      return [firstBlood()];
    },
    async getAchievement(id) {
      enter('getAchievement', { id });
      if (id !== 'first-blood') throw new CommitQuestError('CQ_NOT_FOUND', `Achievement "${id}" not found.`);
      return firstBlood();
    },
    async listBattles(input) {
      enter('listBattles', input);
      return [battleSummary()];
    },
    async getBattle(id) {
      enter('getBattle', { id });
      if (id !== battleSummary().id) throw new CommitQuestError('CQ_NOT_FOUND', `Battle "${id}" not found.`);
      return {
        id,
        occurredAt: battleSummary().occurredAt,
        pullRequest: {
          number: 42,
          title: 'Fix race in cache',
          repository: 'acme/widgets',
          nodeId: 'PR_kwDOAAA1',
          linesAdded: 120,
          linesRemoved: 30,
          filesChanged: 5,
          languages: ['JavaScript'],
        },
        challenge: { score: 42, tier: 'medium', factors: { size: 20, files: 10, reviews: 8, languageDiversity: 4 } },
        monster: { id: 'null-pointer-phantom', name: 'Null Pointer Phantom', tier: 'medium', maxHp: 40 },
        player: { maxHp: 60, attack: 12, defense: 6, critChance: 0.1 },
        rounds: [
          { n: 1, attacker: 'player', damage: 40, crit: true, playerHp: 60, monsterHp: 0, text: 'Critical hit!' },
        ],
        outcome: 'win',
        rewards: { xp: 40, itemId: null, achievementIds: [] },
        seed: 123456,
        rulesVersion: 1,
      };
    },
    async claimQuest(input) {
      enter('claimQuest', input);
      if (input.questId !== 'review-a-pr')
        throw new CommitQuestError('CQ_NOT_FOUND', `Quest "${input.questId}" not found.`);
      if (questClaimed) throw new CommitQuestError('CQ_STATE_CONFLICT', 'Quest already claimed for this period.');
      if (input.dryRun) return quest(true);
      questClaimed = true;
      return quest(true);
    },
    async equipItem(input) {
      enter('equipItem', input);
      if (input.itemId !== 'debuggers-lens')
        throw new CommitQuestError('CQ_NOT_FOUND', `You do not own "${input.itemId}".`);
      if (input.slot && input.slot !== 'trinket')
        throw new CommitQuestError('CQ_STATE_CONFLICT', `"${input.itemId}" cannot be equipped in ${input.slot}.`);
      lensEquipped = true;
      return inventory();
    },
    async unequipItem(input) {
      enter('unequipItem', input);
      if (input.slot === 'trinket') lensEquipped = false;
      return inventory();
    },
    auth: {
      async status() {
        enter('auth.status', undefined, { preInit: true });
        return {
          authenticated: true,
          method: 'env',
          username: 'octo-dev',
          scopes: [],
          rateLimit: { limit: 5000, remaining: 4990, resetAt: NOW, resource: 'core' },
        };
      },
      async login(input) {
        enter('auth.login', input, { preInit: true });
        return {
          authenticated: true,
          method: input?.useKeychain === false ? 'env' : 'keychain',
          username: 'octo-dev',
          scopes: [],
          rateLimit: null,
        };
      },
      async logout() {
        enter('auth.logout', undefined, { preInit: true });
        return { authenticated: false, method: 'none', username: null, scopes: [], rateLimit: null };
      },
    },
    async getConfig() {
      enter('getConfig', undefined, { preInit: true });
      return structuredClone(config);
    },
    async updateConfig(patch) {
      enter('updateConfig', patch, { preInit: true });
      deepMerge(config, patch);
      return structuredClone(config);
    },
    async doctor() {
      enter('doctor', undefined, { preInit: true });
      return {
        ok: true,
        checks: [{ id: 'auth', status: 'pass', message: 'Authenticated as octo-dev' }],
        environment: { node: '22.0.0', os: 'test', terminal: 'test', color: false, unicode: true, tty: false },
        auth: { method: 'env', username: 'octo-dev', scopes: [] },
        rateLimit: { limit: 5000, remaining: 4990, resetAt: NOW, resource: 'core' },
        storage: {
          dataDir: '/tmp/cq/data',
          configDir: '/tmp/cq/config',
          writable: true,
          journalBytes: 1024,
          lastSeq: 12,
        },
        coverage: coverage(),
      };
    },
    async exportData() {
      enter('exportData');
      return { path: '/tmp/cq/export.json', bytes: 2048, createdAt: NOW };
    },
  };
  return engine;
}

/** @param {unknown} v */
function stripFns(v) {
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== 'function'));
}
