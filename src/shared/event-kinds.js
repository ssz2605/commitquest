// @ts-check
/**
 * Shared enums (MODULE_CONTRACTS.md §2, DATA_MODELS.md §5).
 * Owned by BOTH developers.
 *
 * PENDING PERSON A: ACTIVITY_KINDS, AWARD_TYPES and METRICS (DATA_MODELS.md
 * §2–3) are engine/journal enums whose final values Person A owns. Only the
 * enums the CLI validates against are populated here.
 */

/** @typedef {'weapon'|'offhand'|'head'|'body'|'trinket'} Slot */
/** @typedef {'common'|'uncommon'|'rare'|'epic'|'legendary'} Rarity */
/** @typedef {'str'|'int'|'dex'|'con'} StatKey */

/** @type {readonly Slot[]} */
export const SLOTS = Object.freeze(['weapon', 'offhand', 'head', 'body', 'trinket']);

/** @type {readonly Rarity[]} */
export const RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);

/** @type {readonly StatKey[]} */
export const STAT_KEYS = Object.freeze(['str', 'int', 'dex', 'con']);

/** `StatusInput.period` (MODULE_CONTRACTS.md §3.3). */
export const STATUS_PERIODS = Object.freeze(['week', 'month', 'season', 'all']);

/** `QuestDTO.status` (DATA_MODELS.md §5.3). */
export const QUEST_STATUSES = Object.freeze(['active', 'completed', 'claimed', 'locked']);

/** `BattleDTO.outcome` (DATA_MODELS.md §5.6). */
export const BATTLE_OUTCOMES = Object.freeze(['win', 'loss']);

/** `SyncInput.mode` (MODULE_CONTRACTS.md §3.3). */
export const SYNC_MODES = Object.freeze(['incremental', 'backfill', 'full']);

/** Content ID slug (DATA_MODELS.md §1). */
export const CONTENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
