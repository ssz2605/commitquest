// @ts-check
/**
 * Crash-safe store: journal + snapshot + lock + migrations (DATA_MODELS.md §3.6).
 *
 *   const store = openStore({ dataDir })
 *   const { state } = store.load();                        // read, no lock
 *   await store.write([{ type: 'activity', id: 'act:…', payload }])
 *   // setId: made once per change and kept for its retries, never derived from the values
 *   await store.transaction(async (state) => ({ entries, set: { character }, setId }))
 *
 * Write protocol, all inside the lock:
 *   1. lock  2. load  3. fold the new entries (validates them)
 *   4. repair (truncate a dropped tail, back up before migrating), sync the journal, append (fsync)
 *   5. snapshot (atomic, keeps .bak)  6. unlock
 * A write refused in 3 leaves the data folder exactly as it found it.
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
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { dirname, join, resolve } from 'node:path'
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
 * `setId` is the caller's stable operation id for a `set`: made once per change, reused only to retry it.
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
   * Read the current state. With `repair` (only inside the transaction, lock held), also truncate a partial
   * journal line and back up before migrating. Damaged snapshots are only listed: the transaction moves them
   * aside once its write has committed, so a refused write leaves the data folder as it found it.
   * @param {{ repair?: boolean }} [options]
   * @returns {{ state: StoreState|null, recovery: Recovery }}
   */
  function readState({ repair = false } = {}) {
    // Snapshot first: a writer that finishes between the two reads can only leave the snapshot behind the
    // journal (replayed below), never ahead of it.
    const { candidates, damaged } = readSnapshots(dataDir)
    const { entries, truncatedBytes } = journal.read({ repair })
    /** Settable fields the journal has written: only those can be checked against it. */
    const setKeys = [
      ...new Set(entries.flatMap((e) => (e.type === 'state_set' ? Object.keys(e.payload.values ?? {}) : []))),
    ]
    /** @param {StoreState} s */
    const journalOwned = (s) => ({
      xp: s.xp.total,
      counters: s.counters,
      battles: s.battles.counters,
      set: Object.fromEntries(setKeys.map((k) => [k, /** @type {any} */ (s)[k] ?? null])),
    })
    /** @type {StoreState | null | undefined} */
    let rebuilt
    /** The journal replayed from the start, or null when it can't be. */
    const rebuild = () => {
      if (rebuilt !== undefined) return rebuilt
      try {
        rebuilt = foldEntries(entries, freshState())
      } catch (err) {
        if (/** @type {any} */ (err)?.code !== 'CQ_DATA_CORRUPT') throw err
        rebuilt = null
      }
      return rebuilt
    }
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
      // A snapshot that passes the shape checks can still be wrong (an XP total no award history adds up to):
      // it is used only if the journal tail replays onto it, otherwise the next candidate or a full replay is.
      const tail = entries.filter((e) => e.seq > state.meta.lastSeq)
      let folded
      try {
        folded = foldEntries(tail, state)
      } catch (err) {
        if (/** @type {any} */ (err)?.code !== 'CQ_DATA_CORRUPT') throw err
        damaged.push({
          file: candidate.file,
          problem: `the journal does not replay onto it: ${/** @type {Error} */ (err).message}`,
        })
        continue
      }
      // The journal is the truth for what it alone decides: XP, the counters, and any character, streak or
      // coverage it has set. A snapshot that disagrees there is wrong even at the journal's tip, so it is not used.
      // Shapes a migration adds (a field on items, say) are not compared: a replay doesn't migrate what it
      // re-creates, so they would differ on a valid snapshot. A journal that can't replay leaves nothing to compare.
      const truth = rebuild()
      if (truth && !isDeepStrictEqual(journalOwned(folded), journalOwned(truth))) {
        damaged.push({ file: candidate.file, problem: 'it does not match the journal' })
        continue
      }
      if (applied.length && repair) {
        copyFileSync(join(dataDir, candidate.file), join(dataDir, `${STATE_FILE}.bak.${applied[0]}`))
      }
      recovery.migratedFrom = applied
      recovery.source = candidate.file === STATE_FILE ? 'snapshot' : 'backup'
      recovery.replayed = tail.length
      return { state: folded, recovery }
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

    recovery.replayed = entries.length
    return { state: foldEntries(entries, /** @type {StoreState} */ (base)), recovery }
  }

  /**
   * Load the current state. Read-only: it takes no lock and never changes the data folder. Because it takes no
   * lock, it can see a write whose fsync has not finished; if that fsync then fails, the write is cut back off
   * and the next load no longer shows it. Use it to display state, and decide what to write inside a transaction.
   */
  const load = () => readState()

  /**
   * Run `fn` under the lock and persist what it returns.
   * @param {(state: StoreState|null) => WritePlan | void | Promise<WritePlan | void>} fn
   */
  async function transaction(fn) {
    const createdDir = mkdirSync(dataDir, { recursive: true })
    // Every directory this created must be linked durably into its parent, not just the first one: otherwise a
    // power loss can leave the journal and snapshot unreachable. The data folder itself is synced when the
    // journal file is created in it.
    if (createdDir) {
      try {
        for (let dir = resolve(dataDir); ; dir = dirname(dir)) {
          syncDir(dirname(dir))
          if (dir === resolve(createdDir) || dirname(dir) === dir) break
        }
      } catch (err) {
        throw new CommitQuestError('CQ_UNKNOWN', 'The data folder could not be synced to disk, so nothing was saved.', {
          hint: 'Check that the disk is healthy and the folder is writable, then run the command again.',
          cause: err,
        })
      }
    }
    const release = acquireLock(dataDir, { clock, staleMs: staleLockMs })
    try {
      const { state, recovery } = readState()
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
        // A stable id, never a counter, and never derived from the values: the caller's operation id, made once
        // per change and reused only to retry it. Values can't identify a change (A, then B, then A again must
        // all apply), and a retry of an older change is skipped instead of replayed over a newer one.
        if (typeof plan.setId !== 'string' || !plan.setId) {
          throw refuse('a set needs a setId, the stable id of the operation, reused only when retrying it.')
        }
        const id = `set:op:${plan.setId}`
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
      // The write goes ahead, so only now does recovery change files: a refused write leaves them as they were.
      if (recovery.truncatedBytes > 0 || recovery.migratedFrom.length) readState({ repair: true })
      // A crashed writer can leave a complete group that never reached fsync. This write may skip its ids and
      // report success, so it is made durable before anything is acknowledged.
      journal.syncNewest()
      journal.commit(appended)
      hooks.afterAppend?.()

      // Past the commit point: a damaged snapshot is about to be replaced, so only now is it moved aside.
      for (const { file } of recovery.damaged) {
        if (existsSync(join(dataDir, file))) recovery.quarantined.push(quarantine(dataDir, file, clock.now()))
      }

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
