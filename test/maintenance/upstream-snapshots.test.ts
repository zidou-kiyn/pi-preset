import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { inventory } from "../../scripts/upstream-doctor.mjs";
import { updateSnapshots } from "../../scripts/upstream-snapshots.mjs";

const manifest = "vendor/UPSTREAM.json", receipts = "scripts/upstream-lock.json";
const guide = "docs/skills-zh.md", reference = ".pi/skills/preset-upstream/references/skills.md";
const matt = "skills-store/mattpocock", patch = "vendor/pi-apply-patch", rules = "vendor/betterleaks-rules";

function fixture(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), "snapshot-test-"));
	const root = join(dir, "local"), remote = join(dir, "remote");
	const path = process.env.PATH!;
	t.after(() => {
		process.env.PATH = path;
		rmSync(dir, { recursive: true, force: true });
	});
	const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
	for (const cwd of [root, remote]) {
		mkdirSync(cwd);
		git(cwd, "init", "-q", "--template=");
	}
	const put = (name: string, data: string, cwd = root) => {
		mkdirSync(dirname(join(cwd, name)), { recursive: true });
		writeFileSync(join(cwd, name), data);
	};
	const read = (name: string) => readFileSync(join(root, name), "utf8");
	for (const file of [manifest, receipts, guide, reference]) put(file, readFileSync(file, "utf8"));
	const config = JSON.parse(read(manifest));
	const lock = JSON.parse(read(receipts));
	const sources = [matt, patch, rules].map(local => {
		const id = local.split("/")[1];
		put(`${local}/LICENSE`, "MIT License");
		return { id, local, kind: local === matt ? "skills" : "vendor", baseline: lock[id].commit };
	});
	const pkg = readFileSync(`${patch}/package.json`, "utf8");
	put(`${patch}/package.json`, pkg);
	put(`${patch}/src/index.ts`, "old");
	put(`${rules}/config/betterleaks.toml`, "old");
	for (const file of ["ENGINEERING.md", "README.md", "one/SKILL.md"]) put(`${matt}/${file}`, "old");
	put(receipts, JSON.stringify({ ...lock, ...inventory(root, sources) }));

	for (const file of ["skills/engineering/README.md", "skills/productivity/README.md", "skills/engineering/one/SKILL.md",
		"skills/productivity/two/SKILL.md", "skills/productivity/two/template.sh", "skills/misc/off/SKILL.md",
		".github/workflows/evil.yml", "config/betterleaks.toml", "src/index.ts"]) put(file, file, remote);
	put("LICENSE", "MIT License", remote);
	put("package.json", pkg, remote);
	let commit = "";
	function publish() {
		git(remote, "add", ".");
		git(remote, "-c", "user.name=test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "commit", "-qm", "test");
		commit = git(remote, "rev-parse", "HEAD");
		return commit;
	}
	// Redirect only the isolated fetch. Real Git still parses the tree and blobs.
	writeFileSync(join(dir, "git"), `#!/bin/sh
export PATH="${path}"
case " $* " in
  *" fetch "*) for last do :; done; GIT_ALLOW_PROTOCOL=file exec git fetch -q "${remote}" "$last";;
  *) exec git "$@";;
esac
`, { mode: 0o755 });
	process.env.PATH = `${dir}:${path}`;
	const calls: string[] = [];
	const release = { draft: false, prerelease: false, tag_name: "v9.0.0" };
	t.mock.method(globalThis, "fetch", async (url: string) => {
		calls.push(url);
		if (url.endsWith("releases/latest")) return Response.json(release);
		if (url.includes("/compare/")) return Response.json({ status: "ahead", merge_base_commit: { sha: url.split("/").at(-1)!.slice(0, 40) } });
		return Response.json({ sha: commit });
	});
	return { root, remote, calls, config, release, publish, read, put, sources, lock };
}

test("固定提交，映射技能与配套文件，仅刷新三个收据，重复执行无变化", async t => {
	const f = fixture(t);
	const commit = f.publish();
	const result = await updateSnapshots(f.root);
	assert.deepEqual(result.skipped, []);
	assert.equal(result.changes.length, 3);
	assert.equal(f.read(`${matt}/ENGINEERING.md`), "skills/engineering/README.md");
	assert.equal(f.read(`${matt}/README.md`), "skills/productivity/README.md");
	assert.equal(f.read(`${matt}/two/template.sh`), "skills/productivity/two/template.sh");
	assert.equal(f.read(`${rules}/config/betterleaks.toml`), "config/betterleaks.toml");
	assert.equal(f.read(`${patch}/src/index.ts`), "src/index.ts");
	assert.ok(!existsSync(join(f.root, matt, "off")));
	assert.ok(!existsSync(join(f.root, patch, ".github")));
	for (const path of [guide, reference]) assert.ok(f.read(path).includes(commit));
	const packages = JSON.parse(f.read(manifest)).packages;
	assert.equal(packages["betterleaks-rules"].version, "9.0.0");
	assert.deepEqual(packages["termius-mcp"], f.config.packages["termius-mcp"]);
	assert.ok(!f.calls.some(url => url.includes("termius")));
	assert.deepEqual(JSON.parse(f.read(receipts)), { ...f.lock,
		...inventory(f.root, f.sources.map(s => ({ ...s, baseline: commit }))) });
	assert.deepEqual(await updateSnapshots(f.root), { changes: [], skipped: [] });
});

test("跳过链接、补丁及非正式版本，不回显上游内容", async t => {
	const f = fixture(t);
	symlinkSync("/etc/passwd", join(f.remote, "skills/engineering/one/evil.md"));
	f.publish();
	f.config.packages["pi-apply-patch"].localChanges = ["patch_foo.ts"];
	f.put(manifest, JSON.stringify(f.config));
	f.release.tag_name = "v9.0.0-evil";
	const result = await updateSnapshots(f.root);
	assert.equal(result.changes.length, 0);
	assert.equal(result.skipped.length, 3);
	assert.doesNotMatch(result.skipped.join(""), /evil|patch_foo/);
	assert.ok(!f.calls.some(url => url.includes("pi-apply-patch")));
});

test("许可证变化拒绝全部候选", async t => {
	const f = fixture(t);
	f.put("LICENSE", "changed", f.remote);
	f.publish();
	const result = await updateSnapshots(f.root);
	assert.equal(result.skipped.filter(s => s.includes("许可")).length, 3);
});

test("最后一个来源本地漂移或存在链接时，前面的候选也不写入", async t => {
	const f = fixture(t);
	f.publish();
	f.put(`${rules}/config/betterleaks.toml`, "local edit");
	await assert.rejects(updateSnapshots(f.root), /漂移/);
	symlinkSync(f.remote, join(f.root, rules, "link"));
	await assert.rejects(updateSnapshots(f.root), /链接/);
	assert.equal(f.read(`${matt}/README.md`), "old");
	assert.equal(f.read(`${patch}/src/index.ts`), "old");
});
