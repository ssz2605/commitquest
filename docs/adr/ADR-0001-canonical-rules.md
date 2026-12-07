# ADR-0001: Canonical rules reconciliation (Issue #34)

- Status: Proposed (needs approval from both developers before contract/rule implementation starts)
- Date: 2026-12-08
- Issue: upstream-oss/commitquest#34 `[A][M0] Reconcile canonical rules and publish ADR decisions`
- Scope: Rules/spec only. No implementation code or CLI behavior changes.

## Context

Phase 1 docs contained conflicting rule definitions (level formula/table, streak bonus wording,
combat determinism, XP timing, identifiers, and coverage/CLI semantics). This ADR is the single
decision record for those conflicts. Until implementation starts, follow this ADR plus the
shared fixture at `data/fixtures/levels.fixture.json`.

## Decisions

| # | Decision | Rationale | Impact |
|---|---|---|---|
| D1 | **Level formula:** `totalXpForLevel(L) = round(100 * (L - 1) ^ 1.5)`, `L >= 1`, capped at level 99. `L1 = 0`. A player is level `L` when `totalXp >= totalXpForLevel(L)` and `< totalXpForLevel(L+1)` (or at cap). | Resolves the L2/table inconsistency and the "first level is longest" artifact from `100*L^1.5` special-cased at L1. Keeps monotonic, easy-to-test integer thresholds. | Canonical thresholds: L2=100, L3=283, L5=800, L10=2700, L11=3162, **L12=3648**, L20=8282, L50=34300, L99=97015. `data/fixtures/levels.fixture.json` is the shared source for tests/docs; do not duplicate values. |
| D2 | **No retroactive level rewrites.** Historical XP awards remain immutable; only future awards use the canonical rules. | Prevents XP/level drift on resync and keeps ledger auditable. | Any migration/recompute must preserve stored award rows; display can be derived from stored totals. |
| D3 | **Streak multiplier is the only XP streak bonus.** Tiers: 1-2d `1.0x`, 3-6d `1.25x`, 7-13d `1.5x`, 14-29d `2.0x`, 30d+ `3.0x`. "Focused" is a label for the active tier, not an extra +50% bonus. Breaking a streak (after grace rule) resets multiplier to `1.0x`. | Removes double-counting (`1.5x` and `+50%` described for same condition). | XP math uses one multiplier value; UI may show "Focused" when tier >= 1.5x. |
| D4 | **Streak day / reset semantics:** a qualifying local calendar day has >=1 qualifying commit (default; config may allow any qualifying activity). Timezone is explicit IANA (`config.timezone`, default system/UTC fallback). A 1-day grace applies: if today has no activity but yesterday was active, current streak is preserved; the next missed local day resets streak to 0 at evaluation. | Matches local-user expectation and avoids midnight/UTC flapping; keeps streaks motivating but deterministic. | Store localDate + timezone on activity; streak evaluation uses local dates only. |
| D5 | **XP rounding/cap:** `awardedXp = round(baseXp * multiplier)` (integer). Commit XP = `min(10, 5 + substanceBonus)`; substanceBonus is 0-5 by rule; daily commit XP soft-cap after 20 commits (100%), next 30 (50%), remainder (10%), hard cap 200 commit XP/day. Non-commit base XP uses PRD/GAME_DESIGN event table. | Deterministic, anti-spam, integer ledger values. | Ledger stores `baseXp`, `multiplier`, `awardedXp`; never recompute historical awards with current multiplier. |
| D6 | **Battle PRNG & damage formula (deterministic):** seed = stable hash of battle key (`prNodeId`/merge event id; fallback documented id). PRNG = mulberry32(seed). No `Math.random()` in game logic. Damage per round: `max(1, atk - floor(def/2) + roll)`; crit applies as a deterministic seeded roll with capped chance; max 30 rounds; timeout = loss. Same inputs => same battle record/replay. | Makes battles testable, explainable, and replay-stable. | Battle record stores seed, rulesVersion, rounds, outcome, rewards; `battle replay` reads stored record. |
| D7 | **Battle XP vs monster `xp_reward`:** monster `xp_reward` is the monster base reward component. Combat XP award = `round(monster.xp_reward * tierMultiplier * streakMultiplierAtMerge)` plus any explicit first-clear/quest bonus; capped by combat reward cap. Merged PR base activity XP is always awarded even on loss. Loss grants no combat XP/loot. | Separates activity reward from combat reward and prevents "loss feels punitive". | Ledger uses distinct award kinds/source ids (`activity` PR merge, `battle` combat). `xp_reward` remains content field name (legacy-compatible). |
| D8 | **Battle replay/legacy rules:** a battle is identified by stable battle id `battle:<prNodeId>`. Replaying returns the stored record; it never re-rolls. If rules change, increment `combatRulesVersion`; old records remain valid and display their version. | Preserves history and auditability. | Re-sync/duplicate delivery cannot create a second battle for same PR. |
| D9 | **Journal filename & stable IDs:** journal files are monthly `journal-YYYY-MM.jsonl` (UTC month). Each entry has monotonic `seq` and unique namespaced id (`act:*`, `award:*`, `battle:*`, `ach:*`, `quest:*`, `item:*`, `buff:*`, `adj:*`). Dedup is by id. | Supports replay, idempotency, and crash recovery. | Store `lastSeq` in snapshot; append is idempotent. |
| D10 | **30-day stats inputs / merged PR / aggregate backfill:** "last 30 days" means the trailing 30 local calendar days including today in configured timezone. Event-level inputs come from GitHub events window (up to 30 days / 300 events) when available; aggregate backfill comes from GraphQL contributions (bounded windows, max 1 year per query) and is marked `coverage=aggregate`. Merged PR is counted once by stable PR node id / merge event id; PR opened and PR merged are distinct activities with distinct awards. | Makes "30-day stats" explicit and honest about source limits. | UI/DTO must expose coverage (`event` vs `aggregate`). Backfill does not fabricate per-commit detail. |
| D11 | **CLI exit-code / contract reconciliation:** process exit codes follow `src/shared/errors.js` (`EXIT_CODES`). Error DTO/envelope uses `code`, `message`, `hint?`, `details?`, `exitCode`. `--json` failures return the same error contract on stdout/stderr as defined by CLI contract tests; exit code is authoritative for scripts. PRD/CLI docs must not invent codes outside `ErrorCode`. | One source of truth for automation and CI. | Docs/tests reference `ErrorCode`/`EXIT_CODES`; unknown errors map to `CQ_UNKNOWN` (exit 1) or specific mapped codes. |

## Canonical references

- Shared level fixture: `data/fixtures/levels.fixture.json`
- Error/exit-code contract: `src/shared/errors.js`, `src/shared/contracts.js`
- Data model contract: `docs/architecture/DATA_MODELS.md`
- Technology decisions (PRNG/timezone): `docs/architecture/TECHNOLOGY_DECISIONS.md`
- Historical design context (non-normative where conflicting): `docs/GAME_DESIGN.md`, `docs/research/PRODUCT_RESEARCH.md`, `docs/research/REPOSITORY_AUDIT.md`

## Approval

Implementation of contract/rule code must not start until both owners approve this ADR.

- Person A (engine/rules): [ ] approved
- Person B (CLI/contracts/docs integration): [ ] approved

## Follow-ups (separate issues/PRs)

- Implement ledger/XP/streak/battle engines per this ADR.
- Add schema validation and fixture-backed tests for level/XP/battle determinism.
- Update PRD/CLI docs if/when a `docs/PRD.md` file is introduced; it must reference this ADR and the level fixture.
