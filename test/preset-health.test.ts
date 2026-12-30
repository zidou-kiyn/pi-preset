import assert from "node:assert/strict";
import { test } from "node:test";
import { checkHealth } from "../src/preset-health.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

test("/pi-preset health reports directly without opening the sync flow", async () => {
	const { default: register } = await import("../extensions/pi-preset.ts");
	let command: Parameters<ExtensionAPI["registerCommand"]>[1] | undefined;
	register({
		registerCommand: (_name, spec) => { command = spec; },
		getAllTools: () => [],
		getCommands: () => [],
	} as ExtensionAPI);
	assert.ok(command);
	let output = "";
	await command.handler("health", {
		hasUI: true,
		ui: { notify: (message: string) => { output = message; } },
	} as never);
	assert.match(output, /Pi \d+\./);
	assert.match(output, /FFF/);
	assert.match(output, /MCP/);
});

test("health reports local registrations in both languages without exposing errors or unknown tools", () => {
	const pi = {
		getAllTools: () => [{ name: "fffind" }, { name: "private-name" }],
		getCommands() { throw new Error("private-error"); },
	} as never;
	for (const lang of ["en", "zh"] as const) {
		const report = checkHealth(pi, "0.60.0", lang);
		assert.ok(report.warning);
		assert.match(report.text, /! Pi 0.60.0/);
		assert.match(report.text, lang === "en" ? /✓ Tool: fffind/ : /✓ 工具: fffind/);
		assert.match(report.text, /! .*\/skills/);
		assert.match(report.text, /! MCP \/mcp/);
		assert.doesNotMatch(report.text, /private-/);
	}
});
