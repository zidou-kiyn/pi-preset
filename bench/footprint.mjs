// Use trusted local package checkouts only. No package installation, no paid model.
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const root = resolve(import.meta.dirname, "..");
const home = mkdtempSync(join(tmpdir(), "pi-footprint-"));
const extras = process.argv.slice(2).map(p => resolve(p));
const groups = [
  ["native", []],
  ["preset", [root]], ...extras.map(p => [p, [root, p]]),
];
if (extras.length > 1) groups.push(["all", [root, ...extras]]);
let body;
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  body = JSON.parse(raw);
  res.writeHead(200, { "content-type": "text/event-stream" });
  const event = { id: "local", object: "chat.completion.chunk", model: "fixture", created: 1,
    choices: [{ index: 0, delta: { role: "assistant", content: "ok" }, finish_reason: "stop" }] };
  res.end(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
try {
  for (const [i, [label, packages]] of groups.entries()) {
    const cwd = join(home, String(i));
    const dir = join(cwd, "agent");
    mkdirSync(join(dir, "termius-mcp"), { recursive: true });
    writeFileSync(join(dir, "termius-mcp/config.json"), '{"enabled":false}');
    writeFileSync(join(dir, "settings.json"), JSON.stringify({ packages }));
    writeFileSync(join(dir, "models.json"), JSON.stringify({ providers: { local: {
      api: "openai-completions", apiKey: "fixture", baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
      models: [{ id: "fixture", name: "fixture", contextWindow: 128000, maxTokens: 1024 }],
    } } }));
    body = undefined;
    const proc = promisify(execFile)(process.execPath, [join(root, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
      "--no-mcp", "--no-session", "--model", "local/fixture", "-p", "probe"], {
      cwd, timeout: 30000, env: { HOME: cwd, USERPROFILE: cwd, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        PI_CODING_AGENT_DIR: dir, PI_SKIP_VERSION_CHECK: "1", PI_PRESET_KEEPWARM: "off", PI_PRESET_LANG: "zh" },
    });
    proc.child.stdin.end();
    const result = await proc;
    if (!body || /failed to load|extension error|conflict/i.test(result.stderr)) throw Error(`Load failure for ${label}: ${result.stderr}`);
    const tools = body.tools ?? [];
    const names = tools.map(t => t.function.name);
    const system = body.messages.filter(m => ["system", "developer"].includes(m.role));
    if (label === "preset") {
      const prompt = JSON.stringify(system);
      if (!names.includes("subagent") || !prompt.includes("<name>codebase-design</name>") ||
          prompt.includes("<name>grill-me</name>")) throw Error("Default package not loaded as expected");
    }
    const length = role => body.messages.filter(m => m.role === role)
      .reduce((sum, m) => sum + (typeof m.content === "string" ? m.content : m.content.map(c => c.text).join("")).length, 0);
    console.log(JSON.stringify({ label, tools: names.length, names, duplicates: names.length - new Set(names).size,
      systemChars: length("system") + length("developer"), userChars: length("user"), toolChars: JSON.stringify(tools).length }));
  }
} finally {
  server.close();
  rmSync(home, { recursive: true, force: true });
}
