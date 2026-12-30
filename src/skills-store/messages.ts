/**
 * /skills UI text (en / zh). See src/i18n.ts for how a catalog works.
 */

import { localized } from "../i18n.ts";
import type { Level } from "./state.ts";

const en = {
	commandDescription: "Install and activate skills",
	title: "Skills store",
	storeStats: (bundled: number, local: number) => `Store: ${bundled} bundled · ${local} local`,
	enabledHere: (session: number, project: number, always: number) =>
		`Enabled here: ${session} session · ${project} project · ${always} always`,
	pendingReload: "Enabled through the tool this turn; listed for the model after the next /reload.",
	cwdLine: (cwd: string) => `Project: ${cwd}`,

	levelName: (level: Level | undefined): string =>
		level === "always" ? "always" : level === "project" ? "project" : level === "session" ? "session" : "off",
	originName: (origin: "bundled" | "local"): string => (origin === "bundled" ? "bundled with the preset" : "local"),
	installedFrom: (source: string, commit: string | undefined) => `Installed from ${source}${commit ? ` @ ${commit.slice(0, 7)}` : ""}`,
	shadows: "A bundled skill of the same name is hidden by this one.",
	groupHint: (on: number, total: number, origin: "bundled" | "local"): string =>
		`${on}/${total} on${origin === "bundled" ? " · bundled" : ""}`,
	groupHelp: "Manage all skills in this group.",
	actionsHeading: "Store",
	actionsHelp: "Install, update or import skills.",
	enableAllLabel: (level: Level): string =>
		level === "session" ? "Enable all for this session" : level === "project" ? "Enable all in this project" : "Enable all always",
	offAllLabel: "Disable all",
	updateAllLabel: "Update all",
	removeAllLabel: "Remove the group from the store",
	enabledAll: (group: string, level: Level) => `${group}: every skill ${en.levelName(level)}.`,
	confirmRemoveAll: (group: string, count: number) => `Delete ${group} (${count} skills) from the store?`,

	installLabel: "Install from GitHub or a path…",
	installHelp: "owner/repo, owner/repo@skill, a GitHub URL, or a local directory. Files are copied into the store; nothing is run.",
	updatesLabel: "Check for updates",
	updatesHelp: "Compares each installed skill's commit with its repository (one ls-remote each, no clone).",
	importLabel: (count: number) => `Move ${count} skill(s) from pi's directories into the store…`,
	importHelp:
		"~/.pi/agent/skills and ~/.agents/skills are always loaded by pi. Moving a skill here makes it on-demand; the original goes to a backup directory.",

	enableLabel: (level: Level): string =>
		level === "session" ? "Enable for this session" : level === "project" ? "Enable in this project" : "Enable always",
	enableHelp: (level: Level): string =>
		level === "session"
			? "Listed for the model until pi exits (kept across /new). Reloads now."
			: level === "project"
				? "Listed whenever pi runs in this directory. Reloads now."
				: "Listed in every session, like a skill in ~/.pi/agent/skills. Reloads now.",
	offLabel: "Disable",
	offHelp: "Removed from the skill list at the next reload.",
	showLabel: "Show SKILL.md",
	showHelp: "Read-only.",
	removeLabel: "Remove from the store",
	removeHelp: "Deletes the skill directory. Bundled skills cannot be removed.",
	checkLabel: "Check for an update",
	checkHelp: "Compare the installed revision with its source without cloning the repository.",
	updateLabel: "Update",
	updateHelp: "Fetches the repository again and replaces the files.",

	installPrompt: "Source (owner/repo, owner/repo@skill, URL, or path)",
	pickSkill: "Select a skill to install",
	pickSkillHelp: (source: string) => `${source} holds several skills.`,
	installAll: (count: number) => `All ${count}`,
	confirmInstall: (name: string, source: string, replaced: boolean) =>
		`${replaced ? "Replace" : "Install"} ${name} from ${source}?`,
	confirmRemove: (name: string) => `Delete ${name} from the store?`,
	confirmImport: (names: string, backup: string) => `Move into the store: ${names}\n\nOriginals go to ${backup}`,
	importOfferTitle: "Skills in pi's directories",
	importOfferText: (names: string) =>
		`${names}\n\nThese load in every session. Move them into the store to enable them on demand instead? Originals are kept in a backup directory. You can do this later from the menu.`,
	fetching: (source: string) => `Fetching ${source}…`,

	enabled: (name: string, level: Level) => `${name}: ${en.levelName(level)}.`,
	enabledNoReload: (name: string, level: Level) => `${name}: ${en.levelName(level)}. Takes effect at the next /reload (the agent is busy).`,
	disabled: (name: string) => `${name}: off. Leaves the skill list at the next /reload.`,
	installed: (names: string) => `Installed: ${names}. Enable it from the list.`,
	removed: (name: string) => `${name} removed.`,
	upToDate: (name: string) => `${name} is up to date.`,
	updateAvailable: (name: string) => `${name}: an update is available.`,
	updatesSummary: (outdated: string[], checked: number, errors: string[]) =>
		[
			outdated.length > 0 ? `Updates: ${outdated.join(", ")}` : `All ${checked} up to date`,
			...(errors.length > 0 ? [`Not checkable: ${errors.join(", ")}`] : []),
		].join(" · "),
	nothingToCheck: "No installed skills have a recorded source repository.",
	imported: (names: string) => `Moved into the store: ${names}. Reloading.`,
	noSkills: "The store is empty. Install a skill from GitHub or disk.",
	notFound: (name: string) => `No skill named ${name} in the store.`,
	needsIdle: "Wait for the agent to finish before reloading.",
	cancelled: "Cancelled.",
	skillList: "Skills in the store",
	backToList: "back",

	unknownSubcommand: (sub: string) => `Unknown subcommand "${sub}". Use list, enable <name> [session|project|always], off <name>, install <source>.`,
	listHeader: "Skills store (level · name · description)",
	noUi: "Open /skills in interactive mode to manage the store.",
};

type Messages = typeof en;

const zh: Messages = {
	commandDescription: "安装和启用技能",
	title: "Skill 仓库",
	storeStats: (bundled, local) => `仓库：内置 ${bundled} 个 · 本地 ${local} 个`,
	enabledHere: (session, project, always) => `此处已启用：会话 ${session} · 本项目 ${project} · 始终 ${always}`,
	pendingReload: "已通过工具启用。执行 /reload 后将在技能列表中显示。",
	cwdLine: (cwd) => `项目：${cwd}`,

	levelName: (level) => (level === "always" ? "始终" : level === "project" ? "本项目" : level === "session" ? "会话" : "关闭"),
	originName: (origin) => (origin === "bundled" ? "内置" : "本地"),
	installedFrom: (source, commit) => `安装自 ${source}${commit ? ` @ ${commit.slice(0, 7)}` : ""}`,
	shadows: "本地技能优先于同名内置技能。",
	groupHint: (on, total, origin) => `已启用 ${on}/${total}${origin === "bundled" ? " · 内置" : ""}`,
	groupHelp: "批量管理本组技能。",
	actionsHeading: "仓库",
	actionsHelp: "安装、更新或导入技能。",
	enableAllLabel: (level) => (level === "session" ? "整组本会话启用" : level === "project" ? "整组本项目启用" : "整组始终启用"),
	offAllLabel: "整组关闭",
	updateAllLabel: "整组更新",
	removeAllLabel: "从仓库删除整组",
	enabledAll: (group, level) => `${group}：全部${zh.levelName(level)}。`,
	confirmRemoveAll: (group, count) => `从仓库删除 ${group}（${count} 个技能）？`,

	installLabel: "从 GitHub 或路径安装…",
	installHelp: "owner/repo、owner/repo@skill、GitHub 链接或本地目录。只把文件复制进仓库，不执行任何东西。",
	updatesLabel: "检查更新",
	updatesHelp: "比较本地记录与远程提交，不下载仓库。",
	importLabel: (count) => `导入 ${count} 个全局技能…`,
	importHelp: "将 ~/.pi/agent/skills 和 ~/.agents/skills 中的技能改为按需启用，原目录移至备份位置。",

	enableLabel: (level) => (level === "session" ? "本会话启用" : level === "project" ? "本项目启用" : "始终启用"),
	enableHelp: (level) =>
		level === "session"
			? "立即重新加载，退出 pi 前有效。使用 /new 后仍保留。"
			: level === "project"
				? "仅在当前项目启用，并立即重新加载。"
				: "在所有项目中启用，并立即重新加载。",
	offLabel: "关闭",
	offHelp: "重新加载后从可用技能列表中移除。",
	showLabel: "查看 SKILL.md",
	showHelp: "只读。",
	removeLabel: "从仓库删除",
	removeHelp: "删除本地技能目录。内置技能无法删除。",
	checkLabel: "检查更新",
	checkHelp: "对记录的仓库做一次 git ls-remote。",
	updateLabel: "更新",
	updateHelp: "重新拉取仓库并替换文件。",

	installPrompt: "来源（owner/repo、owner/repo@skill、链接或路径）",
	pickSkill: "选择要安装的技能",
	pickSkillHelp: (source) => `${source} 包含多个技能。`,
	installAll: (count) => `全部 ${count} 个`,
	confirmInstall: (name, source, replaced) => `${replaced ? "替换" : "安装"} ${name}（来自 ${source}）？`,
	confirmRemove: (name) => `从仓库删除 ${name}？`,
	confirmImport: (names, backup) => `导入技能库：${names}\n\n原目录移至 ${backup}`,
	importOfferTitle: "全局技能",
	importOfferText: (names) =>
		`${names}\n\n这些技能在每次会话中加载。是否导入技能库，改为按需启用？原目录将备份，也可稍后从菜单导入。`,
	fetching: (source) => `正在拉取 ${source}…`,

	enabled: (name, level) => `${name}：${zh.levelName(level)}。`,
	enabledNoReload: (name, level) => `${name}：${zh.levelName(level)}。任务正在运行，下次 /reload 生效。`,
	disabled: (name) => `${name}：已停用。下次 /reload 后从技能列表中移除。`,
	installed: (names) => `已安装：${names}。可在列表里启用。`,
	removed: (name) => `${name} 已删除。`,
	upToDate: (name) => `${name} 已是最新。`,
	updateAvailable: (name) => `${name}：有更新。`,
	updatesSummary: (outdated, checked, errors) =>
		[
			outdated.length > 0 ? `有更新：${outdated.join("、")}` : `${checked} 个都是最新`,
			...(errors.length > 0 ? [`无法检查：${errors.join("、")}`] : []),
		].join(" · "),
	nothingToCheck: "已安装的技能均未记录源仓库。",
	imported: (names) => `已导入技能库：${names}。正在重新加载。`,
	noSkills: "仓库为空。可从 GitHub 或本地路径安装。",
	notFound: (name) => `技能库中未找到 ${name}。`,
	needsIdle: "请在当前任务结束后重新加载。",
	cancelled: "已取消。",
	skillList: "仓库里的 skill",
	backToList: "返回",

	unknownSubcommand: (sub) =>
		`未知子命令“${sub}”。可用：list、enable <name> [session|project|always]、off <name>、install <source>。`,
	listHeader: "Skill 仓库（级别 · 名称 · 描述）",
	noUi: "在交互模式下打开 /skills 管理仓库。",
};

export const catalogs = { en, zh };
export const messages = localized(catalogs);
