# Local verification

- From a trusted checkout, check `git status --short --branch`, staged and unstaged diffs, then `npm run upstream:doctor`. Without node_modules the doctor checks declared pins and paths, not the actual install. The installed Pi copy can differ from this checkout.
- Explain drift against the pinned files and `vendor/UPSTREAM.json`. Never regenerate a receipt just to clear a warning. After an approved manual change, inspect `node scripts/upstream-doctor.mjs --candidate` and copy only the reviewed rows into `scripts/upstream-lock.json`.
- Reuse CI evidence only for the same commit and conditions. For a trusted candidate run `npm run verify` (doctor, Node, CLI/RPC), `git diff --check` and `bash scripts/scan-secrets.sh`. Never print secret values. Do not exercise real SSH or paid models as health checks.
- Termius: `UV_OFFLINE=1 npm run test:termius` with a populated cache. Tools or skills: `node bench/footprint.mjs` for a quick comparison or `node bench/context.mjs` for request bodies. Separate context cost from behavioral quality.
- For a failed automated run, distinguish candidate generation, verification and publication failures in `.github/workflows/upstream-pr.yml`. Only reproduce generation in a clean disposable checkout with explicit permission; see `docs/development.md`.
