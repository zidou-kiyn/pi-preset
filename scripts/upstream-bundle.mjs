// Generate a review candidate, not a release. Never load candidate plugin code here.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkPlugin, pluginRepos } from "./upstream-watch.mjs";
import { updateSnapshots } from "./upstream-snapshots.mjs";

const chrome = "chrome-devtools-mcp";
const repos = { ...pluginRepos, [chrome]: "ChromeDevTools/chrome-devtools-mcp" };
const stable = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
const registry = "https://registry.npmjs.org/";
const read = (root, file) => readFileSync(join(root, file), "utf8");
const write = (root, file, text) => writeFileSync(join(root, file), text);

async function latest(name) {
	const response = await fetch(`${registry}${encodeURIComponent(name)}/latest`, {
		redirect: "error", signal: AbortSignal.timeout(20000),
	});
	if (!response.ok) throw new Error(`${name}: npm HTTP ${response.status}`);
	return response.json();
}

function lockfile(pkg, lock) {
	// Resolve once, outside the project. No installation, lifecycle scripts or .npmrc from candidates.
	const cwd = mkdtempSync(join(tmpdir(), "preset-lock-"));
	try {
		write(cwd, "package.json", pkg);
		write(cwd, "package-lock.json", lock);
		execFileSync(process.platform === "win32" ? "npm.cmd" : "npm",
			["install", "--package-lock-only", "--ignore-scripts", "--no-fund", "--no-audit", `--registry=${registry}`],
			{ cwd, timeout: 180000, env: { PATH: process.env.PATH, HOME: cwd, SystemRoot: process.env.SystemRoot } });
		return read(cwd, "package-lock.json");
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
}

function replace(text, needle, replacement) {
	if (text.split(needle).length !== 2) throw new Error(`版本锚点缺失或不唯一：${needle}`);
	return text.replace(needle, replacement);
}

export function versionRow(text, name, from, to) {
	let found = false;
	const updated = text.split("\n").map(line => {
		if (!line.startsWith("| ")) return line;
		const [, labels, values] = line.split("|");
		const index = labels.trim().split(" · ").indexOf(name);
		if (index < 0) return line;
		const versions = values.trim().split(" · ");
		if (found || versions[index] !== from) throw new Error(`${name}: 组件版本表冲突`);
		found = true;
		versions[index] = to;
		return line.replace(`|${values}|`, `| ${versions.join(" · ")} |`);
	}).join("\n");
	if (!found) throw new Error(`${name}: 找不到组件版本`);
	return updated;
}

export async function bundle(root, { query = latest, resolveLock = lockfile, snapshots = updateSnapshots } = {}) {
	let text = read(root, "package.json");
	const pkg = JSON.parse(text);
	const previous = read(root, "package-lock.json");
	const locked = JSON.parse(previous).packages;
	let guide = read(root, "docs/extensions.md");
	const changes = [], skipped = [], pins = [];
	const pending = new Map();
	for (const [name, repo] of Object.entries(repos)) {
		const from = pkg.dependencies[name];
		const entry = locked[`node_modules/${name}`];
		if (!stable.test(from) || entry?.version !== from || locked[""].dependencies[name] !== from) {
			throw new Error(`${name}: 版本锁不一致`);
		}
		const meta = await query(name);
		const to = meta.version;
		try {
			checkPlugin(meta, name, repo);
			if (typeof to !== "string" || !stable.test(to) || meta.deprecated ||
				!entry.license || meta.license !== entry.license ||
				!/^sha512-[a-zA-Z0-9+/]{86}==$/.test(meta.dist?.integrity) ||
				to.localeCompare(from, "en", { numeric: true }) < 0) throw new Error();
		} catch {
			skipped.push(`${name}：版本、归属、完整性或许可异常，需人工检查`);
			continue;
		}
		if (to === from) {
			if (entry.integrity !== meta.dist.integrity) throw new Error(`${name}: 同版本完整性变化`);
			continue;
		}
		text = replace(text, `"${name}": "${from}"`, `"${name}": "${to}"`);
		if (name === chrome) {
			pending.set("src/manifest.ts", replace(read(root, "src/manifest.ts"),
				`CHROME_DEVTOOLS_MCP_VERSION = "${from}"`, `CHROME_DEVTOOLS_MCP_VERSION = "${to}"`));
			pending.set("docs/mcp.md", replace(read(root, "docs/mcp.md"), ` ${from} 版本`, ` ${to} 版本`));
		} else guide = versionRow(guide, name, from, to);
		pins.push({ name, to, integrity: meta.dist.integrity });
		changes.push(`${name}：${from} → ${to}`);
	}
	if (pins.length) {
		const next = resolveLock(text, previous);
		const entries = JSON.parse(next).packages;
		for (const [path, row] of Object.entries(entries)) {
			if (!path || JSON.stringify(row) === JSON.stringify(locked[path])) continue;
			if (row.link || !row.resolved?.startsWith(registry) || !row.integrity?.startsWith("sha512-")) {
				throw new Error("新增或变更的依赖必须有 npm 来源及完整性摘要");
			}
		}
		for (const { name, to, integrity } of pins) {
			const entry = entries[`node_modules/${name}`];
			if (entries[""].dependencies[name] !== to || entry?.version !== to || entry.integrity !== integrity)
				throw new Error(`${name}: 新锁文件与 npm 不一致`);
		}
		pending.set("package.json", text);
		pending.set("package-lock.json", next);
	}
	const vendors = () => JSON.parse(read(root, "vendor/UPSTREAM.json")).packages;
	const before = vendors();
	const result = await snapshots(root);
	const after = vendors();
	for (const name of ["pi-apply-patch", "betterleaks-rules"]) {
		const a = before[name], b = after[name];
		if (a.version !== b.version) guide = versionRow(guide, name, a.version, b.version);
		if (name === "pi-apply-patch" && a.commit !== b.commit)
			guide = replace(guide, `/tree/${a.commit}`, `/tree/${b.commit}`);
	}
	if (guide !== read(root, "docs/extensions.md")) pending.set("docs/extensions.md", guide);
	for (const [file, value] of pending) write(root, file, value);
	return { changes: changes.concat(result.changes), skipped: skipped.concat(result.skipped) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const root = resolve(import.meta.dirname, "..");
	if (process.argv.length !== 3 || process.argv[2] !== "--write")
		throw new Error("仅在干净的一次性检出中运行 npm run upstream:bundle -- --write");
	if (execFileSync("git", ["status", "--porcelain"], { cwd: root }).length)
		throw new Error("工作区不干净，停止生成更新候选");
	execFileSync(process.execPath, ["scripts/upstream-doctor.mjs"], { cwd: root, stdio: ["ignore", 2, 2] });
	const { changes, skipped } = await bundle(root);
	console.log("## Summary\n");
	for (const line of changes.length ? changes : ["没有符合条件的更新"]) console.log(`- ${line}`);
	console.log("\n## Evidence\n\n锁文件与源码快照见本次差异；安装和回归结果见 Actions 运行记录。");
	console.log("\n## Merge Danger\n\n检查新增权限、网络行为、依赖和技能指令。Termius、Pi 本体和本地补丁不自动更新。");
	for (const line of skipped) console.log(`- 暂缓：${line}`);
}
