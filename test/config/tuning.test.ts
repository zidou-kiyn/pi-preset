import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { tune } from "../../src/tuning.ts";

test("tuning requires confirmation, separates settings and protects custom configuration", async t => {
	const home = mkdtempSync(join(tmpdir(), "pi-preferences-"));
	const previous = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = home;
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		rmSync(home, { recursive: true, force: true });
	});
	const settings = join(home, "settings.json");
	const blackhole = join(home, "pi-blackhole", "pi-blackhole-config.json");
	const search = join(home, "web-search.json");
	const old = { compaction: { enabled: false, modelOverrides: {
		"openai-proxy/gpt-6-luna": { reserveTokens: 232000 }, "other/model": { reserveTokens: 232000 },
	} } };
	const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
	writeFileSync(settings, JSON.stringify(old));
	mkdirSync(join(home, "pi-blackhole"));
	writeFileSync(blackhole, '{"memory":false,"compactAfterRatio":1}');
	let allow = false;
	const notes: string[] = [];
	const models = ["gpt-6-luna", "gpt-6.2-sol"].map(id => ({ id, provider: "openai-proxy",
		api: "openai-responses", baseUrl: "https://relay.acme.com/v1", reasoning: true,
		contextWindow: 100000, maxTokens: 8000, input: ["text"] }));
	const ctx = { hasUI: true, modelRegistry: { getAvailable: () => models, getAll: () => models }, ui: {
		select: async (_: string, options: string[]) => options[0],
		confirm: async (_: string, details: string) => { notes.push(details); return allow; },
		notify: (text: string) => notes.push(text),
	} } as never;
	await tune("context", ctx, true);
	assert.deepEqual(read(settings), old);
	assert.deepEqual(read(blackhole), { memory: false, compactAfterRatio: 1 });
	allow = true;
	await tune("context", ctx, true);
	assert.deepEqual(read(settings + ".preset-bak"), old);
	assert.deepEqual(read(settings), { compaction: { enabled: false, modelOverrides: { "other/model": { reserveTokens: 232000 } } } });
	assert.deepEqual(read(blackhole), { memory: false });
	await tune("memory", ctx, true);
	assert.equal(read(blackhole).observerModel.id, "gpt-6-luna");
	assert.equal(read(blackhole).observerModel.thinking, "medium");
	assert.deepEqual(read(blackhole).reflectorModel, { provider: "openai-proxy", id: "gpt-6.2-sol", thinking: "medium" });
	assert.equal(read(blackhole).dropperModel.thinking, "low");
	assert.equal(read(blackhole).sessionFallback, false);
	assert.equal(read(blackhole).compactAfterRatio, undefined);
	const updated = read(blackhole);
	const legacy = { ...updated, compactAfterRatio: 1 };
	for (const key of ["observerModel", "reflectorModel", "dropperModel"]) {
		legacy[key] = { provider: "openai-proxy", id: key === "reflectorModel" ? "gpt-6.1-terra" : "gpt-6-luna" };
	}
	writeFileSync(blackhole, JSON.stringify(legacy));
	await tune("context", ctx, true);
	assert.equal(read(blackhole).reflectorModel.id, "gpt-6.1-terra");
	assert.equal(read(blackhole).compactAfterRatio, undefined);
	await tune("memory", ctx, true);
	assert.deepEqual(read(blackhole), updated);
	const custom = { ...legacy, compactAfterTokens: 100000 };
	writeFileSync(blackhole, JSON.stringify(custom));
	await tune("context", ctx, true);
	await tune("memory", ctx, true);
	assert.deepEqual(read(blackhole), custom);
	await tune("search", ctx, true);
	assert.equal(existsSync(search), false);
	writeFileSync(search, '{"openaiResponsesUrl":"private-endpoint"}');
	await tune("search", ctx, false);
	assert.deepEqual(read(search), { openaiResponsesUrl: "private-endpoint" });
	assert.doesNotMatch(notes.join(" "), /private-endpoint/);
});
