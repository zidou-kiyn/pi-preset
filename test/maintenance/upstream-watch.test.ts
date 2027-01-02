import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkUpstreamSources, digest, inspect, watchUpstream } from "../../scripts/upstream-watch.mjs";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const head = "a".repeat(40);
const reference = "obra/superpowers";

test("offline inventory is complete, filterable and makes no requests", async () => {
	const report = await watchUpstream({ fetchImpl: () => assert.fail("unexpected request") });
	assert.deepEqual(report.errors, []);
	const ids = new Set(report.sources.map((s) => s.id));
	for (const id of [...Object.keys(JSON.parse(read("vendor/UPSTREAM.json")).packages), "pi", "chrome-devtools-mcp",
		reference]) assert.ok(ids.has(id), id);
	assert.ok(report.sources.some((s) => s.kind === "skills"));
	assert.ok(report.sources.every((s) => s.status === "offline"));
	const cli = (...args: string[]) => spawnSync(process.execPath, ["scripts/upstream-watch.mjs", "--json", ...args],
		{ cwd: root, encoding: "utf8" });
	const selected = cli("--source", "pi", "--source", reference);
	assert.equal(selected.status, 0);
	assert.deepEqual(JSON.parse(selected.stdout).sources.map((s: { id: string }) => s.id), ["pi", reference]);
	assert.equal(cli("--source", "unknown").status, 1);
});

test("invalid manifests, baselines, paths, tracks and inconsistent pins fail offline", () => {
	const file = "scripts/upstream-sources.json";
	const [first] = JSON.parse(read(file));
	const broken = (name: string, value: unknown) => checkUpstreamSources(undefined,
		(path: string) => path === name ? JSON.stringify(value) : read(path)).errors.join("\n");
	for (const entries of [null, [], [first, first], [{ ...first, local: "../" }], [{ ...first, local: "missing-dir-x" }],
		[{ ...first, reviewed: undefined, bootstrap: undefined }], [{ ...first, focus: "" }]]) {
		assert.ok(broken(file, entries));
	}
	const vendor = "vendor/UPSTREAM.json";
	const manifest = JSON.parse(read(vendor));
	const termius = manifest.packages["termius-mcp"];
	for (const reviewed of [undefined, { version: "3.5.0" }, { commit: head }, { version: "3.5.0", commit: "abc" }]) {
		assert.match(broken(vendor, { packages: { "termius-mcp": { ...termius, reviewed } } }), /invalid review cursor/);
	}
	assert.match(broken(vendor, { packages: { "termius-mcp": { ...termius, customVersion: "" } } }), /invalid custom/);
	manifest.packages["termius-mcp"].track = {};
	assert.match(broken(vendor, manifest), /invalid track/);
	assert.match(broken(vendor, {}), /missing packages/);
	const pkg = JSON.parse(read("package.json"));
	const lock = JSON.parse(read("package-lock.json"));
	lock.packages["node_modules/pi-blackhole"].version = "0.0.0";
	assert.match(broken("package-lock.json", lock), /pi-blackhole: lockfile pin mismatch/);
	const path = "node_modules/pi-blackhole/package.json";
	const installed = JSON.parse(read(path));
	assert.match(broken(path, { ...installed, version: "0.0.0" }), /pi-blackhole: installed version mismatch/);
	assert.match(broken(path, { ...installed, repository: "https://github.com/other/pi-blackhole" }), /repository mismatch/);
	pkg.dependencies["chrome-devtools-mcp"] = "^1.0.0";
	pkg.devDependencies["@earendil-works/pi-ai"] = "0.0.0";
	assert.match(broken("package.json", pkg), /chrome-devtools-mcp.*baseline\npi: pi-ai pin mismatch/);
});

// Only in-memory responses, including for the online path.
function simulate(id: string, reply: (url: string) => unknown) {
	return watchUpstream({ online: true, source: [id], fetchImpl: async (url) => {
		const body = reply(String(url));
		return typeof body === "number" ? new Response(null, { status: body }) : Response.json(body);
	} });
}

const diff = { ahead_by: 1, behind_by: 0, commits: [{ sha: head, commit: { message: "fix: example\nbody" } }] };

test("flag high-impact hints and neutralize untrusted commit titles in job summaries", async () => {
	const report = await simulate(reference, url => url.endsWith("/latest") ? 404 : url.includes("/commits/") ? { sha: head }
		: { ...diff, commits: [{ sha: head, commit: { message: "security: [click](evil) <img> @owner" } }] });
	const summary = digest(report);
	assert.match(summary, /\[security\]/);
	assert.doesNotMatch(summary, /\[click\]|<img>|@owner/);
});

test("a changed license outranks routine fixes, including a renamed repository-root file", async () => {
	const report = await simulate(reference, url => url.endsWith("/latest") ? 404 : url.includes("/commits/") ? { sha: head }
		: { ...diff, files: [{ filename: "archives/old.txt", previous_filename: "LICENSE" }],
			commits: [{ sha: head, commit: { message: "Switch license to AGPL" } }] });
	assert.match(digest(report), /禁止直接合并.*LICENSE/);
	assert.match(digest(report), /\[license\]/);
});
test("compares npm pins to releases separately from branch work and links evidence", async () => {
	const report = await simulate("chrome-devtools-mcp", (url) => {
		if (url.includes("registry.npmjs.org")) return { version: "900.0.0" };
		return url.includes("/commits/") ? { sha: head } : diff;
	});
	assert.equal(report.exitCode, 0);
	const [row] = report.sources;
	assert.equal(row.status, "changed");
	assert.equal(row.comparisons.length, 3);
	assert.ok(row.comparisons[1].url.endsWith(`chrome-devtools-mcp-v${row.baseline}...chrome-devtools-mcp-v900.0.0`));
	assert.equal(row.comparisons[2].examples[0].title, "fix: example");
});

test("direct plugins check installed metadata and npm latest without assuming Git tags", async () => {
	const pins = JSON.parse(read("package.json")).dependencies;
	for (const name of ["@ff-labs/pi-fff", "pi-blackhole", "pi-subagents", "pi-web-access", "pi-better-render",
		"@juicesharp/rpiv-ask-user-question", "@juicesharp/rpiv-todo", "pi-context-view", "pi-workspace-history", "pi-wtf"]) {
		const pkg = JSON.parse(read(`node_modules/${name}/package.json`));
		const report = await simulate(name, url => {
			assert.equal(url, `https://registry.npmjs.org/${name.replace("/", "%2F")}/latest`);
			return { name, repository: pkg.repository, version: "900.0.0" };
		});
		assert.equal(report.exitCode, 0, report.errors.join("\n"));
		const [row] = report.sources;
		assert.equal(row.installed, pins[name]);
		assert.equal(row.baseline, pkg.version);
		assert.equal(row.status, "changed");
		assert.deepEqual(row.comparisons, []);
		assert.match(digest(report), /最新发布：900\.0\.0/);
	}
	const pkg = JSON.parse(read("node_modules/pi-wtf/package.json"));
	assert.equal((await simulate("pi-wtf", () => pkg)).sources[0].status, "unchanged");
	for (const bad of [{ name: "other" }, { repository: "https://github.com/other/pi-wtf" }, { version: "bad" }]) {
		const report = await simulate("pi-wtf", () => ({ ...pkg, ...bad }));
		assert.equal(report.exitCode, 2);
		assert.equal(report.sources[0].status, "incomplete");
	}
});

test("skipping a reviewed tag leaves the receipt baseline intact and only reports newer commits", async () => {
	const file = "vendor/UPSTREAM.json";
	const manifest = JSON.parse(read(file));
	const entry = manifest.packages["termius-mcp"];
	entry.reviewed = { version: "9.0.0", commit: "b".repeat(40) };
	const source = checkUpstreamSources(undefined, (path: string) => path === file ? JSON.stringify(manifest) : read(path))
		.sources.find(s => s.id === "termius-mcp")!;
	for (const tip of [entry.reviewed.commit, head]) {
		const row = await inspect(source, async (url: string) => {
			if (url.includes("/tags?")) return [{ name: "v9.0.0", commit: { sha: entry.reviewed.commit } }];
			if (url.includes("/commits/")) return { sha: tip };
			assert.ok(url.endsWith(`/compare/${entry.reviewed.commit}...${tip}`));
			return diff;
		});
		assert.equal(row.baseline, entry.commit);
		assert.equal(row.releaseChanged, false);
		assert.equal(row.status, tip === head ? "changed" : "unchanged");
		assert.match(digest({ sources: [row], errors: [] }), /已审阅至 9\.0\.0/);
	}
});

test("tag tracking ignores prereleases and compares numeric versions", async () => {
	const report = await simulate("termius-mcp", (url) => {
		if (url.includes("/tags?")) return ["v11.0.0-rc", "v9.0.0", "v10.0.0"].map((name) => ({ name, commit: { sha: head } }));
		return url.includes("/commits/") ? { sha: head } : diff;
	});
	assert.equal(report.exitCode, 0);
	assert.equal(report.sources[0].release.tag, "v10.0.0");
});

test("no GitHub release does not convert bootstrap into a completed review", async () => {
	const id = checkUpstreamSources().sources.find((s) => s.bootstrap)?.id;
	if (!id) return;
	const report = await simulate(id, (url) => url.endsWith("/latest") ? 404 : url.includes("/commits/") ? { sha: head } : diff);
	assert.equal(report.sources[0].status, "bootstrap");
	assert.equal(report.sources[0].release, null);
});

test("split a capped file list, retaining license evidence and the original commit count", async () => {
	const middle = "b".repeat(40);
	const first = { sha: middle, commit: { message: "first" } };
	const capped = Array.from({ length: 300 }, (_, i) => ({ filename: `file-${i}` }));
	const requests: string[] = [];
	const report = await simulate(reference, url => {
		if (url.endsWith("/latest")) return 404;
		if (url.includes("/commits/")) return { sha: head };
		requests.push(url);
		if (url.endsWith(`...${middle}`)) return { ...diff, commits: [first], files: capped.slice(0, 150) };
		if (url.endsWith(`${middle}...${head}`)) return { ...diff, files: [...capped.slice(150), { filename: "LICENSE" }] };
		return { ...diff, ahead_by: 2, commits: [first, ...diff.commits], files: capped };
	});
	assert.equal(report.exitCode, 0);
	assert.equal(requests.length, 3);
	const [comparison] = report.sources[0].comparisons;
	assert.equal(comparison.ahead, 2);
	assert.deepEqual(comparison.licenseFiles, ["LICENSE"]);
	assert.equal(comparison.examples.length, 2);
});

test("a capped single commit or inconsistent split remains incomplete", async () => {
	const files = Array(300).fill({ filename: "x" });
	const first = { sha: "b".repeat(40), commit: { message: "first" } };
	for (const body of [{ ...diff, files }, { ...diff, ahead_by: 2, commits: [first, ...diff.commits], files }]) {
		let calls = 0;
		const report = await simulate(reference, url => {
			if (url.endsWith("/latest")) return 404;
			if (url.includes("/commits/")) return { sha: head };
			return ++calls === 1 ? body : { ...diff, files: [] }; // both halves claim the same commit
		});
		assert.equal(report.exitCode, 2);
		assert.equal(report.sources[0].status, "incomplete");
		assert.ok(calls <= 3);
	}
});

test("failed, limited, divergent and truncated responses never report unchanged", async () => {
	for (const body of [429, 500, {}, { ...diff, behind_by: 1 }, { ...diff, ahead_by: 300 }]) {
		const report = await simulate(reference, (url) => {
			if (url.endsWith("/latest")) return 404;
			return url.includes("/commits/") ? { sha: head } : body;
		});
		assert.equal(report.exitCode, 2);
		assert.equal(report.sources[0].status, "incomplete");
		assert.ok(report.sources[0].issues.length);
	}
});
