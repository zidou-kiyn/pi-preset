---
name: git-conventions
description: Use for Git operations, commit messages, pull requests, issues, tags and releases. For PR bodies also load pr.
---

# Git and review

Use the pi-preset format across repositories. Follow the user's explicit language, otherwise the working-style Git prose language (or the user's language if unset). Do not infer it from history. Keep identifiers, Conventional Commit tokens and fixed template labels intact. Respect mandatory contribution rules, hooks and required fields; surface incompatible requirements before acting.

## Scope and index

- A draft is text only. Permission for a commit does not imply push, PR creation, merge, branch deletion or release. A user can authorize several steps together. Confirm ambiguous targets, not routine details.
- Inspect branch, tracking state, conflicts, untracked paths, `git diff` and `git diff --cached` separately. Inspect intended untracked files for secrets and generated data. Never print credentials.
- Stage only requested work. With unrelated staged files, use an explicit `git commit --only -- <paths>` **only** when all changes to those paths belong in the commit. This takes whole working-tree files, not selected hunks. For mixed ownership use an isolated index with a reviewed patch or stop to clarify inseparable changes. Never reset, stash or discard user work to simplify staging.
- Review the actual candidate diff, run relevant checks and inspect the resulting commit and remaining index. Split by independently reversible intent; keep tests with their change. On hook failure inspect the cause, recheck changes and retry without bypassing the hook.

## Writing

- Commit and PR titles: `type(scope): concrete effect`, optional scope, aim for ≤72 characters, no trailing period. Use feat, fix, refactor, perf, docs, test, build, ci, chore, style or revert. Example: `fix(jobs): 避免切换会话时重复通知`.
- For nontrivial commits add a blank line and explain why, trade-offs and compatibility. Use `!` and a `BREAKING CHANGE:` footer with migration steps for breaking changes.
- PR: verify the base and review the full branch diff. Title the whole change. Load Matt's `pr` for the body (Summary / Evidence / Merge Danger); report missing evidence as unverified, never invent a before/after. Include migration and required checks where applicable. If unavailable, use those three sections directly.
- Issue: symptom or request, expected vs actual, minimal reproduction, environment and evidence. Search duplicates before filing. Redact logs.
- Release notes: group user-visible changes by Added / Changed / Fixed / Removed, omit empty sections, lead with breaking changes and upgrade instructions.

## Publishing

- Branches: `type/short-english-topic`. Check the remote, target and divergence before pushing. No automatic pull, rebase, force push or branch cleanup. For an explicitly authorized history replacement, verify the expected remote SHA and use a lease pinned to it.
- Confirm the requested PR, checks and merge method before merging. Treat closing issues and deleting branches as separate effects.
- For a release check the version, tag availability and documented release process. Prefer the project's release command if it performs only authorized steps. Verify tag, commit and published URL. Report what actually changed and what remains local.

References: [Git commit](https://git-scm.com/docs/git-commit), [Git push](https://git-scm.com/docs/git-push), [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), [GitHub CLI](https://cli.github.com/manual/), [GitHub community git-commit](https://github.com/github/awesome-copilot/tree/main/skills/git-commit).
