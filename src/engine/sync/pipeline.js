// @ts-check
/**
 * Incremental REST sync (#33): fetch events → normalize → dedupe → award →
 * battles → one journal write.
 *
 * - Idempotent: activity, award and battle ids are derived from GitHub ids,
 *   and anything already in the journal is skipped. A second sync of the same
 *   events adds nothing and awards 0 XP.
 * - Deterministic: activities are processed by (occurredAt, id), and streaks
 *   use every known active day, so API order doesn't change awards.
 * - Safe on failure: all network work happens before the store's lock is
 *   taken, and the store writes everything in one append. A network error,
 *   rate limit or cancellation leaves local state untouched.
 * - Late activity: awards are immutable, so an activity that arrives after a
 *   later day was already awarded never edits that award. If it lengthens the
 *   streak behind an earlier award, a new `xp_correction` entry is appended
 *   with the extra XP, so the total matches chronological processing
 *   (FR-SYNC-4). Its id names the award and the new multiplier, so a rerun
 *   adds nothing.
 * - Write order (DATA_MODELS.md §3.6): each activity, then its award, then
 *   its battle.
 *
 * Dependencies are injected: `client` is the GitHub adapter (#41) and
 * `store` is the journal store (#38); both are used only through the small
 * interfaces typed below.
 */
import { CommitQuestError } from '../../shared/errors.js'
import { normalizeEvents } from './normalize.js'
import { defaultRules } from './rules.js'

export const MAX_EVENT_PAGES = 3

/**
 * @typedef {import('./normalize.js').RawEvent} RawEvent
 * @typedef {import('./normalize.js').NormalizedActivity} NormalizedActivity
 * @typedef {{
 *   listEvents(input: { username: string, includePrivate?: boolean, maxPages?: number, etag?: string }):
 *     Promise<{ events: RawEvent[], notModified: boolean, etag?: string }>
 * }} EventSource
 * @typedef {{ seq: number, id: string, type: string, payload: Record<string, any> }} JournalEntry
 * @typedef {{
 *   entries(): JournalEntry[],
 *   transaction(fn: (state: unknown) => { entries: { type: string, id?: string, payload: object }[] } | Promise<{ entries: { type: string, id?: string, payload: object }[] }>):
 *     Promise<{ appended: JournalEntry[], skipped: string[] }>
 * }} JournalStore
 * @typedef {(activity: NormalizedActivity) => Record<string, any> | null} BattleResolver
 *   Returns a battle payload for a merged PR, or null. Combat rules belong to #40.
 * @typedef {{ phase: string, message: string, percent?: number, counts?: Record<string, number> }} SyncProgress
 */

/** @param {AbortSignal|undefined} signal */
function checkCancelled(signal) {
  if (signal?.aborted) throw new CommitQuestError('CQ_CANCELLED', 'Sync cancelled. Nothing was saved.')
}

/**
 * Build history lookups from journal activities plus the new batch.
 * @param {JournalEntry[]} journal @param {NormalizedActivity[]} batch
 */
function historyFrom(journal, batch) {
  const activities = journal.filter((e) => e.type === 'activity').map((e) => e.payload)
  const activeDates = new Set([...activities, ...batch.map((a) => a.payload)].map((p) => p.localDate))
  /** @type {Map<string, number>} */
  const commits = new Map()
  for (const p of activities)
    if (p.kind === 'commit') commits.set(p.localDate, (commits.get(p.localDate) ?? 0) + p.units)
  return {
    activeDates,
    commitsOn: (/** @type {string} */ date) => commits.get(date) ?? 0,
    /** @param {NormalizedActivity['payload']} p */
    count(p) {
      if (p.kind === 'commit') commits.set(p.localDate, (commits.get(p.localDate) ?? 0) + p.units)
    },
  }
}

/**
 * Corrections for awards already in the journal whose streak the new activities
 * lengthen. Awards stay untouched; each correction adds the missing XP.
 * @param {JournalEntry[]} journal @param {NormalizedActivity[]} fresh
 * @param {import('./rules.js').AwardRules} rules @param {Set<string>} known
 * @param {boolean} includePrivate @param {Set<string>} privateIds  activities known to be private
 */
function planCorrections(journal, fresh, rules, known, includePrivate, privateIds) {
  // With the opt-in, corrections a public-only run had to skip catch up even when nothing new arrives.
  if (!fresh.length && !includePrivate) return []
  const history = historyFrom(journal, fresh)
  /** @type {Map<string, JournalEntry['payload']>} */
  const activities = new Map(journal.filter((e) => e.type === 'activity').map((e) => [e.id, e.payload]))
  /** @type {Map<string, { multiplier: number, awardedXp: number }>} */
  const current = new Map()
  for (const e of journal) {
    if (e.type === 'xp_award') current.set(e.id, { multiplier: e.payload.multiplier, awardedXp: e.payload.awardedXp })
  }
  for (const e of journal) {
    const now = e.type === 'xp_correction' ? current.get(e.payload.awardId) : undefined
    if (now)
      current.set(e.payload.awardId, {
        multiplier: e.payload.multiplier,
        awardedXp: now.awardedXp + e.payload.awardedXp,
      })
  }
  const corrections = []
  for (const e of journal) {
    if (e.type !== 'xp_award') continue
    const activity = activities.get(e.payload.activityId)
    const now = current.get(e.id)
    if (!activity || !now) continue
    // A run without the opt-in still counts private days toward the streak (history above), but never hands a
    // private activity to the rules or corrects its award.
    const isPrivate = /** @type {any} */ (activity).repository?.private || privateIds.has(e.payload.activityId)
    if (isPrivate && !includePrivate) continue
    const next = rules.award(/** @type {any} */ (activity), history)
    if (!next || next.multiplier === now.multiplier) continue
    // Awards are immutable history: only a streak change under the same rules is corrected, never a rule change.
    if (e.payload.meta?.rulesVersion !== next.meta?.rulesVersion) continue
    const id = `award-adj:${e.id}:${next.multiplier}`
    if (known.has(id)) continue
    const total = Math.round(e.payload.baseXp * next.multiplier)
    corrections.push({
      type: 'xp_correction',
      id,
      payload: {
        entryType: 'correction',
        awardId: e.id,
        activityId: e.payload.activityId,
        kind: e.payload.kind,
        baseXp: e.payload.baseXp,
        previousMultiplier: now.multiplier,
        multiplier: next.multiplier,
        awardedXp: total - now.awardedXp,
        occurredAt: e.payload.occurredAt,
        meta: { ...next.meta, reason: 'late_activity' },
      },
    })
  }
  return corrections
}

/**
 * The issue a closure belongs to, so that closing, reopening and closing it again earns XP once.
 * @param {NormalizedActivity['payload']} p
 */
function issueKey(p) {
  const n = p.kind === 'issue_closed' ? p.details?.issueNumber : null
  return n == null ? null : `${p.repository.nameWithOwner}#${n}`
}

/**
 * Plan the journal entries for new activities. Pure.
 * @param {NormalizedActivity[]} activities  sorted, deduped
 * @param {JournalEntry[]} journal  existing entries
 * @param {{ rules?: import('./rules.js').AwardRules, resolveBattle?: BattleResolver, includePrivate?: boolean }} [options]
 *   `includePrivate`: this run's private-activity opt-in; earlier private merges reach the resolver only with it.
 */
export function planEntries(activities, journal, { rules = defaultRules, resolveBattle, includePrivate = false } = {}) {
  const known = new Set(journal.map((e) => e.id))
  // The privacy opt-in is enforced here too, not only by the client: without it, a private activity is neither
  // stored nor shown to the resolver, whoever calls the planner.
  const allowed = activities.filter((a) => includePrivate || !a.payload.repository?.private)
  const fresh = allowed.filter((a) => !known.has(a.id))
  const history = historyFrom(journal, fresh)
  /** @type {{ type: string, id: string, payload: Record<string, any> }[]} */
  const entries = []
  const awards = []
  const battles = []
  /** Issues whose closure already earned XP. */
  const closedIssues = new Set()
  for (const e of journal) {
    const key = e.type === 'activity' ? issueKey(/** @type {any} */ (e.payload)) : null
    if (key && known.has(`award:${e.id}:issue_closed`)) closedIssues.add(key)
  }
  /** @param {{ id: string, payload: NormalizedActivity['payload'] }} activity */
  const planBattle = (activity) => {
    const nodeId = activity.payload.details?.prNodeId
    if (activity.payload.kind !== 'pr_merged' || !nodeId || !resolveBattle) return
    const id = `battle:${nodeId}`
    if (known.has(id)) return
    const payload = resolveBattle(/** @type {NormalizedActivity} */ (activity))
    if (!payload) return
    const entry = { type: 'battle', id, payload: { ...payload, id, activityId: activity.id } }
    entries.push(entry)
    battles.push(entry)
    known.add(id) // one battle per PR, even if GitHub reports the merge twice
  }
  // A merge recorded while no resolver was wired in, or that the resolver could not settle, gets its battle on a
  // later sync: the battle id is still free, so it is planned now.
  // A merge recorded without its PR node id learns it from a newer copy in this batch, or from the pr_identity
  // entry an earlier copy left. That entry is written whether or not the battle settles now, so a later sync that
  // fetches nothing (a 304, or an empty batch) can still plan it.
  const batchCopy = new Map(activities.map((a) => [a.id, a]))
  // Every identity record for a merge combines: any gives the node id, and any private one makes it private for
  // good (`pr-id:<activity>:private` records a private copy seen after the node id was already known).
  /** @type {Map<string, { prNodeId: string, private: boolean }>} */
  const identities = new Map()
  for (const e of journal) {
    const p = /** @type {any} */ (e).payload
    if (e.type !== 'pr_identity' || typeof p?.prNodeId !== 'string') continue
    const seen = identities.get(p.activityId)
    identities.set(p.activityId, {
      prNodeId: seen?.prNodeId ?? p.prNodeId,
      private: Boolean(seen?.private || p.private),
    })
  }
  for (const e of journal) {
    if (e.type !== 'activity') continue
    const recorded = /** @type {any} */ (e)
    if (recorded.payload.kind !== 'pr_merged') continue
    const copy = /** @type {any} */ (batchCopy.get(e.id))
    // The run's privacy choice applies to recorded history too: no private merge reaches the resolver without it.
    const identity = identities.get(e.id)
    // A node id learned from a private copy stays private, even if the merge was first recorded as public.
    const isPrivate = recorded.payload.repository?.private || copy?.payload.repository?.private || identity?.private
    // The newest copy carries the newest details (lines changed, for example), but a sparse copy must not hide a
    // PR node id that is already known, from the record or from an earlier pr_identity.
    const learned = copy?.payload.details?.prNodeId
    const knownNodeId = recorded.payload.details?.prNodeId ?? identity?.prNodeId
    const nodeId = knownNodeId ?? learned
    const copyPrivate = Boolean(copy?.payload.repository?.private)
    /** @param {string} id @param {boolean} priv @param {string} prNodeId */
    const remember = (id, priv, prNodeId = nodeId) => {
      if (!known.has(id))
        entries.push({ type: 'pr_identity', id, payload: { activityId: e.id, prNodeId, private: priv } })
      known.add(id)
    }
    if (isPrivate && !includePrivate) {
      // Refused this run, and kept refused: the marker holds only ids already known, nothing from the private copy.
      if (copyPrivate && knownNodeId && !recorded.payload.repository?.private && !identity?.private) {
        remember(`pr-id:${e.id}:private`, true, knownNodeId)
      }
      continue
    }
    if (learned && !recorded.payload.details?.prNodeId && !identity) remember(`pr-id:${e.id}`, copyPrivate)
    // A private copy of a merge recorded as public is remembered even when the node id was already known, so a
    // later public-only run (an empty batch or a 304) can't fall back to the old public label.
    else if (copyPrivate && nodeId && !recorded.payload.repository?.private && !identity?.private) {
      remember(`pr-id:${e.id}:private`, true)
    }
    // Details merge field by field: a newer copy adds what it knows, and a sparse one (nulls) hides nothing.
    const details = { ...recorded.payload.details }
    for (const [key, value] of Object.entries(copy?.payload.details ?? {})) if (value != null) details[key] = value
    // The opt-in allows processing a private merge, not relabeling it: the resolver sees the effective label.
    const repository = { ...recorded.payload.repository, private: Boolean(isPrivate) }
    planBattle({
      ...recorded,
      payload: { ...recorded.payload, repository, details: { ...details, prNodeId: nodeId ?? null } },
    })
  }
  for (const activity of fresh) {
    entries.push({ type: 'activity', id: activity.id, payload: activity.payload })
    const key = issueKey(activity.payload)
    const award = key && closedIssues.has(key) ? null : rules.award(activity.payload, history)
    if (key && award) closedIssues.add(key)
    history.count(activity.payload)
    if (award) {
      const entry = {
        type: 'xp_award',
        id: `award:${activity.id}:${activity.payload.kind}`,
        payload: {
          entryType: 'activity',
          activityId: activity.id,
          kind: activity.payload.kind,
          baseXp: award.baseXp,
          multiplier: award.multiplier,
          awardedXp: award.awardedXp,
          occurredAt: activity.payload.occurredAt,
          meta: { ...award.meta, source: activity.payload.source },
        },
      }
      if (!known.has(entry.id)) {
        entries.push(entry)
        awards.push(entry)
      }
    }
    planBattle(activity)
  }
  // A merge marked private by an identity record, or by a private copy in this batch, is private for corrections too.
  const privateIds = new Set([
    ...[...identities].filter(([, v]) => v.private).map(([id]) => id),
    ...activities.filter((a) => a.payload.repository?.private).map((a) => a.id),
  ])
  const corrections = planCorrections(journal, fresh, rules, known, includePrivate, privateIds)
  entries.push(...corrections)
  return {
    entries,
    fresh,
    awards,
    battles,
    corrections,
    eligible: allowed.length,
    duplicates: allowed.length - fresh.length,
  }
}

/**
 * Run one sync.
 * @param {{
 *   client: EventSource,
 *   store: JournalStore,
 *   username: string,
 *   timezone?: string,
 *   includePrivate?: boolean,
 *   force?: boolean,
 *   maxPages?: number,
 *   rules?: import('./rules.js').AwardRules,
 *   resolveBattle?: BattleResolver,
 *   clock?: { now(): Date },
 *   signal?: AbortSignal,
 *   onProgress?: (p: SyncProgress) => void,
 * }} options
 */
export async function runSync({
  client,
  store,
  username,
  timezone = 'UTC',
  includePrivate = false,
  force = false,
  maxPages = MAX_EVENT_PAGES,
  rules,
  resolveBattle,
  clock = { now: () => new Date() },
  signal,
  onProgress,
}) {
  // onProgress is synchronous: to cancel, throw from it or abort `signal`. A returned promise is never awaited,
  // and its rejection is always handled, so an async observer can neither cancel a run nor crash the host.
  const report = (/** @type {SyncProgress} */ p) => {
    const returned = /** @type {unknown} */ (onProgress?.(p))
    if (returned && typeof (/** @type {any} */ (returned).then) === 'function') {
      ;/** @type {Promise<unknown>} */ (returned).then(undefined, () => {})
    }
  }
  const startedAt = clock.now().toISOString()
  checkCancelled(signal)

  report({ phase: 'fetch-events', message: 'Fetching recent GitHub events', percent: 10 })
  const pages = Math.min(Math.max(1, maxPages), MAX_EVENT_PAGES)
  const fetched = await client.listEvents({
    username,
    includePrivate,
    maxPages: pages,
    ...(force ? { etag: '' } : {}),
  })
  checkCancelled(signal)

  const { activities, excluded } = normalizeEvents(fetched.notModified ? [] : fetched.events, { username, timezone })
  report({
    phase: 'normalize',
    message: `${activities.length} activities from ${fetched.events.length} events`,
    percent: 40,
    counts: { events: fetched.events.length },
  })

  /** @type {ReturnType<typeof planEntries> | null} */
  let plan = null
  /** @type {{ appended: JournalEntry[], skipped: string[] }} */
  let written = { appended: [], skipped: [] }
  // With a resolver, a run also settles battles for merges recorded earlier without one; with the private opt-in,
  // it also catches up corrections an earlier public-only run skipped.
  const planning = activities.length > 0 || Boolean(resolveBattle) || includePrivate
  if (planning) {
    written = await store.transaction(() => {
      checkCancelled(signal)
      plan = planEntries(activities, store.entries(), { rules, resolveBattle, includePrivate })
      report({ phase: 'award', message: `${plan.fresh.length} new activities`, percent: 70 })
      // The observer may abort from the progress callback, so look again before handing entries to the store
      checkCancelled(signal)
      // The last chance to cancel: the store writes once this callback returns
      report({ phase: 'save', message: 'Saving', percent: 90 })
      checkCancelled(signal)
      return { entries: plan.entries }
    })
  }
  const p = /** @type {ReturnType<typeof planEntries> | null} */ (plan)
  const appendedIds = new Set(written.appended.map((e) => e.id))
  const awards = (p?.awards ?? []).filter((a) => appendedIds.has(a.id))
  const battles = (p?.battles ?? []).filter((b) => appendedIds.has(b.id))
  const corrections = (p?.corrections ?? []).filter((c) => appendedIds.has(c.id))
  const newActivities = (p?.fresh ?? []).filter((a) => appendedIds.has(a.id))

  if (!planning) {
    report({ phase: 'save', message: 'Nothing to save', percent: 90 })
    // No transaction ran, so nothing has committed: an abort raised at normalize or save still cancels (FR-SYNC-8).
    checkCancelled(signal)
  }
  // The journal is written now. A throwing observer must not turn a committed run into a failed one, because a
  // retry would find every entry already recorded and could not report them again.
  try {
    report({ phase: 'done', message: 'Sync complete', percent: 100, counts: { newActivities: newActivities.length } })
  } catch {
    // ignored: the run has committed
  }
  // The batch is durable now, so a failing clock must not turn the run into a failure.
  let finishedAt = startedAt
  try {
    finishedAt = clock.now().toISOString()
  } catch {
    // keep startedAt
  }
  return {
    runId: `sync-${startedAt}`,
    startedAt,
    finishedAt,
    notModified: fetched.notModified,
    fetched: {
      events: fetched.events.length,
      contributionDays: 0,
      pages: fetched.notModified ? 0 : Math.min(pages, Math.max(1, Math.ceil(fetched.events.length / 100))),
    },
    newActivities: newActivities.length,
    // Only activities this run may keep count: a private one refused without the opt-in is not a duplicate.
    duplicatesSkipped: (p?.eligible ?? 0) - newActivities.length,
    excluded,
    xpAwarded: [...awards, ...corrections].reduce((sum, a) => sum + a.payload.awardedXp, 0),
    activities: newActivities.map((a) => ({ id: a.id, ...a.payload })),
    awards: awards.map((a) => ({ id: a.id, ...a.payload })),
    battles: battles.map((b) => b.payload),
  }
}
