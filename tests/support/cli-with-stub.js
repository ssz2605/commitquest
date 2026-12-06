// @ts-check
/**
 * Subprocess entry for e2e tests until Person A's fake engine exists:
 * identical to src/index.js but injects the temporary stub engine.
 * Env: STUB_SCENARIO=new|mid-game, STUB_FAIL=<ErrorCode>.
 */
import { run } from '../../src/cli/main.js';
import { createStubEngine } from './stub-engine.js';

const engine = createStubEngine({ scenario: /** @type {any} */ (process.env.STUB_SCENARIO) || 'mid-game' });
if (process.env.STUB_FAIL) engine.failNext(process.env.STUB_FAIL);

const controller = new AbortController();
process.on('SIGINT', () => controller.abort());

process.exitCode = await run(process.argv.slice(2), {
  engineFactory: () => engine,
  signal: controller.signal,
  env: { ...process.env, STUB_SCENARIO: undefined, STUB_FAIL: undefined },
});
