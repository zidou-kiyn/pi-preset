import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { StoreSkill } from "./catalog.ts";

// Only preload interview references. Other calls (e.g. review after implementation)
// must wait for the corresponding step in the parent skill.
const interviewSkills = new Set(["grill-me", "grill-with-docs", "wayfinder", "triage", "improve-codebase-architecture"]);

export function mattContext(prompt: string, skills: readonly StoreSkill[]): string | undefined {
	const command = skills.find(s => s.origin === "bundled" && s.group === "mattpocock" &&
		prompt.startsWith(`<skill name="${s.name}" location="${s.filePath}">\n`));
	if (!command || !interviewSkills.has(command.name)) return;
	const names = command.name === "grill-me" ? ["grilling"] : ["grilling", "domain-modeling"];
	const parts = ["Pi has loaded these Skill references. Follow them only when the parent skill calls for them."];
	for (const name of names) {
		const path = join(command.dir, "..", name, "SKILL.md");
		try {
			parts.push(`${path}:\n${readFileSync(path, "utf8").trim()}`);
		} catch {
			parts.push(`Missing Skill reference: ${path}. Tell the user if required.`);
		}
	}
	return parts.join("\n\n");
}

/** Tool activation cannot reload the current runtime. */
export function skillForModel(skill: StoreSkill): string {
	const content = readFileSync(skill.filePath, "utf8").trim();
	return `Skill "${skill.name}" (files in ${skill.dir}; resolve relative paths against that directory):\n\n${content}`;
}
