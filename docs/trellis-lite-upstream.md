# trellis-lite: following upstream

trellis-lite is a clean-room rewrite. Trellis and mini-trellis are AGPL-3.0, pi-preset is MIT, so nothing is merged or copied: upstream is read to learn about behavior and file formats, the change is described here in our own words, and it is implemented from that description.

## Baselines

The machine-readable copy is [`trellis-lite/upstream.json`](../trellis-lite/upstream.json); `scripts/check-upstream-trellis.mjs` compares against it.

| Upstream | Track | Baseline | npm | Date |
|---|---|---|---|---|
| [mindfold-ai/Trellis](https://github.com/mindfold-ai/Trellis) | `feat/v0.7-beta` | `v0.7.0-beta.4` `be9e19b` | `beta` 0.7.0-beta.4 | 2026-09-11 |
| Trellis | `main` | `v0.6.17` `833a584` | `latest` 0.6.17 | 2026-09-11 |
| [Tiger-zzZ/mini-trellis](https://github.com/Tiger-zzZ/mini-trellis) | `main` | `v0.4.6` `d8f433c` | `latest` 0.4.6 | 2026-12-08 |

## Watched paths

- Trellis: `packages/cli/src/templates/pi/`; the update-spec, brainstorm, and break-loop skills in `templates/common/skills/`; `templates/trellis/scripts/` (`add_session.py`, `common/spec_match.py`, `common/spec_inject.py`); `templates/shared-hooks/inject-spec-context.py`; `templates/markdown/spec/`; `templates/trellis/workflow.md`; `templates/trellis/config.yaml` (`spec_injection`, `context_injection`).
- mini-trellis: the pi extension template, `mini-memory` guide, remember and update-spec, `docs/roadmap.md`, `README.md`.

## How to check

```bash
node scripts/check-upstream-trellis.mjs          # commits + diff stat per track, npm tags, new beta lines
node scripts/check-upstream-trellis.mjs --diff   # with the full diff of the watched paths
```

Or run `/skill:preset-upstream trellis` in this repository (part of the full `/skill:preset-upstream` round): the agent runs the script, reads the diffs, and drafts recommendations and decision-log rows. Clones are cached in `~/.cache/pi-preset/upstream/`; no remote is added to this repository.

Suggested rhythm: monthly, or after an upstream release. There is no scheduled job: every change needs a human decision, and an unread automatic report helps nobody.

## Evaluation rules

Adopt a change only if it does at least one of these:

- uses fewer tokens;
- improves the quality of what ends up in spec;
- fits pi better;
- fixes a behavior defect that trellis-lite has too.

Reject by default anything that adds standing injection, per-turn hooks, a state machine, or multi-host support.

When adopting: write the behavior in our own words (in the design doc or the commit message), implement it from that description, and do not copy code, comments, skill text, or template wording.

**Baselines move only after the user confirms**, and only once every upstream change up to the new baseline has a row below.

## Decision log

| Upstream change | Decision | Reason | pi-preset commit |
|---|---|---|---|
| Trellis beta: path-scoped spec injection (`spec_match.py`, `spec_inject.py`, `inject-spec-context.py`, `spec_injection` config) | Partly adopted | Same frontmatter `paths:` format and glob meaning. Injected into pi tool results instead of a hook. Once per session (again after compaction or a spec change), with no time-based reminder, and budgets of 6000/8000/40000 characters | `a0c397e` |
| Trellis beta: workflow variants (`.trellis/workflows/<id>.md`, four-level selection) | Not adopted | trellis-lite has no workflow document; project procedures live in `.pi/prompts/` or `AGENTS.md` | — |
| Trellis beta: `truncateUtf8` fix in the pi extension | Not applicable | Budgets count characters and truncate on UTF-16 boundaries (`src/trellis-lite/text.ts`) | — |
| Trellis main `36292d64`: skip the moved-away path when committing an archive | Not applicable | trellis-lite never commits; archiving is a `git mv` the user commits | — |
| mini-trellis: SessionStart orientation of paths only, ≤4000 characters | Adopted in spirit | `project-memory` section: paths and counts, ≤1500 characters, byte-stable per session | `cbb054a` |
| mini-trellis: `.trellis/research/` as a first-class directory | Partly adopted | Listed in the section when present; tasks are not converted into research topics | `cbb054a` |
| mini-trellis: `migrate` turns `tasks/` into `research/` | Not adopted | Existing `.trellis/` data must keep working unchanged | — |
| mini-trellis: `mem` search across hosts' chat logs | Not adopted | The journal is the memory; pi session logs can be grepped directly | — |
| mini-trellis v0.3: the startup context shrinks to an on-demand lookup hint, the journal path, and a spec count (no path lists) | Not adopted | It saves characters only because the agent then searches with `mem recall`, which trellis-lite does not have; without the lists, specs are harder to find. Our section is already capped at 1500 characters and byte-stable | |
| mini-trellis v0.3: `mem recall` / `mem read` over project Markdown and chat logs, with successor-first ranking | Not adopted | Same reason as `mem` search above | |
| mini-trellis v0.3: `status: superseded` / `superseded_by:` lineage on replaced notes | Not adopted | A spec rule is edited in place (never two versions), and research is an inbox; the mark mainly serves recall ranking, so it would be a new format with no reader | |
| mini-trellis v0.2.1–v0.3: dropped approaches are recorded as rejected and kept out of spec | Adopted | `trellis-spec`: something tried and given up goes to the journal or its research note, marked rejected with the reason. `trellis-journal`: a dead-ends item. Improves what reaches spec | |
| mini-trellis v0.3: read the changed rule back and compare it with the conclusion, limits and negations included, before reporting success | Adopted | `trellis-spec` "Finish": reread the spec file against what was settled; a planned edit or a journal line is not a saved rule | |
| mini-trellis v0.3: `add_session.py --topic` links the verified topic file from the journal entry | Adopted in spirit | `trellis-journal` asks for the paths of the spec and research files the work changed; no new flag or journal format | |
| mini-trellis v0.3: no session-start notification; the startup text is rebuilt every turn and skipped when already present | Not applicable | The `project-memory` section is computed once per extension instance and byte-stable | |
| mini-trellis v0.3: unconfirmed scope marked as inference; new notes in the discussion language, existing ones keep theirs | Already covered | `trellis-spec` writes only what is true and matches the language of existing specs; `trellis-journal` matches existing entries | |
| mini-trellis v0.3.2–v0.3.4: the project's own summary (purpose, what works, main parts) lives in one place, the README or documentation that already has it, and the journal may point at those files | Adopted | `trellis-spec`: a project summary is not a rule and is updated where the README or documentation carries it. `trellis-journal`: "where the knowledge went" includes documentation files. Keeps a second, drifting copy out of spec | |
| mini-trellis v0.3.4: claims that something is implemented are checked against code or tests; agreed but unbuilt behavior is kept apart | Already covered | A spec rule is an instruction that names real files and symbols, a contract names the test that guards it, and "Finish" rereads the rule against what was settled | |
| mini-trellis v0.3.4: after a rename only the stale file and symbol references are fixed; a rename alone gets no journal entry | Partly adopted | `trellis-spec` "Finish": after renames or moves, search the specs for the old names, `paths:` globs included, and fix only those lines. trellis-lite has the defect too, worse: a stale glob silently stops attaching its spec. The journal half is not adopted: entries are written on request or when a task finishes | |
| mini-trellis v0.3.6: a skill that distills selected past sessions or exported chats into project documentation, keeping sources and corrections and treating old commands as evidence | Not adopted | A new skill for a rare, user-started task that saves no tokens; pi session logs can be read directly, and anything distilled still has to pass the `trellis-spec` test. Its no-commit rule is moot: trellis-lite never commits | |
| mini-trellis v0.3.2–v0.3.5: OpenCode V2 by default with V1 kept, CodeBuddy CLI and IDE, Cursor `sessionStart` verification; README positioning and host tables | Not adopted | Multi-host support; trellis-lite targets pi only. The README edits change no behavior | |
| mini-trellis v0.3.5: a missing `.trellis/.gitignore` is added on migration or when a host is added, existing rules kept | Already covered | `init` creates it or appends `.developer`; `migrate` drops only Trellis runtime rules and keeps the rest | |
| mini-trellis v0.4 (`remember.md`, `update-spec.md`, `mini-memory` guide): a journal entry only on explicit request or for a dated milestone or handoff; ordinary status stays in the plan or report | Adopted | Fewer tokens and no loss: the spec or research file is the home of a rule, and the journal was never read for status. `trellis-journal` now says when an entry is worth writing | |
| mini-trellis v0.4 (same files): keep a condition with the rule it limits, and keep exceptions and unconfirmed scope alongside | Adopted | Improves what reaches spec: our check was after the fact, so a rule could be written flat and pass. `trellis-spec` now states it before writing | |
| mini-trellis v0.4 (`update-spec.md`): a research finding that becomes a rule leaves one current body in spec and a status or source link where it was | Partly adopted | The "one current body" half is our rule already; the link half keeps the history without a second wording to keep true. The catalog that upstream pairs it with is not adopted (next rows) | |
| mini-trellis v0.4: compare the saved section with what was confirmed using tool output that already holds it, or one targeted read, and reuse that evidence while the file is unchanged | Adopted | Saves a round trip per rule; the test is the same. `trellis-spec` "Finish" now asks for one read instead of a separate reopen | |
| mini-trellis v0.4: when the work makes a README, docs, spec, or research line stale, including "planned" or "not implemented" claims, correct that section in the same turn without a separate request or journal entry | Adopted | Improves what ends up in spec, and trellis-lite has the defect: a stale description survives a change that contradicts it. Sits next to the existing rename rule | |
| mini-trellis v0.4: end a memory-only request with one sentence holding Markdown links to the file updated and, if any, the journal entry | Not adopted | The skills already ask for the diff of the spec and index changes; a fixed reply template adds a sentence we would then have to keep in two skills | |
| mini-trellis v0.4: `.trellis/index.md` knowledge catalog (`- path — when to read it` per topic), created and kept current at write time, loaded instead of path lists | Not adopted | A new on-disk format duplicating the per-layer `index.md` line we already require, plus standing injection. Under design §8.1 it would need an `upgrade` step and a version bump for a second index to keep true | |
| mini-trellis v0.4: SessionStart delivers selected catalog rows and the journal path; `mem recall` reads project Markdown by default and `--source history` for turns | Not applicable | No `mem recall` in trellis-lite; the `project-memory` section is computed in-process, capped at 1500 characters, and byte-stable per session | |
| mini-trellis v0.4: the pi extension template runs `.trellis/scripts/common/knowledge_catalog.py` through `execFileSync` on every `before_agent_start`, and replaces its previous block instead of skipping when present | Not adopted | A per-turn hook that executes project-local Python every turn is reject-by-default here. The replace fix targets a case our byte-stable snapshot cannot reach, and a catalog entry built by a subprocess is the catalog above | |
| mini-trellis v0.4: `--no-commit` on the journal script; superseded lineage on replaced notes | Not applicable / already decided | trellis-lite never commits, so the flag has nothing to skip; lineage was declined earlier with the same reason | |
| mini-trellis v0.4.6: leftover Trellis hook registrations are scrubbed during `migrate`, including calls that pass script arguments and ones whose script is already gone (before: wildcard deletion of `inject-*.py` left registrations behind and `doctor` looped) | Not adopted | The loop comes from deleting by wildcard path while `doctor` matches registrations; our deletion is driven by Trellis's own file table, which is pruned as files go, so a second dry run reports nothing. Scrubbing another host's settings file is outside the exact edits we allow ourselves (AGENTS.md, `.pi/settings.json`, the two `.gitignore`s): `--remove-hosts` names every script it deletes, and the host's registration stays the user's to remove | |
| mini-trellis v0.4: `session-insight` skill and `references/organize-history.md` for turning selected sessions or exports into project documents | Already decided | The same feature as the v0.3.6 row: declined, a rare user-started task that saves no tokens, and the result still has to pass the `trellis-spec` test | |
| mini-trellis v0.4: README rewritten around a documentation site, a FAQ, benchmarks and a host matrix | Not adopted | No behavior; the positioning is for a multi-host tool, which trellis-lite is not | |
| mini-trellis v0.3.7–v0.4.6: Z.ai ZCode, Kiro, Factory Droid, Google Antigravity, Trae and OMP as hosts; `refresh` tracks rendered host templates and confirms conflicts; release notes and bilingual guides | Not adopted | Multi-host support, which trellis-lite does not do. The template tracking serves hosts whose files we do not write, and the doc edits change no behavior | |
| mini-trellis v0.3.8: generated prompts end with `$ARGUMENTS`, so `/mini-trellis-remember <text>` reaches the command body | Not applicable | Our journal is a skill, not a prompt template: pi hands a skill the user's request as text, so there is nothing to substitute | |
| mini-trellis v0.4.2–v0.4.3: cross-directory project knowledge discovery, and recall that reaches into sibling checkouts and host conversation history | Not adopted | Built on `mem recall`, which trellis-lite does not have. A spec is found through the layer `index.md` in the project it belongs to, and pi session logs are greppable when the journal is not enough | |
