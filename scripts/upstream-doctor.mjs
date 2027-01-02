// Offline integrity of the actual local copies (including deliberate patches).
// A receipt is not evidence of provenance. Only update after reviewing a diff.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkUpstreamSources, pluginRepos } from "./upstream-watch.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = value => createHash("sha256").update(value).digest("hex");
const load = path => JSON.parse(readFileSync(join(root, path), "utf8"));

export function inventory(cwd, sources) {
	const copies = sources.filter(s => s.kind === "vendor" || s.kind === "skills");
	const paths = execFileSync("git", ["-c", "core.fsmonitor=false", "ls-files", "-z", "--cached", "--others",
		"--exclude-standard", "--", ...copies.map(s => s.local)], { cwd, encoding: "utf8" }).split("\0").filter(Boolean);
	const result = {};
	const base = realpathSync(cwd);
	for (const item of copies) {
		const nested = copies.filter(s => s.local.startsWith(`${item.local}/`));
		const files = paths.filter(name => name.startsWith(`${item.local}/`) && !nested.some(s => name.startsWith(`${s.local}/`))).sort();
		if (!files.length) throw new Error(`empty snapshot: ${item.id}`);
		const rows = files.map(name => {
			const file = join(base, name);
			if (!lstatSync(file).isFile() || realpathSync(file) !== file) throw new Error(`unsafe path: ${name}`);
			const data = readFileSync(file);
			// Use a canonical text representation on autocrlf checkouts.
			const text = data.toString("utf8");
			const normalized = !data.includes(0) && Buffer.from(text).equals(data) ? text.replaceAll("\r\n", "\n") : data;
			if (/^(?:<{7}|>{7}) /m.test(text)) throw new Error(`merge marker: ${name}`);
			return [name, digest(normalized)];
		});
		result[item.id] = { commit: item.baseline, files: files.length, sha256: digest(JSON.stringify(rows)) };
	}
	return result;
}

export function drift(actual, expected) {
	return [...new Set([...Object.keys(actual), ...Object.keys(expected)])].filter(k =>
		!actual[k] || !expected[k] || ["commit", "files", "sha256"].some(key => actual[k][key] !== expected[k][key]));
}

export function checkEntries(cwd, entries) {
	const errors = [];
	for (const file of entries) {
		const entry = file.replace(/^\.\//, "");
		if (entry.startsWith("node_modules/")) {
			const known = Object.keys(pluginRepos).some(name =>
				entry === `node_modules/${name}` || entry.startsWith(`node_modules/${name}/`));
			if (!known || entry.includes("\\") || entry.split("/").includes("..")) {
				errors.push(`invalid package entry: ${file}`);
				continue;
			}
			if (!existsSync(join(cwd, "node_modules"))) continue;
		}
		const stat = lstatSync(resolve(cwd, file), { throwIfNoEntry: false });
		if (!stat?.isFile() && !stat?.isDirectory()) errors.push(`invalid package entry: ${file}`);
	}
	return errors;
}

function doctor(candidate) {
	const { sources, errors } = checkUpstreamSources();
	const pkg = load("package.json");
	const deps = load("package-lock.json").packages;
	for (const name of ["chrome-devtools-mcp", ...Object.keys(pkg.devDependencies)]) {
		const pin = pkg.dependencies[name] ?? pkg.devDependencies[name];
		if (!pin || (deps[""].dependencies[name] ?? deps[""].devDependencies[name]) !== pin ||
			deps[`node_modules/${name}`]?.version !== pin) errors.push(`lockfile pin mismatch: ${name}`);
	}
	const guide = readFileSync(join(root, "docs/extensions.md"), "utf8");
	const records = load("vendor/UPSTREAM.json").packages;
	for (const [name, entry] of Object.entries(records)) {
		if (!Array.isArray(entry.localChanges) || !entry.localChanges.every(s => typeof s === "string" && s.trim())) {
			errors.push(`invalid localChanges: ${name}`);
		}
		const displayed = entry.customVersion ?? entry.version;
		if (displayed && !guide.split("\n").some(line => {
			const [, names, versions] = line.split("|");
			if (!names || !versions) return false;
			const index = names.trim().split(" · ").indexOf(name);
			const values = versions.trim().split(" · ");
			return index >= 0 && values[values.length === 1 ? 0 : index] === displayed;
		})) {
			errors.push(`docs/extensions.md does not list ${name} ${displayed}`);
		}
	}
	const skills = sources.find(s => s.kind === "skills");
	if (skills && !readFileSync(join(root, ".pi/skills/preset-upstream/references/skills.md"), "utf8").includes(skills.baseline)) {
		errors.push("Matt skills baseline differs between the guide and the maintenance skill");
	}
	if (!pkg.scripts.test.includes("test/**/*.test.ts")) errors.push("npm test must discover nested test files");
	errors.push(...checkEntries(root, [...pkg.pi.extensions, ...pkg.pi.skills ?? [], ...pkg.pi.prompts ?? []]));
	for (const file of ["scripts/scan-secrets.mjs", "scripts/scan-secrets.sh"]) {
		if (!readFileSync(join(root, file), "utf8").includes('"test/security/secret-redact.test.ts"')) errors.push(`stale fixture path: ${file}`);
	}
	if (errors.length) throw new Error(errors.join("\n"));
	if (!existsSync(join(root, "node_modules"))) console.warn("No node_modules: checked plugin pins only, not installed metadata or entry files");
	const actual = inventory(root, sources);
	if (candidate) return console.log(JSON.stringify(actual, null, "\t"));
	const changed = drift(actual, load("scripts/upstream-lock.json"));
	if (changed.length) throw new Error(`review local copy drift: ${changed.join(", ")}; compare npm run upstream -- check and upstream:doctor -- --candidate`);
	console.log(`OK: ${sources.length} tracked sources, ${Object.keys(actual).length} copies, pins, fixture paths, extension versions and local digests`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	try {
		if (process.argv.slice(2).some(v => v !== "--candidate")) throw new Error("usage: upstream-doctor.mjs [--candidate]");
		doctor(process.argv.includes("--candidate"));
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
