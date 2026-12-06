// @ts-check
import { STATUS_PERIODS } from '../../shared/event-kinds.js';
import { oneOf } from '../validate.js';

/** `commitquest status` → engine.getStatus (FR-UI-2). @type {import('./types.js').RegisterCommand} */
export function register(program, define) {
  const cmd = program
    .command('status')
    .description('Summarize your activity for a period')
    .option('--period <period>', `${STATUS_PERIODS.join(' | ')} (default week)`, oneOf(STATUS_PERIODS));

  define(cmd, async ({ opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').StatusInput} */
    const input = {};
    if (opts.period) input.period = /** @type {any} */ (opts.period);
    return { view: 'status', data: await engine.getStatus(input) };
  });
}
