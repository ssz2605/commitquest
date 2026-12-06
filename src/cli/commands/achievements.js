// @ts-check
import { usageError } from '../errors.js';
import { contentId } from '../validate.js';

/**
 * `commitquest achievements [id]` → listAchievements / getAchievement.
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('achievements')
    .description('List achievements, or show one by id')
    .argument('[id]', 'achievement id', contentId('achievement'))
    .option('--unlocked', 'only unlocked achievements')
    .option('--locked', 'only locked achievements');

  define(cmd, async ({ args, opts, ctx }) => {
    if (opts.unlocked && opts.locked) throw usageError('Use either --unlocked or --locked, not both.');
    const engine = await ctx.engine();
    if (args[0]) {
      if (opts.unlocked || opts.locked) throw usageError('Filters cannot be combined with an achievement id.');
      return { view: 'achievement', data: await engine.getAchievement(args[0]) };
    }
    /** @type {import('../../shared/contracts.js').AchievementListInput} */
    const input = {};
    if (opts.unlocked) input.unlocked = true;
    if (opts.locked) input.unlocked = false;
    return { view: 'achievements', data: await engine.listAchievements(input) };
  });
}
