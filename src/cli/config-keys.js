// @ts-check
/**
 * `config get/set` key handling (MODULE_CONTRACTS.md §9, FR-CFG-1).
 * Translates dotted keys ↔ ConfigDTO paths / ConfigPatch objects. Semantic
 * validation (ranges, enums, unknown keys) stays in the engine.
 */
import { usageError } from './errors.js';

const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)*$/;
const SECRET_KEY = /token|secret|password|credential/i;
const READ_ONLY_KEYS = new Set(['schemaVersion']);

/**
 * @param {string} key
 * @returns {string[]}
 */
export function parseKey(key) {
  if (!KEY_PATTERN.test(key)) {
    throw usageError(`Invalid config key "${key}".`, 'Use dotted keys such as `sync.auto` or `display.color`.');
  }
  return key.split('.');
}

/**
 * @param {Record<string, unknown>} config
 * @param {string} key
 * @returns {unknown}
 */
export function getConfigValue(config, key) {
  /** @type {unknown} */
  let node = config;
  for (const part of parseKey(key)) {
    if (node === null || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, part)) {
      throw usageError(`Unknown config key "${key}".`, 'Run `commitquest config get` to list all keys.');
    }
    node = /** @type {Record<string, unknown>} */ (node)[part];
  }
  return node;
}

/**
 * Parse a CLI string into a JSON value: booleans, null, numbers, JSON
 * arrays/objects; anything else stays a string.
 * @param {string} raw
 * @returns {unknown}
 */
export function parseConfigValue(raw) {
  const v = raw.trim();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return Number(v);
  if (v.startsWith('[') || v.startsWith('{')) {
    try {
      return JSON.parse(v);
    } catch {
      throw usageError(`Value "${raw}" looks like JSON but does not parse.`);
    }
  }
  return raw;
}

/**
 * Build a ConfigPatch for `config set <key> <value>`.
 * @param {string} key
 * @param {string} rawValue
 * @returns {Record<string, unknown>}
 */
export function buildConfigPatch(key, rawValue) {
  const parts = parseKey(key);
  if (SECRET_KEY.test(key)) {
    throw usageError(
      'Secrets are never stored in config.',
      'Use `commitquest auth login` or the GITHUB_TOKEN environment variable.',
    );
  }
  if (READ_ONLY_KEYS.has(parts[0])) throw usageError(`Config key "${key}" is read-only.`);
  /** @type {Record<string, unknown>} */
  const patch = {};
  /** @type {Record<string, unknown>} */
  let node = patch;
  parts.forEach((part, i) => {
    if (i === parts.length - 1) node[part] = parseConfigValue(rawValue);
    else {
      /** @type {Record<string, unknown>} */
      const child = {};
      node[part] = child;
      node = child;
    }
  });
  return patch;
}
