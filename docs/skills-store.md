# The skill store

Pi lists skills from its standard directories in the system prompt. The [skill store](../extensions/skills-store.ts) keeps additional skills on disk and exposes only enabled entries through `resources_discover`. A project skill applies only to its own project.

## Two layers

| Layer | Where | What |
|---|---|---|
| Bundled | `skills-store/<group>/<name>/` in the preset | Shipped with the preset, **not** listed in `package.json` `pi.skills`, so pi never loads them on its own |
| Local | `~/.pi/agent/pi-preset/skills/<name>/` | Installed from GitHub, created with the tool, or moved in from pi's own directories |

Same name: the local one wins.

## Groups

Every skill belongs to a group, and the menu shows the store group by group: bundled groups first (`pi-preset` on top), then one group per repository skills were installed from (`owner/repo`, read from the install record), then `local` for skills created with the tool or moved in from pi's directories. A group row shows how many of its skills are on; selecting it enables all of them at a level, turns them all off, checks or installs updates for the whole group, or removes it.

The preset bundles `git-conventions` and 27 skills under `skills-store/mattpocock/`. Five skills are enabled for model discovery by default: `git-conventions`, `diagnosing-bugs`, `tdd`, `codebase-design`, and `pr`. New defaults apply once; turning one off sticks.

Matt's 16 skills marked `disable-model-invocation: true` are also enabled by default, as **user commands only**. Pi keeps them out of the system prompt. For example, type `/skill:grill-me my proposal` or `/skill:handoff`. Turn them off or change their level like any other skill.

When an upstream instruction calls the Skill tool, Pi reads the named sibling's SKILL.md at that step. For native commands, the extension supplies `grilling` with `grill-me`, and both `grilling` and `domain-modeling` with `grill-with-docs`, `wayfinder`, `triage`, and `improve-codebase-architecture`. These references do not change activation levels. Local replacements do not receive bundled instructions.

Skills about your own machines do not belong in a public preset even without addresses in them: the procedures alone describe the setup. Keep those in a private repository and install them into the local store (`/skills install git@github.com:you/ops-skills.git`); that is what the store is for.

## Levels

A skill is off, or enabled at exactly one level:

| Level | Lasts | Stored in |
|---|---|---|
| session | until pi exits (kept across `/new`) | `~/.pi/agent/pi-preset/skills-session-<pid>.json`, removed on quit; stale files are swept at startup |
| project | every session started in this directory | `~/.pi/agent/pi-preset/skills-state.json`, keyed by directory (nothing is written into the project) |
| always | every session | the same file |

When idle, `/skills` reloads Pi after a level change. If busy, run `/reload` when ready.

## `/skills`

Type to filter installed skills. Select a skill to change its level, turn it off, inspect SKILL.md, or manage its local installation. Select a group heading for bulk operations.

- **Install** takes `owner/repo`, `owner/repo@skill`, a GitHub URL (`/tree/<ref>/<path>` included), any git URL, or a local directory. The repository is cloned shallowly to a temp directory, the skill directories are listed, and the chosen one is copied into the local store with a `.pi-preset-source.json` (source, path, commit). Nothing from the download is executed. When a source holds several skills and no `@name` is given, the menu asks which.
- **Check updates** runs one `git ls-remote` per installed skill and compares with the recorded commit. Nothing is checked at startup.
- The first time `/skills` opens and `~/.pi/agent/skills` or `~/.agents/skills` hold skills, it offers to move them into the store (copied in, originals go to `~/.pi/agent/pi-preset/skills-import-backup/<stamp>/`). Declining is remembered; the item stays in the menu.

Typed forms: `/skills list`, `/skills enable <name> [session|project|always]`, `/skills off <name>`, `/skills install <source>`.

## The `skills` tool

The model can manage the store with four actions:

| Action | Does |
|---|---|
| `list` | installed skills and levels |
| `enable` | activate (session by default; never demotes); return instructions only for model-invocable skills |
| `install` | fetches a source; **asks you to confirm** each skill before copying |
| `create` | validates a SKILL.md (frontmatter, name rule, description length) and writes it into the local store |

A tool cannot reload Pi. Run `/reload` to refresh the skill list and commands after activation.

## Status bar

A `⬢ n` segment appears while `n` skills are enabled for the session (`n*` when one waits for a reload). Project and always-on skills are steady state and are not shown.

## Files

| | |
|---|---|
| `extensions/skills-store.ts` | the command, the tool, `resources_discover`, the footer snapshot |
| `src/skills-store/catalog.ts` | store layout, frontmatter and validation |
| `src/skills-store/state.ts` | levels, the state and session files |
| `src/skills-store/install.ts` | sources, clone, candidates, install records, update checks, create |
| `src/skills-store/import.ts` | moving skills out of pi's directories |
| `src/skills-store/use.ts` | Matt interview references and tool activation context |
| `skills-store/` | the bundled skills |
