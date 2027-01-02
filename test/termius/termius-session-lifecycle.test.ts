import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { before, test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import type { TermiusConfig } from "../../src/termius/config.ts";
import type { InstallState } from "../../src/termius/install.ts";

// Use the extension's actual handlers, gate queue and messages. Replace the
// installer, listener, config store and UI with in-memory fixtures before loading.
let extension: typeof import("../../extensions/termius.ts").default;
before(async () => {
	process.env.PI_PRESET_LANG = "en";
	const entry = new URL("../../extensions/termius.ts", import.meta.url).href;
	const login = new URL("../../src/termius/sign-in.ts", import.meta.url).href;
	const mocks = new Set([
		"../src/preset-ui.ts", "../src/termius/activity.ts", "../src/termius/activity-view.ts",
		"../src/termius/config.ts", "../src/termius/host-keys.ts", "../src/termius/hosts-menu.ts", "../src/termius/install.ts",
	]);
	const hooks = registerHooks({
		resolve(specifier, context, next) {
			if (specifier.endsWith("/preset-menu.ts") || (context.parentURL === entry && mocks.has(specifier)) ||
				(context.parentURL === login && ["./install.ts", "../preset-ui.ts"].includes(specifier))) {
				return { url: import.meta.url, shortCircuit: true };
			}
			return next(specifier, context);
		},
	});
	try {
		extension = (await import("../../extensions/termius.ts")).default;
	} finally {
		hooks.deregister();
	}
});

type Select = (title: string, choices: string[], signal: AbortSignal) => Promise<string | undefined>;
type Bridge = { env: { TERMIUS_KEY_PROMPT: string }; close: () => void };
type Menu = { status: string[]; notice?: { text: string } };

function fixture(state: InstallState, tui = true) {
	const events = new Map<string, (event: unknown, ctx: unknown) => Promise<void>>();
	let command: (args: string, ctx: unknown) => Promise<void>;
	const notes: string[] = [];
	const statuses: (string | undefined)[] = [];
	const registrations: string[] = [];
	const selections: string[] = [];
	const answer = Promise.withResolvers<string>();
	const ctx = {
		hasUI: tui, mode: tui ? "tui" : "print",
		ui: {
			notify: (text: string) => notes.push(text),
			input: () => "fixture",
			setStatus: (key: string, value?: string) => { if (key === "termius-update") statuses.push(value); },
			select: (title: string) => {
				selections.push(title);
				return answer.promise;
			},
		},
	};
	const f = {
		state, notes, statuses, registrations, selections, answer,
		config: { mode: "review", proxy: "off" } as TermiusConfig,
		builds: [] as (PromiseWithResolvers<void> & { log: (line: string) => void })[],
		prompts: [] as (PromiseWithResolvers<Bridge> & { ask: Select })[],
		closed: [] as string[],
		changes: 0, accounts: 0, removed: 0, hasUv: true, uvCalls: 0,
		uv: Promise.withResolvers<void>(),
		signIn: Promise.withResolvers<{ ok: boolean }>(),
		signInCalls: 0, accountNotes: 0,
		choice: undefined as string | Promise<string> | undefined,
		menu: undefined as (() => Menu) | undefined,
		start: (reason = "startup") => events.get("session_start")!({ reason }, ctx),
		startPrint: () => events.get("session_start")!({ reason: "reload" }, { ...ctx, mode: "print", hasUI: false }),
		stop: () => events.get("session_shutdown")!({ reason: "quit" }, ctx),
		run: (args: string) => command(args, ctx),
		open(index: number, name: string) {
			this.prompts[index]!.resolve({ env: { TERMIUS_KEY_PROMPT: name }, close: () => this.closed.push(name) });
		},
	};
	current = f;
	extension({
		on: (name: string, handler: (event: unknown, ctx: unknown) => Promise<void>) => events.set(name, handler),
		registerCommand: (_name: string, options: { handler: typeof command }) => { command = options.handler; },
		registerMcpServer: (_name: string, options: { env: Bridge["env"] }) => registrations.push(options.env.TERMIUS_KEY_PROMPT),
		unregisterMcpServer: () => registrations.push("off"),
		sendMessage: () => { f.accountNotes++; },
	} as never);
	return f;
}

let current: ReturnType<typeof fixture>;
export { globalRoute, isEnabled, isRouteMode, markKnown, ROUTE_MODES, updateHost } from "../../src/termius/config.ts";
export const configPath = () => "mock-policy";
export const readConfig = () => current.config;
export const updateConfig = (change: (config: TermiusConfig) => TermiusConfig) => (current.config = change(current.config));
export const installState = () => current.state;
export const serverBinary = () => "mock-server";
export const findPython = () => undefined;
export const findUv = () => current.hasUv ? "mock-uv" : undefined;
export const uvInstallerCommand = () => ({ display: "mock installer" });
export const removeOldEnvironments = () => current.removed++;
export const readActivity = () => [];
const unexpected = () => assert.fail("unexpected action");
export {
	unexpected as runHostsMenu,
	unexpected as activityToday, unexpected as appendActivity, unexpected as clearActivity, unexpected as runActivityView,
};
export const chooseValue = () => "email";
export const promptMaskedWithUi = () => "fixture";
export class Signal {
	emit() { current.changes++; }
	subscribe() { return () => {}; }
}
export async function showMenu(_ctx: unknown, build: () => Menu) {
	current.menu = build;
	return current.choice;
}
export function installUv() {
	current.uvCalls++;
	return current.uv.promise;
}
export function install({ log }: { log: (line: string) => void }) {
	const build = { ...Promise.withResolvers<void>(), log };
	current.builds.push(build);
	return build.promise;
}
export function hostKeyPrompt(_ctx: unknown, ask: Select) {
	const prompt = { ...Promise.withResolvers<Bridge>(), ask };
	current.prompts.push(prompt);
	return prompt.promise;
}
export async function loginJson(request: { action: string }) {
	if (request.action === "storage") return { ok: true };
	if (request.action === "email") {
		current.signInCalls++;
		return current.signIn.promise;
	}
	assert.equal(request.action, "status");
	current.accounts++;
	return { ok: true, logged_in: false };
}

test("a late sign-in result never registers or announces an account to a replacement session", async () => {
	const f = fixture("current");
	const login = f.run("login");
	await settle();
	assert.equal(f.signInCalls, 1);
	await f.stop();
	await f.startPrint();
	const registrations = [...f.registrations];
	f.signIn.resolve({ ok: true });
	await login;
	assert.equal(f.accountNotes, 0);
	assert.deepEqual(f.registrations, registrations);
	assert.equal(f.notes.length, 0);
});

for (const outcome of ["success", "failure"]) {
	test(`automatic update ${outcome} after shutdown cannot register, notify or redraw`, async () => {
		const f = fixture("outdated", false);
		await f.start();
		assert.deepEqual(f.statuses, ["termius: updating…"]);
		await f.stop();
		const changes = f.changes;
		f.builds[0]!.log("late");
		if (outcome === "success") f.builds[0]!.resolve();
		else f.builds[0]!.reject(new Error("obsolete"));
		await settle();
		assert.equal(f.changes, changes);
		assert.deepEqual(f.registrations, [""]);
		assert.deepEqual(f.statuses, ["termius: updating…", undefined]);
		assert.deepEqual(f.notes, []);
		assert.equal(f.prompts.length, 0);
	});
}

test("reload on the same UI isolates progress and finally; current callers share one build", async () => {
	const f = fixture("outdated", false);
	await f.start();
	await f.start("reload");
	const manual = f.run("setup");
	assert.equal(f.builds.length, 1, "do not overlap builds in the same staging directory");
	f.builds[0]!.reject(new Error("previous failure"));
	await settle();
	assert.equal(f.builds.length, 2);
	assert.equal(f.notes.length, 0);
	assert.deepEqual(f.statuses, ["termius: updating…", undefined, "termius: updating…"]);
	assert.deepEqual(f.registrations, [""]);
	f.state = "current";
	f.builds[1]!.resolve();
	await manual;
	await settle();
	assert.equal(f.builds.length, 2);
	assert.deepEqual(f.registrations, ["", ""]);
	assert.equal(f.accounts, 1);
	assert.equal(f.statuses.at(-1), undefined);
	assert.equal(f.notes.length, 2);
	assert.ok(f.notes.some((note) => note.includes("updated")));
	assert.ok(f.notes.some((note) => note.includes("installed")));
});

test("disable and re-enable do not adopt a stale update or hide the new update failure", async () => {
	const f = fixture("outdated", false);
	await f.start();
	await f.run("disable");
	const enabled = f.run("enable");
	f.builds[0]!.resolve();
	await settle();
	assert.deepEqual(f.registrations, ["", "off"]);
	assert.equal(f.notes.length, 1);
	assert.match(f.notes[0]!, /off in every session/);
	f.builds[1]!.reject(new Error("current failure"));
	await enabled;
	assert.match(f.notes[1]!, /Update failed.*current failure/);
});

test("late manual installation cannot adopt a bridge after disable and re-enable", async () => {
	const f = fixture("missing");
	await f.start();
	const setup = f.run("setup");
	f.state = "current";
	f.builds[0]!.resolve();
	await settle();
	await f.run("disable");
	const enabled = f.run("enable");
	f.open(1, "live");
	await enabled;
	f.open(0, "late");
	await setup;
	assert.deepEqual(f.registrations, ["live"]);
	assert.deepEqual(f.closed, ["late"]);
	assert.equal(f.notes.length, 2);
	assert.equal(f.accounts, 0);
	await f.stop();
	await f.stop();
	assert.deepEqual(f.closed, ["late", "live"]);
});

test("overlapping prompt starts coalesce; an older finally cannot release a new pending bridge", async () => {
	const f = fixture("current");
	const first = f.start();
	const second = f.start("reload");
	f.open(0, "obsolete");
	await first;
	const enabled = f.run("enable");
	assert.equal(f.prompts.length, 2);
	assert.deepEqual(f.closed, ["obsolete"]);
	assert.deepEqual(f.registrations, [""]);
	assert.equal(f.removed, 0);
	f.open(1, "active");
	await Promise.all([second, enabled]);
	assert.deepEqual(f.registrations, ["", "active"]);
	const ask = f.prompts[1]!.ask;
	const signal = new AbortController().signal;
	const one = ask("first", [], signal);
	const two = ask("queued", [], signal);
	await settle();
	assert.deepEqual(f.selections, ["first"]);
	await f.run("disable");
	f.answer.resolve("once");
	assert.deepEqual(await Promise.all([one, two]), [undefined, undefined]);
	assert.deepEqual(f.selections, ["first"]);
	assert.deepEqual(f.closed, ["obsolete", "active"]);
	assert.deepEqual(f.registrations, ["", "active", "off"]);
});

test("a stale listener failure is silent; the current failure warns and can retry", async () => {
	const f = fixture("current");
	const first = f.start();
	await f.stop();
	f.prompts[0]!.reject(new Error("late"));
	await first;
	assert.deepEqual(f.notes, []);
	const second = f.start();
	f.prompts[1]!.reject(new Error("unavailable"));
	await second;
	assert.match(f.notes[0]!, /confirmation unavailable/);
	const enabled = f.run("enable");
	f.open(2, "retry");
	await enabled;
	assert.deepEqual(f.registrations, ["", "retry"]);
	await f.stop();
	assert.deepEqual(f.closed, ["retry"]);
});

test("reload into print mode releases the active listener and removes its address", async () => {
	const f = fixture("current");
	const start = f.start();
	f.open(0, "interactive");
	await start;
	const { signal } = new AbortController();
	f.answer.resolve("once");
	assert.equal(await f.prompts[0]!.ask("current", [], signal), "once");
	await f.startPrint();
	await f.startPrint();
	assert.deepEqual(f.closed, ["interactive"]);
	assert.equal(f.prompts.length, 1);
	assert.deepEqual(f.registrations, ["", "interactive", ""]);
});

test("observing an external disable closes the bridge and detaches a running update", async () => {
	const f = fixture("outdated");
	const start = f.start();
	f.open(0, "active");
	await start;
	f.config = { ...f.config, enabled: false };
	await f.run("status");
	assert.deepEqual(f.closed, ["active"]);
	assert.deepEqual(f.registrations, ["", "active", "off"]);
	assert.equal(f.notes.length, 1);
	f.builds[0]!.reject(new Error("obsolete"));
	await settle();
	assert.equal(f.notes.length, 1);
	assert.deepEqual(f.statuses, ["termius: updating…", undefined]);
});

test("menu background install cannot refresh the account or publish after shutdown", async () => {
	const f = fixture("missing");
	await f.start();
	await f.run("");
	await f.stop();
	f.state = "current";
	f.builds[0]!.resolve();
	await settle();
	assert.equal(f.prompts.length, 0);
	assert.equal(f.accounts, 0);
	assert.equal(f.menu!().notice, undefined);
	assert.deepEqual(f.registrations, []);
	assert.deepEqual(f.notes, []);
});

test("current menu and manual failures stay visible and do not prevent retry", async () => {
	const f = fixture("missing");
	await f.start();
	await f.run("");
	f.builds[0]!.log("building");
	assert.match(f.menu!().status[0]!, /building/);
	f.builds[0]!.reject(new Error("menu failure"));
	await settle();
	assert.match(f.menu!().status[0]!, /menu failure/);
	const manual = f.run("setup");
	f.builds[1]!.reject(new Error("manual failure"));
	await manual;
	assert.match(f.notes[0]!, /Install failed.*manual failure/);
});

test("setup checks its owner after both uv consent and the uv installer", async () => {
	const f = fixture("missing");
	f.hasUv = false;
	const consent = Promise.withResolvers<string>();
	f.choice = consent.promise;
	await f.start();
	const first = f.run("setup");
	await f.stop();
	consent.resolve("yes");
	await first;
	assert.equal(f.uvCalls, 0);
	await f.start();
	const second = f.run("setup");
	await settle();
	assert.equal(f.uvCalls, 1);
	await f.stop();
	f.uv.resolve();
	await second;
	assert.equal(f.builds.length, 0);
	assert.deepEqual(f.notes, []);
});
