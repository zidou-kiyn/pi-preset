import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { mattFiles, mattReferences } from "../../src/matt-skills.ts";

const files = mattFiles();
const invoke = (name: string, body: string) =>
	mattReferences(`<skill name="${name}" location="${files.get(name)}">\n${body}\n</skill>`, files);

test("Matt commands have sources, including core references but not the old Git policy", () => {
	for (const name of ["codebase-design", "grill-me", "grilling", "domain-modeling", "tdd"]) assert.ok(files.has(name), name);
	assert.ok(!files.has("git-conventions"));
	for (const path of files.values()) assert.ok(existsSync(path));
});

test("only interview commands attach references; later Skill tool calls stay lazy", () => {
	for (const name of ["grill-me", "grill-with-docs", "triage", "wayfinder", "improve-codebase-architecture"]) {
		const text = invoke(name, "Call the Skill tool")!.replaceAll("\\", "/");
		assert.match(text, /grilling\/SKILL\.md/);
		assert.equal(text.includes("domain-modeling/SKILL.md"), name !== "grill-me");
	}
	assert.match(invoke("implement", "Call the Skill tool")!, /\.\.\/<name>\/SKILL\.md/);
	assert.equal(invoke("pr", "Write a PR"), undefined);
	assert.equal(mattReferences('<skill name="grill-me" location="/other/SKILL.md">\n', files), undefined);
});
