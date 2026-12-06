// @ts-check
import { BATTLE_OUTCOMES } from '../../shared/event-kinds.js';
import { usageError } from '../errors.js';
import { intInRange, journalId, oneOf } from '../validate.js';

/**
 * `commitquest battles [id]` → listBattles / getBattle (FR-BATTLE).
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('battles')
    .description('List recent battles, or replay one by id')
    .argument('[id]', 'battle id', journalId)
    .option('--limit <n>', 'number of battles to list (1-200, default 10)', intInRange(1, 200))
    .option('--outcome <outcome>', `filter: ${BATTLE_OUTCOMES.join(' | ')}`, oneOf(BATTLE_OUTCOMES));

  define(cmd, async ({ args, opts, ctx }) => {
    const engine = await ctx.engine();
    if (args[0]) {
      if (opts.limit !== undefined || opts.outcome) {
        throw usageError('--limit/--outcome cannot be combined with a battle id.');
      }
      return { view: 'battle', data: await engine.getBattle(args[0]) };
    }
    /** @type {import('../../shared/contracts.js').BattleListInput} */
    const input = {};
    if (opts.limit !== undefined) input.limit = opts.limit;
    if (opts.outcome) input.outcome = opts.outcome;
    return { view: 'battles', data: await engine.listBattles(input) };
  });
}
