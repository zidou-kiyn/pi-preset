import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const mattDir = join(import.meta.dirname, "../skills-store/mattpocock");

export function mattFiles(): Map<string, string> {
	return new Map(readdirSync(mattDir, { withFileTypes: true })
		.filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
		.map(({ name }) => [name, join(mattDir, name, "SKILL.md")]));
}

const interviews = new Set(["grill-me", "grill-with-docs", "wayfinder", "triage", "improve-codebase-architecture"]);

/** Only expand references from a known, explicitly invoked command. */
export function mattReferences(prompt: string, files: Map<string, string>): string | undefined {
	const match = /^<skill name="([^"]+)" location="([^"]+)">\n/.exec(prompt);
	if (!match || files.get(match[1]!) !== match[2]) return;
	const name = match[1]!;
	const parts: string[] = [];
	if (interviews.has(name)) {
		parts.push("Pi has loaded these Skill references. Follow them only when the parent skill calls for them.");
		for (const ref of name === "grill-me" ? ["grilling"] : ["grilling", "domain-modeling"]) {
			const path = files.get(ref);
			if (!path) throw new Error(`Missing Matt skill: ${ref}`);
			parts.push(`${path}:\n${readFileSync(path, "utf8").trim()}`);
		}
	}
	// Pi has no Skill tool. Resolve later steps lazily, not on every turn.
	if (!["grill-me", "grill-with-docs"].includes(name) && /Skill tool/i.test(prompt.split("\n</skill>")[0]!)) {
		parts.push("For each Skill tool call, read ../<name>/SKILL.md relative to this skill when needed, unless already supplied.");
	}
	return parts.join("\n\n") || undefined;
}
