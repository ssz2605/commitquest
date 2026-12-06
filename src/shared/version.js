// @ts-check
/**
 * Version constants (MODULE_CONTRACTS.md §2, §10). Owned by BOTH developers.
 * APP_VERSION is read via createRequire (no JSON-module warning, no fs).
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** @type {{ version: string }} */
const pkg = require('../../package.json');

/** Persisted state/journal schema version (DATA_MODELS.md §8). */
export const SCHEMA_VERSION = 1;

/** Package version for `--version` and the JSON envelope `meta`. */
export const APP_VERSION = pkg.version;
