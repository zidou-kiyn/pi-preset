import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { apply, renderApplyResult } from "../../src/apply.ts";
import { copyPrivateBackup } from "../../src/backup.ts";
import { assertModeOnPosix } from "../support/platform-test-utils.ts";

process.env.PI_PRESET_LANG = "en";

test("private backups preserve raw bytes and refuse to overwrite an existing target", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "pi-preset-backup-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const source = join(dir, "source");
	const target = join(dir, "backup");
	const original = Buffer.from([0xff, 0x00, 0x0d, 0x0a]);
	writeFileSync(source, original);
	copyPrivateBackup(source, target);
	assert.deepEqual(readFileSync(target), original);
	assertModeOnPosix(target, 0o600);

	writeFileSync(source, "updated");
	assert.throws(() => copyPrivateBackup(source, target), { code: "EEXIST" });
	assert.deepEqual(readFileSync(target), original);
	assert.equal(readFileSync(source, "utf8"), "updated");
});

test("apply reports a private UUID backup of settings as they were before uninstall", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "pi-preset-apply-backup-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const settingsPath = join(dir, "settings.json");
	const source = "npm:example";
	const original = Buffer.from('{ "packages": ["npm:example"] }\r\n');
	writeFileSync(settingsPath, original);
	const calls: string[] = [];
	const result = await apply(
		{
			steps: [{ kind: "settings.packages.remove", settingsPath, remove: [{ source, identity: source, reason: "test" }] }],
			notes: [],
			blockers: [],
		},
		{
			uninstall: async (pkg) => {
				calls.push(pkg);
				writeFileSync(settingsPath, '{"packages":[]}');
			},
		},
	);
	assert.ok(result.ok, JSON.stringify(result.results));
	assert.deepEqual(calls, [source]);
	const backup = result.settingsBackup;
	assert.ok(backup);
	assert.ok(backup.startsWith(settingsPath));
	assert.match(backup.slice(settingsPath.length), /^\.preset-bak-[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
	assert.deepEqual(readFileSync(backup), original);
	assertModeOnPosix(backup, 0o600);
	assert.ok(renderApplyResult(result).includes(backup));
});
