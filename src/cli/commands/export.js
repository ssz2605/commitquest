// @ts-check
import { usageError } from '../errors.js';

/**
 * `commitquest export` → engine.exportData (FR-EXP-1, P2).
 * CONTRACT GAP (RFC-B2): PRD lists `--out <file>`, but `exportData()` takes no
 * input. The engine chooses the path and returns it in ExportResult.
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('export')
    .description('Write a JSON backup of your game data (no secrets)')
    .option('--out <file>', 'output file (not yet available)');

  define(cmd, async ({ opts, ctx }) => {
    if (opts.out !== undefined) {
      throw usageError('export --out is not available yet.', 'Run `commitquest export`; the output path is printed.');
    }
    return { view: 'export', data: await (await ctx.engine()).exportData() };
  });
}
