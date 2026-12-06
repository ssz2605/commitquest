// @ts-check
import { SLOTS } from '../../shared/event-kinds.js';
import { contentId, oneOf } from '../validate.js';

/**
 * `commitquest inventory [list|inspect|equip|unequip]` (FR-ITEM/EQUIP).
 * Ownership/slot/unique rules are validated by the engine.
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const inventory = program.command('inventory').description('Manage your items and equipment');

  define(inventory.command('list', { isDefault: true }).description('List your items (default)'), async ({ ctx }) => ({
    view: 'inventory',
    data: await (await ctx.engine()).listInventory(),
  }));

  define(
    inventory.command('inspect').description('Show details for an item').argument('<id>', 'item id', contentId('item')),
    async ({ args, ctx }) => ({ view: 'item', data: await (await ctx.engine()).getItem(args[0]) }),
  );

  define(
    inventory
      .command('equip')
      .description('Equip an item')
      .argument('<id>', 'item id', contentId('item'))
      .option('--slot <slot>', `target slot: ${SLOTS.join(' | ')}`, oneOf(SLOTS)),
    async ({ args, opts, ctx }) => {
      /** @type {import('../../shared/contracts.js').EquipInput} */
      const input = { itemId: args[0] };
      if (opts.slot) input.slot = opts.slot;
      return { view: 'inventory-equip', data: await (await ctx.engine()).equipItem(input) };
    },
  );

  define(
    inventory
      .command('unequip')
      .description('Unequip the item in a slot')
      .argument('<slot>', `slot: ${SLOTS.join(' | ')}`, oneOf(SLOTS)),
    async ({ args, ctx }) => ({
      view: 'inventory-unequip',
      data: await (await ctx.engine()).unequipItem({ slot: /** @type {any} */ (args[0]) }),
    }),
  );
}
