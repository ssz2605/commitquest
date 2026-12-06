// @ts-check
import { buildConfigPatch, getConfigValue, parseKey } from '../config-keys.js';

/**
 * `commitquest config get [key]` / `config set <key> <value>` (FR-CFG-1).
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const config = program.command('config').description('View or change settings');

  define(
    config
      .command('get', { isDefault: true })
      .description('Show all settings, or one by dotted key (default)')
      .argument('[key]', 'dotted key, e.g. sync.auto'),
    async ({ args, ctx }) => {
      if (args[0]) parseKey(args[0]);
      const current = await (await ctx.engine()).getConfig();
      if (!args[0]) return { view: 'config', data: current };
      const value = getConfigValue(/** @type {any} */ (current), args[0]);
      return { view: 'config-value', data: { key: args[0], value } };
    },
  );

  define(
    config
      .command('set')
      .description('Change a setting')
      .argument('<key>', 'dotted key, e.g. display.color')
      .argument('<value>', 'new value (true/false, numbers and JSON are parsed)'),
    async ({ args, ctx }) => {
      const patch = buildConfigPatch(args[0], args[1]);
      return { view: 'config', data: await (await ctx.engine()).updateConfig(patch) };
    },
  );
}
