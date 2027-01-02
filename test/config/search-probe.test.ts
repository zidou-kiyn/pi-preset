import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { test, type TestContext } from "node:test";
import type { Api, Model } from "@earendil-works/pi-ai";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { canProbeSearch, probeSearch } from "../../src/search-probe.ts";

const call = { type: "web_search_call", status: "completed" };
const message = { type: "message", role: "assistant", content: [{ type: "output_text", text: "HTTP Semantics" }] };
const success = { status: "completed", output: [call, message] };

async function listen(t: TestContext, handler: RequestListener) {
	const server = createServer(handler).listen(0, "127.0.0.1");
	t.after(() => {
		server.close();
		server.closeAllConnections();
	});
	await once(server, "listening");
	const address = server.address();
	assert.ok(address && typeof address !== "string");
	return `http://127.0.0.1:${address.port}`;
}

function fixture(baseUrl: string) {
	const model: Model<Api> = {
		provider: "relay", api: "openai-responses", baseUrl, id: "gpt-6.3-astra", name: "Astra",
		input: ["text"], reasoning: false, contextWindow: 8192, maxTokens: 1024,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
	};
	const auth = { ok: true as const, apiKey: "fake", headers: { "x-test": "ok" }, baseUrl };
	const requested: Model<Api>[] = [];
	const registry = {
		getAll: () => [{ ...model, provider: "other" }, model, { ...model, id: "gpt-6-luna" }],
		isUsingOAuth: (): boolean => false,
		async getApiKeyAndHeaders(selected: Model<Api>) {
			requested.push(selected);
			return auth;
		},
	} satisfies Pick<ExtensionCommandContext["modelRegistry"], "getAll" | "isUsingOAuth" | "getApiKeyAndHeaders">;
	const ctx = { modelRegistry: registry } as unknown as ExtensionCommandContext;
	return { model, ctx, registry, auth, requested };
}

test("only eligible Responses endpoints", () => {
	const { model } = fixture("https://relay.example");
	assert.ok(canProbeSearch(model));
	for (const baseUrl of ["http://relay.example", "https://user:pass@relay.example", "https://relay.example/chat/completions",
		"https://chatgpt.com/backend-api", "https://relay.example/?key=x", "file:///tmp", "http://localhost.example"]) {
		assert.equal(canProbeSearch({ ...model, baseUrl }), false);
	}
	assert.equal(canProbeSearch({ ...model, provider: "openai-codex" }), false);
	assert.equal(canProbeSearch({ ...model, api: "openai-completions" }), false);
});

test("one fixed public query per probe, upstream credential selection and URL rules", async t => {
	const paths: string[] = [];
	const origin = await listen(t, async (req, res) => {
		paths.push(req.url!);
		assert.equal(req.method, "POST");
		assert.equal(req.headers.authorization, "Bearer fake");
		assert.equal(req.headers["x-test"], "ok");
		let raw = "";
		for await (const chunk of req) raw += chunk;
		const body = JSON.parse(raw);
		assert.equal(body.model, "gpt-6.3-astra");
		assert.equal(body.store, false);
		assert.equal(body.tool_choice, "required");
		assert.deepEqual(body.tools, [{ type: "web_search" }]);
		assert.equal(body.input.length, 1);
		assert.match(body.input[0].content[0].text, /RFC 9110/);
		res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(success));
	});
	for (const path of ["", "/custom///", "/v2/responses/"]) {
		const { ctx, model, auth, requested } = fixture(origin);
		auth.baseUrl += path;
		assert.equal(await probeSearch(ctx, model), true);
		assert.deepEqual(requested.map(m => [m.provider, m.id]), [["relay", "gpt-6-luna"]]);
	}
	assert.deepEqual(paths, ["/v1/responses", "/custom/responses", "/v2/responses"]);
});

test("require completed search and answer in JSON or terminal SSE", async t => {
	let payload = "";
	let type = "application/json";
	const origin = await listen(t, (_, res) => {
		res.writeHead(200, { "Content-Type": type });
		res.write(payload.slice(0, 12));
		res.end(payload.slice(12));
	});
	const { ctx, model } = fixture(origin);
	for (const output of [[message], [call], [{ ...call, status: "failed" }, message]]) {
		payload = JSON.stringify({ ...success, output });
		assert.equal(await probeSearch(ctx, model), false);
	}
	payload = JSON.stringify({ ...success, padding: "x".repeat(600_000) });
	assert.equal(await probeSearch(ctx, model), false);
	type = "text/event-stream; charset=utf-8";
	payload = [call, message].map(item => `data: ${JSON.stringify({ type: "response.output_item.done", item })}\r\n\r\n`).join("");
	assert.equal(await probeSearch(ctx, model), false);
	payload += 'data: {"type":"response.completed","response":{"status":"completed"}}\n\ndata: [DONE]\n\n';
	assert.equal(await probeSearch(ctx, model), true);
	payload = 'data: {"type":"response.failed"}\n\n' + payload;
	assert.equal(await probeSearch(ctx, model), false);
});

test("reject OAuth, JWT, changed origin and redirects without fallback", async t => {
	let hits = 0;
	const other = await listen(t, (_, res) => { hits++; res.end(); });
	const origin = await listen(t, (_, res) => {
		hits++;
		res.writeHead(307, { Location: other }).end();
	});
	const { ctx, model, registry, requested, auth } = fixture(origin);
	registry.isUsingOAuth = () => true;
	assert.equal(await probeSearch(ctx, model), false);
	assert.equal(requested.length, 0);
	registry.isUsingOAuth = () => false;
	auth.apiKey = "a.b.c";
	assert.equal(await probeSearch(ctx, model), false);
	auth.apiKey = "fake";
	auth.baseUrl = other;
	assert.equal(await probeSearch(ctx, model), false);
	assert.equal(hits, 0);
	auth.baseUrl = origin;
	assert.equal(await probeSearch(ctx, model), false);
	assert.equal(hits, 1);
});
