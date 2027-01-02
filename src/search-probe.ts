import type { Api, Model } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";

// pi-web-access/openai-search.ts: resolveProviderResponsesUrl (non-Codex only).
function endpoint(base: string): URL | undefined {
	if (!URL.canParse(base) || !/^https?:\/\/[^/]/i.test(base) || /[\s\\?#@]/.test(base)) return;
	const url = new URL(base);
	const local = ["localhost", "[::1]", "127.0.0.1"].includes(url.hostname);
	if (url.protocol !== "https:" && !local) return;
	if (/(?:^|\.)(?:chatgpt\.com|azure\.com|invalid)\.?$/i.test(url.hostname)) return;
	const path = url.pathname.replace(/\/+$/, "");
	if (/codex|oauth|backend-api|\/(?:chat\/completions|messages|embeddings|completions)$/i.test(path)) return;
	url.pathname = path.endsWith("/responses") ? path : `${path || "/v1"}/responses`;
	return url;
}

export function canProbeSearch(model: Model<Api>): boolean {
	return model.api === "openai-responses" && !!model.provider.trim() && !!model.id.trim()
		&& !/codex|oauth/i.test(model.provider + "/" + model.id) && !!endpoint(model.baseUrl);
}

// openaiSearchModel overrides the payload id, not pi-web-access's credential model.
export function credentialModel(models: Model<Api>[], provider: string) {
	const candidates = models.filter(m => m.provider === provider && !/(^|-)(pro|ultra)(-|$)/.test(m.id))
		.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
	return candidates.find(m => m.id.includes("luna"))
		?? candidates.find(m => /^gpt-\d+(\.\d+)?$/.test(m.id))
		?? candidates.find(m => /^gpt-\d/.test(m.id)) ?? candidates[0];
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

function verified(response: unknown, items: unknown[] = []): boolean {
	if (!record(response) || response.error || response.status !== "completed") return false;
	const output: unknown[] = Array.isArray(response.output) && response.output.length ? response.output : items;
	return output.some(item => record(item) && item.type === "web_search_call" && item.status === "completed")
		&& output.some(item => record(item) && item.type === "message" && item.role === "assistant"
			&& Array.isArray(item.content) && item.content.some((part: unknown) => record(part)
				&& part.type === "output_text" && typeof part.text === "string" && part.text.trim()));
}

function verifiedStream(text: string): boolean {
	const items: unknown[] = [];
	let final: unknown;
	for (const block of text.replace(/\r\n?/g, "\n").split("\n\n")) {
		const data = block.split("\n").filter(line => line.startsWith("data:"))
			.map(line => line.slice(5).trimStart()).join("\n");
		if (!data || data === "[DONE]") continue;
		const event: unknown = JSON.parse(data);
		if (!record(event) || event.error || ["error", "response.failed", "response.incomplete"].includes(String(event.type))) return false;
		if (event.type === "response.output_item.done") items.push(event.item);
		if (event.type === "response.completed" || event.type === "response.done") final = event.response;
	}
	return verified(final, items);
}

async function checkBody(response: Response): Promise<boolean> {
	const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
	if (!response.ok || !response.body || (type !== "application/json" && type !== "text/event-stream")) return false;
	const reader = response.body.getReader();
	const decoder = new TextDecoder("utf-8", { fatal: true });
	let remaining = 512 * 1024;
	let text = "";
	for (;;) {
		const chunk = await reader.read();
		if (chunk.done) break;
		remaining -= chunk.value.byteLength;
		if (remaining < 0) return false;
		text += decoder.decode(chunk.value, { stream: true });
	}
	text += decoder.decode();
	return type === "application/json" ? verified(JSON.parse(text)) : verifiedStream(text);
}

/** Caller owns consent. Never return or log provider data, including exception messages. */
export async function probeSearch(ctx: ExtensionCommandContext, model: Model<Api>): Promise<boolean> {
	const controller = new AbortController();
	try {
		if (!canProbeSearch(model)) return false;
		const registry = ctx.modelRegistry;
		const preferred = credentialModel(registry.getAll(), model.provider);
		const selected = endpoint(model.baseUrl);
		if (!preferred || !canProbeSearch(preferred) || !selected || endpoint(preferred.baseUrl)?.href !== selected.href
			|| registry.isUsingOAuth(preferred)) return false;
		const auth = await registry.getApiKeyAndHeaders(preferred);
		if (!auth.ok || !auth.apiKey || /\s|^[^.]+\.[^.]+\./.test(auth.apiKey)) return false;
		const url = endpoint(auth.baseUrl ?? preferred.baseUrl);
		if (!url || url.origin !== selected.origin) return false;
		const headers = new Headers();
		for (const [name, value] of Object.entries(auth.headers ?? {})) {
			if (value == null || /^(x-opencode-session|x-opencode-client)$/i.test(name)) continue;
			if (name.toLowerCase() === "authorization" && value === `Bearer ${auth.apiKey}`) continue;
			if (/^(host|cookie|authorization|proxy-authorization|chatgpt-account-id|x-forwarded-.*)$/i.test(name)) return false;
			headers.set(name, value);
		}
		headers.set("Authorization", `Bearer ${auth.apiKey}`);
		headers.set("Content-Type", "application/json");
		headers.set("OpenAI-Beta", "responses=experimental");
		const response = await fetch(url, {
			method: "POST", headers, redirect: "error", credentials: "omit",
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
			body: JSON.stringify({
				model: model.id, store: false, stream: true, max_output_tokens: 850,
				input: [{ role: "user", content: [{ type: "input_text", text: "Search the web for the title of RFC 9110. Reply with the title only." }] }],
				tools: [{ type: "web_search" }], tool_choice: "required", include: ["web_search_call.action.sources"],
			}),
		});
		return await checkBody(response);
	} catch {
		return false;
	} finally {
		controller.abort();
	}
}
