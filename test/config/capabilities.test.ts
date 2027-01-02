import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { runCapabilities } from "../../src/capabilities.ts";

const model = (id = "gpt-6-luna", provider = "relay") => ({
	id, provider, api: "openai-responses", baseUrl: "https://relay.acme.com/v1",
	input: ["text"], contextWindow: 100000, maxTokens: 8000, reasoning: true,
});
function fixture(t: TestContext, models = [model()]) {
	const previous = process.env.PI_CODING_AGENT_DIR;
	const home = mkdtempSync(join(tmpdir(), "capabilities-"));
	process.env.PI_CODING_AGENT_DIR = home;
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		rmSync(home, { recursive: true, force: true });
	});
	const search = join(home, "web-search.json");
	const memory = join(home, "pi-blackhole", "pi-blackhole-config.json");
	const logs: string[] = [];
	const picks: number[] = [];
	const ctx = {
		hasUI: true, model: model(),
		modelRegistry: { getAvailable: () => models, getAll: () => models },
		ui: {
			notify: (s: string) => logs.push(s),
			select: async (title: string, options: string[]) => {
				logs.push(title, ...options);
				return options[picks.shift() ?? (title.startsWith("Web search") ? 1 : 0)];
			},
			confirm: async (_: string, details: string) => { logs.push(details); return true; },
		},
	} as unknown as ExtensionCommandContext;
	return { ctx, memory, search, logs, picks };
}
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

for (const [ids, expected] of [
	[["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"], "gpt-6.2-sol"],
	[["gpt-6-luna", "gpt-6.1-terra"], "gpt-6.1-terra"],
	[["gpt-6-luna"], "gpt-6-luna"], [["gpt-6.2-sol"], "gpt-6.2-sol"],
	[["claude-haiku-5-5", "claude-sonnet-5-6"], "claude-sonnet-5-6"],
] as const) {
	test(`memory: ${ids.join(", ")} stays on current provider`, async t => {
		const { ctx, memory } = fixture(t, [model("gpt-6.2-sol", "other"), ...ids.map(id => model(id))]);
		await runCapabilities(ctx, false, "memory");
		const data = read(memory);
		assert.deepEqual(data.reflectorModel, { provider: "relay", id: expected, thinking: "medium" });
		assert.equal(data.observerModel.id, ids[0]);
		assert.equal(data.dropperModel.thinking, "low");
	});
}

test("manual roles show provider mix and preserve non-reasoning models", async t => {
	const { ctx, memory, picks, logs } = fixture(t, [{ ...model("small"), reasoning: false }, model("big", "other")]);
	picks.push(0, 0, 1, 0);
	await runCapabilities(ctx, false, "memory");
	assert.deepEqual(read(memory).observerModel, { provider: "relay", id: "small" });
	assert.equal(read(memory).reflectorModel.provider, "other");
	assert.match(logs.join(" "), /All projects.*charges/);
});

test("a configured loopback relay is eligible; direct preview never performs a test query", async t => {
	const { ctx, memory, search, picks, logs } = fixture(t, [
		{ ...model("gpt-6-luna", "my-local"), baseUrl: "http://127.0.0.1:8181/v1" },
	]);
	picks.push(0, 1, 1);
	await runCapabilities(ctx, false, "all", async () => assert.fail("unexpected probe"));
	assert.equal(read(memory).observerModel.provider, "my-local");
	assert.deepEqual(read(search).openaiSearchProviders, ["my-local"]);
	assert.match(logs.join(" "), /Service support not verified/);
});

test("no UI or unsafe candidates never probe or write", async t => {
	const { ctx, memory, search, logs } = fixture(t, [
		...["https://relay.example.invalid", "http://relay.acme.com", "https://127.1", "https://secret@relay.acme.com"]
			.map(baseUrl => ({ ...model(), baseUrl })),
		{ ...model(), maxTokens: 0 }, model("secret\n"),
	]);
	let probes = 0;
	const probe = async () => { probes++; return true; };
	await runCapabilities(ctx, false, "all", probe);
	await runCapabilities({ ...ctx, hasUI: false }, true, "all", probe);
	assert.equal(probes, 0);
	assert.equal(existsSync(memory) || existsSync(search), false);
	assert.match(logs.join(" "), /refresh/);
	assert.doesNotMatch(logs.join(" "), /secret/);
});

test("search requires separate test and write consent; failed probes cannot write", async t => {
	const { ctx, search } = fixture(t);
	let probes = 0;
	let success = false;
	const probe = async () => { probes++; return success; };
	ctx.ui.confirm = async () => false;
	await runCapabilities(ctx, false, "search", probe);
	assert.equal(probes, 0);
	ctx.ui.confirm = async () => true;
	await runCapabilities(ctx, false, "search", probe);
	assert.equal(probes, 1);
	assert.equal(existsSync(search), false);
	success = true;
	ctx.ui.confirm = async title => title !== "web-search.json";
	await runCapabilities(ctx, false, "search", probe);
	assert.equal(existsSync(search), false);
	ctx.ui.confirm = async () => true;
	await runCapabilities(ctx, false, "search", probe);
	assert.deepEqual(read(search), { provider: "openai", openaiSearchProviders: ["relay"],
		openaiUseProviderBaseUrl: true, openaiSearchModel: "gpt-6-luna" });
});

test("search refuses mismatched credential route, concurrent changes and custom endpoints", async t => {
	const { ctx, search, logs } = fixture(t, [model("gpt-6.2-sol")]);
	const registry = ctx.modelRegistry;
	const original = registry.getAll;
	registry.getAll = () => [...original(), { ...original()[0], id: "gpt-6-luna", baseUrl: "https://other.acme.com" }];
	let calls = 0;
	const probe = async () => {
		calls++;
		writeFileSync(search, '{"openaiResponsesUrl":"secret"}');
		return true;
	};
	await runCapabilities(ctx, false, "search", probe);
	assert.equal(calls, 0);
	registry.getAll = original;
	await runCapabilities(ctx, false, "search", probe);
	await runCapabilities(ctx, false, "search", probe);
	assert.equal(calls, 1);
	assert.deepEqual(read(search), { openaiResponsesUrl: "secret" });
	assert.doesNotMatch(logs.join(" "), /secret/);
});
