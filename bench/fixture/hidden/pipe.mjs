// Post-hoc stress probe, reported separately from the original hidden suite.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("large piped JSON reaches the reader without truncation", t => {
  const dir = mkdtempSync(join(tmpdir(), "ledger-pipe-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "ledger.json");
  const report = process.env.QUALITY_TASK === "multi";
  const data = Array.from({ length: 24000 }, (_, i) => ({
    id: `id-${i}`, date: "2026-01-23", amount: i, category: `category-${i}`, note: "example",
  }));
  writeFileSync(file, JSON.stringify(data));
  const command = report ? ["report", "--json"] : ["export", "--format", "json"];
  const proc = spawnSync(process.execPath, ["src/cli.js", ...command], {
    timeout: 8000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8",
    env: { ...process.env, LEDGER_FILE: file },
  });
  assert.ifError(proc.error);
  assert.equal(proc.status, 0);
  let result;
  try { result = JSON.parse(proc.stdout); }
  catch { assert.fail(`invalid piped JSON (${proc.stdout.length} characters)`); }
  const count = report ? Object.keys(result.months["2026-01"].byCategory).length : result.length;
  assert.equal(count, data.length);
});
