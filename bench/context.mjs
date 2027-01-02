// Audit a clean Astra Responses request, not the user's live session. No credentials,
// model calls, real MCP servers or changes to the user's Pi configuration.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { JSON_PATCHES } from "../src/manifest.ts";
import { mattFiles } from "../src/matt-skills.ts";

const root = resolve(import.meta.dirname, "..");
const read = file => readFileSync(join(root, file), "utf8");
const cli = join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js");
const template = JSON.parse(read("templates/models.json")).providers["openai-proxy"];
const model = template.models.find(m => m.id === "gpt-6.3-astra");
const full = [root];
const catalog = mattFiles();
const chrome = JSON_PATCHES.find(p => p.id === "mcp.json").patch.mcpServers["chrome-devtools"].description;
const termius = read("extensions/termius.ts").match(/"(Termius SSH\/SFTP:[^"]+)"/)?.[1];
assert.ok(chrome && termius);

// Same namespace descriptions and exposure as the preset. Only a dummy handshake
// and tools/list; never launch a browser or an SSH client.
const stub = `require('node:readline').createInterface({input:process.stdin}).on("line", line => {
  const {id,method,params} = JSON.parse(line);
  if (id === undefined) return;
  const result = method === "initialize"
    ? {protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:"stub",version:"1"}}
    : {tools:[{name:"probe",inputSchema:{type:"object",properties:{}}}]};
  console.log(JSON.stringify({jsonrpc:"2.0",id,result}));
})`;
const mcp = description => ({ command: process.execPath, args: ["-e", stub], exposure: "codemode", description });
const both = { "chrome-devtools": mcp(chrome), termius: mcp(termius) };

let request, enableWeb;
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  request = JSON.parse(raw);
  const item = enableWeb
    ? { type: "function_call", id: "fc_enable", call_id: "call_enable", name: "web_enable", arguments: "{}" }
    : { type: "message", id: "msg_local", role: "assistant", content: [{ type: "output_text", text: "ok" }] };
  enableWeb = false;
  const events = [
    { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response: { id: "resp_local", output: [item], status: "completed" } },
  ];
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
});
const home = mkdtempSync(join(tmpdir(), "pi-context-"));
const cwd = join(home, "workspace");
const dir = join(home, "agent");
const save = (file, value) => writeFileSync(join(dir, file), JSON.stringify(value));
async function capture(label, packages, { args = [], servers, skill, rpc = false } = {}) {
  mkdirSync(join(dir, "pi-preset"), { recursive: true });
  mkdirSync(join(dir, "termius-mcp"), { recursive: true });
  save("termius-mcp/config.json", { enabled: false });
  save("settings.json", { packages });
  if (servers) save("mcp.json", { mcpServers: servers });
  save("models.json", { providers: { "openai-proxy": {
    api: "openai-responses", apiKey: "fixture", baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    compat: template.compat, models: [model],
  } } });
  request = undefined;
  enableWeb = label === "web:enabled";
  const prompt = skill ? `/skill:${skill} probe` : "probe";
  const proc = promisify(execFile)(process.execPath, [cli, "--no-context-files", "--no-session", "--model", `openai-proxy/${model.id}`,
    "--thinking", "high", ...args, ...(servers ? [] : ["--no-mcp"]), ...(rpc ? ["--mode", "rpc"] : ["-p", prompt])],
  { cwd, timeout: 30000, env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    PI_CODING_AGENT_DIR: dir, PI_SKIP_VERSION_CHECK: "1", PI_PRESET_KEEPWARM: "off", PI_PRESET_LANG: "zh" } });
  if (rpc) {
    createInterface({ input: proc.child.stdout }).on("line", line => {
      if (JSON.parse(line).type === "agent_settled") proc.child.stdin.end();
    });
    proc.child.stdin.write(JSON.stringify({ type: "prompt", message: prompt }) + "\n");
  } else proc.child.stdin.end();
  const result = await proc;
  assert.doesNotMatch(result.stderr, /failed to load|extension error|conflict/i, label);
  assert.equal(request?.model, model.id, label);
  const { instructions, tools, input } = request;
  const names = [...(tools ?? []), ...input.flatMap(m => m.tools ?? [])].map(t => t.name);
  assert.ok(names.includes("read"), label);
  if (label === "web:enabled") {
    for (const name of ["web_search", "fetch_content", "source_check", "get_search_content"]) assert.ok(names.includes(name), name);
  }
  if (skill) assert.ok(JSON.stringify(input).includes(`name=\\"${skill}\\"`), skill);
  if (servers) {
    assert.ok(names.includes("codemode"), label);
    for (const key of Object.keys(servers)) {
      const namespace = `mcp__${key.replaceAll("-", "_")}`;
      assert.equal(input.filter(m => typeof m.content === "string" && m.content.includes(namespace)).length, 1, `${label}: ${namespace}`);
    }
  }
  if (label.startsWith("full")) {
    for (const name of ["apply_patch", "bash", "read", "web_enable", "fffind", "ffgrep", "recall", "todo", "subagent"]) {
      assert.ok(names.includes(name), `${label}: missing ${name}: ${names.join(",")}`);
    }
    assert.equal(names.includes("ask_user_question"), rpc, label);
    assert.equal(names.length, new Set(names).size, label);
    assert.deepEqual(request.prompt_cache_options, { ttl: "30m" });
  }
  const mattIndex = input.some(m => m.role === "developer" && typeof m.content === "string" && m.content.includes("<name>codebase-design</name>"));
  assert.equal(mattIndex, packages === full || label === "native:matt", label);
  if (label === "full:project") assert.ok(!JSON.stringify(input).includes("preset-upstream"), "manual review skill leaked into the prompt");
  if (label === "full:project") assert.ok(!JSON.stringify(input).includes("preset-upstream"), "manual review skill leaked into the prompt");
  console.log(JSON.stringify({ label, instructions, tools, input, cache: request.prompt_cache_options })
    .replaceAll(JSON.stringify(home).slice(1, -1), "/tmp/audit")
    .replaceAll(JSON.stringify(root).slice(1, -1), "/preset"));
  rmSync(dir, { recursive: true, force: true });
}

try {
  mkdirSync(cwd);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  await capture("native", []);
  await capture("full", full);
  await capture("full:rpc", full, { rpc: true });
  await capture("full:rpc-both", full, { rpc: true, servers: both });
  await capture("web:enabled", full, { rpc: true, servers: both });
  await capture("ask:rpc", [{ source: root, extensions: ["node_modules/@juicesharp/rpiv-ask-user-question/index.ts"], skills: [], prompts: [] }], { rpc: true });
  for (const path of JSON.parse(read("package.json")).pi.extensions) {
    const entries = path === "./extensions"
      ? readdirSync(join(root, path)).filter(f => f.endsWith(".ts")).map(f => `extensions/${f}`)
      : [path.slice(2)];
    for (const entry of entries) await capture(entry, [{ source: root, extensions: [entry], skills: [], prompts: [] }]);
  }
  await capture("native:codemode", [], { args: ["--tools", "+codemode"] });
  await capture("native:chrome", [], { servers: { "chrome-devtools": both["chrome-devtools"] } });
  await capture("native:termius", [], { servers: { termius: both.termius } });
  await capture("native:both", [], { servers: both });
  await capture("full:both", full, { servers: both });
  await capture("full:project", full, { args: ["--skill", join(root, ".pi/skills/preset-upstream")] });
  // Same upstream files, but let Pi honor each author's invocation flags.
  await capture("native:matt", [], { args: [...catalog.values()].flatMap(file => ["--skill", file]) });
  for (const name of catalog.keys()) await capture(`skill:${name}`, full, { skill: name });
} finally {
  server.close();
  rmSync(home, { recursive: true, force: true });
}
