#!/usr/bin/env node
// @ts-check
/**
 * Bin shim (owned by Person B). Process-level concerns only:
 * Node version guard, SIGINT → exit 130, exit code from run().
 */
const [major] = process.versions.node.split('.').map(Number);
if (major < 22) {
  process.stderr.write(`CommitQuest requires Node.js 22 or newer (found ${process.versions.node}).\n`);
  process.exit(1);
}

const controller = new AbortController();
let interrupted = false;
process.on('SIGINT', () => {
  if (interrupted) process.exit(130); // second Ctrl+C: leave immediately
  interrupted = true;
  controller.abort();
});

const { run } = await import('./cli/main.js');
const code = await run(process.argv.slice(2), { signal: controller.signal });
// Flush stdout/stderr before exiting; exit explicitly so a cancelled engine
// call with pending work cannot keep the process alive.
process.exitCode = code;
if (interrupted) process.exit(code);
