import assert from "node:assert/strict";
import { test } from "node:test";

import { checkedPath, ensureTrackable, newestRelease, planPull } from "../../scripts/upstream.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("a tag track follows the newest release, not a prerelease", () => {
	// git's -version:refname order: a release candidate sorts above its base version and above older releases.
	assert.equal(newestRelease(["v2.0.0-rc.7", "v2.0.0-rc.6", "v1.10.0", "v1.9.0"]), "v1.10.0");
	assert.equal(newestRelease(["v2.0.0-rc.7", "v2.0.0", "v1.10.0"]), "v2.0.0");
	assert.equal(newestRelease(["v0.11.0", "v0.1.0-ee574a7"]), "v0.11.0");
	assert.equal(newestRelease(["v1.2.3+build.5", "v1.2.2"]), "v1.2.3+build.5");
	assert.equal(newestRelease(["v2.0.0-rc.1"]), undefined);
});

test("pull preview classifies upstream operations without writing conflicting files", () => {
	const before = new Map([["change", "old"], ["remove", "base"], ["keep", "base"], ["conflict", "base"]]);
	const after = new Map([["change", "new"], ["add", "new"], ["conflict", "theirs"]]);
	const ours = new Map([["change", "old"], ["remove", "base"], ["keep", "mine"], ["conflict", "mine"]]);
	const ops = planPull(before, after, (name: string) => ours.has(name) ? Buffer.from(ours.get(name)!) : undefined,
		(_which: string, path: string) => Buffer.from(path));
	assert.deepEqual(ops.map(op => op.kind), ["updated", "removed", "kept", "conflict", "added"]);
	assert.equal(ours.get("conflict"), "mine");
});

test("reject unsafe local paths, including symlinks to an existing directory", t => {
	const root = mkdtempSync(join(tmpdir(), "preset-local-path-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of ["../x", ".git/config", "/tmp/name", "foo\\bar", "a/../b"]) {
		assert.throws(() => checkedPath(root, name));
	}
	symlinkSync(tmpdir(), join(root, "link"), "junction");
	assert.throws(() => checkedPath(root, "link/file"), /symlink/);
	assert.equal(checkedPath(root, "a/file"), join(root, "a/file"));
});

test("a new ignored upstream file must stop the merge before any baseline advance", t => {
	const cwd = mkdtempSync(join(tmpdir(), "preset-ignore-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	execFileSync("git", ["init", "-q", cwd]);
	writeFileSync(join(cwd, ".gitignore"), "vendor/demo/*.tmp\n");
	ensureTrackable(cwd, ["vendor/demo/ok.ts"]);
	assert.throws(() => ensureTrackable(cwd, ["vendor/demo/ok.ts", "vendor/demo/lost.tmp"]), /lost\.tmp/);
});

test("write requires an explicit reviewed revision and rejects ambiguous arguments before fetching", () => {
	for (const args of [["pull", "pi-apply-patch"], ["pull", "termius-mcp", "--to"], ["pull", "termius-mcp", "--dryrun"], ["import"]]) {
		const result = spawnSync(process.execPath, ["scripts/upstream.mjs", ...args], { encoding: "utf8" });
		assert.equal(result.status, 1);
		assert.match(result.stderr, /write refused|invalid upstream arguments|usage:/);
	}
});
