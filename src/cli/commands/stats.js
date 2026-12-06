// @ts-check
import { intInRange } from '../validate.js';

/** `commitquest stats` → engine.getStats (FR-UI-2). @type {import('./types.js').RegisterCommand} */
export function register(program, define) {
  const cmd = program
    .command('stats')
    .description('Show your stat breakdown')
    .option('--explain', 'include the formula and inputs behind each stat')
    .option('--window <days>', 'rolling window in days (1-365, default 30)', intInRange(1, 365));

  define(cmd, async ({ opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').StatsInput} */
    const input = {};
    if (opts.explain) input.explain = true;
    if (opts.window !== undefined) input.windowDays = opts.window;
    return { view: 'stats', data: await engine.getStats(input) };
  });
}
