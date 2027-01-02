import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyMigration, isEmptyMigration, planMigration, renderMigration } from "../../src/migrate.ts";
import { assertModeOnPosix } from "../support/platform-test-utils.ts";

/** Run with HOME and PI_CODING_AGENT_DIR pointing into a sandbox. */
function sandbox<T>(callback: (home: string, agentDir: string) => T): T {
	const home = mkdtempSync(join(tmpdir(), "pi-preset-migrate-test-"));
	const agentDir = join(home, ".pi", "agent");
	mkdirSync(agentDir, { recursive: true });
	const saved = { HOME: process.env.HOME, PI: process.env.PI_CODING_AGENT_DIR, XDG: process.env.XDG_STATE_HOME };
	process.env.HOME = home;
	process.env.PI_CODING_AGENT_DIR = agentDir;
	delete process.env.XDG_STATE_HOME;
	try {
		return callback(home, agentDir);
	} finally {
		for (const [key, value] of [["HOME", saved.HOME], ["PI_CODING_AGENT_DIR", saved.PI], ["XDG_STATE_HOME", saved.XDG]] as const) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
		rmSync(home, { recursive: true, force: true });
	}
}

function writeSkill(root: string, name: string): void {
	mkdirSync(join(root, name), { recursive: true });
	writeFileSync(join(root, name, "SKILL.md"), `---\nname: ${name}\ndescription: x\n---\n`);
}

test("migration drops superseded packages, legacy skills, their lock entries, and stale extension data", () => {
	sandbox((home, agentDir) => {
		const settingsPath = join(agentDir, "settings.json");
		writeFileSync(
			settingsPath,
			JSON.stringify({
				theme: "dark",
				packages: ["npm:pi-wtf@0.3.0", "git:github.com/zidou-kiyn/pi-preset", "npm:pi-statusline", "npm:pi-tool-display"],
			}),
		);
		writeSkill(join(home, ".agents", "skills"), "grill-me");
		writeSkill(join(home, ".agents", "skills"), "grilling");
		writeSkill(join(home, ".agents", "skills"), "my-own-skill");
		writeFileSync(
			join(home, ".agents", ".skill-lock.json"),
			JSON.stringify({
				version: 3,
				skills: {
					"grill-me": { source: "mattpocock/skills" },
					grilling: { source: "mattpocock/skills" },
					"my-own-skill": { source: "someone/else" },
				},
			}),
		);
		mkdirSync(join(agentDir, "extensions", "pi-tool-display"), { recursive: true });
		writeFileSync(join(agentDir, "extensions", "pi-tool-display", "config.json"), "{}");

		const plan = planMigration(new Date("2026-10-09T00:00:00Z"));
		assert.deepEqual(
			plan.packages.map((pkg) => pkg.source),
			["npm:pi-wtf@0.3.0", "npm:pi-tool-display"],
		);
		assert.equal(plan.moves.length, 3);
		assert.deepEqual(plan.locks.map((lock) => lock.names), [["grill-me", "grilling"]]);
		assert.match(renderMigration(plan), /npm:pi-wtf@0\.3\.0/);

		const original = readFileSync(settingsPath);
		const backup = applyMigration(plan);
		const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
		assert.deepEqual(settings.packages, ["git:github.com/zidou-kiyn/pi-preset", "npm:pi-statusline"]);
		assert.equal(settings.theme, "dark");
		assert.ok(!existsSync(join(home, ".agents", "skills", "grilling")));
		assert.ok(existsSync(join(home, ".agents", "skills", "my-own-skill")), "other skills stay");
		assert.ok(existsSync(join(backup, ".agents", "skills", "grilling", "SKILL.md")), "moved, not deleted");
		const settingsBackup = join(backup, ".pi", "agent", "settings.json");
		assert.deepEqual(readFileSync(settingsBackup), original);
		assertModeOnPosix(settingsBackup, 0o600);
		assert.ok(!existsSync(join(agentDir, "extensions", "pi-tool-display")));
		const lock = JSON.parse(readFileSync(join(home, ".agents", ".skill-lock.json"), "utf8"));
		assert.deepEqual(Object.keys(lock.skills), ["my-own-skill"]);
		assert.equal(lock.version, 3);

		assert.ok(isEmptyMigration(planMigration()), "a second run has nothing left to do");
	});
});

test("migration stops before rewriting settings if its mirrored backup already exists", () => {
	sandbox((_home, agentDir) => {
		const settingsPath = join(agentDir, "settings.json");
		const original = '{ "packages": ["npm:pi-wtf"] }\r\n';
		writeFileSync(settingsPath, original);
		const plan = planMigration();
		const dir = join(plan.backupDir, ".pi", "agent");
		mkdirSync(dir, { recursive: true });
		const target = join(dir, "settings.json");
		writeFileSync(target, "previous backup");

		assert.throws(() => applyMigration(plan), { code: "EEXIST" });
		assert.equal(readFileSync(target, "utf8"), "previous backup");
		assert.equal(readFileSync(settingsPath, "utf8"), original);
		assert.ok(!existsSync(`${settingsPath}.preset-bak`));
	});
});

test("migration drops only planned skills still from the legacy source after confirmation", () => {
	sandbox((home) => {
		const path = join(home, ".agents", ".skill-lock.json");
		mkdirSync(join(home, ".agents"));
		const legacy = { source: "mattpocock/skills" };
		writeFileSync(path, JSON.stringify({ skills: { "grill-me": legacy, grilling: legacy } }));
		const plan = planMigration();
		assert.deepEqual(plan.locks, [{ path, names: ["grill-me", "grilling"] }]);

		const kept = { "grill-me": { source: "someone/else" }, added: legacy };
		const current = JSON.stringify({ version: 4, skills: { ...kept, grilling: legacy } });
		writeFileSync(path, current);
		const backup = applyMigration(plan);
		assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { version: 4, skills: kept });
		const lockBackup = join(backup, ".agents", ".skill-lock.json");
		assert.equal(readFileSync(lockBackup, "utf8"), current);
		assertModeOnPosix(lockBackup, 0o600);
	});
});

test("migration skips the lock when all planned sources change, even if another bundled skill appears", () => {
	sandbox((home) => {
		const path = join(home, ".agents", ".skill-lock.json");
		mkdirSync(join(home, ".agents"));
		const legacy = { source: "mattpocock/skills" };
		writeFileSync(path, JSON.stringify({ skills: { "grill-me": legacy } }));
		const plan = planMigration();
		assert.deepEqual(plan.locks, [{ path, names: ["grill-me"] }]);

		const current = JSON.stringify({ skills: { "grill-me": { source: "someone/else" }, grilling: legacy } });
		writeFileSync(path, current);
		const backup = applyMigration(plan);
		assert.equal(readFileSync(path, "utf8"), current);
		assert.ok(!existsSync(join(backup, ".agents", ".skill-lock.json")));
		assert.ok(!existsSync(`${path}.preset-bak`));
	});
});

test("migration does not recreate a lock removed during confirmation", () => {
	sandbox((home) => {
		const path = join(home, ".agents", ".skill-lock.json");
		mkdirSync(join(home, ".agents"));
		writeFileSync(path, JSON.stringify({ skills: { grilling: { source: "mattpocock/skills" } } }));
		const plan = planMigration();
		assert.deepEqual(plan.locks, [{ path, names: ["grilling"] }]);

		rmSync(path);
		const backup = applyMigration(plan);
		assert.ok(!existsSync(path));
		assert.ok(!existsSync(join(backup, ".agents", ".skill-lock.json")));
		assert.ok(!existsSync(`${path}.preset-bak`));
	});
});

test("a clean machine has nothing to migrate", () => {
	sandbox(() => {
		const plan = planMigration();
		assert.ok(isEmptyMigration(plan));
		assert.equal(renderMigration(plan), "Nothing to migrate.");
	});
});
