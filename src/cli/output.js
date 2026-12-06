// @ts-check
/**
 * Output-mode resolution and the JSON envelope (MODULE_CONTRACTS.md §5,
 * PRD §10). Presentation-free: decides *which* path renders, never *how*.
 */
import { APP_VERSION, SCHEMA_VERSION } from '../shared/version.js';

/** @typedef {'json'|'plain'|'interactive'} OutputMode */

/**
 * @typedef {{
 *   json?: boolean, plain?: boolean, color?: boolean, animation?: boolean,
 *   isTTY: boolean, env: Record<string, string | undefined>
 * }} ModeInput
 */

/**
 * @typedef {{ mode: OutputMode, color: boolean, animation: boolean, interactive: boolean }} OutputCapabilities
 */

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 */
function envFlag(env, name) {
  const v = env[name];
  return v !== undefined && v !== '' && v !== '0' && v.toLowerCase() !== 'false';
}

/**
 * Precedence: CLI flag > env > defaults (SYSTEM_ARCHITECTURE.md §9).
 * - `--json` always wins and disables color/animation/prompts.
 * - `--plain`, non-TTY stdout, `TERM=dumb` and `CI` select plain.
 * - Color off for `--no-color`, `NO_COLOR` (any non-empty value), `TERM=dumb`, json, non-TTY
 *   (unless `FORCE_COLOR` is set and mode is not json).
 * - Animation off for `--no-animation`, `NO_ANIMATION`, `CI`, and any non-interactive mode.
 * @param {ModeInput} input
 * @returns {OutputCapabilities}
 */
export function resolveOutputMode(input) {
  const { env, isTTY } = input;
  const dumb = env.TERM === 'dumb';
  const ci = envFlag(env, 'CI');

  /** @type {OutputMode} */
  let mode;
  if (input.json) mode = 'json';
  else if (input.plain || !isTTY || dumb || ci) mode = 'plain';
  else mode = 'interactive';

  let color;
  if (mode === 'json' || input.color === false) color = false;
  else if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') color = false;
  else if (envFlag(env, 'FORCE_COLOR')) color = true;
  else color = isTTY && !dumb;

  const animation = mode === 'interactive' && input.animation !== false && !envFlag(env, 'NO_ANIMATION') && !ci;

  return { mode, color, animation, interactive: mode === 'interactive' };
}

/**
 * @param {unknown} data
 * @param {Date} now
 */
export function successEnvelope(data, now) {
  return {
    ok: true,
    data: data === undefined ? null : data,
    meta: { appVersion: APP_VERSION, schemaVersion: SCHEMA_VERSION, generatedAt: now.toISOString() },
    error: null,
  };
}

/**
 * @param {import('../shared/contracts.js').ErrorDTO} error
 */
export function errorEnvelope(error) {
  return { ok: false, data: null, meta: { appVersion: APP_VERSION }, error };
}

/**
 * Serialize an envelope: single JSON document + trailing newline.
 * `undefined` is never emitted (contract: no undefined in JSON).
 * @param {object} envelope
 */
export function formatJson(envelope) {
  return `${JSON.stringify(envelope, null, 2)}\n`;
}
