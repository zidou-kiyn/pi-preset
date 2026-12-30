import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type Socket } from "node:net";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { messages } from "./messages.ts";

type Choice = "deny" | "once" | "replace";
type Prompt = (title: string, choices: string[], signal: AbortSignal) => Promise<string | undefined>;

/** Separate from MCP arguments and results: the SSH handshake waits for this UI only. */
export async function hostKeyPrompt(ctx: Pick<ExtensionContext, "hasUI" | "mode">, prompt: Prompt) {
	if (!ctx.hasUI || ctx.mode !== "tui") return;
	const secret = randomBytes(32).toString("hex");
	const sign = (message: string) => createHmac("sha256", secret).update(message).digest("hex");
	const clients = new Set<Socket>();

	async function answer(line: string, signal: AbortSignal): Promise<string> {
		const mac = line.slice(0, 64);
		const body = line.slice(65);
		if (!/^[a-f0-9]{64}$/.test(mac) || !timingSafeEqual(Buffer.from(mac), Buffer.from(sign(body)))) throw new Error("Invalid request");
		const { label, host, jump, previous, current } = JSON.parse(body);
		const clean = (s: string) => s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "�");
		const m = messages();
		const title = [
			m.keyChanged,
			`${jump ? m.keyJump : m.keyTarget}: ${clean(label)} (${clean(host)})`,
			`${m.keySaved}: ${previous}`,
			`${m.keyPresented}: ${current}`,
			m.keyWarning,
		].join("\n");
		const choice = await prompt(title, [m.deny, m.keyOnce, m.keyReplace], signal);
		const decision: Choice = choice === m.keyOnce ? "once" : choice === m.keyReplace ? "replace" : "deny";
		return `${decision}:${sign(`${decision}:${body}`)}\n`;
	}

	const server = createServer((socket) => {
		clients.add(socket);
		const abort = new AbortController();
		socket.on("close", () => {
			clients.delete(socket);
			abort.abort();
		});
		socket.on("error", () => socket.destroy());
		socket.setTimeout(3000, () => socket.destroy());
		let line = "";
		socket.setEncoding("utf8").on("data", (chunk) => {
			line += chunk;
			if (line.length > 8192) return socket.destroy();
			if (!line.includes("\n")) return;
			socket.removeAllListeners("data");
			socket.on("end", () => abort.abort());
			socket.setTimeout(120000);
			void answer(line.split("\n")[0]!, abort.signal).then(
				(reply) => socket.end(reply),
				() => socket.destroy(),
			);
		});
	});
	server.maxConnections = 32;
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	server.unref();
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("No local host key prompt");
	return {
		env: { TERMIUS_KEY_PROMPT: `${address.port}:${secret}` },
		close() {
			server.close();
			for (const socket of clients) socket.destroy();
		},
	};
}
