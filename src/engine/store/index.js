// @ts-check
/**
 * Crash-safe store: journal + snapshot + lock + migrations (DATA_MODELS.md §3.6).
 *
 *   const store = openStore({ dataDir })
 *   const { state } = store.load();                        // read, no lock
 *   await store.write([{ type: 'activity', id: 'act:…', payload }])
 *   await store.transaction(async (state) => ({ entries, set: { character } }))
 *
 * Write protocol, all inside the lock:
 *   1. lock  2. repair + load  3. fold the new entries (validates them)
 *   4. append (fsync)  5. snapshot (atomic, keeps .bak)  6. unlock
 * A crash anywhere before step 5 is recovered on the next load by replaying
 * the journal tail; ids make re-running the same write a no-op.
 *
 * Recovery order for the snapshot: state.json → state.json.bak → full replay
 * of the journal. Damaged snapshots are moved aside (`.corrupt-<time>-<id>`) on
 * the next write, never deleted, and only once a write can go ahead: a store
 * that has nothing to rebuild from refuses the write and leaves them in place.
 *
 * Before the append, the writer checks that it still owns the lock, so a
 * transaction that outlived its lock writes nothing.
 */
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { dirname, join } from 'node:path'
import { CommitQuestError } from '../../shared/errors.js'
import { SETTABLE, STATE_SCHEMA_VERSION, emptyState, foldEntries } from './fold.js'
import { syncDir } from './fsx.js'
import { createJournal } from './journal.js'
import { acquireLock } from './lock.js'
import { MIGRATIONS } from './migrations/index.js'
import { runMigrations } from './migrations.js'
import { STATE_FILE, quarantine, readSnapshots, replayProblem, writeSnapshot } from './snapshot.js'

export { emptyState, foldEntries, derivedView } from './fold.js'
export { STALE_LOCK_MS } from './lock.js'

/**
 * @typedef {import('./fold.js').StoreState} StoreState
 * @typedef {import('./journal.js').NewEntry} NewEntry
 * @typedef {import('./journal.js').JournalEntry} JournalEntry
 * @typedef {{
 *   source: 'snapshot'|'backup'|'journal'|'empty',
 *   replayed: number,
 *   truncatedBytes: number,
 *   damaged: { file: string, problem: string }[],
 *   quarantined: string[],
 *   migratedFrom: number[],
 * }} Recovery
 * `setId` is the caller's stable operation id, needed only for a `set` written without facts.
 * @typedef {{ entries?: NewEntry[], set?: { character?: object, streak?: object, coverage?: object },
 *   setId?: string }} WritePlan
 */

/**
 * @param {{
 *   dataDir: string,
 *   clock?: { now(): Date },
 *   staleLockMs?: number,
 *   migrations?: readonly import('./migrations.js').Migration[],
 *   schemaVersion?: number,
 *   hooks?: { afterAppend?: () => void, beforeSnapshot?: () => void, beforeSnapshotRename?: () => void },
 * }} options
 */
export function openStore({
  dataDir,
  clock = { now: () => new Date() },
  staleLockMs,
  migrations = MIGRATIONS,
  schemaVersion = STATE_SCHEMA_VERSION,
  hooks = {},
}) {
  const journal = createJournal({ dir: dataDir, clock })

  /** A new state at the schema this store runs: the empty one, taken through the configured migrations. */
  const freshState = () => runMigrations(emptyState(), migrations, schemaVersion).state

  /**
   * Load the current state. With `repair` (lock held), also truncate a partial
   * journal line, move damaged snapshots aside and back up before migrating.
   * @param {{ repair?: boolean }} [options]
   * @returns {{ state: StoreState|null, recovery: Recovery }}
   */
  function load({ repair = false } = {}) {
    // Snapshot first: a writer that finishes between the two reads can only leave the snapshot behind the
    // journal (replayed below), never ahead of it.
    const { candidates, damaged } = readSnapshots(dataDir)
    const { entries, truncatedBytes } = journal.read({ repair })
    /** @type {Recovery} */
    const recovery = { source: 'empty', replayed: 0, truncatedBytes, damaged, quarantined: [], migratedFrom: [] }

    /** @type {StoreState|null} */
    let base = null
    for (const candidate of candidates) {
      if (candidate.state.meta.lastSeq > journal.lastSeq) {
        damaged.push({
          file: candidate.file,
          problem: `ahead of the journal (${candidate.state.meta.lastSeq} > ${journal.lastSeq})`,
        })
        continue
      }
      const { state, applied } = runMigrations(candidate.state, migrations, schemaVersion)
      const unusable = replayProblem(state)
      if (unusable) {
        damaged.push({ file: candidate.file, problem: unusable })
        continue
      }
      if (applied.length && repair) {
        copyFileSync(join(dataDir, candidate.file), join(dataDir, `${STATE_FILE}.bak.${applied[0]}`))
      }
      recovery.migratedFrom = applied
      recovery.source = candidate.file === STATE_FILE ? 'snapshot' : 'backup'
      base = state
      break
    }

    if (!base) {
      if (entries.length === 0) {
        if (damaged.length) {
          throw new CommitQuestError(
            'CQ_DATA_CORRUPT',
            'Saved game data is damaged and there is no journal to rebuild it from.',
            {
              hint: 'Run `commitquest init --overwrite` to start over.',
              details: { damaged },
            },
          )
        }
        return { state: null, recovery }
      }
      base = freshState()
      recovery.source = 'journal'
    }

    // Only now is a write certain to go ahead, so only now are damaged files moved aside.
    if (repair) {
      for (const { file } of damaged) {
        if (existsSync(join(dataDir, file))) recovery.quarantined.push(quarantine(dataDir, file, clock.now()))
      }
    }

    const tail = entries.filter((e) => e.seq > /** @type {StoreState} */ (base).meta.lastSeq)
    recovery.replayed = tail.length
    return { state: foldEntries(tail, /** @type {StoreState} */ (base)), recovery }
  }

  /**
   * Run `fn` under the lock and persist what it returns.
   * @param {(state: StoreState|null) => WritePlan | void | Promise<WritePlan | void>} fn
   */
  async function transaction(fn) {
    const createdDir = mkdirSync(dataDir, { recursive: true })
    if (createdDir) syncDir(dirname(createdDir))
    const release = acquireLock(dataDir, { clock, staleMs: staleLockMs })
    try {
      const { state, recovery } = load({ repair: true })
      const plan = (await fn(state ? structuredClone(state) : null)) ?? {}
      const set = plan.set ?? {}
      const refuse = (/** @type {string} */ message) =>
        new CommitQuestError('CQ_STATE_CONFLICT', `Refusing an invalid write: ${message}`, {
          hint: 'Nothing was saved. This is a bug in the caller; please report it.',
        })
      if (typeof set !== 'object' || set === null || Array.isArray(set)) throw refuse('set must be an object.')
      for (const key of Object.keys(set)) if (!SETTABLE.includes(key)) throw refuse(`cannot set "${key}".`)
      // `set` is journaled and snapshotted as JSON, so it must survive JSON unchanged, checked before any write.
      let json
      try {
        json = JSON.parse(JSON.stringify(set))
      } catch (err) {
        throw refuse(`set cannot be written as JSON: ${/** @type {Error} */ (err).message}`)
      }
      if (!isDeepStrictEqual(json, set)) throw refuse('set does not survive JSON unchanged.')

      // A `set` is journaled with the facts it goes with, in the same group, so a crash after the append
      // replays it too instead of keeping the old character, streak or coverage.
      const planned = [...(plan.entries ?? [])]
      if (Object.keys(set).length) {
        // A stable id, never a counter: with facts, it comes from their ids, so retrying the same plan skips the
        // set along with them instead of replaying it over a newer one; alone, it is the caller's operation id.
        const factIds = planned.map((e) => e?.id).filter((id) => typeof id === 'string')
        let id
        if (factIds.length) {
          id = `set:facts:${createHash('sha256').update(JSON.stringify(factIds.sort())).digest('hex').slice(0, 24)}`
        } else if (typeof plan.setId === 'string' && plan.setId) id = `set:op:${plan.setId}`
        else throw refuse('a set without facts needs a setId, the stable id of the operation.')
        planned.push({ type: 'state_set', id, payload: { values: json } })
      }
      const { entries: appended, skipped } = journal.prepare(planned)
      let next
      try {
        next = foldEntries(appended, state ?? freshState()) // validate before anything reaches disk
      } catch (err) {
        if (/** @type {any} */ (err)?.code !== 'CQ_DATA_CORRUPT') throw err
        throw new CommitQuestError(
          'CQ_STATE_CONFLICT',
          `Refusing an invalid write: ${/** @type {Error} */ (err).message}`,
          {
            hint: 'Nothing was saved. This is a bug in the caller; please report it.',
            details: /** @type {any} */ (err).details,
          },
        )
      }
      release.assertOwned() // the callback may have outlived the lock
      journal.commit(appended)
      hooks.afterAppend?.()

      const now = clock.now().toISOString()
      next.meta.createdAt ??= now
      next.meta.updatedAt = now

      hooks.beforeSnapshot?.()
      writeSnapshot(dataDir, next, { beforeRename: hooks.beforeSnapshotRename })
      return { state: next, appended, skipped, recovery }
    } finally {
      release()
    }
  }

  return {
    load,
    transaction,
    /** @param {NewEntry[]} entries @param {WritePlan['set']} [set] @param {string} [setId] */
    write: (entries, set, setId) => transaction(() => ({ entries, set, setId })),
    /** Read every journal entry (no repair). */
    entries: () => journal.read().entries,
  }
}
