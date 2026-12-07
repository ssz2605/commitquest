# CommitQuest PRD (Canonical Rules Index)

> Canonical rules decisions live in `docs/adr/ADR-0001-canonical-rules.md`.
> If this PRD, design notes, or historical docs conflict, ADR-0001 wins until superseded by an approved ADR.

## Canonical sources

- Rules decisions: `docs/adr/ADR-0001-canonical-rules.md`
- Shared level fixture: `data/fixtures/levels.fixture.json`
- Error/exit contract: `src/shared/errors.js` and `src/shared/contracts.js`
- Data model: `docs/architecture/DATA_MODELS.md`
- Technology decisions: `docs/architecture/TECHNOLOGY_DECISIONS.md`
- CLI contract: `docs/architecture/MODULE_CONTRACTS.md`

## Rule summary (normative)

- **Leveling:** `totalXpForLevel(L)=round(100*(L-1)^1.5)`, `L>=1`, cap 99, `L1=0`. Use the shared level fixture.
- **XP awards:** integer `awardedXp = round(baseXp * multiplier)`; awards are immutable ledger entries.
- **Streak multiplier (only streak XP bonus):** 1-2d 1.0x, 3-6d 1.25x, 7-13d 1.5x, 14-29d 2.0x, 30d+ 3.0x. "Focused" is a label, not +50%.
- **Streak reset:** local calendar days in explicit timezone; 1-day grace; next missed local day resets streak.
- **Combat:** deterministic seeded PRNG (stable battle key hash -> mulberry32), fixed damage formula, max 30 rounds, replay returns stored record, `combatRulesVersion` on rule changes.
- **Battle XP:** monster `xp_reward` is base combat component; combat XP awarded separately from merged-PR base XP; loss gives no combat XP/loot but merged-PR base XP still awards.
- **IDs/journal:** monthly `journal-YYYY-MM.jsonl` (UTC month), monotonic `seq`, namespaced stable IDs (`act:*`, `award:*`, `battle:*`, etc.).
- **30-day stats:** trailing 30 local days; event-window data is detailed when available; aggregate GraphQL backfill is labeled aggregate; merged PR counted once by stable PR id.
- **Exit codes:** use `EXIT_CODES`/`ErrorCode` only; no ad-hoc codes in docs/tests.

## Non-goals (Issue #34)

- No engine/CLI implementation changes.
- No migration of historical awards.
