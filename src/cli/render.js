// @ts-check
/**
 * Human-output seam (MODULE_CONTRACTS.md §8).
 *
 * INTERIM — UX NOT STARTED. The real implementation is Person B's UX phase:
 * `src/ui/render-model.js` (DTO → view) + `src/ui/plain/render.js` (plain
 * text) + `src/ui/ink/screens/*` (interactive). Until then, non-JSON modes
 * print the DTO as indented JSON so every command is usable and testable.
 * Replace by passing `render` to `run()` / wiring it in `main.js`.
 */

/**
 * @typedef {(view: string, data: unknown, caps: import('./output.js').OutputCapabilities) => string} HumanRenderer
 */

/** @type {HumanRenderer} */
export function interimRender(_view, data) {
  return `${JSON.stringify(data ?? null, null, 2)}\n`;
}
