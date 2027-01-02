import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkEntries, drift, inventory } from "../../scripts/upstream-doctor.mjs";

test("package entries distinguish clean checkout from incomplete installation", t => {
	const cwd = mkdtempSync(join(tmpdir(), "preset-entries-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	const entry = "./node_modules/@ff-labs/pi-fff/src/index.ts";
	assert.deepEqual(checkEntries(cwd, [entry]), []);
	assert.equal(checkEntries(cwd, ["./extensions/missing.ts", "./node_modules/unknown/index.ts", `${entry}/../x`]).length, 3);
	mkdirSync(join(cwd, "node_modules/@ff-labs/pi-fff/src"), { recursive: true });
	assert.equal(checkEntries(cwd, [entry]).length, 1);
	writeFileSync(join(cwd, entry), "");
	assert.deepEqual(checkEntries(cwd, [entry]), []);
});

test("local receipt distinguishes nested packages, additions, missing files, revisions and unresolved merges", t => {
	const cwd = mkdtempSync(join(tmpdir(), "preset-receipt-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	execFileSync("git", ["init", "-q", cwd]);
	const write = (path: string, value: string) => writeFileSync(join(cwd, path), value);
	mkdirSync(join(cwd, "vendor/a/sub"), { recursive: true });
	write("vendor/a/root", "old\n");
	write("vendor/a/sub/item", "data");
	const sources = ["vendor/a", "vendor/a/sub"].map(local => ({ local, kind: "vendor", id: local, baseline: "a" }));
	const saved = inventory(cwd, sources);
	write("vendor/a/root", "old\r\n");
	assert.deepEqual(drift(inventory(cwd, sources), saved), []);
	write("vendor/a/sub/item", "changed");
	assert.deepEqual(drift(inventory(cwd, sources), saved), ["vendor/a/sub"]);
	write("vendor/a/sub/item", "data");
	write("vendor/a/new", "extra");
	assert.deepEqual(drift(inventory(cwd, sources), saved), ["vendor/a"]);
	assert.deepEqual(drift(saved, {}), ["vendor/a", "vendor/a/sub"]);
	sources[1]!.baseline = "b";
	assert.equal(drift(inventory(cwd, sources), saved).length, 2);
	write("vendor/a/sub/item", "<<<<<<< ours\n");
	assert.throws(() => inventory(cwd, sources), /merge marker/);
});
