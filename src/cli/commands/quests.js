// @ts-check
import { QUEST_STATUSES } from '../../shared/event-kinds.js';
import { contentId, oneOf, periodKey } from '../validate.js';

/**
 * `commitquest quests [list]` → listQuests; `quests claim <id>` → claimQuest
 * (FR-QUEST, FR-JSON-2 dry-run). Claim validity is decided by the engine.
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const quests = program.command('quests').description('View and claim quests');

  const list = quests
    .command('list', { isDefault: true })
    .description('Show the quest board (default)')
    .option('--type <type>', 'filter by quest type (e.g. daily, weekly)')
    .option('--status <status>', `filter: ${QUEST_STATUSES.join(' | ')}`, oneOf(QUEST_STATUSES))
    .option('--all', 'include locked quests');

  define(list, async ({ opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').QuestListInput} */
    const input = {};
    if (opts.type) input.type = String(opts.type).trim().toLowerCase();
    if (opts.status) input.status = opts.status;
    if (opts.all) input.includeLocked = true;
    return { view: 'quests', data: await engine.listQuests(input) };
  });

  const claim = quests
    .command('claim')
    .description('Claim the reward for a completed quest')
    .argument('<id>', 'quest id', contentId('quest'))
    .option('--period <key>', 'quest period key (default: current period)', periodKey)
    .option('--dry-run', 'show the would-be result without saving');

  define(claim, async ({ args, opts, ctx }) => {
    const engine = await ctx.engine();
    /** @type {import('../../shared/contracts.js').ClaimQuestInput} */
    const input = { questId: args[0] };
    if (opts.period) input.periodKey = opts.period;
    if (opts.dryRun) input.dryRun = true;
    return { view: 'quest-claim', data: await engine.claimQuest(input) };
  });
}
