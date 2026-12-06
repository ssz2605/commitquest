// @ts-check
import { githubUsername, intInRange } from '../validate.js';

/**
 * `commitquest init` → engine.init (FR-INIT-1, FR-AUTH-5).
 * Non-interactive path only; the clack onboarding (Begin/Demo/Manual) is UX
 * work and is not wired yet. Sync progress is not rendered yet (UX).
 * @type {import('../commands/types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('init')
    .description('Create your character from your GitHub activity')
    .option('--demo', 'create an offline demo character (no network, no token)')
    .option('--username <login>', 'GitHub username (default: the authenticated user)', githubUsername)
    .option('--backfill-days <n>', 'days of contribution history to import (0-365, default 90)', intInRange(0, 365))
    .option('--include-private', 'include private activity (requires the repo scope)')
    .option('--force', 'overwrite existing local game state');

  define(cmd, async ({ opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').InitInput} */
    const input = {};
    if (opts.demo) input.demo = true;
    if (opts.username) input.username = opts.username;
    if (opts.backfillDays !== undefined) input.backfillDays = opts.backfillDays;
    if (opts.includePrivate) input.includePrivate = true;
    if (opts.force) input.overwrite = true;
    return { view: 'init', data: await engine.init(input) };
  });
}
