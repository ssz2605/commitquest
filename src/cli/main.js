// @ts-check
/**
 * CLI program: Commander setup, global flags, command routing, output and
 * error/exit-code handling (MODULE_CONTRACTS.md §5, ADR-002).
 *
 * `run()` is fully dependency-injected (streams, env, engine factory, clock,
 * abort signal) so it is testable in-process and never calls process.exit.
 */
import { Command, Option } from 'commander';
import { CommitQuestError } from '../shared/errors.js';
import { APP_VERSION } from '../shared/version.js';
import { COMMANDS, dashboardHandler } from './commands/index.js';
import { loadEngine } from './engine.js';
import {
  formatErrorText,
  formatVerbose,
  fromCommanderError,
  isCommanderError,
  toErrorDTO,
  usageError,
} from './errors.js';
import { errorEnvelope, formatJson, resolveOutputMode, successEnvelope } from './output.js';
import { redactString } from './redact.js';
import { interimRender } from './render.js';

/** @typedef {import('../shared/contracts.js').Engine} Engine */
/** @typedef {{ write(chunk: string): unknown }} Writable */

/**
 * @typedef {{
 *   stdout?: Writable & { isTTY?: boolean },
 *   stderr?: Writable,
 *   stdin?: AsyncIterable<string | Buffer> & { isTTY?: boolean },
 *   env?: Record<string, string | undefined>,
 *   isTTY?: boolean,
 *   stdinIsTTY?: boolean,
 *   engineFactory?: (opts: { env: Record<string, string | undefined> }) => Promise<Engine> | Engine,
 *   now?: () => Date,
 *   signal?: AbortSignal,
 *   render?: import('./render.js').HumanRenderer
 * }} RunDeps
 */

const MAX_STDIN_BYTES = 8 * 1024;

/**
 * Pre-scan argv for flags needed before/without a successful parse
 * (e.g. emitting a JSON usage error). Stops at `--`.
 * @param {string[]} argv
 * @param {string} flag
 */
function hasFlag(argv, flag) {
  for (const a of argv) {
    if (a === '--') return false;
    if (a === flag) return true;
  }
  return false;
}

/**
 * @param {AsyncIterable<string | Buffer> | undefined} stdin
 * @returns {Promise<string>}
 */
async function readAll(stdin) {
  if (!stdin) return '';
  let size = 0;
  const chunks = [];
  for await (const chunk of stdin) {
    const s = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    size += Buffer.byteLength(s);
    if (size > MAX_STDIN_BYTES) throw usageError('Standard input is too large.');
    chunks.push(s);
  }
  return chunks.join('');
}

/**
 * @param {AbortSignal | undefined} signal
 * @returns {{ promise: Promise<never>, dispose: () => void }}
 */
function abortPromise(signal) {
  if (!signal) return { promise: new Promise(() => {}), dispose: () => {} };
  /** @type {() => void} */
  let onAbort = () => {};
  const promise = new Promise((_, reject) => {
    onAbort = () => reject(new CommitQuestError('CQ_CANCELLED', 'Cancelled.'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  return {
    promise: /** @type {Promise<never>} */ (promise),
    dispose: () => signal.removeEventListener('abort', onAbort),
  };
}

/**
 * Resolve "commitquest quests claim" from argv by walking registered
 * subcommands (ignores flags and their values).
 * @param {Command} program
 * @param {string[]} argv
 */
function commandPath(program, argv) {
  const names = [program.name()];
  let current = program;
  for (const token of argv) {
    if (token === '--') break;
    if (token.startsWith('-')) continue;
    const next = current.commands.find((c) => c.name() === token || c.aliases().includes(token));
    if (!next) continue;
    names.push(next.name());
    current = next;
  }
  return names.join(' ');
}

/**
 * Build the Commander program. Exposed for help/registration tests.
 * @param {{
 *   out: (s: string) => void,
 *   err: (s: string) => void,
 *   define: import('./commands/types.js').DefineAction
 * }} io
 */
export function buildProgram(io) {
  const program = new Command('commitquest');
  program
    .description('An RPG powered by your real GitHub activity.')
    .version(APP_VERSION, '-v, --version', 'print the version')
    .helpOption('-h, --help', 'show help')
    .addOption(new Option('--json', 'machine-readable JSON output (no prompts, no color)'))
    .addOption(new Option('--plain', 'plain text output (no interactive UI)'))
    .addOption(new Option('--no-color', 'disable color'))
    .addOption(new Option('--no-animation', 'disable animation'))
    .addOption(new Option('-y, --yes', 'assume "yes" for confirmations'))
    .addOption(new Option('--verbose', 'print diagnostic details to stderr (secrets are redacted)'))
    .showSuggestionAfterError(true)
    .allowExcessArguments(true)
    .exitOverride()
    .configureOutput({
      writeOut: io.out,
      writeErr: io.err,
      // Parse errors are rendered by run() so --json gets an envelope.
      outputError: () => {},
    })
    .addHelpText(
      'after',
      '\nRun `commitquest <command> --help` for command options.\nExit codes: 0 ok, 1 state/conflict, 2 usage, 3 auth, 4 GitHub/network, 5 not initialized, 6 data, 130 cancelled.',
    );

  for (const register of COMMANDS) register(program, io.define);

  // Default command: dashboard. Reject stray words as unknown commands.
  io.define(program, async (input) => {
    if (input.args.length > 0) {
      throw usageError(`Unknown command "${input.args[0]}".`, 'Run `commitquest --help` to see all commands.');
    }
    return dashboardHandler(input);
  });

  return program;
}

/**
 * Run the CLI. Returns the process exit code; never exits the process.
 * @param {string[]} argv  arguments after the executable/script
 * @param {RunDeps} [deps]
 * @returns {Promise<number>}
 */
export async function run(argv, deps = {}) {
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  const env = deps.env ?? process.env;
  const isTTY = deps.isTTY ?? Boolean(stdout.isTTY);
  const stdin = deps.stdin ?? process.stdin;
  const stdinIsTTY = deps.stdinIsTTY ?? Boolean(stdin.isTTY);
  const now = deps.now ?? (() => new Date());
  const engineFactory = deps.engineFactory ?? loadEngine;
  const render = deps.render ?? interimRender;

  /** @param {string} s */
  const out = (s) => void stdout.write(s);
  /** @param {string} s */
  const err = (s) => void stderr.write(s);

  // Best-effort flags for paths where parsing failed before an action ran.
  const preJson = hasFlag(argv, '--json');
  const preVerbose = hasFlag(argv, '--verbose');

  /** @type {Promise<Engine> | null} */
  let enginePromise = null;
  const getEngine = () => {
    enginePromise ??= Promise.resolve(engineFactory({ env }));
    return enginePromise;
  };

  /** @type {{ result?: import('./commands/types.js').CommandResult, caps?: import('./output.js').OutputCapabilities, verbose?: boolean }} */
  const state = {};

  /** @type {import('./commands/types.js').DefineAction} */
  const define = (cmd, handler) =>
    cmd.action(async (...actionArgs) => {
      const command = /** @type {Command} */ (actionArgs[actionArgs.length - 1]);
      const opts = /** @type {Record<string, any>} */ (actionArgs[actionArgs.length - 2]);
      const positionals = /** @type {string[]} */ (actionArgs.slice(0, -2)).filter((a) => a !== undefined);
      const globals = command.optsWithGlobals();
      const caps = resolveOutputMode({
        json: globals.json,
        plain: globals.plain,
        color: globals.color,
        animation: globals.animation,
        isTTY,
        env,
      });
      state.caps = caps;
      state.verbose = Boolean(globals.verbose);
      /** @type {import('./commands/types.js').CommandContext} */
      const ctx = {
        engine: getEngine,
        caps,
        env,
        verbose: state.verbose,
        yes: Boolean(globals.yes),
        stdinIsTTY,
        readStdin: () => readAll(stdin),
        warn: (message) => err(`Warning: ${redactString(message, env)}\n`),
      };
      // Root action receives Commander's leftover operands as `args`.
      const args = command.parent ? positionals : command.args;
      state.result = await handler({ args, opts, ctx });
    });

  const program = buildProgram({ out, err, define });
  const abort = abortPromise(deps.signal);

  /** @type {unknown} */
  let failure;
  try {
    await Promise.race([program.parseAsync(argv, { from: 'user' }), abort.promise]);
  } catch (e) {
    failure = e;
  } finally {
    abort.dispose();
  }

  const json = state.caps ? state.caps.mode === 'json' : preJson;
  const verbose = state.verbose ?? preVerbose;

  if (failure !== undefined) {
    if (isCommanderError(failure)) {
      const mapped = fromCommanderError(failure, commandPath(program, argv));
      if (mapped === null) return 0; // help / version already printed
      if (failure.code === 'commander.help') {
        // Group command without a subcommand: help was printed to stderr.
        if (json) out(formatJson(errorEnvelope(toErrorDTO(mapped, env))));
        return mapped.exitCode;
      }
      failure = mapped;
    }
    const dto = toErrorDTO(failure, env);
    if (dto.code === 'CQ_USAGE' && !dto.hint) dto.hint = `Run \`${commandPath(program, argv)} --help\` for usage.`;
    if (json) out(formatJson(errorEnvelope(dto)));
    else err(formatErrorText(dto));
    if (verbose) err(formatVerbose(failure, env));
    return dto.exitCode;
  }

  if (!state.result) return 0;
  const caps = /** @type {import('./output.js').OutputCapabilities} */ (state.caps);
  if (caps.mode === 'json') out(formatJson(successEnvelope(state.result.data, now())));
  else out(render(state.result.view, state.result.data, caps));
  return 0;
}
