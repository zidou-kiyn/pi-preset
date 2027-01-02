// Generate review candidates only. Never check out or run the downloaded tree.
import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { drift, inventory } from "./upstream-doctor.mjs";

const manifest = "vendor/UPSTREAM.json";
const receipts = "scripts/upstream-lock.json";
const guide = "docs/skills-zh.md";
const reference = ".pi/skills/preset-upstream/references/skills.md";
const note = "None: the rule file is read as is by src/secret-redact/rules.ts, which converts the Go RE2 patterns to JavaScript at load time. Validation (live HTTP checks) and the token-ratio filter are not used.";
const sources = [
	{ id: "mattpocock", kind: "skills", local: "skills-store/mattpocock", repo: "mattpocock/skills",
		include: ["LICENSE", "skills/engineering", "skills/productivity"] },
	{ id: "pi-apply-patch", kind: "vendor", local: "vendor/pi-apply-patch", repo: "code-yeongyu/pi-apply-patch",
		track: { branch: "main" }, include: ["src/**", "package.json", "LICENSE", "NOTICE", "README.md", "CHANGELOG.md"] },
	{ id: "betterleaks-rules", kind: "vendor", local: "vendor/betterleaks-rules", repo: "betterleaks/betterleaks",
		track: { tags: "v*" }, include: ["config/betterleaks.toml", "LICENSE"] },
];
const sha = /^[a-f0-9]{40}$/;
const stable = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
const normalize = data => data.toString().replaceAll("\r\n", "\n");

class Risk extends Error {}
function requireSafe(ok, message) {
	if (!ok) throw new Risk(message);
}

async function target(source, entry, baseline) {
	async function api(path) {
		const response = await fetch(`https://api.github.com/repos/${source.repo}/${path}`, {
			redirect: "error", signal: AbortSignal.timeout(20_000),
		});
		if (!response.ok) throw new Risk("无法核实 GitHub 来源");
		return response.json();
	}
	let ref = source.track?.branch ?? "HEAD";
	let version;
	if (source.track?.tags) {
		const release = await api("releases/latest");
		ref = release.tag_name;
		requireSafe(release.draft === false && release.prerelease === false && typeof ref === "string" &&
			ref.startsWith("v") && stable.test(ref.slice(1)), "非正式版");
		version = ref.slice(1);
		requireSafe(version.localeCompare(entry.version, "en", { numeric: true }) >= 0, "版本回退");
	}
	const commit = (await api(`commits/${ref}`)).sha;
	requireSafe(typeof commit === "string" && sha.test(commit), "提交无效");
	if (version) requireSafe((version === entry.version) === (commit === baseline), "发布标签异常");
	if (commit === baseline) return;
	const comparison = await api(`compare/${baseline}...${commit}`);
	requireSafe(comparison.status === "ahead" && comparison.merge_base_commit?.sha === baseline, "上游历史分叉");
	return { commit, version };
}

function download(source, commit) {
	const cwd = mkdtempSync(join(tmpdir(), "preset-snapshot-"));
	const git = (...args) => execFileSync("git", args, {
		cwd, timeout: 90_000, maxBuffer: 4 << 20, stdio: ["ignore", "pipe", "pipe"],
		env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "https" },
	});
	try {
		git("init", "--bare", "--template=");
		git("-c", "http.followRedirects=false", "-c", "fetch.fsckObjects=true", "fetch", "--depth=1",
			"--no-tags", "--no-recurse-submodules", `https://github.com/${source.repo}.git`, commit);
		const paths = source.include.map(path => path.replace(/\/\*\*$/, ""));
		const tree = git("ls-tree", "-rz", commit, "--", ...paths);
		const files = new Map();
		const groups = new Map();
		let size = 0;
		for (const row of tree.toString().split("\0").filter(Boolean)) {
			const match = /^100(?:644|755) blob ([a-f0-9]{40})\t([A-Za-z0-9_./-]+)$/.exec(row);
			requireSafe(match && match[2].split("/").every(p => p && !p.startsWith(".") && !p.endsWith(".")),
				"不安全的路径或文件类型");
			let [, oid, name] = match;
			if (source.kind === "skills" && name !== "LICENSE") {
				const parts = /^skills\/(engineering|productivity)\/(.+)$/.exec(name);
				requireSafe(parts, "技能布局异常");
				const [, category, relative] = parts;
				if (relative === "README.md") name = category === "engineering" ? "ENGINEERING.md" : relative;
				else {
					const skill = relative.split("/")[0];
					requireSafe(/^[a-z0-9-]+\/.+\.(md|yaml|sh)$/.test(relative) &&
						(!groups.has(skill) || groups.get(skill) === category), "技能路径异常或重名");
					groups.set(skill, category);
					name = relative;
				}
			} else requireSafe(source.include.includes(name) ||
				(source.id === "pi-apply-patch" && /^src\/.+\.ts$/.test(name)), "超出允许范围");
			const blob = git("cat-file", "blob", oid);
			size += blob.length;
			requireSafe(size <= 12 << 20 && files.size < 512 && !files.has(name) && blob.length &&
				!blob.includes(0) && Buffer.from(blob.toString()).equals(blob) && !/^(?:<{7}|>{7}) /m.test(blob.toString()),
			"内容异常或超过限制");
			files.set(name, blob);
		}
		for (const skill of groups.keys()) requireSafe(files.has(`${skill}/SKILL.md`), "缺少技能入口");
		requireSafe(new Set([...files.keys()].map(k => k.toLowerCase())).size === files.size, "文件重名");
		return files;
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
}

// Include ignored files in conflict checks: inventory intentionally omits them.
function localFiles(root, local) {
	const dir = join(root, local);
	if (realpathSync(dir) !== dir) throw new Error("本地快照路径异常");
	const files = new Map();
	function walk(prefix) {
		for (const item of readdirSync(join(dir, prefix), { withFileTypes: true })) {
			const name = prefix + item.name;
			if (item.isDirectory()) walk(`${name}/`);
			else if (item.isFile()) files.set(name, readFileSync(join(dir, name)));
			else throw new Error("本地快照含链接或特殊文件");
		}
	}
	walk("");
	return files;
}

export async function updateSnapshots(root) {
	root = realpathSync(root);
	const read = path => {
		const file = join(root, path);
		const stat = lstatSync(file);
		if (realpathSync(file) !== file || !stat.isFile() || stat.nlink !== 1) throw new Error("本地文件路径异常");
		return readFileSync(file, "utf8");
	};
	const original = read(manifest), originalLock = read(receipts);
	const config = JSON.parse(original);
	const lock = JSON.parse(originalLock);
	const docs = read(guide);
	const ref = read(reference);
	const changes = [], skipped = [], plans = [];
	for (const source of sources) {
		const { id, local, repo, kind } = source;
		const entry = kind === "vendor" ? config.packages[id] : undefined;
		const baseline = kind === "skills" ? lock[id].commit : entry.commit;
		if (!sha.test(baseline)) throw new Error(`${id} 基准无效`);
		const short = baseline.slice(0, 7);
		if (!entry && (!docs.includes(`mattpocock/skills @ ${short}](https://github.com/${repo}/tree/${baseline}/skills)`) ||
			!ref.includes(`(https://github.com/${repo}) at \`${baseline}\` (MIT)`))) throw new Error("技能基准冲突");
		const old = localFiles(root, local);
		const check = () => {
			const actual = inventory(root, [{ ...source, baseline }]);
			if (old.size !== actual[id].files || drift(actual, { [id]: lock[id] }).length) throw new Error(`${id} 本地漂移`);
		};
		check();
		try {
			if (entry) {
				requireSafe(entry.repo === `https://github.com/${repo}` && entry.dest === local && entry.path === "" &&
					entry.license === "MIT" && isDeepStrictEqual(entry.track, source.track) &&
					isDeepStrictEqual(entry.include, source.include) && stable.test(entry.version), "来源或范围异常");
				requireSafe(!entry.customVersion && (isDeepStrictEqual(entry.localChanges, []) ||
					(id === "betterleaks-rules" && isDeepStrictEqual(entry.localChanges, [note]))), "存在本地补丁");
			}
			const next = await target(source, entry, baseline);
			if (!next) continue;
			const files = download(source, next.commit);
			requireSafe([...old.keys()].every(name => files.has(name)), "删除或重命名需人工确认");
			for (const name of ["LICENSE", "NOTICE"]) {
				if (name === "LICENSE" || old.has(name)) requireSafe(old.has(name) && files.has(name) &&
					normalize(old.get(name)) === normalize(files.get(name)), "许可文件变化");
			}
			if (id === "pi-apply-patch") {
				const pkg = JSON.parse(files.get("package.json").toString());
				requireSafe(pkg.name === id && pkg.license === "MIT" && pkg.repository?.url === `git+https://github.com/${repo}.git`
					&& typeof pkg.version === "string" && stable.test(pkg.version) &&
					pkg.version.localeCompare(entry.version, "en", { numeric: true }) >= 0, "软件包来源或版本异常");
				next.version = pkg.version;
			}
			plans.push({ source, entry, old, files, next, check, baseline });
		} catch (error) {
			skipped.push(`${id} ${short}：${error instanceof Risk ? error.message : "获取或解析失败"}`);
		}
	}
	const write = (path, data, fresh = false) => {
		const file = join(root, path);
		if (!fresh) read(path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, data, { flag: fresh ? "wx" : "w" });
	};
	if (read(manifest) !== original || read(receipts) !== originalLock || read(guide) !== docs || read(reference) !== ref)
		throw new Error("本地基准已变化");
	for (const { source, files, old, check } of plans) {
		check();
		if (!isDeepStrictEqual(localFiles(root, source.local), old)) throw new Error("本地快照已变化");
		const added = [];
		for (const name of files.keys()) {
			const path = `${source.local}/${name}`;
			if (old.has(name)) read(path);
			else if (lstatSync(join(root, path), { throwIfNoEntry: false })) throw new Error("新增文件冲突");
			else added.push(path);
		}
		if (added.length && spawnSync("git", ["check-ignore", "--", ...added], { cwd: root }).status !== 1)
			throw new Error("无法确认新增文件未被忽略");
	}
	for (const { source, entry, files, old, next, baseline } of plans) {
		const { id, local } = source;
		for (const [name, data] of files) {
			if (!old.get(name)?.equals(data)) write(`${local}/${name}`, data, !old.has(name));
		}
		if (entry) Object.assign(entry, next);
		else {
			const count = [...files.keys()].filter(k => k.endsWith("/SKILL.md")).length;
			write(guide, docs.replace(baseline, next.commit).replace(`skills @ ${baseline.slice(0, 7)}`, `skills @ ${next.commit.slice(0, 7)}`)
				.replace(/两组共 \d+ 项/, `两组共 ${count} 项`));
			write(reference, ref.replace(baseline, next.commit));
		}
		const actual = inventory(root, [{ ...source, baseline: next.commit }]);
		if (actual[id].files !== files.size) throw new Error(`${id} 新文件被忽略`);
		lock[id] = actual[id];
		changes.push(`${id}：${baseline.slice(0, 7)} → ${next.commit.slice(0, 7)}${next.version ? `（${next.version}）` : ""}`);
	}
	if (plans.some(p => p.entry)) write(manifest, JSON.stringify(config, null, "\t") + "\n");
	if (plans.length) write(receipts, JSON.stringify(lock, null, "\t") + "\n");
	return { changes, skipped };
}
