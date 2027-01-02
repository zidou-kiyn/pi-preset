import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../../scripts/upstream-bundle.mjs";
import { pluginRepos } from "../../scripts/upstream-watch.mjs";

const chrome = "chrome-devtools-mcp";
const repos: Record<string, string> = { ...pluginRepos, [chrome]: "ChromeDevTools/chrome-devtools-mcp" };
const newVersion = "99.0.1";
const integrity = "sha512-" + Buffer.alloc(64, 1).toString("base64");

function fixture(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), "upstream-bundle-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	for (const file of ["package.json", "package-lock.json", "docs/extensions.md", "docs/mcp.md", "src/manifest.ts", "vendor/UPSTREAM.json"])
		cpSync(file, join(dir, file));
	const read = (file: string) => readFileSync(join(dir, file), "utf8");
	const write = (file: string, value: string) => writeFileSync(join(dir, file), value);
	const old = JSON.parse(read("package-lock.json")).packages;
	const query = async (name: string) => {
		const entry = old[`node_modules/${name}`];
		return { name, repository: `https://github.com/${repos[name]}`, license: entry.license,
			version: entry.version, dist: { integrity: entry.integrity } };
	};
	const snapshots = async () => ({ changes: [] as string[], skipped: [] as string[] });
	return { dir, query, snapshots, read, write };
}

test("one resolution combines both entries of a shared table row, Chrome and a Git snapshot", async t => {
	const f = fixture(t);
	const names = ["pi-wtf", chrome, "pi-workspace-history"];
	let runs = 0;
	const result = await bundle(f.dir, {
		query: async (name: string) => {
			const row = await f.query(name);
			return names.includes(name) ? { ...row, version: newVersion, dist: { integrity } } : row;
		},
		resolveLock(text: string, lock: string) {
			runs++;
			const data = JSON.parse(lock);
			data.packages[""].dependencies = JSON.parse(text).dependencies;
			for (const name of names) Object.assign(data.packages[`node_modules/${name}`], { version: newVersion, integrity });
			return JSON.stringify(data);
		},
		snapshots: async () => {
			const file = "vendor/UPSTREAM.json";
			const config = JSON.parse(f.read(file));
			Object.assign(config.packages["pi-apply-patch"], { commit: "a".repeat(40), version: "1.2.3" });
			f.write(file, JSON.stringify(config));
			return { changes: ["pi-apply-patch"], skipped: ["mattpocock"] };
		},
	});
	assert.equal(runs, 1);
	assert.equal(result.changes.length, 4);
	assert.deepEqual(result.skipped, ["mattpocock"]);
	assert.match(f.read("docs/extensions.md"), /99\.0\.1 · 99\.0\.1/);
	assert.match(f.read("docs/extensions.md"), /pi-apply-patch \| 1\.2\.3 .*\/tree\/a{40}/);
	assert.match(f.read("src/manifest.ts"), /CHROME_DEVTOOLS_MCP_VERSION = "99\.0\.1"/);
	assert.match(f.read("docs/mcp.md"), /99\.0\.1 版本/);
	assert.deepEqual(JSON.parse(f.read("package.json")).pi, JSON.parse(readFileSync("package.json", "utf8")).pi);
});

test("no update or suspicious npm metadata leaves files and lock unchanged", async t => {
	const f = fixture(t);
	const lock = f.read("package-lock.json");
	const pkg = f.read("package.json");
	const risky = [
		{ repository: "https://github.com/other/fork" }, { version: "100.1.1-rc.1" },
		{ version: "0.0.0" }, { license: "changed" }, { deprecated: "retired" }, { dist: {} },
	];
	for (const fields of [{}, ...risky]) {
		const result = await bundle(f.dir, {
			query: async (name: string) => ({ ...await f.query(name), ...(name === "@ff-labs/pi-fff" ? fields : {}) }),
			resolveLock: () => assert.fail("no changes expected"),
			snapshots: f.snapshots,
		});
		assert.equal(result.skipped.length, Object.keys(fields).length ? 1 : 0);
		assert.deepEqual(result.changes, []);
	}
	assert.equal(f.read("package-lock.json"), lock);
	assert.equal(f.read("package.json"), pkg);
});

test("refuse integrity mismatch before writing npm or touching snapshots", async t => {
	const f = fixture(t);
	const pkg = f.read("package.json");
	await assert.rejects(bundle(f.dir, {
		query: async (name: string) => ({ ...await f.query(name), version: newVersion, dist: { integrity } }),
		resolveLock: (_text: string, lock: string) => lock,
		snapshots: async () => assert.fail("lock not verified"),
	}), /不一致/);
	assert.equal(f.read("package.json"), pkg);
});
