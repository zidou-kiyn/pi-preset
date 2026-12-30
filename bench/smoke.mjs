// Real Pi CLI + a loopback-only fake provider. No existing agent settings, tokens or paid requests.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const root = resolve(import.meta.dirname, "..");
const home = mkdtempSync(join(tmpdir(), "pi-preset-smoke-"));
const cwd = join(home, "project");
const agent = join(home, "agent");
mkdirSync(cwd);
mkdirSync(agent);
writeFileSync(join(cwd, "!file with spaces.ts"), "export const probe = 1;\n");
const env = {
  HOME: home, USERPROFILE: home, PATH: process.env.PATH,
  PI_CODING_AGENT_DIR: agent, PI_SKIP_VERSION_CHECK: "1",
  PI_PRESET_KEEPWARM: "off", PI_PRESET_LANG: "zh",
};
if (process.platform === "win32") env.SystemRoot = process.env.SystemRoot;
const pi = (...args) => {
  const result = promisify(execFile)(process.execPath, [
    join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"), ...args,
  ], { cwd, env, timeout: 30000 });
  // Pi drains piped stdin before processing a prompt.
  result.child.stdin.end();
  return result;
};
const calls = [];
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  calls.push(body);
  const delta = { role: "assistant", content: "ok" };
  res.writeHead(200, { "content-type": "text/event-stream" });
  const event = (delta, finish_reason) => `data: ${JSON.stringify({
    id: "local", object: "chat.completion.chunk", created: 1, model: "fixture",
    choices: [{ index: 0, delta, finish_reason }],
  })}\n\n`;
  if (calls.length === 1) {
    const tool = { index: 0, id: "call_1", type: "function",
      function: { name: "fffind", arguments: JSON.stringify({ pattern: "spaces" }) } };
    res.end(event({ role: "assistant", tool_calls: [tool] }, null) + event({}, "tool_calls") + "data: [DONE]\n\n");
  } else {
    res.end(event(delta, null) + event({}, "stop") + "data: [DONE]\n\n");
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
try {
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { smoke: {
    api: "openai-completions", apiKey: "fixture", baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    models: [{ id: "fixture", name: "fixture", contextWindow: 128000, maxTokens: 1024 }],
  } } }));
  await pi("install", root);
  for (const command of ["普通问题", "/skill:grill-me 方案", "/skill:grill-with-docs 方案"]) {
    const { stdout } = await pi("--mode", "json", "--no-session", "--model", "smoke/fixture", "-p", command);
    assert.match(stdout, /"stopReason":"stop"/);
  }
  assert.equal(calls.length, 4);
  assert.ok(calls[1].messages.some(m => m.role === "tool" && JSON.stringify(m).includes("!file with spaces.ts")), "FFF returns literal paths");
  const tools = calls[0].tools.map(t => t.function.name);
  for (const name of ["fffind", "ffgrep", "todo", "bash", "bash_bg", "jobs", "monitor", "agent_bg", "skills", "web_search"]) {
    assert.ok(tools.includes(name), `missing ${name}`);
  }
  assert.ok(!tools.includes("ask_user_question"));
  // Upstream only activates url_context for supported fetch providers.
  assert.ok(!tools.includes("url_context"));
  for (const [i, body] of calls.entries()) {
    const text = JSON.stringify(body.messages);
    assert.ok(text.includes("Simplified Chinese"));
    assert.equal(text.includes("give your recommended answer"), i >= 2, `grilling at ${i}`);
    assert.equal(text.replaceAll("\\\\", "/").includes("domain-modeling/SKILL.md"), i === 3, `domain-modeling at ${i}`);
  }
  console.log("Pi CLI: local install, tool exposure, Git language and both interview commands passed");
} finally {
  server.close();
}
