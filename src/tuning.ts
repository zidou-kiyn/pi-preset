import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { runCapabilities, isPresetMemory } from "./capabilities.ts";
import { join } from "node:path";
import { type JsonObject, jsonEquals, readJsonObject, writeJsonObjectAtomic } from "./json-merge.ts";
import { mergeModelReserves, type SettingsChange } from "./models-template.ts";
import { getAgentDir } from "./paths.ts";

const blackhole = "pi-blackhole/pi-blackhole-config.json";
export const tuningCommands = ["context", "memory", "search"] as const;
export type Tuning = typeof tuningCommands[number];

/** Separate opt-ins. Never display untrusted config values or replace a custom provider. */
export async function tune(which: Tuning, ctx: ExtensionCommandContext, zh: boolean) {
	const say = (text: string, warning = false) => {
		if (ctx.hasUI) ctx.ui.notify(text, warning ? "warning" : "info");
		else console.log(text);
	};
	if (which !== "context") return runCapabilities(ctx, zh, which);
	const files = ["settings.json", blackhole];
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
			} else {
				if (old.compactAfterRatio !== 1) continue;
				next = { ...old };
				delete next.compactAfterRatio;
				if (!isPresetMemory(next)) {
					say(zh ? "保留自定义 Blackhole 配置。要使用默认曲线，请手动检查阈值。" :
						"Custom Blackhole configuration retained. Review thresholds manually to use the default curve.", true);
					continue;
				}
				preview = zh ? "移除旧预设 compactAfterRatio: 1，恢复 Blackhole 上游压缩曲线。记忆配置不变。" :
					"Remove compactAfterRatio: 1 and restore Blackhole's upstream curve. Keep memory settings.";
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
