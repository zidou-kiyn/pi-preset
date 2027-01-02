import type { Api, Model } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { isIP } from "node:net";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type JsonObject, jsonEquals, readJsonObject, writeJsonObjectAtomic } from "./json-merge.ts";
import { getAgentDir } from "./paths.ts";
import { canProbeSearch, credentialModel, probeSearch } from "./search-probe.ts";

// Exact historical defaults for migration only.
const model = (id: string) => ({ provider: "openai-proxy", id });
const legacyMemory = {
	memory: true, sessionFallback: false,
	observerModel: model("gpt-6-luna"),
	reflectorModel: model("gpt-6.1-terra"),
	dropperModel: model("gpt-6-luna"),
};
const memory = {
	memory: true, sessionFallback: false,
	observerModel: { ...model("gpt-6-luna"), thinking: "medium" },
	reflectorModel: { ...model("gpt-6.2-sol"), thinking: "medium" },
	dropperModel: { ...model("gpt-6-luna"), thinking: "low" },
};

export function isPresetMemory(value: JsonObject) {
	return [legacyMemory, memory, { memory: false }].some(p => jsonEquals(p, value));
}

type Candidate = Model<Api>;
type Scope = "memory" | "search";
type Probe = (ctx: ExtensionCommandContext, model: Candidate) => Promise<boolean>;
const label = (m: Candidate) => `${m.provider}/${m.id}`;

function eligible(m: Candidate): boolean {
	const identifier = (s: string) => typeof s === "string" && /^[\w][\w.:-]{0,119}$/.test(s) &&
		!/^(sk-|bearer|placeholder|your-|undefined$|null$)/i.test(s);
	if (!m || !identifier(m.provider) || typeof m.id !== "string" || !m.id.split("/").every(identifier) ||
		!identifier(m.api) || !Number.isSafeInteger(m.contextWindow) || m.contextWindow <= 0 ||
		!Number.isSafeInteger(m.maxTokens) || m.maxTokens <= 0 || !Array.isArray(m.input) || !m.input.includes("text") ||
		typeof m.baseUrl !== "string" || !/^https?:\/\/[^/]/i.test(m.baseUrl)) return false;
	try {
		const url = new URL(m.baseUrl);
		const host = url.hostname;
		if (url.username || url.password || /[?#\\\s@]/.test(m.baseUrl)) return false;
		// Local relays commonly expose plain HTTP. Don't expand this exception
		// to other private hosts or non-canonical numeric IP spellings.
		if (/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(m.baseUrl)) return true;
		return url.protocol === "https:" &&
			!isIP(host) && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) && !host.includes("..") &&
			!/(^|\.)(localhost|local|internal|home|lan|invalid|test|example|example\.(com|net|org)|nip\.io|sslip\.io)$/.test(host) &&
			!/(placeholder|your-relay)/.test(host);
	} catch { return false; }
}

// Web Access picks its credential model from getAll(), BEFORE applying the
// search model override. Require the same provider, API and base URL.
function searchModels(ctx: ExtensionCommandContext, available: Candidate[]) {
	const all = ctx.modelRegistry.getAll();
	const rank = (id: string) => id.includes("luna") ? 0 : /^gpt-\d+(\.\d+)?$/.test(id) ? 1 : /^gpt-\d/.test(id) ? 2 : 3;
	const preferred = new Map([...new Set(available.map(m => m.provider))].map(id => [id, credentialModel(all, id)]));
	return available.filter(m => {
		const route = preferred.get(m.provider);
		return route && eligible(route) && canProbeSearch(route) && canProbeSearch(m) &&
			/^gpt-\d/.test(m.id) && route.baseUrl === m.baseUrl && !ctx.modelRegistry.isUsingOAuth?.(route);
	}).sort((a, b) => Number(b.provider === ctx.model?.provider) - Number(a.provider === ctx.model?.provider)
		|| rank(a.id) - rank(b.id));
}

type Trio = [Candidate, Candidate, Candidate];
function recommendations(models: Candidate[]): Trio[] {
	const result: Trio[] = [];
	for (const provider of new Set(models.map(m => m.provider))) {
		const group = models.filter(m => m.provider === provider)
			.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
		const luna = group.find(m => m.id === "gpt-6-luna");
		const sol = group.find(m => m.id === "gpt-6.2-sol");
		const terra = group.find(m => m.id === "gpt-6.1-terra");
		const haiku = group.find(m => /^claude-haiku-\d/.test(m.id));
		const sonnet = group.find(m => /^claude-sonnet-\d/.test(m.id));
		if (luna) result.push([luna, sol ?? terra ?? luna, luna]);
		else if (sol) result.push([sol, sol, sol]);
		if (haiku && sonnet) result.push([haiku, sonnet, haiku]);
	}
	return result;
}

async function chooseMemory(ctx: ExtensionCommandContext, models: Candidate[], zh: boolean) {
	const trios = recommendations(models);
	const options = trios.map(([a,b,c]) => `${label(a)} → ${b.id} → ${c.id}`);
	const manual = zh ? "手动选择三个角色（可跨提供商）" : "Choose each role (may mix providers)";
	const pick = await ctx.ui.select(zh ? "记忆：观察 → 反思 → 清理（仅本地已配置，未实测）" :
		"Memory: observer → reflector → dropper (configured locally, untested)",
		[...options, manual, zh ? "跳过" : "Skip"]);
	let trio = trios[options.indexOf(pick ?? "")];
	if (pick === manual) {
		const chosen: Candidate[] = [];
		for (const role of zh ? ["观察", "反思", "清理"] : ["Observer", "Reflector", "Dropper"]) {
			const id = await ctx.ui.select(role, models.map(label));
			const m = models.find(m => label(m) === id);
			if (!m) return;
			chosen.push(m);
		}
		trio = chosen as Trio;
	}
	if (!trio) return;
	const role = ({ provider, id, reasoning }: Candidate, thinking: string) =>
		({ provider, id, ...(reasoning ? { thinking } : {}) });
	return {
		memory: true, sessionFallback: false,
		observerModel: role(trio[0], "medium"), reflectorModel: role(trio[1], "medium"),
		dropperModel: role(trio[2], "low"),
	};
}

// Match pi-web-access's resource location. Do not shadow a legacy or XDG config.
function webSearchPath(): string {
	const dir = !process.env.PI_CODING_AGENT_DIR && process.env.XDG_CONFIG_HOME
		? join(process.env.XDG_CONFIG_HOME, "pi") : getAgentDir();
	const file = join(dir, "web-search.json");
	const legacy = join(homedir(), ".pi", "web-search.json");
	return !process.env.PI_CODING_AGENT_DIR && !existsSync(file) && existsSync(legacy) ? legacy : file;
}

async function configure(ctx: ExtensionCommandContext, zh: boolean, scope: Scope, models: Candidate[], probe: Probe) {
	const isSearch = scope === "search";
	const file = isSearch ? "web-search.json" : "pi-blackhole/pi-blackhole-config.json";
	const path = isSearch ? webSearchPath() : join(getAgentDir(), file);
	const before = readJsonObject(path);
	const old = before.data;
	const { compactAfterRatio, ...rest } = old;
	const custom = isSearch ? Object.keys(old).length > 0 :
		!(Object.keys(rest).length === 0 || jsonEquals(rest, { memory: false }) || jsonEquals(rest, { memory: true })) &&
		!(isPresetMemory(rest) && (compactAfterRatio === undefined || compactAfterRatio === 1));
	const warn = (s: string) => ctx.ui.notify(s, "warning");
	let patch: JsonObject;
	let target: Candidate | undefined;
	if (isSearch) {
		const routes = searchModels(ctx, models);
		if (!routes.length) {
			warn(zh ? "未找到可安全复用的 OpenAI Responses 路由。保留原设置或上游默认，刷新模型后重试。" :
				"No matching OpenAI Responses route. Keeping existing settings or upstream defaults. Refresh models and retry.");
			return;
		}
		const pick = await ctx.ui.select(zh ? "联网搜索：本地已配置，尚未实测" : "Web search: locally configured, not tested",
			[zh ? "跳过，保留原设置或上游默认" : "Skip; keep settings or upstream defaults", ...routes.map(label)]);
		target = routes.find(m => label(m) === pick);
		if (!target) return;
		patch = { provider: "openai", openaiSearchProviders: [target.provider],
			openaiUseProviderBaseUrl: true, openaiSearchModel: target.id };
	} else {
		const selection = await chooseMemory(ctx, models, zh);
		if (!selection) return;
		patch = selection;
	}
	const next = { ...old, ...patch };
	const unchanged = jsonEquals(old, next);
	const preview = JSON.stringify(patch, null, 2);
	if (custom && (!unchanged || (isSearch && !jsonEquals(old, patch)))) {
		warn(zh ? `${file} 有自定义配置，保留原设置。可手动合并：\n${preview}` :
			`${file} has custom settings; retained. Merge manually:\n${preview}`);
		return;
	}
	let untested = false;
	if (target) {
		const test = zh ? "先实测一次（发送公开查询，可能计费）" : "Test once (public query, may incur charges)";
		const direct = zh ? "不实测，直接预览配置" : "Preview without testing";
		const mode = await ctx.ui.select(label(target), [test, direct, zh ? "跳过" : "Skip"]);
		if (mode !== test && mode !== direct) return;
		untested = mode === direct;
		if (!untested) {
			if (!await ctx.ui.confirm(zh ? "实测联网搜索？" : "Test hosted web search?",
				zh ? `向 ${label(target)} 发送测试查询，可能计费。` :
					`Send a test query to ${label(target)}. Charges may apply.`)) return;
			if (!await probe(ctx, target).catch(() => false)) {
				warn(zh ? "搜索实测未通过，未写入。请检查服务支持后重试。" : "Search test failed. Nothing written. Check service support and retry.");
				return;
			}
			ctx.ui.notify(zh ? "搜索实测通过。" : "Search test passed.", "info");
		}
	}
	if (unchanged) {
		ctx.ui.notify(zh ? `${file} 无需修改。` : `${file}: no changes needed.`, "info");
		return;
	}
	const impact = isSearch
		? zh ? "所有项目的默认搜索查询将发给以下提供商，不随主模型切换，可能额外计费。" :
			"All projects: send default searches to this provider regardless of chat model. Extra charges may apply."
		: zh ? "所有项目的后台会话内容将发给以下提供商，可能额外计费。模型未实测。" :
			"All projects: send session content to these providers for background memory. Extra charges may apply. Models untested.";
	const caution = untested ? (zh ? "未实测服务支持。\n" : "Service support not verified.\n") : "";
	if (!await ctx.ui.confirm(file, `${caution}${impact}\n${preview}`)) return;
	const current = readJsonObject(path);
	if (current.exists !== before.exists || !jsonEquals(current.data, old)) {
		warn(zh ? `${file} 已变化，未写入。` : `${file} changed; not written.`);
		return;
	}
	writeJsonObjectAtomic(path, next, { forceMode: 0o600, rejectDanglingSymlink: true });
	ctx.ui.notify(zh ? `${file} 已更新，请重启 Pi。` : `${file} updated. Restart Pi.`, "info");
}

export async function runCapabilities(ctx: ExtensionCommandContext, zh: boolean, scope: Scope | "all" = "all",
	probe: Probe = probeSearch): Promise<void> {
	if (!ctx.hasUI) {
		console.log(zh ? "请在交互界面刷新模型后重试。未写入。" : "Refresh models and retry in interactive mode. Nothing written.");
		return;
	}
	const retry = zh ? "没有安全可用的已认证模型，请检查认证并刷新模型后重试。" :
		"No eligible authenticated models. Check credentials, refresh models and retry.";
	let models: Candidate[];
	try {
		const current = ctx.model?.provider;
		models = ctx.modelRegistry.getAvailable().filter(eligible)
			.sort((a,b) => Number(b.provider === current) - Number(a.provider === current));
	} catch { models = []; }
	if (!models.length) { ctx.ui.notify(retry, "warning"); return; }
	for (const part of scope === "all" ? ["memory", "search"] as const : [scope]) {
		try { await configure(ctx, zh, part, models, probe); }
		catch {
			ctx.ui.notify(zh ? "无法安全配置，请检查文件权限、格式并刷新模型后重试。" :
				"Cannot configure safely. Check file format and permissions, refresh models and retry.", "warning");
		}
	}
}
