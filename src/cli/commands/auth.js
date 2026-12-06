// @ts-check
import { usageError } from '../errors.js';

/**
 * `commitquest auth login|status|logout` (FR-AUTH-3). The token is never
 * accepted as a CLI argument (shell history); `--with-token` reads stdin,
 * e.g. `gh auth token | commitquest auth login --with-token`.
 * Interactive token prompt (clack) is UX work and not wired yet; without
 * `--with-token` the engine resolves auth itself (env → keychain → gh).
 * @type {import('./types.js').RegisterCommand}
 */
export function register(program, define) {
  const auth = program.command('auth').description('Manage GitHub authentication');

  const login = auth
    .command('login')
    .description('Authenticate with GitHub and store the token securely')
    .option('--with-token', 'read a token from standard input')
    .option('--no-keychain', 'do not store the token in the OS keychain');

  define(login, async ({ opts, ctx }) => {
    /** @type {import('../../shared/contracts.js').LoginInput} */
    const input = {};
    if (opts.withToken) {
      if (ctx.stdinIsTTY) {
        throw usageError(
          '--with-token reads the token from standard input.',
          'Pipe it in, e.g. `gh auth token | commitquest auth login --with-token`.',
        );
      }
      const token = (await ctx.readStdin()).trim();
      if (!token) throw usageError('No token received on standard input.');
      if (/\s/.test(token)) throw usageError('Standard input must contain a single token.');
      input.token = token;
    }
    if (opts.keychain === false) input.useKeychain = false;
    const engine = await ctx.engine();
    return { view: 'auth-status', data: await engine.auth.login(input) };
  });

  define(auth.command('status').description('Show the current authentication status'), async ({ ctx }) => ({
    view: 'auth-status',
    data: await (await ctx.engine()).auth.status(),
  }));

  define(auth.command('logout').description('Remove the stored token'), async ({ ctx }) => ({
    view: 'auth-status',
    data: await (await ctx.engine()).auth.logout(),
  }));
}
