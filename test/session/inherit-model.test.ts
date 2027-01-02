import assert from "node:assert/strict";
import test from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import inheritModel from "../../extensions/inherit-model.ts";

function instance(file: string | undefined, id: string, thinking = "medium", authorized = true) {
	const calls: string[] = [];
	const handlers: Record<string, Function> = {};
	const ctx = {
		model: { provider: "fixture", id },
		sessionManager: { getSessionFile: () => file },
		modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) },
	};
	inheritModel({
		on: (name: string, handler: Function) => { handlers[name] = handler; },
		getThinkingLevel: () => thinking,
		setModel: async (model: typeof ctx.model) => { calls.push(model.id); return authorized; },
		setThinkingLevel: (level: string) => calls.push(level),
	} as unknown as ExtensionAPI);
	return {
		calls,
		leave: (targetSessionFile?: string) => handlers.session_shutdown({ reason: "new", targetSessionFile }, ctx),
		start: (reason = "new") => handlers.session_start({ reason }, ctx),
	};
}

test("interleaved /new operations inherit once, keyed by destination even from the same source", async () => {
	await instance("same", "a", "high").leave("first");
	await instance("same", "b").leave("second");
	const first = instance("first", "default");
	const second = instance("second", "default");
	await first.start();
	await second.start();
	await first.start();
	assert.deepEqual(first.calls, ["a", "high"]);
	assert.deepEqual(second.calls, ["b", "medium"]);
});

test("no inheritance on resume/fork, and failed auth never restores thinking", async () => {
	await instance("source", "a").leave("destination");
	const next = instance("destination", "b", "low", false);
	await next.start("resume");
	await next.start("fork");
	assert.deepEqual(next.calls, []);
	await next.start();
	assert.deepEqual(next.calls, ["a"]);
});

test("an in-memory /new retains thinking when the same model is already active", async () => {
	await instance(undefined, "a", "high").leave();
	const next = instance(undefined, "a");
	await next.start();
	assert.deepEqual(next.calls, ["high"]);
});

test("three overlapping in-memory replacements cannot steal another model", async () => {
	for (const id of ["a", "b", "c"]) await instance(undefined, id).leave();
	const target = instance(undefined, "default");
	for (let i = 0; i < 3; i++) await target.start();
	assert.deepEqual(target.calls, []);
	await instance(undefined, "a").leave();
	await target.start();
	assert.deepEqual(target.calls, ["a", "medium"]);
});
