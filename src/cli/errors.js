// @ts-check
/**
 * Error → ErrorDTO / exit-code mapping (MODULE_CONTRACTS.md §4).
 * The engine throws typed errors; only the CLI turns them into output.
 */
import { CommitQuestError, EXIT_CODES, isCommitQuestError } from '../shared/errors.js';
import { redactString, redactValue } from './redact.js';

/** @typedef {import('../shared/contracts.js').ErrorDTO} ErrorDTO */

/**
 * Convenience constructor for CLI-side usage errors.
 * @param {string} message
 * @param {string} [hint]
 */
export function usageError(message, hint) {
  return new CommitQuestError('CQ_USAGE', message, { hint });
}

/**
 * Normalize anything thrown into a redacted, JSON-safe ErrorDTO.
 * `cause` and stack are never included (they go to --verbose stderr only).
 * @param {unknown} err
 * @param {Record<string, string | undefined>} env
 * @returns {ErrorDTO}
 */
export function toErrorDTO(err, env) {
  if (isCommitQuestError(err)) {
    /** @type {ErrorDTO} */
    const dto = {
      code: err.code,
      message: redactString(err.message || err.code, env),
      exitCode: EXIT_CODES[err.code],
    };
    if (err.hint) dto.hint = redactString(err.hint, env);
    if (err.details && typeof err.details === 'object') {
      dto.details = /** @type {object} */ (redactValue(err.details, env));
    }
    return dto;
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    code: 'CQ_UNKNOWN',
    message: redactString(`Unexpected error: ${message}`, env),
    hint: 'Re-run with --verbose for details. If it persists, please open an issue.',
    exitCode: EXIT_CODES.CQ_UNKNOWN,
  };
}

/**
 * Plain, unstyled stderr text for an error in non-JSON modes.
 * INTERIM: styled error views (buildErrorView + theme) are UX work.
 * @param {ErrorDTO} dto
 */
export function formatErrorText(dto) {
  let out = `Error: ${dto.message} (${dto.code})\n`;
  if (dto.hint) out += `Hint: ${dto.hint}\n`;
  return out;
}

/**
 * Verbose diagnostics: stack + cause chain, redacted (MODULE_CONTRACTS.md §4:
 * "--verbose includes a cause chain in logs, not in the JSON envelope").
 * @param {unknown} err
 * @param {Record<string, string | undefined>} env
 */
export function formatVerbose(err, env) {
  const lines = [];
  let current = err;
  let depth = 0;
  while (current !== undefined && current !== null && depth < 10) {
    const label = depth === 0 ? 'error' : 'caused by';
    if (current instanceof Error) lines.push(`${label}: ${current.stack ?? current.message}`);
    else lines.push(`${label}: ${String(current)}`);
    current = current instanceof Error ? current.cause : undefined;
    depth += 1;
  }
  return `${redactString(lines.join('\n'), env)}\n`;
}

/** Commander error codes that mean "help/version shown, success". */
const COMMANDER_OK = new Set(['commander.helpDisplayed', 'commander.version']);

/**
 * @param {unknown} err
 * @returns {err is { code: string, exitCode: number, message: string }}
 */
export function isCommanderError(err) {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (/** @type {any} */ (err).code) === 'string' &&
    /** @type {any} */ (err).code.startsWith('commander.')
  );
}

/**
 * Map a Commander parse error to the contract. Returns null for help/version.
 * @param {{ code: string, message: string }} err
 * @param {string} commandPath  e.g. "commitquest quests claim"
 * @returns {CommitQuestError | null}
 */
export function fromCommanderError(err, commandPath) {
  if (COMMANDER_OK.has(err.code)) return null;
  const message = err.message.replace(/^error:\s*/i, '').trim() || 'Invalid usage';
  return usageError(message, `Run \`${commandPath} --help\` for usage.`);
}
