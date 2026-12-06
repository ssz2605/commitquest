// @ts-check
/**
 * Engine resolution for the CLI (MODULE_CONTRACTS.md §3.1, §7, §10).
 *
 * - `COMMITQUEST_ENGINE=fake` → Person A's `src/engine/testing/fake-engine.js`
 * - otherwise                 → Person A's `src/engine/index.js` (`createEngine`)
 *
 * The CLI imports ONLY these public factories (never engine internals). Both
 * modules are loaded lazily so `--help`/`--version` never pay the cost.
 */
import { CommitQuestError } from '../shared/errors.js';
import { ENGINE_API_VERSION, ENGINE_AUTH_METHODS, ENGINE_METHODS } from '../shared/contracts.js';

/** @typedef {import('../shared/contracts.js').Engine} Engine */

const REAL_ENGINE_URL = new URL('../engine/index.js', import.meta.url);
const FAKE_ENGINE_URL = new URL('../engine/testing/fake-engine.js', import.meta.url);

/** Fake-engine scenarios defined in MODULE_CONTRACTS.md §7. */
export const FAKE_SCENARIOS = Object.freeze(['new', 'mid-game', 'end-game', 'corrupt']);

/**
 * @param {URL} url
 * @param {string} label
 */
async function importEngineModule(url, label) {
  try {
    return await import(url.href);
  } catch (err) {
    const code = /** @type {{ code?: string }} */ (err)?.code;
    const message = err instanceof Error ? err.message : '';
    if (code === 'ERR_MODULE_NOT_FOUND' && message.includes(url.pathname.split('/').pop() ?? '')) {
      throw new CommitQuestError('CQ_UNKNOWN', `The ${label} is not available in this build.`, {
        hint:
          label === 'real engine'
            ? 'The game engine is still under development. Try COMMITQUEST_ENGINE=fake for a preview.'
            : 'The fake engine (src/engine/testing/fake-engine.js) has not been delivered yet.',
        cause: err,
      });
    }
    throw err;
  }
}

/**
 * Guard against seam drift (MODULE_CONTRACTS.md §10).
 * @param {unknown} engine
 * @returns {asserts engine is Engine}
 */
export function assertEngineCompatible(engine) {
  const e = /** @type {Record<string, any>} */ (engine);
  if (!e || typeof e !== 'object') {
    throw new CommitQuestError('CQ_UNKNOWN', 'Engine factory did not return an engine.');
  }
  if (e.apiVersion !== ENGINE_API_VERSION) {
    throw new CommitQuestError(
      'CQ_UNKNOWN',
      `Engine API version mismatch: CLI expects ${ENGINE_API_VERSION}, engine reports ${String(e.apiVersion)}.`,
      { hint: 'Reinstall CommitQuest so the CLI and engine versions match.' },
    );
  }
  const missing = ENGINE_METHODS.filter((m) => typeof e[m] !== 'function');
  for (const m of ENGINE_AUTH_METHODS) {
    if (typeof e.auth?.[m] !== 'function') missing.push(`auth.${m}`);
  }
  if (missing.length > 0) {
    throw new CommitQuestError('CQ_UNKNOWN', `Engine is missing methods: ${missing.join(', ')}.`);
  }
}

/**
 * Create the engine selected by the environment.
 * @param {{ env: Record<string, string | undefined> }} options
 * @returns {Promise<Engine>}
 */
export async function loadEngine({ env }) {
  const kind = (env.COMMITQUEST_ENGINE ?? '').trim().toLowerCase() || 'real';
  let engine;
  if (kind === 'fake') {
    const scenario = env.COMMITQUEST_FAKE_SCENARIO || 'mid-game';
    if (!FAKE_SCENARIOS.includes(scenario)) {
      throw new CommitQuestError('CQ_USAGE', `Unknown COMMITQUEST_FAKE_SCENARIO "${scenario}".`, {
        hint: `Use one of: ${FAKE_SCENARIOS.join(', ')}.`,
      });
    }
    const mod = await importEngineModule(FAKE_ENGINE_URL, 'fake engine');
    engine = mod.createFakeEngine({ scenario });
  } else if (kind === 'real') {
    const mod = await importEngineModule(REAL_ENGINE_URL, 'real engine');
    engine = mod.createEngine({ env });
  } else {
    throw new CommitQuestError('CQ_USAGE', `Unknown COMMITQUEST_ENGINE "${kind}".`, {
      hint: 'Use COMMITQUEST_ENGINE=fake, or unset it for the real engine.',
    });
  }
  assertEngineCompatible(engine);
  return engine;
}
