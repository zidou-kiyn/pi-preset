import assert from "node:assert/strict";
import { test } from "node:test";
import idleKeepwarm from "../../extensions/idle-keepwarm.ts";
import {
	detectRetention,
	formatClock,
	formatRemaining,
	isCacheMiss,
	isWarmReplay,
	parseDuration,
	parseMaxWarms,
	publishSnapshot,
	readConfig,
	readSnapshot,
	refreshDelayMs,
	ttlMsFor,
	warmPayload,
} from "../../src/idle-keepwarm.ts";

// UI text is asserted in English whatever the system locale.
process.env.PI_PRESET_LANG = "en";

test("config: on by default, no idle limit, 3 refreshes; off and limits come from env", () => {
	assert.deepEqual(readConfig({}), { enabled: true, maxIdleMs: Number.POSITIVE_INFINITY, maxWarms: 3 });
	assert.equal(readConfig({ PI_PRESET_KEEPWARM_MAX_WARMS: "5" }).maxWarms, 5);
	assert.equal(readConfig({ PI_PRESET_KEEPWARM: "off" }).enabled, false);
	assert.equal(readConfig({ PI_PRESET_KEEPWARM_MAX_IDLE: "3h" }).maxIdleMs, 3 * 60 * 60_000);
	assert.equal(readConfig({ PI_PRESET_KEEPWARM_EVERY_SEC: "20" }).everyMs, 20_000);
});

test("durations parse minutes and hours; off/invalid means no limit", () => {
	assert.equal(parseDuration("90m"), 90 * 60_000);
	assert.equal(parseDuration("45"), 45 * 60_000);
	assert.equal(parseDuration("1.5h"), 90 * 60_000);
	assert.equal(parseDuration("off"), undefined);
	assert.equal(parseDuration("forever"), undefined);
	assert.equal(parseDuration(undefined), undefined);
});

test("refresh limit: a positive integer, off/0 means none, invalid keeps the default", () => {
	assert.equal(parseMaxWarms("8"), 8);
	assert.equal(parseMaxWarms("off"), Number.POSITIVE_INFINITY);
	assert.equal(parseMaxWarms("0"), Number.POSITIVE_INFINITY);
	assert.equal(parseMaxWarms("1.5"), 3);
	assert.equal(parseMaxWarms("-2"), 3);
	assert.equal(parseMaxWarms(""), 3);
	assert.equal(parseMaxWarms(undefined), 3);
});

test("1-token caps are warm replays, real requests are not", () => {
	assert.equal(isWarmReplay({ max_tokens: 1 }), true);
	assert.equal(isWarmReplay({ max_tokens: 128_000 }), false);
	assert.equal(isWarmReplay({}), false);
});

test("retention comes from the cache_control TTL anywhere in the prefix", () => {
	assert.equal(detectRetention({ messages: [{ role: "user", content: "hi" }] }), undefined);
	assert.equal(
		detectRetention({ system: [{ type: "text", text: "s", cache_control: { type: "ephemeral" } }] }),
		"short",
	);
	assert.equal(
		detectRetention({
			system: [{ type: "text", text: "s", cache_control: { type: "ephemeral" } }],
			messages: [{ role: "user", content: [{ type: "text", text: "x", cache_control: { type: "ephemeral", ttl: "1h" } }] }],
		}),
		"long",
	);
});

test("TTL prefers the model's promptCache and refreshes at 90%", () => {
	assert.equal(ttlMsFor({ short: 300, long: 3600 }, "long"), 3_600_000);
	assert.equal(ttlMsFor(undefined, "short"), 300_000);
	assert.equal(refreshDelayMs(3_600_000), 3_240_000);
	assert.equal(refreshDelayMs(300_000), 270_000);
	assert.equal(refreshDelayMs(3_600_000, 20_000), 20_000);
});

test("the warm payload only caps output", () => {
	const payload = { model: "m", max_tokens: 128_000, messages: [{ role: "user", content: "x" }], betas: ["b"] };
	assert.deepEqual(warmPayload(payload), { ...payload, max_tokens: 1, stream: true });
	assert.equal(payload.max_tokens, 128_000);
});

test("a refresh that reads less than half its prompt from cache is a miss", () => {
	assert.equal(isCacheMiss({ input: 3, cacheRead: 150_000, cacheWrite: 0 }), false);
	assert.equal(isCacheMiss({ input: 3, cacheRead: 0, cacheWrite: 150_000 }), true);
	assert.equal(isCacheMiss({ input: 3, cacheRead: 10_000, cacheWrite: 140_000 }), true);
	assert.equal(isCacheMiss(undefined), false);
});

test("countdown is whole minutes, hours past 60m", () => {
	assert.equal(formatRemaining(30_000), "<1m");
	assert.equal(formatRemaining(47 * 60_000 + 59_000), "47m");
	assert.equal(formatRemaining(60 * 60_000), "1h");
	assert.equal(formatRemaining(65 * 60_000), "1h05m");
	assert.equal(formatClock(new Date(2026, 0, 1, 9, 5).getTime()), "09:05");
});

test("the snapshot is shared through a global registry symbol", () => {
	publishSnapshot({ expiresAt: 1, warms: 2 });
	assert.deepEqual(readSnapshot(), { expiresAt: 1, warms: 2 });
	publishSnapshot(undefined);
	assert.equal(readSnapshot(), undefined);
});

test("a disposed SDK session cannot refresh or keep publishing a countdown", async (t) => {
	t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: 1000 });
	const previous = process.env.PI_PRESET_KEEPWARM;
	process.env.PI_PRESET_KEEPWARM = "on";
	t.after(() => {
		if (previous === undefined) delete process.env.PI_PRESET_KEEPWARM;
		else process.env.PI_PRESET_KEEPWARM = previous;
	});
	const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	idleKeepwarm({
		on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) => handlers.set(name, handler),
		registerCommand: () => {},
	} as unknown as Parameters<typeof idleKeepwarm>[0]);
	let disposed = false;
	let attempts = 0;
	const ctx = {
		hasUI: true,
		model: { api: "anthropic-messages", id: "claude" },
		ui: { setStatus() {} },
		get sessionManager() {
			if (disposed) throw new Error("stale");
			return {};
		},
		isIdle: () => { attempts++; return true; },
	};
	await handlers.get("session_start")!({}, ctx);
	const payload = { model: "claude", system: [{ cache_control: { type: "ephemeral", ttl: "1h" } }] };
	await handlers.get("before_provider_request")!({ payload }, ctx);
	assert.ok(readSnapshot()?.nextWarmAt);
	disposed = true;
	t.mock.timers.tick(3_600_000);
	assert.equal(readSnapshot(), undefined);
	assert.equal(attempts, 0);
});

test("tree navigation pauses Claude until the next cacheable request and stays invisible on GPT", async (t) => {
	const previous = process.env.PI_PRESET_KEEPWARM;
	process.env.PI_PRESET_KEEPWARM = "on";
	t.after(() => {
		if (previous === undefined) delete process.env.PI_PRESET_KEEPWARM;
		else process.env.PI_PRESET_KEEPWARM = previous;
	});
	type Handler = (event: unknown, ctx: unknown) => unknown;
	const handlers = new Map<string, Handler>();
	idleKeepwarm({
		on: (name: string, handler: Handler) => handlers.set(name, handler),
		registerCommand: () => {},
	} as unknown as Parameters<typeof idleKeepwarm>[0]);
	let status: string | undefined;
	const ui = { setStatus: (_key: string, text?: string) => { status = text; } };
	const claude = { hasUI: true, ui, model: { api: "anthropic-messages", id: "claude" } };
	const gpt = { hasUI: true, ui, model: { api: "openai-responses", id: "gpt" } };
	const send = (name: string, ctx = claude, payload?: unknown) => handlers.get(name)!({ payload }, ctx);
	t.after(async () => { await send("session_shutdown"); });
	const cached = { model: "claude", system: [{ cache_control: { type: "ephemeral", ttl: "1h" } }] };
	await send("session_start");
	await send("before_provider_request", claude, cached);
	assert.ok(readSnapshot()?.nextWarmAt);
	await send("session_tree");
	assert.ok(readSnapshot()?.note);
	assert.equal(readSnapshot()?.nextWarmAt, undefined);
	await send("agent_start");
	await send("before_provider_request", claude, cached);
	assert.equal(readSnapshot()?.note, undefined);
	await send("agent_settled");
	assert.ok(readSnapshot()?.nextWarmAt);

	await send("session_tree");
	await send("before_provider_request", claude, { model: "claude" });
	assert.equal(readSnapshot(), undefined);
	assert.equal(status, undefined);
	await send("before_provider_request", claude, cached);
	for (const event of ["model_select", "session_tree", "session_compact", "agent_start", "before_provider_request", "agent_settled"]) {
		await send(event, gpt, { model: "gpt" });
		assert.equal(readSnapshot(), undefined, event);
		assert.equal(status, undefined, event);
	}
});
