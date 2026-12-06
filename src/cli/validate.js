// @ts-check
/**
 * Command-level argument validation (MODULE_CONTRACTS.md §5 step 1).
 * Parsers throw Commander's InvalidArgumentError, which the CLI maps to
 * CQ_USAGE / exit 2. Only syntax/range checks live here — never game rules.
 */
import { InvalidArgumentError } from 'commander';
import { CONTENT_ID_PATTERN } from '../shared/event-kinds.js';

/**
 * @param {number} min
 * @param {number} max
 * @returns {(value: string) => number}
 */
export function intInRange(min, max) {
  return (value) => {
    if (!/^-?\d+$/.test(value.trim())) throw new InvalidArgumentError(`Expected an integer ${min}–${max}.`);
    const n = Number.parseInt(value, 10);
    if (n < min || n > max) throw new InvalidArgumentError(`Expected an integer ${min}–${max}.`);
    return n;
  };
}

/**
 * @template {string} T
 * @param {readonly T[]} allowed
 * @returns {(value: string) => T}
 */
export function oneOf(allowed) {
  return (value) => {
    const v = /** @type {T} */ (value.trim().toLowerCase());
    if (!allowed.includes(v)) throw new InvalidArgumentError(`Expected one of: ${allowed.join(', ')}.`);
    return v;
  };
}

/**
 * Content IDs (quests, items, achievements) are kebab-case slugs
 * (DATA_MODELS.md §1). Rejecting early also blocks path-like input.
 * @param {string} kind
 * @returns {(value: string) => string}
 */
export function contentId(kind) {
  return (value) => {
    const v = value.trim();
    if (!CONTENT_ID_PATTERN.test(v) || v.length > 100) {
      throw new InvalidArgumentError(`Invalid ${kind} id "${value}". Expected a kebab-case id like "first-blood".`);
    }
    return v;
  };
}

/**
 * Journal IDs (e.g. `battle:*`) are opaque; only bound length and charset.
 * @param {string} value
 */
export function journalId(value) {
  const v = value.trim();
  if (v.length === 0 || v.length > 200 || !/^[A-Za-z0-9:_\-./]+$/.test(v) || v.includes('..')) {
    throw new InvalidArgumentError(`Invalid id "${value}".`);
  }
  return v;
}

/**
 * Quest period keys, e.g. `2026-12-06` (day) or `2026-W49` (ISO week).
 * @param {string} value
 */
export function periodKey(value) {
  const v = value.trim();
  if (!/^\d{4}-(?:\d{2}-\d{2}|W\d{2}|\d{2}|Q[1-4])$/.test(v)) {
    throw new InvalidArgumentError(`Invalid period key "${value}". Expected e.g. 2026-12-06 or 2026-W49.`);
  }
  return v;
}

/**
 * GitHub login: 1–39 chars, alphanumeric or single hyphens, no leading/trailing hyphen.
 * @param {string} value
 */
export function githubUsername(value) {
  const v = value.trim();
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(v)) {
    throw new InvalidArgumentError(`Invalid GitHub username "${value}".`);
  }
  return v;
}
