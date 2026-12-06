// @ts-check
/**
 * Test helpers: run the CLI in-process (fast) or as a subprocess (real exit
 * codes, real streams). No network; engine is injected.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run } from '../../src/cli/main.js';
import { createStubEngine } from './stub-engine.js';

/** @param {string} s */
export const hasAnsi = (s) => /\u001b\[/.test(s);

/**
 * @param {string[]} argv
 * @param {{
 *   engine?: ReturnType<typeof createStubEngine>,
 *   env?: Record<string, string | undefined>,
 *   isTTY?: boolean,
 *   stdin?: string,
 *   stdinIsTTY?: boolean,
 *   signal?: AbortSignal,
 *   engineFactory?: import('../../src/cli/main.js').RunDeps['engineFactory']
 * }} [opts]
 */
export async function runInProcess(argv, opts = {}) {
  let stdout = '';
  let stderr = '';
  const engine = opts.engine ?? createStubEngine();
  let factoryCalls = 0;
  const code = await run(argv, {
    stdout: { write: (s) => (stdout += s), isTTY: opts.isTTY ?? false },
    stderr: { write: (s) => (stderr += s) },
    stdin: (async function* () {
      if (opts.stdin !== undefined) yield opts.stdin;
    })(),
    stdinIsTTY: opts.stdinIsTTY ?? opts.stdin === undefined,
    env: opts.env ?? {},
    isTTY: opts.isTTY ?? false,
    now: () => new Date('2026-12-06T10:00:00.000Z'),
    signal: opts.signal,
    engineFactory:
      opts.engineFactory ??
      (() => {
        factoryCalls += 1;
        return engine;
      }),
  });
  return { code, stdout, stderr, engine, factoryCalls: () => factoryCalls };
}

const STUB_BIN = fileURLToPath(new URL('./cli-with-stub.js', import.meta.url));
const REAL_BIN = fileURLToPath(new URL('../../src/index.js', import.meta.url));

/**
 * @param {string[]} argv
 * @param {{ stub?: boolean, env?: Record<string, string>, stdin?: string }} [opts]
 * @returns {Promise<{ code: number | null, stdout: string, stderr: string }>}
 */
export function runSubprocess(argv, opts = {}) {
  const bin = opts.stub === false ? REAL_BIN : STUB_BIN;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...argv], {
      env: { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', ...opts.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(opts.stdin ?? '');
  });
}
