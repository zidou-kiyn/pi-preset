# chrome-devtools-mcp

Local npm dependency. `scripts/chrome-devtools.mjs` verifies the installed version against the manifest and starts its declared bin without npx.

## Check

- Compare the pin with `npm view chrome-devtools-mcp version`.
- If newer, read the changelog for: breaking changes, the flags and env we set, telemetry defaults, Node requirements.

## Carry over

- Bump the exact dependency and `CHROME_DEVTOOLS_MCP_VERSION`, regenerate the lockfile, update `docs/mcp.md`, then test the launcher with `--version`.
- Adjust args or env if the changelog requires it.
