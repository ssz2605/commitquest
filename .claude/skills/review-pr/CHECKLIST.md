# Review checklist

Use the parts that apply to the section you are reviewing. Each item is something to **check**, not a finding; report only what you verify.

## Correctness and edge cases
- Boundaries: zero, one, the cap, one past the cap, empty input, duplicates, very large input.
- Dates and time: local date versus UTC, DST, month, year and leap-day rollover, timestamps without a UTC offset.
- Ordering: when activities are processed together, does the result depend on the order they arrive in? Sorting by `(occurredAt as an instant, id)` is the rule for activities; other ordered data (for example content files) has its own rule.
- Numbers: integer versus float, rounding at the stated step, negative and `NaN` input.
- Does the code follow the **PRD formula or table**, and where the PRD contradicts itself, is that recorded as a question?

## Architecture boundaries (see `AGENTS.md`)
- Domain code is pure: no I/O, no `Date.now()`, no `Math.random()`, no `process`, no module-level mutable state.
- Dependencies point one way: CLI/UI, then the engine entry, then sync, then domain/ingest/store, then shared. No upward imports; the CLI never imports engine internals, Octokit or `fs`.
- Only the store writes the data folder. Adapters hold no game rules.
- New code sits in the folder `AGENTS.md` names for it; dependencies are passed in, not imported, so a fake can replace them.

## Contracts and compatibility
- Changes under `src/shared/` are contract changes: additive, both sides reviewed, `ENGINE_API_VERSION` bumped if breaking, fake engine and contract suite updated in the same PR.
- DTOs are plain camelCase JSON with no `Date`, no `undefined`. Methods throw `CommitQuestError` and a call that throws before its commit point leaves no state behind (a failure after the durable append is recovered by replaying the journal tail).
- Does every consumer of a changed function or type still fit? Search for callers; check the fake and the contract suite.
- Are copies of shared files (for example `errors.js` in several PRs) byte-identical?

## Growth without rewrites (the `growth` focus)
The CLI is the first stage and the planned next stage is an online battle platform (see "Direction" in `AGENTS.md`). Does the change keep the design open for it, without building any of it? `docs/PRD.md` defines today's scope, so report only what you can point to in the code, and treat gaps as architecture suggestions, not defects.
- Domain rules take plain data and return plain data. They don't know where data is stored, how it arrived or how it is shown.
- Battle and scoring logic is a pure function of explicit inputs (the seed, both sides' data and the rules version), with no hidden state, clock or randomness, so a result can be replayed and verified elsewhere.
- A retried or concurrent call cannot double-award or corrupt state, whoever the caller is (see "Concurrency, idempotency and data integrity").
- Anything outside the process (GitHub today, any future service) sits behind an interface that is passed in, so a second implementation is an addition and callers don't change.
- A person is not identified only by a local username. Logins can be renamed, so a stable account id is kept next to it, or the code says where it will be.
- Private data and data that could be shared stay distinguishable (a flag, or a projection function), so a new view can't expose what the user kept private.
- Each rule has one implementation. A second copy in a fake, a sync helper or a script is a place where two results can disagree.
- Persisted state can be rebuilt from its source of truth (the journal), and each award records the rules version that produced it, so another consumer can check or recompute it.
- Contract changes are additive and versioned, so existing consumers keep working.
- Look for the opposite mistake too: an interface, option or layer with no second real use yet is speculative, and counts as a maintainability finding. Interfaces around outside systems (GitHub, storage, any future service) are expected and don't count: the fake gives them a second implementation.

## Concurrency, idempotency and data integrity
- Every read-modify-write of the data folder is inside the store transaction with the lock held; network calls happen before the lock.
- Stable ids derived from the source; writing an existing id is a no-op; no timestamps or counters as ids.
- Awards are immutable and carry their base, multiplier and `rulesVersion`; history is never recomputed.
- Write order: activity before the awards and battles derived from it, in one durable append.
- A cache or cursor (an ETag, a "last seen" marker) advances only after the data it covers is durably stored. Cancel after the fetch and before the write, then run again: do the same events come back?
- Walk through: two processes at once, a retry after a crash at each step, the same events twice, overlapping histories, a late event from earlier in a day that already hit its cap, a clock or time-zone change.
- Decide where each guarantee lives: the pure engine, the sync caller, or the store. A guarantee that depends on the caller is a risk to name, not necessarily a bug.

## Flow conformance (see `AGENTS.md`, Project flow)
- Sync order is intact: auth, fetch (ETag, at most 3 pages) before the lock, normalize, then under the lock dedupe, sort, award, one durable append, snapshot.
- Reads take no lock and never write; only the CLI renders errors.
- A network error, rate limit or cancel before the commit point (the durable append) leaves local state unchanged. After it, the next run recovers by replaying the journal tail, with no partial awards.
- If the PR changes this order, `AGENTS.md` is updated in the same PR.
- The PR follows the contribution flow: it starts from an issue, uses a conventional branch name, is one focused commit, has a complete description (what, why, tests, risk and rollback), and its checks pass.

## Error handling
- Typed errors with a `CQ_*` code and a hint; no swallowed errors; no `process.exit` in the engine.
- Network, rate-limit and cancel paths before the commit point leave local state unchanged, including any cached ETag or cursor.

## Security and privacy
- Tokens never appear in logs, errors, state, DTOs or tests; error text is scrubbed.
- Private data is opt-in and labelled; nothing private leaks into an export, a log or a future public profile.
- No `eval`, no shell string interpolation, no unvalidated ids used in file paths.

## Performance
- Anything that grows with history (the journal, activities, battles): is it bounded, paged or indexed? Does a read re-scan everything?

## Maintainability
- Duplicate logic that must stay in sync with another module (name both places). Dead exports and unused code.
- Comments explain why. No no-semicolon violations (see `CONTRIBUTING.md`).

## Test quality
- Would the test fail if the behaviour broke? Check that assertions are specific, not just "does not throw".
- Are failure paths covered: duplicates, retries, crashes, out-of-order input, bad input, and "nothing changed after the error" for failures before the commit point, with recovery from the journal for failures after it?
- Are tests deterministic (no real clock, network or home folder)? Do they depend on the machine's time zone or on timing?
- For a new rule: boundary fixtures taken from the PRD, not recomputed from the code under test.

## Common false positives to rule out
- A "bug" that the stated requirement or an ADR makes intentional.
- A problem that exists in a **prerequisite** PR or on `main`, not in this diff.
- A claim copied from an earlier review of an **older head**.
- A missing feature that another open issue owns.
- Environment noise: a failure that also happens on unmodified `main` (for example a Windows-only test).
