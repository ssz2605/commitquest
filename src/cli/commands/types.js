// @ts-check
/**
 * Shared typedefs for command modules. Every command:
 *   parse/validate → ONE engine call (dashboard auto-sync excepted) → return
 *   { view, data } → main.js renders (json | plain | interactive) and maps errors.
 */

/**
 * @typedef {{
 *   engine: () => Promise<import('../../shared/contracts.js').Engine>,
 *   caps: import('../output.js').OutputCapabilities,
 *   env: Record<string, string | undefined>,
 *   verbose: boolean,
 *   yes: boolean,
 *   stdinIsTTY: boolean,
 *   readStdin: () => Promise<string>,
 *   warn: (message: string) => void
 * }} CommandContext
 */

/** @typedef {{ view: string, data: unknown }} CommandResult */

/**
 * @typedef {(input: { args: string[], opts: Record<string, any>, ctx: CommandContext }) => Promise<CommandResult>} CommandHandler
 */

/**
 * @typedef {(cmd: import('commander').Command, handler: CommandHandler) => import('commander').Command} DefineAction
 */

/**
 * @typedef {(program: import('commander').Command, define: DefineAction) => void} RegisterCommand
 */

export {};
