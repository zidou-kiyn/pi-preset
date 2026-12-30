---
name: preset-upstream
description: Review and selectively port upstream changes to pi-preset's vendored packages, MCP servers and store skills. Use for upstream checks, package upgrades or skill sync.
---

# preset-upstream

Everything here is our own maintained copy, often with local changes; nothing follows upstream automatically. Work one upstream change at a time: understand it, judge it against our copy, then take it, take it adapted, or skip it.

Before replying, unless the user explicitly chose a language for this run, run this from the pi-preset root:

```sh
node --experimental-strip-types --input-type=module -e 'import { currentLang } from "./src/i18n.ts"; console.log(currentLang())'
```

Use the result for all progress messages, reports, table headings, decisions, questions and option labels: `zh` → 简体中文（采纳／调整后采纳／跳过／暂缓）, `en` → English. Summarize upstream changes in that language, retaining original identifiers, paths and commands. If detection fails, use the user's language.

Scope: package names, `mcp` or `skills`; no arguments means all three.

| Kind | Read |
|---|---|
| Vendored packages and termius-mcp (`vendor/UPSTREAM.json`) | `references/vendored.md` |
| chrome-devtools-mcp version pin | `references/chrome-devtools-mcp.md` |
| Store skills (Matt Pocock snapshot and local Git policy) | `references/skills.md` |

## Procedure

0. Run `git status`. If the tree is dirty, stop and ask.
1. **Check (read-only).** Follow the *Check* section of each reference in scope.
2. **Judge, report, ask.** For each upstream change, say in your own words what it does, then answer:
   - Which `localChanges` entry does it meet, if any? Does upstream now cover it, conflict with it, or leave it alone?
   - Does our copy have the defect it fixes?
   - Is it released? Unreleased work on a non-default branch is "wait", unless it fixes something we hit.
   - Is it security-relevant (secrets, host keys, redaction, network, permissions)? Say so explicitly.

   Report one table per kind with changes: change | what it does | meets local change | **take / take adapted (how) / skip (why) / wait**. Put the kinds without changes on one line. Number the decisions, recommend a choice and explain its main cost. Wait for authorization before applying changes.
3. **Carry over what was chosen.** Follow the *Carry over* section of each affected reference.
4. **Verify.**
   - `npm test`, plus `npm run test:termius` if termius-mcp changed.
   - `grep -rn '^<<<<<<<\|^>>>>>>>' vendor skills-store` returns nothing.
5. **Finish.** Summarize decisions and test results. Propose one `chore(upstream): ...` commit per unrelated component.

## Rules

- Never commit, push, tag or release unless the user says so.
- Every skipped change gets a recorded reason (see the reference for where).
- If a reference and the repository disagree (a moved file, a renamed script), trust the repository and say so in the report.
