# Targeted checks

Read the existing Actions summary first. For missing or stale evidence use `node scripts/upstream-watch.mjs --online --json` with repeated `--source ID` for individual sources. Without `--online` it lists the inventory only. `skills` means `mattpocock`, `mcp` means `chrome-devtools-mcp` and `termius-mcp`, and `refs` selects the repository IDs in `scripts/upstream-sources.json`. Exit codes: 0 complete (not necessarily unchanged), 1 invalid input, 2 partial coverage. Report gaps; never bypass rate limits.

- npm: verify the exact package, repository, stable release, dependencies and lockfile integrity. Review relevant monorepo paths and shared dependencies. Version metadata is not provenance. Do not use vendor pull for npm packages.
- Git: distinguish `sinceBaseline` or `sinceReview`, `toRelease` and `sinceRelease`. Commit samples are not a full diff. Inspect the pinned range, resolve truncation, and flag divergent history or changed license.
- Pi core: check CLI flags, SDK types, session lifecycle, compaction and provider behavior. Keep the four development pins aligned. Test CLI and RPC.
- References: `bootstrap` is unreviewed. Evaluate ideas against local evidence, not as code to import. Record a reviewed SHA and rationale only after an authorized review, accounting for every unresolved item.
