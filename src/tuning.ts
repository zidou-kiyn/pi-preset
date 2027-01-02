import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { type JsonObject, jsonEquals, readJsonObject, writeJsonObjectAtomic } from "./json-merge.ts";
import { mergeModelReserves, type SettingsChange } from "./models-template.ts";
import { getAgentDir } from "./paths.ts";

const blackhole = "pi-blackhole/pi-blackhole-config.json";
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
const search = {
	provider: "openai", openaiSearchProviders: ["openai-proxy"],
	openaiUseProviderBaseUrl: true, openaiSearchModel: "gpt-6-luna",
};

export const tuningCommands = ["context", "memory", "search"] as const;
export type Tuning = typeof tuningCommands[number];

/** Separate opt-ins. Never display untrusted config values or replace a custom provider. */
export async function tune(which: Tuning, ctx: Pick<ExtensionCommandContext, "hasUI" | "ui">, zh: boolean) {
	const say = (text: string, warning = false) => {
		if (ctx.hasUI) ctx.ui.notify(text, warning ? "warning" : "info");
		else console.log(text);
	};
	const files = which === "context" ? ["settings.json", blackhole] : [which === "memory" ? blackhole : "web-search.json"];
	for (const file of files) {
		const path = join(getAgentDir(), file);
		try {
			const before = readJsonObject(path);
			const old = before.data;
			let next: JsonObject;
			let preview: string;
			if (file === "settings.json") {
				const changes: SettingsChange[] = [];
				next = mergeModelReserves(old, {}, changes);
				preview = (zh ? "移除匹配旧预设的压缩预留（手动设置的相同值也会匹配）：" : "Remove exact legacy reserves, including identical manual values:") +
					"\n" + changes.map(c => `${c.key}: ${JSON.stringify(c.from)}`).join("\n");
			} else if (which === "context") {
				if (old.compactAfterRatio !== 1) continue;
				next = { ...old };
				delete next.compactAfterRatio;
				if (![legacyMemory, memory, { memory: false }].some(p => jsonEquals(p, next))) {
					say(zh ? "保留自定义 Blackhole 配置。要使用默认曲线，请手动检查阈值。" :
						"Custom Blackhole configuration retained. Review thresholds manually to use the default curve.", true);
					continue;
				}
				preview = zh ? "移除旧预设 compactAfterRatio: 1，恢复 Blackhole 上游压缩曲线。记忆配置不变。" :
					"Remove compactAfterRatio: 1 and restore Blackhole's upstream curve. Keep memory settings.";
			} else {
				const patch = which === "memory" ? memory : search;
				next = { ...old, ...patch };
				const previousPreset = which === "memory" &&
					(jsonEquals(old, legacyMemory) || jsonEquals(old, { ...legacyMemory, compactAfterRatio: 1 }));
				if (!previousPreset && !jsonEquals(old, next) && Object.keys(old).some(key =>
					which === "search" || !["memory", "compactAfterRatio"].includes(key))) {
					say(zh ? `${file} 有自定义配置，未改写。请手动合并：\n${JSON.stringify(patch)}` :
						`${file} has custom settings. Merge manually:\n${JSON.stringify(patch)}`, true);
					continue;
				}
				preview = (which === "memory"
					? zh ? "所有项目：后台会话内容将交给 openai-proxy 的 Luna 和 Sol 处理，可能额外计费。" :
						"All projects: send session content to Luna and Sol via openai-proxy for background memory. Extra charges may apply."
					: zh ? "所有项目：Web Access 默认搜索将通过 openai-proxy 的 Luna 发出，即使主模型是 Claude。需要代理支持托管搜索，可能单独计费。" :
						"All projects: default Web Access searches use Luna via openai-proxy even when chatting with Claude. Requires hosted search; extra charges may apply.") +
					"\n" + JSON.stringify(patch, null, 2);
			}
			if (jsonEquals(old, next)) {
				say(zh ? `${file} 无需修改。` : `${file}: no changes needed.`);
				continue;
			}
			if (!ctx.hasUI) { say(`${file}\n${preview}`); continue; }
			if (!await ctx.ui.confirm(file, preview)) continue;
			const current = readJsonObject(path);
			if (current.exists !== before.exists || !jsonEquals(current.data, old)) {
				say(zh ? `${file} 已变化，未写入。` : `${file} changed; not written.`, true);
				continue;
			}
			writeJsonObjectAtomic(path, next, { forceMode: 0o600, rejectDanglingSymlink: true });
			say(zh ? `${file} 已更新，请重启 Pi。` : `${file} updated. Restart Pi.`);
		} catch {
			say(zh ? `无法安全处理 ${file}，请检查配置和权限。` : `Cannot safely update ${file}. Check its format and permissions.`, true);
		}
	}
}
