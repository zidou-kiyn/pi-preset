import { statSync } from "node:fs";
import { createRequire } from "node:module";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { currentLang, type Lang } from "./i18n.ts";
import { getMcpConfigPath } from "./paths.ts";
import { bundledStoreDir } from "./skills-store/catalog.ts";

const resolve = createRequire(import.meta.url).resolve;

export function healthMenu(lang: Lang = currentLang()) {
	return lang === "zh"
		? { value: "health", label: "环境健康检查", description: "只读检查 Pi、FFF、工具、技能和 MCP。不联网，不读取凭据。" }
		: { value: "health", label: "Environment health", description: "Check Pi, FFF, tools, skills and MCP locally. No writes, network or credential reads." };
}

function available(probe: () => boolean): boolean {
	try {
		return probe();
	} catch {
		return false;
	}
}

// Resolve files without loading native code, starting servers or parsing MCP secrets.
function nativeFff(): boolean {
	const base = `@ff-labs/fff-bin-${process.platform}-${process.arch}`;
	const suffixes = process.platform === "linux" ? ["-gnu", "-musl"] : [""];
	const local = createRequire(resolve("@ff-labs/fff-node"));
	return suffixes.some((suffix) => available(() => statSync(local.resolve(base + suffix)).isFile()));
}

export function checkHealth(
	pi: Pick<ExtensionAPI, "getAllTools" | "getCommands">,
	version: string,
	lang: Lang = currentLang(),
) {
	const zh = lang === "zh";
	const lines: string[] = [];
	let warning = false;
	function check(ok: boolean, label: string, hint: string) {
		if (!ok) warning = true;
		lines.push(`${ok ? "✓" : "!"} ${label}${ok ? "" : ` — ${hint}`}`);
	}
	const safeVersion = /^\d+\.\d+\.\d+$/.test(version) ? version : "?";
	const [major, minor] = safeVersion.split(".").map(Number);
	check(major === 1 && minor! >= 12, `Pi ${safeVersion}`, zh ? "请核对兼容性，测试基线为 1.12.0" : "Verify compatibility; tested baseline: 1.12.0");
	check(available(nativeFff), zh ? "FFF 原生库文件" : "FFF native library file", zh ? "检查当前平台的可选依赖" : "Check platform-specific optional dependencies");
	const reload = zh ? "检查扩展加载情况并重启 Pi" : "Check extension loading and restart Pi";
	let tools = new Set<string>();
	let commands = new Set<string>();
	try {
		tools = new Set(pi.getAllTools().map(({ name }) => name));
	} catch { /* Missing APIs are reported as failed checks, never raw errors. */ }
	try {
		commands = new Set(pi.getCommands().map(({ name }) => name));
	} catch { /* Continue with the remaining local checks. */ }
	for (const name of ["fffind", "ffgrep", "apply_patch", "bash", "bash_bg", "jobs", "monitor", "agent_bg", "read", "skills", "todo", "codemode"]) {
		check(tools.has(name), `${zh ? "工具" : "Tool"}: ${name}`, reload);
	}
	check(commands.has("skills"), zh ? "技能管理 /skills" : "Skill manager /skills", reload);
	check(available(() => statSync(bundledStoreDir()).isDirectory()), zh ? "内置技能目录" : "Bundled skills directory", reload);
	check(commands.has("mcp"), "MCP /mcp", reload);
	check(available(() => statSync(resolve("chrome-devtools-mcp/package.json")).isFile()),
		"Chrome DevTools MCP", zh ? "重新安装预设依赖" : "Reinstall preset dependencies");
	check(available(() => statSync(getMcpConfigPath()).isFile()), "MCP mcp.json", zh ? "检查配置文件是否存在" : "Check config file presence");
	const count = [...tools].filter((name) => name.startsWith("mcp__")).length;
	lines.push(`${zh ? "已注册 MCP 工具" : "Registered MCP tools"}: ${count}`);
	lines.push(zh ? "仅检查本地文件和注册状态，未连接 MCP 服务。" : "Local files and registrations only; MCP connectivity not tested.");
	return { text: lines.join("\n"), warning };
}
