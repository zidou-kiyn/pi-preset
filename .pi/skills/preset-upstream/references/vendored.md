# Vendored packages and termius-mcp

Records: `vendor/UPSTREAM.json` (repo, track, recorded commit, `localChanges`). The license is for the pinned snapshot only. Before porting, inspect the upstream license, notices, package metadata, new dependencies and any moved code at the **target** revision. A changed or unclear license stops the port pending explicit review; do not rely on the previous license.

## Check

- `npm run upstream -- status`. An `ERROR` line usually means a wrong `track` (renamed default branch, tag-only release): check `git ls-remote <repo>` and fix the record.
- Read every new commit: `npm run upstream -- diff <name>`, or `git -C ~/.cache/pi-preset-upstream/<clone> show <sha>`.
- `npm run upstream -- pull <name> --dry-run` previews three-way actions without writing to the working tree. Read-only here still permits public fetches in the clone cache. If paths, submodule types, notices or the base are ambiguous, stop. Read root changes too, not just a monorepo subtree.
- Termius: the integrated upstream snapshot 3.2.0 is BSD-3-Clause. Upstream change [c32cfce](https://github.com/MiaM1ku/termius-mcp/commit/c32cfce2196202310c3332a48d16dd1e1c210b1f) signals AGPL-3.0-or-later on the path to 3.4.0. Do not import until license compatibility is resolved. Independently verify local per-hop pinning, policy and vault handling; a similarly named upstream fix does not prove a shared bug.

For Termius, `watch`, `status` and `diff` start at `reviewed.commit`; `check`, `pull` and receipts use the integrated `commit`. A clean review range does not mean the local copy matches upstream. Before any port inspect the full integrated-to-target range for licensing and previously excluded changes, even if the incremental diff is clean.

## Carry over

Choose the method per package:

- **Most changes taken:** `npm run upstream -- pull <name> --to <reviewed-full-sha>` in a clean isolated checkout. `--allow-remove` only for explicitly approved deletions after inspecting every path. Conflicts and changed license files abort before writes. Use selective port for conflicts, not `import --force`. An I/O failure during writes is not a transaction: stop and compare the working tree before retrying. Then:
  - read every merged file, not just the conflicts;
  - resolve conflicts so every `localChanges` entry still holds;
  - revert anything the user skipped.
- **Otherwise:** port chosen changes by hand only when their license permits it. Keep `commit` and `version` at the actual integrated snapshot for Termius; for packages without a separate cursor, record the reviewed revision. Update affected dependencies and their lockfile entries.

For Termius, only after an authorized, complete review through a stable tag (including explicit skips), record reasons in `localChanges` and set `reviewed.version` (without `v`) and `reviewed.commit` (full tag commit SHA) together. Verify ancestry and tag mapping. Never advance on discovery, incomplete evidence or pending decisions. A skip alone changes neither integrated metadata, license, receipt nor `customVersion`. On actual integration reconcile `version`, `commit` and license manually; bump `customVersion` for local releases and use it in `docs/extensions.md`.

Then update `localChanges`:

- drop entries upstream now covers;
- reword entries that changed;
- add `Not taken from upstream <sha>: <what> (<why>)` for each skipped change, so `npm run upstream -- check` does not show it as an unexplained difference.

Update the vendored-package table in `docs/extensions.md`.

## Verify

`npm run upstream -- check` lists the actual differences, not an automatic verdict. Account for each local file, update the reviewed receipt via `health.md`, then run `npm run verify`.

`betterleaks-rules` is data, not code: `src/secret-redact/rules.ts` reads `config/betterleaks.toml` as is and converts the Go RE2 patterns at load. After a pull, `node --experimental-strip-types --test test/security/secret-redact.test.ts` must still show no rule that "does not convert"; a new pattern feature (a new flag, `\p{...}`) needs the converter extended. Take a new release whole; there are no local changes.
