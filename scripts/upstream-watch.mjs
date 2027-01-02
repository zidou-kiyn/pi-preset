// Metadata only. Never run upstream code or advance a review checkpoint.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { globToRegExp, licensePath, newestRelease } from "./upstream.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const sha = (value) => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const version = (value) => typeof value === "string" && /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(value);
const nonempty = (value) => typeof value === "string" && !!value.trim();

// Reviewed owners, independent of both installed and registry metadata.
export const pluginRepos = {
	"@ff-labs/pi-fff": "dmtrKovalenko/fff",
	"pi-blackhole": "k0valik/pi-blackhole",
	"pi-subagents": "nicobailon/pi-subagents",
	"pi-web-access": "nicobailon/pi-web-access",
	"pi-better-render": "JeffeyChou/pi-better-render",
	"@juicesharp/rpiv-ask-user-question": "juicesharp/rpiv-mono",
	"@juicesharp/rpiv-todo": "juicesharp/rpiv-mono",
	"pi-context-view": "dimk90/pi-context-view",
	"pi-workspace-history": "wcldyx/pi-workspace-history",
	"pi-wtf": "travisp/pi-wtf",
};

export function checkPlugin(pkg, name, repo) {
	requireValue(pkg.name === name, `package name mismatch: ${name}`);
	const url = pkg.repository?.url ?? pkg.repository;
	const owner = typeof url === "string" && /^(?:git\+)?https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url)?.[1];
	requireValue(owner && owner.toLowerCase() === repo.toLowerCase(), `repository mismatch: expected ${repo}`);
}

function requireValue(valid, message) {
	if (!valid) throw new Error(message);
}

export function checkUpstreamSources(root = ROOT, read = (path) => readFileSync(resolve(root, path), "utf8")) {
	const sources = [];
	const errors = [];
	function check(label, fn) {
		try {
			fn();
		} catch (error) {
			errors.push(`${label}: ${error.message}`);
		}
	}
	function add(source) {
		const { id, repo, local, baseline, kind } = source;
		requireValue(nonempty(id) && !sources.some((s) => s.id.toLowerCase() === id.toLowerCase()), "invalid/duplicate id");
		requireValue(nonempty(repo) && /^[\w-]+\/[\w-][\w.-]*$/.test(repo), "invalid GitHub repo");
		requireValue(kind === "npm" ? version(baseline) : sha(baseline), "missing or invalid baseline");
		requireValue(nonempty(local) && !isAbsolute(local) && !local.split(/[\\/]/).includes(".."), "invalid local path");
		const path = realpathSync(resolve(root, local));
		const rel = relative(realpathSync(root), path);
		requireValue(rel && !isAbsolute(rel) && !rel.startsWith(".."), `outside project: ${local}`);
		if (kind === "vendor" || kind === "skills") {
			requireValue(statSync(path).isDirectory() && readdirSync(path).length, `missing contents: ${local}`);
		}
		sources.push(source);
	}

	check("vendor/UPSTREAM.json", () => {
		const { packages } = JSON.parse(read("vendor/UPSTREAM.json"));
		requireValue(packages && !Array.isArray(packages) && Object.keys(packages).length, "missing packages");
		for (const [id, entry] of Object.entries(packages)) check(id, () => {
			const { track, commit, dest, repo, path } = entry;
			requireValue(repo.startsWith("https://github.com/"), "invalid repo");
			requireValue(track && Object.keys(track).length === 1 && (nonempty(track.tags) || nonempty(track.branch))
				&& !/[\s?#\\]|\.\./.test(track.tags ?? track.branch), "invalid track");
			requireValue(dest === "skills-store/mattpocock" || /^vendor\/[\w.-]/.test(dest), "invalid vendor destination");
			requireValue(!sources.some((s) => s.local === dest), "duplicate destination");
			const { customVersion, reviewed } = entry;
			if (id === "termius-mcp" || customVersion !== undefined || reviewed !== undefined) {
				requireValue(version(customVersion) && version(entry.version), "invalid custom or upstream version");
				requireValue(version(reviewed?.version) && sha(reviewed.commit), "invalid review cursor");
			}
			add({ id, kind: dest === "skills-store/mattpocock" ? "skills" : "vendor",
				repo: repo.slice("https://github.com/".length).replace(/\.git$/, ""), local: dest,
				baseline: commit, track, path, version: entry.version, customVersion, reviewed });
		});
		for (const dir of readdirSync(resolve(root, "vendor"), { withFileTypes: true })) {
			if (dir.isDirectory() && !sources.some((s) => s.local === `vendor/${dir.name}`)) errors.push(`untracked vendor/${dir.name}`);
		}
	});
	if (!sources.some((s) => s.kind === "skills")) check("docs/skills-zh.md", () => {
		const baseline = read("docs/skills-zh.md").match(/github\.com\/mattpocock\/skills\/tree\/([a-f0-9]{40})\//)?.[1];
		add({ id: "mattpocock", kind: "skills", repo: "mattpocock/skills", local: "skills-store/mattpocock", baseline });
	});
	check("package.json", () => {
		const pkg = JSON.parse(read("package.json"));
		const lock = JSON.parse(read("package-lock.json")).packages;
		const installed = existsSync(resolve(root, "node_modules"));
		for (const [npm, repo] of Object.entries(pluginRepos)) check(npm, () => {
			const baseline = pkg.dependencies?.[npm];
			const dir = `node_modules/${npm}`;
			requireValue(version(baseline), "missing or invalid baseline");
			requireValue(lock[""]?.dependencies?.[npm] === baseline && lock[dir]?.version === baseline,
				"lockfile pin mismatch");
			const local = installed ? `${dir}/package.json` : "package-lock.json";
			if (installed) {
				const manifest = JSON.parse(read(local));
				checkPlugin(manifest, npm, repo);
				requireValue(manifest.version === baseline, `installed version mismatch: expected ${baseline}, got ${manifest.version}`);
			}
			add({ id: npm, kind: "npm", npm, repo, baseline, local, installed: installed ? baseline : null });
		});
		check("chrome-devtools-mcp", () => {
			const baseline = pkg.dependencies?.["chrome-devtools-mcp"];
			add({ id: "chrome-devtools-mcp", kind: "npm", repo: "ChromeDevTools/chrome-devtools-mcp",
				npm: "chrome-devtools-mcp", local: "scripts/chrome-devtools.mjs", baseline });
			requireValue(read("src/manifest.ts").match(/export const CHROME_DEVTOOLS_MCP_VERSION\s*=\s*["']([^"']+)["']/)?.[1] === baseline,
				"src/manifest.ts pin mismatch");
		});
		check("pi", () => {
			const npm = "@earendil-works/pi-coding-agent";
			const baseline = pkg.devDependencies?.[npm];
			add({ id: "pi", kind: "npm", repo: "earendil-works/pi", npm, local: "package.json", baseline });
			for (const name of ["pi-agent-core", "pi-ai", "pi-tui"]) {
				requireValue(pkg.devDependencies[`@earendil-works/${name}`] === baseline, `${name} pin mismatch`);
			}
		});
	});
	check("scripts/upstream-sources.json", () => {
		const entries = JSON.parse(read("scripts/upstream-sources.json"));
		requireValue(Array.isArray(entries) && entries.length, "missing references");
		for (const entry of entries) check(entry?.repo ?? "reference", () => {
			const { repo, local, focus, bootstrap, reviewed } = entry;
			requireValue(nonempty(focus), "missing focus");
			requireValue((bootstrap === undefined) !== (reviewed === undefined), "expected one baseline: bootstrap or reviewed");
			requireValue(!sources.some((s) => s.repo.toLowerCase() === repo?.toLowerCase()), "duplicate repo");
			add({ id: repo, kind: "reference", repo, local, focus, baseline: reviewed ?? bootstrap, bootstrap: bootstrap !== undefined });
		});
	});
	return { sources, errors };
}

// Cache within a run. An explicit CI token is
// scoped to api.github.com only; never use git credentials or follow redirects.
function reader(fetchImpl) {
	const cache = new Map();
	let limited = false;
	async function get(url) {
		const github = url.startsWith("https://api.github.com/");
		if (github && limited) throw new Error("GitHub rate limited");
		const token = github && process.env.PI_PRESET_WATCH_GITHUB_TOKEN;
		const response = await fetchImpl(url, { redirect: "error", signal: AbortSignal.timeout(12000),
			headers: token ? { authorization: `Bearer ${token}` } : {} });
		if (response.status === 429 || response.status === 403) {
			if (github) limited = true;
			throw new Error(`HTTP ${response.status}: rate limited or forbidden`);
		}
		if (response.status === 404 && url.endsWith("/releases/latest")) return null;
		requireValue(response.ok, `HTTP ${response.status}`);
		return response.json();
	}
	return (url) => {
		if (!cache.has(url)) cache.set(url, get(url));
		return cache.get(url);
	};
}

const compareRange = (from, to) => `${encodeURIComponent(from)}...${encodeURIComponent(to)}`;

// GitHub only lists the first 300 files, even when paging commits. Collect
// change signals from smaller ranges (including changes later reverted).
// Never assume chronological halves are ancestry halves across merges.
async function splitFiles(github, from, to, commits, depth = 0) {
	requireValue(depth < 4 && commits.length > 1, "partial diff: file limit");
	const pivot = commits[Math.floor((commits.length - 1) / 2)].sha;
	requireValue(sha(pivot) && pivot !== from && pivot !== to, "invalid split point");
	const remaining = new Set(commits.map(c => c.sha));
	const files = [];
	for (const [start, end] of [[from, pivot], [pivot, to]]) {
		const part = await github(`compare/${compareRange(start, end)}`);
		requireValue(part.behind_by === 0 && part.ahead_by > 0 && part.ahead_by < commits.length &&
			Array.isArray(part.files) && Array.isArray(part.commits) && part.commits.length === part.ahead_by &&
			part.commits.every(c => remaining.delete(c.sha)), "partial diff: inconsistent split");
		files.push(...(part.files.length < 300 ? part.files : await splitFiles(github, start, end, part.commits, depth + 1)));
	}
	requireValue(!remaining.size, "partial diff: missing commits");
	return files;
}

export async function inspect(source, get) {
	const { repo, npm, baseline, track } = source;
	const npmTag = (v) => npm === "chrome-devtools-mcp" ? `${npm}-v${v}` : `v${v}`;
	const github = (path) => get(`https://api.github.com/repos/${repo}/${path}`);
	const issues = [];
	const result = { ...source, issues, comparisons: [] };
	async function attempt(label, fn) {
		try {
			return await fn();
		} catch (error) {
			issues.push(`${label}: ${error.message}`);
		}
	}
	// Plugin repositories include monorepos with unrelated release tags.
	if (Object.hasOwn(pluginRepos, npm)) {
		result.release = await attempt("release", async () => {
			const pkg = await get(`https://registry.npmjs.org/${npm.replace("/", "%2F")}/latest`);
			checkPlugin(pkg, npm, repo);
			requireValue(version(pkg.version), "invalid npm latest");
			return { version: pkg.version };
		});
		result.releaseChanged = result.release && result.release.version !== baseline;
		result.status = issues.length ? "incomplete" : result.releaseChanged ? "changed" : "unchanged";
		return result;
	}
	const head = await attempt("head", async () => {
		const commit = await github(`commits/${encodeURIComponent(track?.branch ?? "HEAD")}`);
		requireValue(sha(commit.sha), "invalid commit");
		return commit.sha;
	});
	result.head = head;
	const release = await attempt("release", async () => {
		if (npm) {
			const pkg = await get(`https://registry.npmjs.org/${npm}/latest`);
			requireValue(version(pkg.version), "invalid npm latest");
			return { tag: npmTag(pkg.version), version: pkg.version };
		}
		if (track?.tags) {
			const tags = [];
			for (let page = 1; page <= 3; page++) {
				const batch = await github(`tags?per_page=100&page=${page}`);
				tags.push(...batch);
				if (batch.length < 100) break;
				if (page === 3) issues.push("partial tags: first 300 only");
			}
			const pattern = globToRegExp(track.tags);
			const names = tags.map((t) => t.name).filter((name) => pattern.test(name));
			const tag = newestRelease(names.sort((a, b) => b.localeCompare(a, "en", { numeric: true })));
			const commit = tags.find((t) => t.name === tag)?.commit?.sha;
			requireValue(tag && sha(commit), `no stable tag matching ${track.tags}`);
			return { tag, commit };
		}
		const latest = await github("releases/latest");
		if (latest === null) return null; // No GitHub release; publication elsewhere is unknown.
		requireValue(nonempty(latest.tag_name), "invalid GitHub release");
		return { tag: latest.tag_name };
	});
	result.release = release;
	const base = npm ? npmTag(baseline) : source.reviewed?.commit ?? baseline;
	const published = release?.commit ?? release?.tag;
	async function compare(kind, from, to) {
		if (!from || !to) return;
		const range = compareRange(from, to);
		const diff = { kind, url: `https://github.com/${repo}/compare/${range}` };
		result.comparisons.push(diff);
		if (from === to) {
			diff.ahead = 0;
			return;
		}
		await attempt(kind, async () => {
			const comparison = await github(`compare/${range}`);
			const { ahead_by, behind_by, commits } = comparison;
			let { files } = comparison;
			requireValue(Number.isInteger(ahead_by) && ahead_by >= 0 && Number.isInteger(behind_by) && behind_by >= 0
				&& Array.isArray(commits), "invalid comparison");
			diff.ahead = ahead_by;
			diff.behind = behind_by;
			if (behind_by) issues.push(`${kind}: behind/diverged (${behind_by})`);
			if (commits.length !== ahead_by) issues.push(`${kind}: partial diff`);
			else if (!behind_by && files?.length >= 300) {
				const expanded = await attempt(kind, () => splitFiles(github, from, to, commits));
				if (expanded) files = expanded;
			}
			if (!ahead_by && !behind_by && sha(from) && sha(to)) issues.push(`${kind}: inconsistent commit range`);
			// Repository-wide signals, not proof that a vendored subdirectory changed.
			if (Array.isArray(files)) {
				const licenses = files.flatMap(file => [file.filename, file.previous_filename]).filter(p => typeof p === "string" && licensePath(p));
				if (licenses.length) diff.licenseFiles = [...new Set(licenses)];
				diff.paths = files.flatMap(file => [file.filename, file.previous_filename]).filter(p => typeof p === "string" &&
					(!source.path || p.startsWith(`${source.path}/`) || p === "LICENSE")).slice(0, 12);
			}
			diff.examples = commits.slice().reverse().map(({ sha: id, commit }) => {
				requireValue(sha(id) && nonempty(commit?.message), "invalid commit evidence");
				const title = commit.message.split("\n")[0].slice(0, 160).replace(/[\p{Cc}\p{Cf}]/gu, "");
				const impact = /licen[cs]e|copyleft|AGPL/i.test(title) ? "license"
					: /security|CVE-|credential|permission|auth\b|token leak|host.key|certificate/i.test(title) ? "security"
					: /breaking|!:|migration|deprecat/i.test(title) ? "compatibility"
						: /fix|regression|bug/i.test(title) ? "fix" : /perf|faster|latency|optimi/i.test(title) ? "performance" : "change";
				return { title, impact, url: `https://github.com/${repo}/commit/${id}` };
			}).sort((a, b) => {
				const order = ["license", "security", "compatibility", "fix", "performance", "change"];
				return order.indexOf(a.impact) - order.indexOf(b.impact);
			}).slice(0, 5);
		});
	}
	await compare(source.reviewed ? "sinceReview" : "sinceBaseline", base, head);
	if (npm || track?.tags) await compare("toRelease", base, published);
	await compare("sinceRelease", published, head);
	result.releaseChanged = npm ? release && release.version !== baseline
		: track?.tags ? published && published !== base : undefined;
	result.status = issues.length ? "incomplete" : source.bootstrap ? "bootstrap"
		: result.comparisons.some((d) => d.kind !== "sinceRelease" && d.ahead) || (npm && release.version !== baseline)
			? "changed" : "unchanged";
	return result;
}

/** @param {{root?: string, online?: boolean, source?: string[], fetchImpl?: typeof fetch}} options */
export async function watchUpstream({ root = ROOT, online = false, source = [], fetchImpl = fetch } = {}) {
	const { sources, errors } = checkUpstreamSources(root);
	for (const id of source) if (!sources.some((s) => s.id === id)) errors.push(`unknown source: ${id}`);
	const selected = sources.filter(item => !source.length || source.includes(item.id));
	const rows = new Array(selected.length);
	const get = reader(fetchImpl);
	let next = 0;
	async function worker() {
		while (next < selected.length) {
			const i = next++;
			const item = selected[i];
			rows[i] = online && !errors.length ? await inspect(item, get) : { ...item, status: "offline" };
		}
	}
	await Promise.all(Array.from({ length: 3 }, worker));
	return { online, errors, sources: rows, exitCode: errors.length ? 1 : rows.some((r) => r.issues?.length) ? 2 : 0 };
}

function print(report) {
	for (const error of report.errors) console.error(error);
	for (const row of report.sources) {
		console.log(`${row.id} ${row.status} ${row.bootstrap ? "bootstrap " : ""}${row.baseline} → ${row.local} ${row.focus ?? ""}`);
		if (row.reviewed) console.log(`  custom=${row.customVersion} upstream=${row.version} reviewed=${row.reviewed.version}@${row.reviewed.commit}`);
		if ("installed" in row) console.log(`  ${row.repo} installed=${row.installed ?? "not checked"} latest=${row.release?.version ?? "?"}`);
		else if (row.issues) console.log(`  head=${row.head ?? "?"} release=${row.release === null ? "no GitHub release" : row.release?.tag ?? "?"}`);
		for (const diff of row.comparisons ?? []) {
			console.log(`  ${diff.kind} +${diff.ahead ?? "?"} ${diff.url}`);
			if (diff.licenseFiles) console.log(`    ! manual license review: ${JSON.stringify(diff.licenseFiles)}`);
			for (const example of diff.examples ?? []) console.log(`    [${example.impact}] ${example.title} ${example.url}`);
		}
		for (const issue of row.issues ?? []) console.log(`  ! ${issue}`);
	}
}

// Upstream commit titles are untrusted. Keep them out of workflow commands
// and unescaped Markdown; only link to constructed GitHub URLs.
export function digest(report) {
	const escape = text => String(text).replace(/[^\p{L}\p{N} .,:/-]/gu, c => `&#${c.codePointAt(0)};`);
	const lines = ["## pi-preset · 上游巡检", "", "提交标题和分类仅为线索，不代表已评审或已发布。", ""];
	for (const error of report.errors) lines.push(`- 配置错误：${escape(error)}`);
	for (const item of report.sources) {
		lines.push(`### ${escape(item.id)} · ${item.status}`, `${escape(item.focus ?? item.kind)} → ${escape(item.local)}`, "");
		if ("installed" in item) lines.push(`- ${escape(item.repo)} · 固定 ${item.baseline} · 安装 ${item.installed ?? "未检查"}`);
		if (item.reviewed) lines.push(`- 定制 ${item.customVersion} · 合入 ${item.version} @ ${item.baseline} · 已审阅至 ${item.reviewed.version} @ ${item.reviewed.commit}`);
		if (item.release) lines.push(`- 最新发布：${escape(item.release.tag ?? item.release.version)}${item.releaseChanged ? (item.reviewed ? "（与审阅游标不同）" : "（与固定版本不同）") : ""}`);
		if (item.bootstrap) lines.push("- 首次基线未评审，不可据此判定无影响。");
		const seen = new Set();
		for (const diff of item.comparisons ?? []) {
			lines.push(`- [${diff.kind}: +${diff.ahead ?? "?"}](${diff.url})`);
			if (diff.licenseFiles) lines.push(`  - **禁止直接合并，先核对许可**：${escape(diff.licenseFiles.join(", "))}`);
			for (const example of diff.examples ?? []) {
				if (seen.has(example.url)) continue;
				seen.add(example.url);
				lines.push(`  - [${example.impact}](${example.url}) ${escape(example.title)}`);
			}
		}
		for (const issue of item.issues ?? []) lines.push(`- 不完整：${escape(issue)}`);
		lines.push("");
	}
	return lines.join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		const { values } = parseArgs({ options: {
			online: { type: "boolean" }, json: { type: "boolean" }, markdown: { type: "boolean" }, source: { type: "string", multiple: true },
		} });
		const report = await watchUpstream(values);
		if (values.json) console.log(JSON.stringify(report, null, 2));
		else if (values.markdown) console.log(digest(report));
		else print(report);
		process.exitCode = report.exitCode;
	} catch (error) {
		if (process.argv.includes("--json")) console.log(JSON.stringify({ errors: [error.message], sources: [], exitCode: 1 }));
		else console.error(error.message);
		process.exitCode = 1;
	}
}
