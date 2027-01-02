import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { connect } from "node:net";
import { test } from "node:test";
import { hostKeyPrompt } from "../../src/termius/host-keys.ts";
import { messages } from "../../src/termius/messages.ts";

test("no SSH key approval channel in background or RPC sessions", async () => {
	for (const ctx of [{ mode: "print", hasUI: false }, { mode: "rpc", hasUI: true }] as const) {
		assert.equal(await hostKeyPrompt(ctx, async () => assert.fail()), undefined);
	}
});

test("only authenticated handshakes prompt, and each reply is bound to the exact request", async (t) => {
	const m = messages();
	let index = 0;
	const titles: string[] = [];
	const bridge = await hostKeyPrompt({ mode: "tui", hasUI: true }, async (title, choices) => {
		titles.push(title);
		assert.deepEqual(choices, [m.deny, m.keyOnce, m.keyReplace]);
		return choices[index++];
	});
	assert.ok(bridge);
	t.after(() => bridge.close());
	const [port, secret] = bridge.env.TERMIUS_KEY_PROMPT.split(":");
	const sign = (value: string) => createHmac("sha256", secret!).update(value).digest("hex");
	async function ask(body: string, signature: string) {
		const socket = connect(Number(port), "127.0.0.1");
		socket.write(`${signature} ${body}\n`);
		let reply = "";
		for await (const chunk of socket) reply += chunk;
		return reply;
	}
	const details = { label: "bastion\n", host: "[gateway]:2222", jump: true, previous: "SHA256:old", current: "SHA256:new" };
	assert.equal(await ask(JSON.stringify(details), sign("different")), "");
	assert.equal(titles.length, 0);
	for (const decision of ["deny", "once", "replace", "deny"]) {
		const body = JSON.stringify({ ...details, nonce: index });
		assert.equal(await ask(body, sign(body)), `${decision}:${sign(`${decision}:${body}`)}\n`);
	}
	assert.match(titles[0]!, /bastion� \(\[gateway\]:2222\)/);
	assert.ok(titles[0]!.includes(m.keyJump));
	assert.match(titles[0]!, /SHA256:old[^]*SHA256:new/);
});
