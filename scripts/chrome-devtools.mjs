// Resolve from the preset, never the project being debugged or a global npx cache.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const expected = require("../package.json").dependencies["chrome-devtools-mcp"];
const manifest = require.resolve("chrome-devtools-mcp/package.json");
const { version, bin } = require(manifest);
if (version !== expected) throw new Error(`Expected chrome-devtools-mcp ${expected}, found ${version}. Reinstall pi-preset.`);
process.argv[1] = resolve(dirname(manifest), bin["chrome-devtools-mcp"]);
await import(pathToFileURL(process.argv[1]).href);
