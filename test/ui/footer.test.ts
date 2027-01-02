import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import footer, { extensionKey, formatCost, historySegment, thinkingSegment } from "../../extensions/vibrant-footer.ts";
import { createBlackhole, parseBlackhole } from "../../src/footer-blackhole.ts";
import { installPerformance } from "../../src/footer-performance.ts";

process.env.PI_PRESET_LANG = "en";

const plain = { fg: (_color: string, text: string) => text, bold: (text: string) => text };

test("thinking: native level uses a theme-aware segment", () => {
	const theme = { ...plain, fg: (color: string, text: string) => `[${color}:${text}]` };
	assert.equal(thinkingSegment(theme, "◆", "medium"), "[thinkingMedium:◆ med]");
});

test("native level stays on the first row without swallowing other extensions' statuses", async t => {
	const handlers: Record<string, Function> = {};
	const statuses = new Map<string, string>();
	const api = {
		on(name: string, handler: Function) { handlers[name] = handler; },
		registerCommand() {},
		getCommands: () => [], getAllTools: () => [], getActiveTools: () => [],
		getThinkingLevel: () => "high",
	} as unknown as ExtensionAPI;
	footer(api);
	let bar!: { render(width: number): string[]; dispose(): void };
	await handlers.session_start({}, {
		mode: "tui", cwd: "/project/工作区", model: { provider: "local", id: "gpt-6.3-astra", reasoning: true },
		sessionManager: { getEntries: () => [], getBranch: () => [], getSessionName: () => undefined },
		getContextUsage: () => undefined,
		ui: { setFooter(factory: Function) {
			bar = factory({requestRender() {}}, plain, {
				onBranchChange: () => () => {}, getGitBranch: () => "main", getExtensionStatuses: () => statuses,
			});
		} },
	});
	t.after(() => bar.dispose());
	statuses.set("custom", "unrelated");
	for (const width of [12, 24, 32, 60, 100, 160]) {
		const lines = bar.render(width);
		assert.ok(visibleWidth(lines[0]) <= width);
		assert.match(lines[0], /high/);
		assert.equal(lines.filter(line => line.includes("high")).length, 1);
		assert.equal(lines.at(-1), "unrelated");
	}
	statuses.set("blackhole", "bh O▕██░░░░░░▏ P▕█░░░░░░░▏ X▕████░░░░▏ ✓ [observer] +2");
	t.mock.method(Date, "now", () => 2000);
	const message = { role: "assistant", timestamp: 1000, usage: { output: 60 } };
	handlers.message_start({message});
	handlers.message_update({assistantMessageEvent: {type:"thinking_delta", delta:"hello"}});
	t.mock.method(Date, "now", () => 3000);
	handlers.message_end({message});
	for (const width of [32, 36, 40, 48, 60, 72, 84, 100, 140, 180]) {
		const lines = bar.render(width);
		assert.ok(lines.length <= 4);
		assert.ok(lines.every(line => visibleWidth(line) <= width));
		assert.match(lines[1], /X.*O.*✓\+2.*P/);
		assert.match(lines.join(" "), /t\/s/);
		assert.doesNotMatch(lines.join(" "), /bh |\[observer\]/);
	}
	statuses.set("blackhole", "future format");
	assert.match(bar.render(100).join(" "), /future format/);
});

test("blackhole: exact empty ledger, no rescans on spinner changes, native fallback on disagreement", () => {
	const read = createBlackhole();
	let scans = 0;
	const ctx = { cwd: process.cwd(), sessionManager: {
		getLeafId: () => "a", getBranch: () => { scans++; return []; },
	} } as never;
	const raw = "\x1b[32mbh\x1b[0m X▕░░░░░░░░▏";
	assert.equal(read(raw, ctx)?.gauges[0].percent, 0);
	assert.equal(read(raw + " ⠋ [compact]", ctx)?.badges.X, "⠋");
	assert.equal(scans, 1);
	assert.deepEqual(read("bh X▕██░░░░░░▏", ctx)?.gauges, [{key:"X",cells:2}]);
	assert.equal(parseBlackhole("bh X▕░░░░░░░░▏ ✓ [compact] manual")?.tail, "manual");
	assert.equal(parseBlackhole("bh future"), undefined);
});

test("performance: first thought, live estimate, final usage and model reset", () => {
	const handlers: Record<string, Function> = {};
	let time = 1000;
	const stats = installPerformance({on(name: string, fn: Function) { handlers[name] = fn; }} as ExtensionAPI,
		() => {}, () => time);
	const message = {role:"assistant",timestamp:500,usage:{output:85}};
	handlers.message_start({message});
	handlers.message_update({assistantMessageEvent:{type:"thinking_delta",delta:"想"}});
	assert.equal(stats().ttft, 0.5);
	time += 500;
	handlers.message_update({assistantMessageEvent:{type:"text_delta",delta:"hello"}});
	assert.equal(stats().estimated, true);
	time += 500;
	handlers.message_end({message});
	assert.equal(stats().speed, 85);
	assert.equal(stats().estimated, false);
	handlers.model_select();
	assert.deepEqual(stats(), {});
});

test("cost: cents from a dollar up, a tenth of a cent below", () => {
	assert.equal(formatCost(18.0333), "$18.03");
	assert.equal(formatCost(0.4104), "$0.410");
});


test("history: nothing while snapshots are healthy, a warning when they fail", () => {
	const icons = { history: "H" } as never;
	assert.equal(historySegment(plain, "\u27f2 history", icons), null);
	assert.equal(historySegment(plain, undefined, icons), null);
	assert.equal(historySegment(plain, "\u27f2 snapshot failed", icons), "H snapshot failed");
});

test("vendored packages count once, other package extensions per file, non-package sources not at all", () => {
	const root = "/home/u/.pi/agent/git/github.com/zidou-kiyn/pi-preset";
	const source = "git:github.com/zidou-kiyn/pi-preset";
	const pkg = (path: string) => ({ origin: "package", source, path });

	assert.equal(extensionKey(pkg(`${root}/vendor/pi-apply-patch/src/index.ts`)), `${root}/vendor/pi-apply-patch`);
	assert.notEqual(
		extensionKey(pkg(`${root}/node_modules/pi-wtf/index.ts`)),
		extensionKey(pkg(`${root}/node_modules/pi-workspace-history/.pi/extensions/workspace-history.ts`)),
		"independent npm extensions have separate entries",
	);
	assert.equal(extensionKey(pkg(`${root}/extensions/compact-tools.ts`)), `${root}/extensions/compact-tools.ts`);
	assert.equal(extensionKey({ origin: "package", source: "npm:pi-statusline" }), "npm:pi-statusline");
	assert.equal(extensionKey({ origin: "builtin", path: "/x/vendor/y/z.ts" }), undefined);
	assert.equal(extensionKey(undefined), undefined);
});
