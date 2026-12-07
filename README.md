# CommitQuest

```
  â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—
  â•‘                                                           â•‘
  â•‘    > You have mass mass mass mass mass mass mass mass     â•‘
  â•‘                                                           â•‘
  â•‘    Just kidding.                                          â•‘
  â•‘                                                           â•‘
  â•‘    > You have mass mass mass mass mass mass mass mass     â•‘
  â•‘                                                           â•‘
  â•‘    Ok that's a bug. Let's start over.                     â•‘
  â•‘                                                           â•‘
  â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
```

```
  â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—
  â•‘                                                           â•‘
  â•‘    > You wake up in a dark repository.                    â•‘
  â•‘    > There is a README in front of you.                   â•‘
  â•‘    > You read it.                                         â•‘
  â•‘                                                           â•‘
  â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
```

CommitQuest is a game that plays itself. You don't press buttons or
grind dungeons. You just write code. Push commits. Open pull requests.
Review other people's work. The game watches your GitHub and turns all
of it into an RPG.

Your commits become experience points. Your merged PRs become boss
fights against monsters that live inside this repository. A week-long
commit streak gives you a buff. A failing CI pipeline curses you.

You have a character with stats, a class, items, and a level. You
didn't choose any of it. Your code did.

## How the game reads your code

```
  You push a commit â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> +10 XP
  You get a PR merged â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> Boss fight
  You review someone's PR â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> +25 XP, Guardian buff
  You open an issue â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> Quest accepted
  You close an issue â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> Quest complete, +20 XP
  CI passes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> Shield restored
  CI fails â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> Cursed. Stats drop.
  7+ day commit streak â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> 1.5x multiplier ("Focused" label)
  30+ day streak â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€> 3.0x. You're a machine.
```

## You don't pick a class. Your code picks it for you.

The game looks at what files you touch most and assigns you a class:

```
  Backend Mage       You live in .py .java .go .rb .rs .sql
  Frontend Knight    You live in .html .css .jsx .tsx .vue .svelte
  DevOps Paladin     You live in .yml .tf .dockerfile .sh .toml
  Full Stack Ranger  You live everywhere. Respect.
```

Each class has a primary stat and a passive ability. More classes can
be added by anyone (they're just JSON files).

## Your character sheet

When the CLI is built, running `commitquest` will print something like this:

```
  â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—
  â•‘  COMMITQUEST                              â•‘
  â• â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•£
  â•‘                                           â•‘
  â•‘  Name:   parthdagia05                     â•‘
  â•‘  Class:  Full Stack Ranger                â•‘
  â•‘  Level:  12                               â•‘
  â•‘  XP:     1,847 / 3,648                    â•‘
  â•‘  [################............]  51%      â•‘
  â•‘                                           â•‘
  â•‘  STR  24  â–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–‘â–‘    Commit volume     â•‘
  â•‘  INT  18  â–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–‘â–‘â–‘â–‘    Reviews given     â•‘
  â•‘  DEX  31  â–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–ˆ    Streak length     â•‘
  â•‘  CON  15  â–ˆâ–ˆâ–ˆâ–ˆâ–ˆâ–‘â–‘â–‘â–‘â–‘    Repo diversity    â•‘
  â•‘                                           â•‘
  â•‘  Streak: 9 days (1.5x multiplier)         â•‘
  â•‘  Buff:   Focused (streak tier label)                â•‘
  â•‘                                           â•‘
  â•‘  Equipped:                                â•‘
  â•‘    Coffee of Infinite Focus               â•‘
  â•‘    Debugger's Lens                        â•‘
  â•‘                                           â•‘
  â•‘  Last battle:                             â•‘
  â•‘    Defeated Null Pointer Phantom           â•‘
  â•‘    +50 XP, looted Debugger's Lens         â•‘
  â•‘                                           â•‘
  â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
```

That CLI doesn't exist yet. Someone needs to build it.

## Where this is going

Right now CommitQuest is a set of game rules, some data files, and a
bunch of open issues. The game engine hasn't been written. That's the
point.

**Phase 1 (where we are now):**
The game world. Monsters, items, achievements, and classes defined as
JSON files. A validation pipeline that keeps them honest. Contributors
add content without writing a single line of code.

**Phase 2:**
The CLI. A command you run that fetches your GitHub activity, crunches
the numbers, and prints your character sheet. This is JavaScript,
Node.js, and the GitHub API.

**Phase 3:**
Combat. When the CLI detects a merged PR, it picks a monster based on
the PR size and simulates a fight. Win and you get XP and loot. Lose
and you get nothing (but no penalty either, we're not mean).

**Phase 4:**
A web UI. Pixel art. A public leaderboard. Guilds where teams compete
against each other. PvP based on weekly GitHub activity.

**Phase 5:**
A VS Code extension that shows your character sheet in the sidebar
while you code.

Each phase is built by contributors. There is no core team sitting in a
room deciding how things work. The issues describe what needs to exist.
How it gets built is up to whoever picks it up.

## The world

Every monster, item, achievement, and character class lives in `data/`
as a JSON file:

```
  data/
  â”œâ”€â”€ monsters/           Things that want to kill you
  â”‚   â””â”€â”€ null-pointer-phantom.json
  â”œâ”€â”€ items/              Things that make you stronger
  â”‚   â””â”€â”€ debuggers-lens.json
  â”œâ”€â”€ achievements/       Things you did that matter
  â”‚   â””â”€â”€ first-blood.json
  â”œâ”€â”€ classes/            What your code says about you
  â”‚   â””â”€â”€ backend-mage.json
  â””â”€â”€ schemas/            The law. Every file must obey these.
```

The schemas define what fields each entity needs. The validator
(`npm test`) enforces them. CI runs the validator on every PR.

## Setting up

### Step 1: Fork

Click Fork on this repo. You now have your own copy of the game world.

### Step 2: Clone your fork

```bash
git clone https://github.com/<your-username>/commitquest.git
cd commitquest
```

### Step 3: Make sure you have Node.js 22+

```bash
node --version
```

If that says `v22` or higher, skip ahead. Otherwise install it:

```bash
# Using nvm (recommended)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
nvm install 22
nvm use 22
```

Or download it from [nodejs.org](https://nodejs.org).

### Step 4: Install and validate

```bash
npm install
npm test
```

All data files should pass. If one fails, read the error, check
the schema, fix the file.

Working on code? These are the checks CI runs:

```bash
npm run lint        # ESLint, including engine/CLI boundary rules
npm run typecheck   # tsc --noEmit over JSDoc types (checkJs)
npm test            # content validation + unit tests
```

### Step 5: Connect to upstream

Your fork is a snapshot. The real repo keeps moving. Connect them:

```bash
git remote add upstream https://github.com/upstream-oss/commitquest.git
git fetch upstream
```

Before starting work, always sync:

```bash
git fetch upstream
git merge upstream/main
```

### Step 6: Branch and build

Never commit to `main` directly. Always branch:

```bash
git checkout -b add-segfault-serpent
```

Make your change, run `npm test`, push, and open a PR.

## Picking your first quest

Go to the [issues](https://github.com/upstream-oss/commitquest/issues).

Issues labeled `difficulty: starter` take about 15 minutes and require
no code. You create a JSON file, follow a schema, and submit a PR.
That's a real contribution.

Issues labeled `difficulty: intermediate` involve writing JavaScript.
Building the event fetcher, the XP engine, or the combat system.

Issues labeled `difficulty: advanced` are architecture discussions.
How should auth work? How should we structure the CLI? These need
thinking more than typing.

Pick one. Comment on it so nobody else starts the same thing. Build it.

## The full game design

All the RPG mechanics (XP tables, leveling curves, combat formulas,
buff durations, stat scaling) are documented in
[`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md). Read it before building
anything that touches game logic.

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for the full guide. The short
version: fork, branch, build, validate, PR.

## License

[MIT](LICENSE)

