// @ts-check
import { isCommitQuestError } from '../../shared/errors.js';
import { redactString } from '../redact.js';

/** Auto-sync failures that should not block showing cached data. */
const RECOVERABLE_SYNC_ERRORS = new Set([
  'CQ_NETWORK',
  'CQ_RATE_LIMIT',
  'CQ_GITHUB_ERROR',
  'CQ_LOCKED',
  'CQ_AUTH_MISSING',
  'CQ_AUTH_INVALID',
  'CQ_SCOPE_MISSING',
]);

/**
 * `commitquest` / `commitquest dashboard` → getDashboard (MODULE_CONTRACTS.md §5).
 * PRD §10: auto-sync if stale + TTY. Applied only in interactive mode and
 * when `config.sync.auto` is true; recoverable failures fall back to cache.
 * @type {import('./types.js').CommandHandler}
 */
export async function dashboardHandler({ ctx }) {
  const engine = await ctx.engine();
  let data = await engine.getDashboard();
  if (ctx.caps.interactive && data.sync?.stale) {
    const config = await engine.getConfig();
    if (config?.sync?.auto) {
      try {
        await engine.sync({});
        data = await engine.getDashboard();
      } catch (err) {
        if (!isCommitQuestError(err) || !RECOVERABLE_SYNC_ERRORS.has(err.code)) throw err;
        ctx.warn(`Auto-sync skipped (${err.code}): ${redactString(err.message, ctx.env)} Showing cached data.`);
      }
    }
  }
  return { view: 'dashboard', data };
}

/** @type {import('./types.js').RegisterCommand} */
export function register(program, define) {
  define(program.command('dashboard').description('Show your character dashboard (default command)'), dashboardHandler);
}
