// Real Pi CLI + a loopback-only fake provider. No existing agent settings, tokens or paid requests.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { createInterface } from "node:readline";

const root = resolve(import.meta.dirname, "..");
// A production installation can omit the host SDK. Run it with the test host.
const target = process.argv[2] ? resolve(process.argv[2]) : root;
const home = mkdtempSync(join(tmpdir(), "pi-preset-smoke-"));
const cwd = join(home, "project");
const agent = join(home, "agent");
mkdirSync(cwd);
mkdirSync(agent);
writeFileSync(join(cwd, "!file with spaces.ts"), "export const probe = 1;\n");
const env = {
  HOME: home, USERPROFILE: home, PATH: `${join(root, "node_modules", ".bin")}${delimiter}${process.env.PATH}`,
  PI_CODING_AGENT_DIR: agent, PI_SKIP_VERSION_CHECK: "1",
  PI_PRESET_LANG: "zh",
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
  const transcript = JSON.stringify(body.messages);
  if (transcript.includes("parent-scout-probe") && !body.messages.some(m => m.role === "tool")) {
    const tool = { index: 0, id: "call_scout", type: "function", function: { name: "subagent",
      arguments: JSON.stringify({ agent: "scout", task: "child-scout-probe", model: "smoke/fixture",
        context: "fresh", async: false, output: false, timeoutMs: 15000 }) } };
    res.end(event({ role: "assistant", tool_calls: [tool] }, null) + event({}, "tool_calls") + "data: [DONE]\n\n");
    return;
  }
  if (transcript.includes("child-scout-probe") && !transcript.includes("parent-scout-probe")) {
    delta.content = "scout-returned";
  }
  if (calls.length <= 2) {
    const find = calls.length === 1;
    const tool = { index: 0, id: `call_${calls.length}`, type: "function",
      function: { name: find ? "fffind" : "read", arguments: JSON.stringify(find ? { pattern: "spaces" } : { path: "!file with spaces.ts" }) } };
    res.end(event({ role: "assistant", tool_calls: [tool] }, null) + event({}, "tool_calls") + "data: [DONE]\n\n");
  } else {
    res.end(event(delta, null) + event({}, "stop") + "data: [DONE]\n\n");
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
try {
  writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { smoke: {
    api: "openai-completions", apiKey: "fixture", baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    models: [
      { id: "fixture", name: "fixture", contextWindow: 128000, maxTokens: 1024 },
    ],
  }, "sample-relay": {
    api: "openai-responses", apiKey: "fixture", baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    models: ["gpt-6-luna", "gpt-6.2-sol"].map(id => ({ id, name: id, reasoning: true, contextWindow: 128000, maxTokens: 2048 })),
  } } }));
  await pi("install", target);
  for (const command of ["普通问题", "/skill:grill-me 方案", "/skill:grill-with-docs 方案"]) {
    const { stdout, stderr } = await pi("--mode", "json", "--no-session", "--model", "smoke/fixture", "-p", command);
    assert.doesNotMatch(stderr, /Host-provided extension packages must be declared in peerDependencies/);
    assert.match(stdout, /"stopReason":"stop"/);
  }
  assert.equal(calls.length, 5);
  assert.ok(calls[1].messages.some(m => m.role === "tool" && JSON.stringify(m).includes("!file with spaces.ts")), "FFF returns literal paths");
  assert.ok(calls[2].messages.some(m => m.role === "tool" && JSON.stringify(m).includes("export const probe = 1")), "native read works");
  const names = calls[0].tools.map(t => t.function.name);
  assert.equal(names.length, new Set(names).size);
  for (const name of ["bash", "edit", "read", "web_search", "write", "ffgrep", "fffind", "subagent", "todo",
    "source_check", "fetch_content", "get_search_content", "recall"]) assert.ok(names.includes(name), name);
  assert.ok(!names.includes("ask_user_question"), "no dialogs in print mode");
  const memory = join(agent, "pi-blackhole/pi-blackhole-config.json");
  assert.deepEqual(JSON.parse(readFileSync(memory)), { memory: false });
  const custom = '{"memory":false,"recallResponseMaxChars":32000}';
  writeFileSync(memory, custom);
  for (const [i, body] of calls.entries()) {
    const text = JSON.stringify(body.messages);
    assert.doesNotMatch(text, /working-style|<preset-role>|git-conventions|<name>grill-me</);
    assert.match(text, /<name>codebase-design</);
    assert.match(text, /council-mode/);
    assert.equal(text.includes("give your recommended answer"), i >= 3, `grilling at ${i}`);
    // The native index contains the path every turn, but not the skill body.
    assert.equal(text.includes("# Domain Modeling"), i === 4, `domain-modeling at ${i}`);
  }
  await pi("--no-session", "--model", "smoke/fixture", "-p", "parent-scout-probe");
  const answer = calls.at(-1).messages.find(m => m.role === "tool");
  assert.match(JSON.stringify(answer) ?? "", /scout-returned/, "fresh upstream scout returns its result to the parent");
  // An installed user skill remains discoverable alongside the manual commands.
  mkdirSync(join(agent, "skills", "local-check"), { recursive: true });
  writeFileSync(join(agent, "skills", "local-check", "SKILL.md"),
    "---\nname: local-check\ndescription: Preserve my personal skill.\n---\nLocal test.");
  await pi("--no-mcp", "--no-session", "--model", "smoke/fixture",
    "-p", "/skill:grill-me 方案");
  const personal = JSON.stringify(calls.at(-1).messages);
  assert.match(personal, /give your recommended answer/);
  assert.match(personal, /Preserve my personal skill/);
  assert.match(personal, /<name>codebase-design</);
  assert.doesNotMatch(personal, /<name>grill-me<|<working-style>/);
  // Maintainer instructions belong to this checkout, never the installed user's default prompt.
  await pi("--no-session", "--model", "smoke/fixture", "--skill", join(root, ".pi/skills/preset-upstream"),
    "-p", "/skill:preset-upstream review 123");
  const review = calls.at(-1).messages;
  assert.ok(review.some(m => m.role === "user" && JSON.stringify(m.content).includes("automation/upstream")));
  assert.ok(!review.some(m => m.role !== "user" && JSON.stringify(m.content).includes("preset-upstream")));
  const settings = join(agent, "settings.json");
  writeFileSync(settings, JSON.stringify({
    ...JSON.parse(readFileSync(settings, "utf8")),
    compaction: { enabled: true, keepRecentTokens: 128, reserveTokens: 4096 },
  }));
  const rpc = promisify(execFile)(process.execPath, [
    join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
    "--mode", "rpc", "--no-session", "--model", "smoke/fixture",
  ], { cwd, env, timeout: 20000 });
  const lines = createInterface({ input: rpc.child.stdout });
  const send = payload => rpc.child.stdin.write(JSON.stringify(payload) + "\n");
  const started = calls.length;
  const choices = [];
  let commands, compacted, turns = 0;
  lines.on("line", line => {
    const event = JSON.parse(line);
    if (event.id === "commands") {
      commands = event.data?.commands.map(c => c.name);
      send({ type: "prompt", id: "capabilities", message: "/pi-preset capabilities" });
    } else if (event.type === "extension_ui_request" && event.method === "select") {
      choices.push(event.options);
      send({ type: "extension_ui_response", id: event.id, cancelled: true });
    } else if (event.id === "capabilities") {
      send({ type: "prompt", message: "Inspect the project and summarize.\n" + "File entry. ".repeat(500) });
    } else if (event.type === "agent_settled") {
      if (++turns === 1) send({ type: "prompt", message: "Check README.\n" + "Next item. ".repeat(120) });
      else send({ type: "compact", id: "compact" });
    } else if (event.id === "compact") {
      compacted = event;
      rpc.child.stdin.end();
    }
  });
  send({ type: "get_commands", id: "commands" });
  await rpc;
  assert.ok(choices.some(options => options.some(s => s.includes("sample-relay/gpt-6-luna") && s.includes("gpt-6.2-sol"))), "model-aware memory");
  assert.ok(choices.some(options => options.includes("sample-relay/gpt-6-luna")), "hosted search candidate");
  assert.ok(calls[started].tools.some(t => t.function.name === "ask_user_question"));
  assert.ok(compacted?.success && compacted.data.summary, JSON.stringify(compacted)?.slice(0, 300));
  assert.equal(calls.length - started, 2, "two ordinary prompts, no additional summary or memory request");
  assert.ok(commands?.includes("skill:grill-me"));
  assert.ok(commands.includes("skill:code-review"));
  assert.ok(commands.includes("keepwarm"));
  for (const name of ["fff-mode", "blackhole", "blackhole-memory", "better-render", "skill:council-mode",
    "parallel-review", "parallel-research", "parallel-cleanup", "gather-context-and-clarify", "council", "review-loop"]) {
    assert.ok(commands.includes(name), name);
  }
  assert.equal(readFileSync(memory, "utf8"), custom);
  for (const removed of ["conductor", "stage", "skills", "bg", "skill:git-conventions"]) {
    assert.ok(!commands.includes(removed), removed);
  }
  console.log("Pi CLI/RPC: FFF, skills, scout, Ask registration, templates, Blackhole config and deterministic compaction passed");
} finally {
  server.close();
  rmSync(home, { recursive: true, force: true });
}
