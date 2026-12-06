// @ts-check
import { SYNC_MODES } from '../../shared/event-kinds.js';
import { intInRange, oneOf } from '../validate.js';

/**
 * `commitquest sync` → engine.sync (FR-SYNC). Idempotency is the engine's job.
 * Progress rendering (onProgress → buildSyncView) is UX work, not wired yet.
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('sync')
    .description('Fetch new GitHub activity and award XP (safe to repeat)')
    .option('--mode <mode>', `sync mode: ${SYNC_MODES.join(' | ')} (default incremental)`, oneOf(SYNC_MODES))
    .option('--backfill-days <n>', 'days of contribution history for backfill (0-365)', intInRange(0, 365))
    .option('--include-private', 'include private activity (requires the repo scope)')
    .option('--force', 'ignore the HTTP cache (ETag) and refetch');

  define(cmd, async ({ opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').SyncInput} */
    const input = {};
    if (opts.mode) input.mode = opts.mode;
    if (opts.backfillDays !== undefined) input.backfillDays = opts.backfillDays;
    if (opts.includePrivate) input.includePrivate = true;
    if (opts.force) input.force = true;
    return { view: 'sync', data: await engine.sync(input) };
  });
}
