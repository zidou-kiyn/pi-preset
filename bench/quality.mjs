// Paid only with --live. The worker sees a disposable loopback endpoint,
// never the real provider credentials or the evaluator's hidden tests.
import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify, parseArgs } from "node:util";
import { tasks } from "./tasks.mjs";

const { values } = parseArgs({ options: {
  live: { type: "boolean" }, grade: { type: "string" }, model: { type: "string", default: "openai-proxy/gpt-6.3-astra" },
  thinking: { type: "string", default: "high" }, tasks: { type: "string", default: "multi,feature" },
  profiles: { type: "string", default: "native,preset" }, reps: { type: "string", default: "1" },
} });
const root = resolve(import.meta.dirname, "..");
const json = file => JSON.parse(readFileSync(file, "utf8"));
const profiles = { native: [], preset: ["/preset"] };
const names = values.profiles.split(","), jobs = values.tasks.split(",");
const reps = Number(values.reps);
if (!Number.isInteger(reps) || reps < 1 || reps > 5 || names.some(n => !Object.hasOwn(profiles, n)) ||
    jobs.some(j => !["multi", "feature"].includes(j))) throw Error("Invalid comparison");
if (values.live && values.grade) throw Error("Use --grade or --live, not both");
if (!values.live && !values.grade) {
  console.log("Dry run only. Use --live to spend model quota.", { names, jobs, reps, model: values.model, thinking: values.thinking });
  process.exit(0);
}
const run = values.grade ? resolve(values.grade) : mkdtempSync(join(tmpdir(), "pi-quality-"));
console.log(JSON.stringify({ run, model: values.model, thinking: values.thinking, reps, names, jobs }));
const npm = dirname(dirname(realpathSync(process.env.npm_execpath ?? join(dirname(process.execPath), "npm"))));
const resource = (src, dest) => ["--ro-bind", src, dest];
const common = ["--unshare-all", "--die-with-parent", ...resource("/usr", "/usr"), "--symlink", "usr/lib64", "/lib64",
  "--symlink", "usr/lib", "/lib", "--symlink", "usr/bin", "/bin", "--dev", "/dev", "--proc", "/proc",
  "--tmpfs", "/tmp", ...resource(process.execPath, "/runtime/node"), ...resource(npm, "/npm"),
  "--symlink", "/npm/bin/npm-cli.js", "/runtime/npm", "--chdir", "/work"];
const env = { PATH: "/runtime:/preset/node_modules/.bin:/usr/bin", HOME: "/tmp", LANG: "C.UTF-8",
  PI_CODING_AGENT_DIR: "/agent", PI_PRESET_LANG: "zh", PI_PRESET_KEEPWARM: "off", PI_SKIP_VERSION_CHECK: "1" };
const fixture = join(import.meta.dirname, "fixture");
function grade(work, file, task) {
  const r = spawnSync("bwrap", [...common, ...resource(work, "/work"), ...resource(join(fixture, "hidden"), "/hidden"),
    "node", "--test", "--test-reporter=tap", file], { env: { ...env, QUALITY_TASK: task }, timeout: 20000, encoding: "utf8" });
  const count = key => Number(r.stdout?.match(new RegExp(`^# ${key} (\\d+)`, "m"))?.[1] ?? -1);
  return { status: r.status, tests: count("tests"), passed: count("pass"), skipped: count("skipped"),
    failures: (r.stdout ?? "").split("\n").filter(l => /^not ok|invalid piped JSON/.test(l)).map(l => l.slice(0, 140)) };
}
function files(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const name = prefix + e.name;
    if (e.isSymbolicLink()) throw Error("Unexpected symlink in fixture");
    return e.isDirectory() ? files(join(dir, e.name), `${name}/`) : [name];
  }).sort();
}
async function trial(name, task, round) {
  const work = join(run, `${round}-${task.id}-${name}`), agent = join(run, `${round}-${task.id}-${name}-agent`);
  const evaluate = () => ({
    visible: grade(work, "test/unit/*.test.js", task.id),
    hidden: grade(work, `/hidden/${task.id === "multi" ? "multi" : "export"}.test.js`, task.id),
    edge: grade(work, "/hidden/quality.mjs", task.id),
    pipe: grade(work, "/hidden/pipe.mjs", task.id),
  });
  if (values.grade) {
    const results = evaluate();
    console.log(JSON.stringify({ name, task: task.id, round, ...results }));
    if (Object.values(results).some(r => r.status !== 0 || r.tests < 1 || r.skipped !== 0)) process.exitCode = 1;
    return;
  }
  const [provider, ...suffix] = values.model.split("/");
  const id = suffix.join("/");
  const config = json(join(process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi/agent"), "models.json")).providers[provider];
  const model = config?.models.find(m => m.id === id);
  if (!model || config.api !== "openai-responses" || config.headers || model.headers || model.baseUrl ||
      !config.apiKey || /^(?:!|command:|cmd:)/.test(config.apiKey)) throw Error("Requires a plain OpenAI Responses provider in models.json");
  const url = new URL(config.baseUrl.replace(/\/+$/, "") + "/responses");
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw Error("Expected HTTPS or loopback");
  const key = config.apiKey.startsWith("$") ? process.env[config.apiKey.slice(1)] : config.apiKey;
  if (!key) throw Error("No provider key");
  cpSync(join(fixture, "base"), work, { recursive: true });
  mkdirSync(join(agent, "termius-mcp"), { recursive: true });
  const nonce = randomUUID();
  let requests = 0, failure, tools;
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/v1/responses" || req.headers.authorization !== `Bearer ${nonce}`) {
        res.writeHead(403).end(); return;
      }
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      if (body.model !== id || ++requests > 28 || raw.length > 350000) throw Error("request guard");
      tools ??= body.tools?.length;
      const response = await fetch(url, { method: "POST", redirect: "error", body: raw, signal: AbortSignal.timeout(90000),
        headers: { "content-type": "application/json", authorization: `Bearer ${key}`, accept: "text/event-stream" } });
      if (!response.ok) throw Error(`provider HTTP ${response.status}`);
      res.writeHead(200, { "content-type": response.headers.get("content-type") || "text/event-stream" });
      for await (const chunk of response.body) res.write(chunk);
      res.end();
    } catch (error) {
      failure = error.message;
      if (!res.headersSent) res.writeHead(400);
      res.end("trial request stopped");
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    writeFileSync(join(agent, "settings.json"), JSON.stringify({ packages: profiles[name], retry: { enabled: false } }));
    writeFileSync(join(agent, "termius-mcp/config.json"), '{"enabled":false}');
    writeFileSync(join(agent, "models.json"), JSON.stringify({ providers: { [provider]: {
      api: config.api, apiKey: nonce, compat: config.compat, models: [model], baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    } } }));
    const started = Date.now();
    const child = promisify(execFile)("bwrap", [...common, "--share-net", "--bind", work, "/work", "--bind", agent, "/agent",
      ...["extensions", "src", "vendor", "skills-store", "templates", "node_modules", "package.json"].flatMap(f => resource(join(root, f), `/preset/${f}`)),
      "pi", "--no-session", "--no-mcp", "--no-context-files", "--mode", "json", "--model", values.model, "--thinking", values.thinking, "-p",
      task.prompt + "\n只在当前项目内修改，不联网、不安装、不委派、不用 git，不改数据、依赖或已有断言；本机已有 Node 和 npm。完成后运行测试，简短报告。",
    ], { env, maxBuffer: 24 * 1024 * 1024, timeout: 240000 });
    child.child.stdin.end();
    const output = await child.catch(e => e);
    const messages = output.stdout.split("\n").filter(l => l.startsWith("{")).map(l => JSON.parse(l))
      .filter(e => e.type === "message_end" && e.message.role === "assistant").map(e => e.message);
    if (failure || output.code || messages.at(-1)?.stopReason !== "stop") {
      throw Error(`${name} ${task.id}: ${failure ?? `CLI failed (${output.code}, ${requests} requests)`}`);
    }
    const sum = field => messages.reduce((n, m) => n + (m.usage?.[field] ?? 0), 0);
    const currentFiles = files(work);
    const changed = currentFiles.filter(path => {
      try { return !readFileSync(join(work, path)).equals(readFileSync(join(fixture, "base", path))); } catch { return true; }
    });
    const removed = files(join(fixture, "base")).filter(path => !currentFiles.includes(path));
    const row = { name, task: task.id, round, ms: Date.now() - started, requests, tools,
      initial: messages[0].usage.input + messages[0].usage.cacheRead, input: sum("input"), cacheRead: sum("cacheRead"),
      cacheWrite: sum("cacheWrite"), output: sum("output"), changed, removed,
      ...evaluate() };
    console.log(JSON.stringify(row));
    if ([row.visible, row.hidden, row.edge, row.pipe].some(r => r.status !== 0 || r.tests < 1 || r.skipped !== 0)) process.exitCode = 1;
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

for (let round = 0; round < reps; round++) {
  for (const [i, task] of jobs.entries()) {
    const order = (round + i) % 2 ? [...names].reverse() : names;
    for (const name of order) await trial(name, tasks.find(t => t.id === task), round);
  }
}
