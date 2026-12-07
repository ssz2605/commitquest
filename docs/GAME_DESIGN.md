# Game Design Document

> **SUPERSEDED:** This file is kept for history. The normative design is
> `docs/PRD.md` plus `docs/architecture/*`; where they differ, the PRD wins.

This document describes CommitQuest's game mechanics. Everything here is a
proposal â€” discuss changes in the issues.

## Core Loop

1. You code normally on GitHub
2. CommitQuest reads your public GitHub events
3. Events translate into XP, encounters, and effects
4. Your character levels up, fights monsters, and earns items

## XP System

Canonical base XP (see ADR-0001 / PRD):

| Event              | Base XP |
|--------------------|---------|
| Commit pushed      | 10      |
| PR opened          | 15      |
| PR merged          | 50      |
| PR review given    | 25      |
| Issue opened       | 10      |
| Issue closed       | 20      |

Commit XP is subject to substance/anti-spam caps in ADR-0001; `awardedXp = round(baseXp * multiplier)`.

### Streak Multiplier

Consecutive local days with qualifying activity (default: >=1 commit) build a streak.
Timezone is explicit (config timezone; system/UTC fallback). A 1-day grace applies
(today empty, yesterday active keeps streak); the next missed local day resets streak.

| Streak Days | Multiplier | Label |
|-------------|------------|-------|
| 1-2         | 1.0x       | -     |
| 3-6         | 1.25x      | Warming up |
| 7-13        | 1.5x       | Focused |
| 14-29       | 2.0x       | On fire |
| 30+         | 3.0x       | Legendary |

The streak multiplier is the **only** streak XP bonus. "Focused" is a label, not an extra +50%.

## Leveling

Canonical formula (ADR-0001):

```
totalXpForLevel(L) = round(100 * (L - 1) ^ 1.5), L >= 1, max level 99
```

Use `data/fixtures/levels.fixture.json` for exact thresholds (do not duplicate tables).

| Level | Total XP Needed |
|-------|-----------------|
| 1     | 0               |
| 2     | 100             |
| 3     | 283             |
| 5     | 800             |
| 10    | 2,700           |
| 11    | 3,162           |
| 12    | 3,648           |
| 20    | 8,282           |
| 50    | 34,300          |
| 99    | 97,015          |

## Character Stats

Every character has four stats:

- **STR** (Strength) â€” scales with commit volume
- **INT** (Intelligence) â€” scales with PR reviews given
- **DEX** (Dexterity) â€” scales with streak length
- **CON** (Constitution) â€” scales with repo diversity

Stats are derived from activity, not assigned manually.

## Character Classes

A class is assigned based on your dominant stat and coding patterns:

- **Backend Mage** â€” works mostly in server-side languages
- **Frontend Knight** â€” works mostly in UI/markup/style files
- **DevOps Paladin** â€” touches CI, infra, and config files
- **Full Stack Ranger** â€” balanced across all file types

Classes are defined in `data/classes/` and can be extended.

## Combat (Boss Fights)

When a PR is merged, you encounter a monster (one battle per merged PR; dedupe by PR id).

Canonical combat rules (ADR-0001):
- Deterministic only: seed = stable hash of battle key (`prNodeId`/merge event id), PRNG = mulberry32. No `Math.random()`.
- `battle replay` returns the stored record; never re-rolls.
- Damage: `max(1, atk - floor(def/2) + roll)` with deterministic crit roll; max 30 rounds; timeout = loss.
- Combat XP = `round(monster.xp_reward * tierMultiplier * streakMultiplierAtMerge)` (+ explicit capped bonuses). Monster `xp_reward` is the base reward component.
- Merged PR base activity XP is always awarded even on loss. Loss grants no combat XP/loot.
- Rules changes increment `combatRulesVersion`; old records remain valid.

PR size is an input to challenge/tier selection (full formula in PRD):

| Lines Changed | Difficulty |
|---------------|------------|
| 1-50          | Easy       |
| 51-200        | Medium     |
| 201-500       | Hard       |
| 501+          | Boss       |

## Items

Items are passive bonuses earned through achievements or combat drops:

- Each item has a `stat_bonus` (e.g., +5 STR)
- A character can equip up to 5 items
- Items are defined in `data/items/`

## Achievements

Achievements are one-time milestones:

- Triggered by specific conditions (e.g., "10 PRs merged")
- Award XP and sometimes an item
- Defined in `data/achievements/`

## Curses and Buffs

| Condition                | Effect                      | Duration    | Notes |
|--------------------------|-----------------------------|-------------|-------|
| CI passing               | Shield (blocks next curse)  | Until used  | Post-v1; requires Checks API/token scope |
| CI failing               | Cursed (-20% XP)            | Until fixed | Post-v1; not available from public events feed |
| 7+ day streak            | Focused label (1.5x tier)   | While active| Label only; no extra +50% beyond multiplier |
| PR review given          | Guardian (+10 INT combat)   | 24 hours    | Proposed v1 buff |
| Weekend commit           | Night Owl (+5 DEX combat)   | 24 hours    | Proposed v1 buff |
## The Character Sheet

The CLI displays a character sheet like:

```
â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—
â•‘  COMMITQUEST â€” Character Sheet      â•‘
â• â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•£
â•‘  Name:   parthdagia05               â•‘
â•‘  Class:  Full Stack Ranger          â•‘
â•‘  Level:  12                         â•‘
â•‘  XP:     1,847 / 4,157              â•‘
â•‘                                     â•‘
â•‘  STR: 24   INT: 18                  â•‘
â•‘  DEX: 31   CON: 15                  â•‘
â•‘                                     â•‘
â•‘  Streak: 9 days (1.5x multiplier)   â•‘
â•‘  Buff:   Focused (+50% XP)          â•‘
â•‘                                     â•‘
â•‘  Items:                             â•‘
â•‘    â˜• Coffee of Infinite Focus       â•‘
â•‘    ðŸ›¡ï¸ CI Shield                     â•‘
â•‘                                     â•‘
â•‘  Recent:                            â•‘
â•‘    Defeated Null Pointer Phantom!    â•‘
â•‘    Earned: +50 XP, Debugger's Lens  â•‘
â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
```

