// @ts-check
import { usageError } from '../errors.js';

/**
 * `commitquest doctor` → engine.doctor (FR-DOC-1).
 * CONTRACT GAP (docs/cli/CLI_IMPLEMENTATION_NOTES.md §4, RFC-B1): PRD lists
 * `--repair` / `--redact`, but `Engine.doctor()` takes no input. The flags are
 * registered so users get an explicit message instead of "unknown option".
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const cmd = program
    .command('doctor')
    .description('Check auth, rate limit, storage and data integrity')
    .option('--repair', 'fix recoverable local data issues (not yet available)')
    .option('--redact', 'remove private details for sharing (not yet available)');

  define(cmd, async ({ opts, ctx }) => {
    if (opts.repair || opts.redact) {
      throw usageError(
        `doctor ${opts.repair ? '--repair' : '--redact'} is not available yet.`,
        'Run `commitquest doctor` without flags.',
      );
    }
    return { view: 'doctor', data: await (await ctx.engine()).doctor() };
  });
}
