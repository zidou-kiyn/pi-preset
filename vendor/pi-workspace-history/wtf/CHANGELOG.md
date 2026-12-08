# Changelog

## 0.4.0

Requires Pi 0.87.1 or newer.

- Added a re-entrancy guard across recovery commands and re-validated session state after waiting for idle, preventing concurrent invocations from double-rewinding or racing on rewrites.
- Checked session persistence before aborting active runs in destructive recovery, and avoided rolling back rewritten session files if a post-switch UI callback throws.
- Keep destructive recovery's success notification inside the replacement-session callback, avoiding stale-context errors on a subsequent session switch.
- Scoped startup config warnings to startup and reload events and cancelled pending warning timers on session shutdown.
- Improved local slash-command typo matching with case-insensitive Damerau-Levenshtein distance, length-scaled thresholds (avoiding false positives on short `/words` and paths), tie rejection, and leading-whitespace fixes.
- Added Escape-key cancellation, shutdown cancellation, and a 60-second timeout for model typo-correction requests, rejected truncated (`length`) responses, used non-colliding prompt delimiters, skipped model calls on empty prompts or non-UI modes, and added compact diff previews for long prompts.
- Rejected unknown `typoFix` config keys and warned on unknown top-level keys or ignored command words at startup/reload.
- Hardened session rewrites to preserve permissions regardless of `umask`, follow symlinks, snapshot raw bytes, and preserve the primary error if rollback also fails.
- Hardened subtree removal against parent cycles, cascading label chains, and dangling `context_edit` entries, and guarded against null user message content.
- Added `typebox` to `devDependencies` and expanded regression coverage (real host-runtime recovery, randomized subtree invariants, failed-write/rename/rollback, concurrency, cancellation, and config validation).

## 0.3.0

Requires Pi 0.87.1 or newer.

- Added optional `typoFix.model` and `typoFix.thinking` settings in `~/.pi/agent/wtf.json`, without changing the session's model or thinking level.
- Displayed the provider/model and requested thinking level during typo-correction requests.
- Clarified typo-correction instructions and unified suggestion confirmation for local and model corrections.
- Validated configuration at load time; invalid configuration blocks model requests while preserving prompt recovery and local slash-command correction.
- Routed typo correction through Pi's model registry for transcript normalization and resolved authentication.
- Fixed recovery of unanswered prompts, including the first prompt in a session.
- Handled destructive recovery before Pi has written the session file, with rollback on failed or cancelled reloads.
- Added `/thinking` and `/bug` to local slash-command typo correction.
- Replaced private-method navigation mocks with public SDK session tests and added model-call regression coverage.
- Added TypeScript checking and CI against locked and latest Pi releases.

## 0.2.5

Requires Pi 0.84.3 or newer.

- Preserved the recovered conversation position across destructive session reloads, including branched and empty conversations.
- Restored the recovered prompt in the replacement session's editor.
- Repaired surviving parent links when deleting labels that refer to removed entries.
- Unblocked recovery after failed or cancelled compaction.
- Added command-lifecycle regression tests using Pi's navigation and session-file reader.

## 0.2.4

- Updated typo correction to use Pi's effective provider and resolved authentication.
- Made destructive rewrites atomic, permission-preserving, and reversible when session replacement is cancelled or fails.
- Prevented recovery commands from silently dropping image attachments.
- Simplified configuration and session replacement logic.
- Added automated tests and a reproducible Devbox development environment.

## 0.2.3

- Updated direct Pi package imports and peer dependencies from `@mariozechner` to `@earendil-works`.
- Regenerated `package-lock.json` for the new Pi package scope.

