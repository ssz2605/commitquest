---
name: review-pr
description: Systematically review a CommitQuest pull request, including very large ones, and report only verified, actionable findings. Use when asked to review, re-review or audit a PR (by number or URL), especially engine, contract, sync or persistence changes. Never modifies the PR: no edits, commits, pushes, merges or comments.
argument-hint: "<PR number or URL> [optional focus: concurrency, growth, or both]"
user-invocable: true
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash(git fetch *)
  - Bash(git diff *)
  - Bash(git log *)
  - Bash(git show *)
  - Bash(git merge-base *)
  - Bash(git merge-tree *)
  - Bash(git rev-list *)
  - Bash(git ls-tree *)
  - Bash(git worktree *)
---

# /review-pr: review a pull request without guessing

Review `$ARGUMENTS`. The goal is a short list of **verified** findings, not a long list of suspicions. A review that finds nothing is a good review if you checked properly.

## Rules that are never relaxed

1. **Never modifies the PR.** Never edit the PR's files, commit, push, merge, rebase, or post comments. Work only in a throwaway worktree and a scratch folder, and remove them at the end. (Fetching and creating a worktree write to the local `.git` folder, and running a PR's tests runs its code; see Step 4.)
2. **No finding without evidence.** Every reported defect has a file and line, a concrete failure scenario you actually ran or traced, the impact, and the requirement or contract it breaks (a PRD section, an issue, `AGENTS.md`, or a type in `src/shared/`).
3. **No quota.** Never invent or pad findings to look thorough. Zero findings is a valid result.
4. **Review the right code.** Record the head SHA you reviewed. Do not report problems from an older diff or a stale local copy, and re-check your claims against the current head.
5. **Report what you ran.** State exactly which commands and tests ran, with results, and what you did not run and why. Never say "tests pass" for a run you did not do.

## Step 1: Establish context (before reading any code)

- Fetch the base and the PR head into remote-tracking refs, **forcing** the update so a force-pushed PR and a moved base are both picked up: `git fetch https://github.com/upstream-oss/commitquest.git +main:refs/remotes/upstream-main +refs/pull/N/head:refs/remotes/pr/N` (use the PR's real base branch if it is not `main`). Stop if the fetch fails. Record the head SHA, then note the merge base, the commit count and `git diff --stat refs/remotes/upstream-main...refs/remotes/pr/N`. Always diff against the freshly fetched base ref, never a local branch that may be stale, or changes already merged into the base will be blamed on the PR.
- Read the PR description and the issue it closes (use the web if `gh` is unavailable). Extract the **stated requirements and acceptance criteria**.
- Find **prerequisites and dependents**: a base other than `main`, commits in the branch that belong to another PR, "depends on" text, and code that imports files this PR does not add. Run `git merge-tree --write-tree` against the other open PRs to see real conflicts.
- Read the authority chain, in this order of precedence: `docs/PRD.md` (normative), then `AGENTS.md`, then any contract and architecture docs in `docs/`, then research docs. Apply the precedence first: the PRD is normative and explicitly supersedes `docs/GAME_DESIGN.md` and the README's gameplay claims where they conflict, so a PR that follows a lower-ranked doc against the PRD is a **defect** (cite the PRD section). Only where the PRD is silent or contradicts itself, or where equally ranked docs disagree, is it an **unresolved requirement** and not a defect.
- Read **Project flow** and **Direction** in `AGENTS.md`: the expected sync flow, the issue-to-merge flow, and the planned move from the CLI to an online battle platform. Note which steps of that flow this PR touches, and whether it affects the boundaries the online stage will rely on.
- Decide the scope: what this PR is responsible for, and what belongs to its prerequisites or to other issues.
- **Create the throwaway worktree now:** `git worktree add --detach <scratch>/wt-N refs/remotes/pr/N`. Creating a worktree runs no PR code. Do all reading and searching in it (or with `git grep <pattern> refs/remotes/pr/N`), never in your original checkout: that may be on another branch and would miss code the PR adds.

## Step 2: Plan the sections

Split the diff into logical groups, each under about 600 changed lines, and review them in this order so each builds on the last:

1. contracts and shared types (`src/shared/`), 2. pure domain rules, 3. adapters and I/O, 4. persistence, 5. sync or orchestration, 6. CLI/UI, 7. tests and fixtures, 8. tooling, CI and docs.

For a large PR, write the section plan first, then keep a **ledger** in your scratch folder: one line per candidate finding with its status (`candidate`, `verified`, `refuted`, `question`). Do not rely on memory across sections. Skim fixtures and generated files; read tests for what they actually assert.

## Step 3: Review each section

For each section read the code, then use [CHECKLIST.md](CHECKLIST.md) for the areas that apply: correctness and edge cases, architecture boundaries, contract compatibility, error handling, security, performance, concurrency and idempotency, maintainability, and test quality.

**Check flow conformance.** Does the change keep the expected sync and read flow (`AGENTS.md`, Project flow): network before the lock, normalize, dedupe, sort, award, one durable append, then the snapshot? Does the PR follow the contribution flow: an issue, a focused size, one commit, a complete description, and passing checks? A change to the flow without an update to `AGENTS.md` is worth a note. Report contribution-flow gaps as coordination notes, not defects, unless they break a stated requirement.

**Trace, don't just read.** For every important changed function find its callers (search in the worktree), the contract it implements, what it persists, and what consumes its output. A function that looks wrong in isolation is often guarded by its caller; one that looks fine can break a consumer.

## Optional focus

If `$ARGUMENTS` names a focus, spend extra effort there. The other checks still apply, and the two focuses can be combined.

- **`concurrency`**: go deeper on races and retries. For each shared resource the PR touches, write down the interleavings of two processes and the retry points of one process, and reproduce the dangerous ones. State where each guarantee lives (the pure engine, the caller or the store), and flag any that depends on the caller.
- **`growth`**: the CLI is the first stage of the project and the planned next stage is an **online battle platform** (see "Direction" in `AGENTS.md`). Assess whether the change keeps the design open for that stage. Trace it through the change: what in the domain rules, identity, persistence, sync and contracts would have to change for online interactions, and what would not. Use the "Growth without rewrites" section of [CHECKLIST.md](CHECKLIST.md). The online platform is a direction, not a current requirement (`docs/PRD.md` defines today's scope), so never report the absence of online features as a defect, and never ask for them to be built. Do flag changes that would make them hard to add later. Report couplings as **architecture suggestions**, each with the cost of doing nothing, and separate "worth doing now" from "defer until the feature is defined".

## Step 4: Verify candidates

In the worktree you created in Step 1:

- **Trust check first.** Installing dependencies or running tests runs code from the PR. Before running anything, read the diff for changes to `package.json` scripts (especially `preinstall`, `install`, `postinstall` and `prepare`), the lockfile, CI workflows and test setup files. These commands are **not pre-approved**, so you will be asked: approve them only for PRs from trusted authors or inside a sandbox. Otherwise report them as "not run (untrusted code)" and verify by reading.
- Install with `npm ci --ignore-scripts`, then run what the repo defines: `npm test` when the script exists (it can run more than `node --test`, for example content validation, which is what the repo's CI runs), otherwise `node --test`, plus the typecheck if a `tsconfig.json` exists. Run only what is relevant and feasible; note known unrelated failures separately.
- **Reproduce each candidate** with the smallest script that shows it. For concurrency and retries, construct an explicit interleaving or retry sequence and run it; use multiple processes against a temp folder when the bug needs real races.
- **Try to refute it first.** Look for a guard in the caller, a test that covers it, a doc that makes it intended, or input that can't occur. Keep only what survives.
- If you cannot reproduce but the code provably violates a cited requirement, say "by inspection" and why. If you can neither reproduce nor prove it, it is a question, not a finding.

## Step 5: Classify and report

Sort everything into exactly these groups and keep them separate:

- **Confirmed defects**: reproduced or provable, with the evidence above.
- **Questions and unresolved requirements**: the docs or issue are silent or contradict each other. State what needs deciding and by whom. Never present these as bugs.
- **Architecture suggestions**: optional, justified by the actual code, with the cost of doing nothing.
- **Dependencies and coordination**: what must merge first, real merge conflicts with other PRs, and issues that belong to a prerequisite (reported once, not repeated on every dependent PR).

Use this format:

```
## PR #N: <title> (head <sha>, base <branch>)
Purpose / requirements: ...
Dependencies: ...
Checks run: <command> -> <result>   (and: not run: <what, why>)

### Confirmed defects
1. <short title> [severity]
   Where: path:line
   Scenario: <exact steps or interleaving>
   Impact: ...
   Violates: <PRD section / issue / contract>
   Evidence: <command and output, or "by inspection" with reasoning>

### Questions / unresolved requirements
### Architecture suggestions
### Limitations of this review
```

Severity: **high** = wrong results, data loss or corruption, or a security problem in a realistic scenario; **medium** = wrong in a plausible edge case or a contract violation; **low** = minor, only if a maintainer would act on it.

## Finish

Remove the worktree (`git worktree remove --force`) and any scratch files you created outside the repo. Do not leave the repository changed: run `git status` and confirm it is clean.
