/** /skills manages bundled and local skills. Pi owns /skill:name invocation. */

import { readFileSync } from "node:fs";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { type MenuItem, type Notice, showMenu } from "../src/preset-menu.ts";
import { confirmLinesWithUi } from "../src/preset-ui.ts";
import { defaultStore, loadStore, LOCAL_GROUP, PRESET_GROUP, sourceRepo, type StoreSkill } from "../src/skills-store/catalog.ts";
import { publishSkillsFooter } from "../src/skills-store/footer-state.ts";
import { findImportable, importSkill } from "../src/skills-store/import.ts";
import {
	type Candidate,
	checkUpdate,
	chooseCandidates,
	createSkill,
	type Fetched,
	fetchSource,
	installCandidate,
	removeSkill,
} from "../src/skills-store/install.ts";
import { messages } from "../src/skills-store/messages.ts";
import {
	applyDefaults,
	enabledIn,
	type Level,
	LEVELS,
	levelOf,
	readSession,
	readState,
	setLevel,
	sweepSessions,
	writeSession,
	writeState,
} from "../src/skills-store/state.ts";
import { mattContext, skillForModel } from "../src/skills-store/use.ts";

const TOOL_NAME = "skills";

const Params = Type.Object({
	action: StringEnum(["list", "enable", "install", "create"] as const),
	name: Type.Optional(Type.String({ description: "enable / create: the skill name" })),
	level: Type.Optional(
		StringEnum(["session", "project", "always"] as const, {
			description: "enable: session (default, until pi exits), project (this directory), always",
		}),
	),
	source: Type.Optional(Type.String({ description: "install: owner/repo, owner/repo@skill, a GitHub URL, or a local path" })),
	content: Type.Optional(Type.String({ description: "create: the full SKILL.md text, frontmatter included" })),
	replace: Type.Optional(Type.Boolean({ description: "create: overwrite an existing SKILL.md of that name" })),
});

export default function skillsStore(pi: ExtensionAPI): void {
	const store = defaultStore();
	let state = readState();
	if (applyDefaults(state)) writeState(state);
	let session = readSession();
	/** Enabled through the tool since the last reload: in the state, not yet in pi's list. */
	let pending = new Set<string>();
	sweepSessions();

	const publish = () => publishSkillsFooter({ session: session.length, pending: pending.size });
	const persist = () => {
		writeState(state);
		writeSession(session);
		publish();
	};
	const skills = () => loadStore(store);
	const find = (name: string): StoreSkill | undefined => skills().find((skill) => skill.name === name);
	const level = (name: string, cwd: string) => levelOf(name, cwd, state, session);
	const enable = (name: string, cwd: string, to: Level | undefined) => {
		const target = { state, session };
		setLevel(target, name, cwd, to);
		state = target.state;
		session = target.session;
		persist();
	};
	publish();

	pi.on("resources_discover", (event) => {
		state = readState();
		if (applyDefaults(state)) writeState(state);
		session = readSession();
		pending = new Set();
		publish();
		const enabled = enabledIn(event.cwd, state, session);
		const paths = skills()
			.filter((skill) => enabled.has(skill.name))
			.map((skill) => skill.filePath);
		return paths.length > 0 ? { skillPaths: paths } : undefined;
	});

	pi.on("before_agent_start", (event) => {
		if (event.messageType !== "user" || !event.prompt.startsWith("<skill ")) return;
		const content = mattContext(event.prompt, skills());
		if (content) return { message: { customType: "matt-skill-context", content, display: false } };
	});

	pi.on("session_shutdown", (event) => {
		if (event.reason === "quit") writeSession([]);
	});

	// ── tool ────────────────────────────────────────────────────────────────

	const describe = (skill: StoreSkill, cwd: string) => {
		const at = level(skill.name, cwd);
		return `- ${skill.name} [${at ?? "off"}${skill.origin === "bundled" ? ", bundled" : ""}${skill.manualOnly ? ", user command only" : ""}]: ${skill.description}`;
	};

	pi.registerTool({
		name: TOOL_NAME,
		label: "Skills",
		description:
			"list: installed skills. enable: activate at a level (session by default). install: import a specified GitHub or local source with approval. create: validate and save SKILL.md.",
		promptSnippet: "Manage installed skills",
		promptGuidelines: [
			"Resolve skill references relative to their directory. In Matt Pocock skills, 'call the Skill tool' means read the named sibling's SKILL.md at that step unless already supplied. For a fresh sub-agent use agent_bg with context: 'fresh'.",
			"Save reusable procedures with skills create.",
		],
		parameters: Params,
		async execute(_id, params, _signal, _onUpdate, ctx) {
			const text = (value: string, isError = false) => ({ content: [{ type: "text" as const, text: value }], details: undefined, isError });
			const cwd = ctx.cwd;
			switch (params.action) {
				case "list": {
					const all = skills();
					const lines = [all.length > 0 ? "Store:" : "Store: (empty)", ...all.map((skill) => describe(skill, cwd))];
					return text(lines.join("\n"));
				}
				case "enable": {
					const name = params.name?.trim();
					if (!name) return text(`${params.action} needs a name`, true);
					const skill = find(name);
					if (!skill) return text(`No skill named "${name}" in the store. Use action list.`, true);
					const to = LEVELS.find(level => level === (params.level ?? "session"));
					if (!to) return text(`Expected level: ${LEVELS.join(", ")}`, true);
					const current = level(name, cwd);
					// Never demote: "always" asked as "session" stays always.
					const rank = (value: Level | undefined) => (value ? LEVELS.indexOf(value) : -1);
					if (rank(to) > rank(current)) {
						enable(name, cwd, to);
						pending.add(name);
						publish();
					}
					const status = `Enabled at level "${level(name, cwd)}"; available after /reload.`;
					return text(skill.manualOnly ? `${status} User command: /skill:${name}` : `${skillForModel(skill)}\n\n${status}`);
				}
				case "install": {
					const source = params.source?.trim();
					if (!source) return text("install needs a source", true);
					if (!ctx.hasUI) return text("install needs an interactive session so the user can confirm it", true);
					let fetched: Fetched;
					try {
						fetched = await fetchSource(source);
					} catch (error) {
						return text((error as Error).message, true);
					}
					try {
						let candidates: Candidate[];
						try {
							candidates = chooseCandidates(fetched);
						} catch (error) {
							return text((error as Error).message, true);
						}
						if (candidates.length === 0) return text(`No SKILL.md found in ${source}`, true);
						if (candidates.length > 1 && !fetched.parsed.skill) {
							return text(
								`${source} holds ${candidates.length} skills; install one with source "${source}@<name>":\n${candidates.map((c) => `- ${c.name}: ${c.description}`).join("\n")}`,
							);
						}
						const m = messages();
						const installed: string[] = [];
						for (const candidate of candidates) {
							const replaced = Boolean(find(candidate.name)?.origin === "local");
							const ok = await ctx.ui.confirm(m.confirmInstall(candidate.name, source, replaced), `${candidate.description}\n\n${candidate.dir}`);
							if (!ok) return text(`The user declined installing ${candidate.name}.`, true);
							installed.push(installCandidate(fetched, candidate, store.localDir).skill.name);
						}
						return text(`Installed into the store: ${installed.join(", ")}. Enable it by name.`);
					} finally {
						fetched.cleanup();
					}
				}
				case "create": {
					const name = params.name?.trim();
					if (!name || !params.content) return text("create needs name and content (the SKILL.md text)", true);
					const existing = find(name);
					if (existing?.origin === "bundled") return text(`${name} is bundled with the preset; choose another name.`, true);
					try {
						const skill = createSkill(store.localDir, name, params.content, params.replace === true);
						return text(`Written: ${skill.filePath}. Put scripts, references, or assets under ${skill.dir}/ if the skill needs them. Enable it with action enable.`);
					} catch (error) {
						return text((error as Error).message, true);
					}
				}
			}
		},
	});

	// ── /skills menu ────────────────────────────────────────────────────────

	type Ctx = ExtensionCommandContext;
	/** A flow that must close the menu: the runtime was reloaded, or the agent was started. */
	type Close = "close";

	/** Reload so resources_discover re-runs; returns the notice instead when the agent is busy. */
	const reload = async (ctx: Ctx, notice: Notice): Promise<Notice | Close> => {
		if (!ctx.isIdle()) return notice;
		ctx.ui.notify(notice.text, "info");
		await ctx.reload();
		return "close";
	};

	const statusLines = (cwd: string): string[] => {
		const m = messages();
		const all = skills();
		const enabled = enabledIn(cwd, state, session);
		const count = (at: Level) => [...enabled.values()].filter((value) => value === at).length;
		const lines = [
			m.storeStats(all.filter((s) => s.origin === "bundled").length, all.filter((s) => s.origin === "local").length),
			m.enabledHere(count("session"), count("project"), count("always")),
		];
		if (pending.size > 0) lines.push(m.pendingReload);
		return lines;
	};

	/** Within a group: enabled skills first (session, project, always: the ones you toggle on top), then by name. */
	const ordered = (list: readonly StoreSkill[], cwd: string): StoreSkill[] => {
		const rank = (skill: StoreSkill) => {
			const at = level(skill.name, cwd);
			return at ? LEVELS.indexOf(at) : LEVELS.length;
		};
		return [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
	};

	interface Group {
		name: string;
		origin: "bundled" | "local";
		skills: StoreSkill[];
	}

	/** The store by group: bundled groups first (pi-preset on top), then repositories, then hand-made skills. */
	const groups = (all: readonly StoreSkill[] = skills()): Group[] => {
		const byName = new Map<string, Group>();
		for (const skill of all) {
			const key = `${skill.origin}:${skill.group}`;
			let group = byName.get(key);
			if (!group) {
				group = { name: skill.group, origin: skill.origin, skills: [] };
				byName.set(key, group);
			}
			group.skills.push(skill);
		}
		const rank = (group: Group) =>
			group.origin === "bundled" ? (group.name === PRESET_GROUP ? 0 : 1) : group.name === LOCAL_GROUP ? 3 : 2;
		return [...byName.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
	};

	const groupHint = (group: Group, cwd: string): string => {
		const on = group.skills.filter((skill) => level(skill.name, cwd)).length;
		return messages().groupHint(on, group.skills.length, group.origin);
	};

	const mainItems = (cwd: string): MenuItem[] => {
		const m = messages();
		const all = skills();
		const items: MenuItem[] = [];
		for (const group of groups(all)) {
			items.push({
				value: `group:${group.origin}:${group.name}`,
				label: group.name,
				hint: groupHint(group, cwd),
				heading: true,
				description: m.groupHelp,
			});
			for (const skill of ordered(group.skills, cwd)) {
				const on = level(skill.name, cwd);
				items.push({
					value: `skill:${skill.name}`,
					label: skill.name,
					hint: m.levelName(on),
					...(on ? { hintTone: "success" as const } : {}),
					description: skill.description,
				});
			}
		}
		items.push({ value: "actions", label: m.actionsHeading, heading: true, description: m.actionsHelp });
		items.push({ value: "install", label: m.installLabel, description: m.installHelp });
		if (all.some((skill) => skill.install?.repo)) items.push({ value: "updates", label: m.updatesLabel, description: m.updatesHelp });
		const importable = findImportable(new Set(all.map((skill) => skill.name)));
		if (importable.length > 0) items.push({ value: "import", label: m.importLabel(importable.length), description: m.importHelp });
		return items;
	};

	/** Install every chosen candidate after a confirmation each; returns the notice. */
	const installFrom = async (ctx: Ctx, source: string): Promise<Notice | undefined> => {
		const m = messages();
		ctx.ui.notify(m.fetching(source), "info");
		let fetched: Fetched;
		try {
			fetched = await fetchSource(source);
		} catch (error) {
			return { text: (error as Error).message, type: "error" };
		}
		try {
			let candidates = chooseCandidates(fetched);
			if (candidates.length === 0) return { text: `No SKILL.md in ${source}`, type: "warning" };
			if (candidates.length > 1) {
				const picked = await showMenu(ctx, () => ({
					title: m.pickSkill,
					status: [m.pickSkillHelp(source)],
					items: [
						{ value: "*", label: m.installAll(candidates.length), description: candidates.map((c) => c.name).join(", ") },
						...candidates.map((c) => ({ value: c.name, label: c.name, description: c.description })),
					],
					cancelLabel: m.backToList,
				}));
				if (!picked) return undefined;
				if (picked !== "*") candidates = candidates.filter((c) => c.name === picked);
			}
			const names: string[] = [];
			for (const candidate of candidates) {
				const replaced = find(candidate.name)?.origin === "local";
				if (!(await ctx.ui.confirm(m.confirmInstall(candidate.name, source, replaced), candidate.description))) continue;
				names.push(installCandidate(fetched, candidate, store.localDir).skill.name);
			}
			return names.length > 0 ? { text: m.installed(names.join(", ")), type: "success" } : { text: m.cancelled, type: "info" };
		} catch (error) {
			return { text: (error as Error).message, type: "error" };
		} finally {
			fetched.cleanup();
		}
	};

	/**
	 * Install several sources, one fetch per repository: "owner/repo@a" and
	 * "owner/repo@b" share a clone. Each skill is confirmed on its own.
	 */
	const installMany = async (ctx: Ctx, sources: readonly string[]): Promise<Notice> => {
		const m = messages();
		const byRepo = new Map<string, string[]>();
		for (const source of sources) {
			const repo = sourceRepo(source) ?? source;
			byRepo.set(repo, [...(byRepo.get(repo) ?? []), source]);
		}
		const names: string[] = [];
		const errors: string[] = [];
		for (const [repo, list] of byRepo) {
			ctx.ui.notify(m.fetching(repo), "info");
			let fetched: Fetched;
			try {
				fetched = await fetchSource(repo);
			} catch (error) {
				errors.push(`${repo}: ${(error as Error).message}`);
				continue;
			}
			try {
				for (const source of list) {
					const wanted = source.includes("@") ? source.slice(source.lastIndexOf("@") + 1) : undefined;
					let candidates: Candidate[];
					try {
						candidates = chooseCandidates({ ...fetched, parsed: { ...fetched.parsed, skill: wanted } });
					} catch (error) {
						errors.push((error as Error).message);
						continue;
					}
					for (const candidate of candidates) {
						const replaced = find(candidate.name)?.origin === "local";
						if (!(await ctx.ui.confirm(m.confirmInstall(candidate.name, source, replaced), candidate.description))) continue;
						names.push(installCandidate({ ...fetched, parsed: { ...fetched.parsed, source } }, candidate, store.localDir).skill.name);
					}
				}
			} finally {
				fetched.cleanup();
			}
		}
		if (names.length === 0) return { text: errors[0] ?? m.cancelled, type: errors.length > 0 ? "error" : "info" };
		return { text: [m.installed(names.join(", ")), ...errors].join("\n"), type: errors.length > 0 ? "warning" : "success" };
	};

	/** One group: enable or disable every skill in it, update or remove it as a whole. */
	const groupMenu = async (ctx: Ctx, origin: "bundled" | "local", name: string): Promise<Notice | Close | undefined> => {
		const m = messages();
		let notice: Notice | undefined;
		for (;;) {
			const group = groups().find((g) => g.origin === origin && g.name === name);
			if (!group) return notice;
			const status = [m.originName(origin), group.skills.map((s) => `${s.name} (${m.levelName(level(s.name, ctx.cwd))})`).join(" · ")];
			const first = group.skills.find((s) => s.install);
			if (first?.install && origin === "local" && name !== LOCAL_GROUP) status.push(m.installedFrom(name, first.install.commit));
			const items: MenuItem[] = [];
			for (const target of LEVELS) items.push({ value: `enable:${target}`, label: m.enableAllLabel(target), description: m.enableHelp(target) });
			if (group.skills.some((s) => level(s.name, ctx.cwd))) items.push({ value: "off", label: m.offAllLabel, description: m.offHelp });
			if (origin === "local" && group.skills.some((s) => s.install?.repo)) {
				items.push({ value: "check", label: m.checkLabel, description: m.checkHelp });
				items.push({ value: "update", label: m.updateAllLabel, description: m.updateHelp });
			}
			if (origin === "local") items.push({ value: "remove", label: m.removeAllLabel, description: m.removeHelp });
			const choice = await showMenu(ctx, () => ({ title: name, status, notice, items, cancelLabel: m.backToList }));
			if (!choice) return notice;
			notice = undefined;
			if (choice.startsWith("enable:")) {
				const target = choice.slice("enable:".length) as Level;
				for (const s of group.skills) {
					enable(s.name, ctx.cwd, target);
					pending.delete(s.name);
				}
				const result = await reload(ctx, { text: m.enabledAll(name, target), type: "success" });
				return result === "close" ? "close" : { text: m.enabledNoReload(name, target), type: "warning" };
			}
			if (choice === "off") {
				for (const s of group.skills) {
					enable(s.name, ctx.cwd, undefined);
					pending.delete(s.name);
				}
				const result = await reload(ctx, { text: m.disabled(name), type: "success" });
				return result === "close" ? "close" : { text: m.disabled(name), type: "warning" };
			}
			if (choice === "check") {
				const results = await Promise.all(group.skills.filter((s) => s.install?.repo).map((s) => checkUpdate(s)));
				const outdated = results.filter((r) => r.outdated).map((r) => r.name);
				const errors = results.filter((r) => r.error).map((r) => r.name);
				notice = { text: m.updatesSummary(outdated, results.length - errors.length, errors), type: outdated.length > 0 ? "warning" : "success" };
			} else if (choice === "update") {
				notice = await installMany(ctx, group.skills.filter((s) => s.install).map((s) => s.install!.source));
			} else if (choice === "remove") {
				if (await ctx.ui.confirm(m.confirmRemoveAll(name, group.skills.length), group.skills.map((s) => s.name).join(", "))) {
					let wasOn = false;
					for (const s of group.skills) {
						wasOn ||= level(s.name, ctx.cwd) !== undefined;
						removeSkill(s);
						enable(s.name, ctx.cwd, undefined);
					}
					const done = { text: m.removed(name), type: "success" as const };
					if (!wasOn) return done;
					const result = await reload(ctx, done);
					return result === "close" ? "close" : done;
				}
			}
		}
	};

	const checkAll = async (ctx: Ctx): Promise<Notice> => {
		const m = messages();
		const targets = skills().filter((skill) => skill.install?.repo);
		if (targets.length === 0) return { text: m.nothingToCheck, type: "info" };
		ctx.ui.notify(m.updatesLabel, "info");
		const results = await Promise.all(targets.map((skill) => checkUpdate(skill)));
		const outdated = results.filter((r) => r.outdated).map((r) => r.name);
		const errors = results.filter((r) => r.error).map((r) => r.name);
		return { text: m.updatesSummary(outdated, results.length - errors.length, errors), type: outdated.length > 0 ? "warning" : "success" };
	};

	const importMenu = async (ctx: Ctx, candidates = findImportable(new Set(skills().map((s) => s.name)))): Promise<Notice | Close | undefined> => {
		const m = messages();
		if (candidates.length === 0) return undefined;
		const names = candidates.map((c) => (c.conflict ? `${c.name} (replaces the store copy)` : c.name)).join(", ");
		if (!(await ctx.ui.confirm(m.importLabel(candidates.length).replace(/…$/u, ""), m.confirmImport(names, "~/.pi/agent/pi-preset/skills-import-backup/")))) {
			return undefined;
		}
		const moved: string[] = [];
		const stamp = new Date().toISOString().replace(/[:.]/gu, "-");
		for (const candidate of candidates) {
			try {
				moved.push(importSkill(candidate, store.localDir, stamp).skill.name);
			} catch (error) {
				ctx.ui.notify(`${candidate.name}: ${(error as Error).message}`, "error");
			}
		}
		if (moved.length === 0) return { text: m.cancelled, type: "info" };
		// They were loaded before the move; a reload drops them from pi's list.
		return reload(ctx, { text: m.imported(moved.join(", ")), type: "success" });
	};

	/** The one-time offer when pi's own skill directories hold something. */
	const offerImport = async (ctx: Ctx): Promise<Close | undefined> => {
		if (state.importOffered) return undefined;
		const candidates = findImportable(new Set(skills().map((s) => s.name)));
		state.importOffered = true;
		persist();
		if (candidates.length === 0) return undefined;
		const m = messages();
		const names = candidates.map((c) => `${c.name} (${c.root})`).join("\n");
		if (!(await ctx.ui.confirm(m.importOfferTitle, m.importOfferText(names)))) return undefined;
		const result = await importMenu(ctx, candidates);
		return result === "close" ? "close" : undefined;
	};

	const skillMenu = async (ctx: Ctx, name: string): Promise<Notice | Close | undefined> => {
		const m = messages();
		let notice: Notice | undefined;
		for (;;) {
			const skill = find(name);
			if (!skill) return { text: m.notFound(name), type: "warning" };
			const at = level(name, ctx.cwd);
			const status = [skill.description, m.originName(skill.origin)];
			if (skill.install) status.push(m.installedFrom(skill.install.source, skill.install.commit));
			if (skill.shadows) status.push(m.shadows);
			const items: MenuItem[] = [];
			for (const target of LEVELS) {
				if (target !== at) items.push({ value: `enable:${target}`, label: m.enableLabel(target), description: m.enableHelp(target) });
			}
			if (at) items.push({ value: "off", label: m.offLabel, description: m.offHelp });
			items.push({ value: "show", label: m.showLabel, description: m.showHelp });
			if (skill.install?.repo) {
				items.push({ value: "check", label: m.checkLabel, description: m.checkHelp });
				items.push({ value: "update", label: m.updateLabel, description: m.updateHelp });
			}
			if (skill.origin === "local") items.push({ value: "remove", label: m.removeLabel, description: m.removeHelp });
			const choice = await showMenu(ctx, () => ({
				title: `${name} · ${m.levelName(at)}`,
				status,
				notice,
				items,
				cancelLabel: m.backToList,
			}));
			if (!choice) return notice;
			notice = undefined;
			if (choice.startsWith("enable:")) {
				const target = choice.slice("enable:".length) as Level;
				enable(name, ctx.cwd, target);
				pending.delete(name);
				const result = await reload(ctx, { text: m.enabled(name, target), type: "success" });
				return result === "close" ? "close" : { text: m.enabledNoReload(name, target), type: "warning" };
			}
			if (choice === "off") {
				enable(name, ctx.cwd, undefined);
				pending.delete(name);
				const result = await reload(ctx, { text: m.disabled(name), type: "success" });
				return result === "close" ? "close" : { text: m.disabled(name), type: "warning" };
			}
			if (choice === "show") {
				await confirmLinesWithUi(ctx, skill.filePath, readFileSync(skill.filePath, "utf8").split("\n"));
			} else if (choice === "check") {
				const result = await checkUpdate(skill);
				notice = result.error
					? { text: `${name}: ${result.error}`, type: "error" }
					: result.outdated
						? { text: m.updateAvailable(name), type: "warning" }
						: { text: m.upToDate(name), type: "success" };
			} else if (choice === "update") {
				notice = await installFrom(ctx, skill.install!.source);
			} else if (choice === "remove") {
				if (await ctx.ui.confirm(m.confirmRemove(name), skill.dir)) {
					const wasOn = at !== undefined;
					removeSkill(skill);
					enable(name, ctx.cwd, undefined);
					if (wasOn) {
						const result = await reload(ctx, { text: m.removed(name), type: "success" });
						return result === "close" ? "close" : { text: m.removed(name), type: "success" };
					}
					return { text: m.removed(name), type: "success" };
				}
			}
		}
	};

	const runMenu = async (ctx: Ctx) => {
		if ((await offerImport(ctx)) === "close") return;
		let notice: Notice | undefined;
		let selected: string | undefined;
		for (;;) {
			const choice = await showMenu(ctx, () => ({
				title: messages().title,
				status: statusLines(ctx.cwd),
				notice,
				items: mainItems(ctx.cwd),
				selected,
				filterable: true,
			}));
			if (!choice) return;
			selected = choice;
			notice = undefined;
			try {
				let result: Notice | Close | undefined;
				if (choice === "actions") continue;
				if (choice.startsWith("skill:")) result = await skillMenu(ctx, choice.slice("skill:".length));
				else if (choice.startsWith("group:")) {
					const [, origin, ...rest] = choice.split(":");
					result = await groupMenu(ctx, origin as "bundled" | "local", rest.join(":"));
				} else if (choice === "install") {
					const source = (await ctx.ui.input(messages().installPrompt))?.trim();
					result = source ? await installFrom(ctx, source) : undefined;
				} else if (choice === "updates") result = await checkAll(ctx);
				else if (choice === "import") result = await importMenu(ctx);
				if (result === "close") return;
				notice = result;
			} catch (error) {
				notice = { text: (error as Error).message, type: "error" };
			}
		}
	};

	// ── typed subcommands ───────────────────────────────────────────────────

	const listText = (cwd: string): string => {
		const m = messages();
		const all = skills();
		if (all.length === 0) return m.noSkills;
		return [m.listHeader, ...all.map((skill) => `${m.levelName(level(skill.name, cwd)).padEnd(8)} ${skill.name}  ${skill.description}`)].join("\n");
	};

	const typed = async (sub: string, rest: string[], ctx: Ctx): Promise<void> => {
		const m = messages();
		const name = rest[0] ?? "";
		switch (sub) {
			case "list":
				ctx.ui.notify(listText(ctx.cwd), "info");
				return;
			case "enable":
			case "off": {
				if (!find(name)) return ctx.ui.notify(m.notFound(name), "warning");
				const target = sub === "off" ? undefined : ((rest[1] as Level | undefined) ?? "session");
				if (target && !LEVELS.includes(target)) return ctx.ui.notify(m.unknownSubcommand(target), "warning");
				enable(name, ctx.cwd, target);
				pending.delete(name);
				const notice = target ? { text: m.enabled(name, target), type: "success" as const } : { text: m.disabled(name), type: "success" as const };
				if ((await reload(ctx, notice)) !== "close") ctx.ui.notify(m.needsIdle, "warning");
				return;
			}
			case "install": {
				if (!name) return ctx.ui.notify(m.installPrompt, "warning");
				const notice = await installFrom(ctx, name);
				if (notice) ctx.ui.notify(notice.text, notice.type === "error" ? "error" : "info");
				return;
			}
			default:
				ctx.ui.notify(m.unknownSubcommand(sub), "warning");
		}
	};

	const SUBCOMMANDS = ["list", "enable", "off", "install"];

	pi.registerCommand("skills", {
		description: messages().commandDescription,
		getArgumentCompletions: (prefix) => {
			const [first, second, ...rest] = prefix.trimStart().split(/\s+/u);
			if (rest.length > 0) return null;
			if (second !== undefined) {
				if (first !== "enable" && first !== "off") return null;
				const names = skills()
					.map((skill) => skill.name)
					.filter((name) => name.startsWith(second));
				return names.length > 0 ? names.map((name) => ({ value: `${first} ${name}`, label: name })) : null;
			}
			const matches = SUBCOMMANDS.filter((sub) => sub.startsWith(first ?? ""));
			return matches.length > 0 ? matches.map((value) => ({ value, label: value })) : null;
		},
		handler: async (args, ctx) => {
			const [sub, ...rest] = args.trim().split(/\s+/u).filter(Boolean);
			if (sub) {
				await typed(sub, rest, ctx);
				return;
			}
			if (ctx.hasUI) await runMenu(ctx);
			else ctx.ui.notify(listText(ctx.cwd), "info");
		},
	});
}
