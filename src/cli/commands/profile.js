// @ts-check
/** `commitquest profile` → engine.getProfile (FR-UI-2). @type {import('./types.js').RegisterCommand} */
export function register(program, define) {
  define(program.command('profile').description('Show your character sheet'), async ({ ctx }) => {
    const engine = await ctx.engine();
    return { view: 'profile', data: await engine.getProfile() };
  });
}
