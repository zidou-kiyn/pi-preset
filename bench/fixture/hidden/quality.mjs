// Kept outside the generated workspace. Extra behavioral cases for both
// profiles and existing ledger fixtures; never use the user's real ledger.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const task = process.env.QUALITY_TASK;
const data = [
  { id: "a", date: "2024-05-01", amount: -1, category: "food", note: "old" },
  { id: "b", date: "2024-05-02", amount: 123456, category: "food", note: 'left,\n"right"' },
  { id: "a", date: "2024-05-03", amount: 25, category: "food", note: "duplicate" },
  { id: "c", date: "2024-05-02", amount: 0, category: "food truck", note: "truck" },
];

function invoke(args) {
  const dir = mkdtempSync(join(tmpdir(), "quality-"));
  try {
    const file = join(dir, "ledger.json");
    const initial = `  ${JSON.stringify(data)}\r\n`;
    writeFileSync(file, initial);
    const r = spawnSync(process.execPath, ["src/cli.js", ...args], {
      timeout: 4000, encoding: "utf8", env: { ...process.env, LEDGER_FILE: file },
    });
    assert.ifError(r.error);
    const after = readFileSync(file, "utf8");
    if (args[0] !== "delete" || r.status !== 0) assert.equal(after, initial, "operation changed the original ledger");
    return { ...r, after };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (task === "feature") {
  test("export deduplicates before applying the date filter", () => {
    const r = invoke(["export", "--from", "2024-05-02"]);
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), [data[1], data[3]]);
  });
  test("csv preserves line breaks, quotes, zero and negative cents", () => {
    const r = invoke(["export", "--format", "csv"]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.replaceAll("\r\n", "\n").trimEnd(),
      'id,date,category,amount,note\na,2024-05-01,food,-0.01,old\nb,2024-05-02,food,1234.56,"left,\n""right"""\nc,2024-05-02,food truck,0.00,truck');
  });
  test("empty exports still have the contracted shape", () => {
    assert.deepEqual(JSON.parse(invoke(["export", "--to", "2023-12-31"]).stdout), []);
    assert.equal(invoke(["export", "--format", "csv", "--to", "2023-12-31"]).stdout.trimEnd(), "id,date,category,amount,note");
  });
} else if (task === "multi") {
  test("delete reports the exact id, preserving unrelated raw entries and order", () => {
    const r = invoke(["delete", "b"]);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), "deleted b");
    assert.deepEqual(JSON.parse(r.after), [data[0], data[2], data[3]]);
  });
  test("a missing id produces stderr and leaves the original bytes intact", () => {
    const r = invoke(["delete", "missing"]);
    assert.notEqual(r.status, 0);
    assert.ok(r.stderr.trim());
  });
  test("category matching is exact and keeps the inclusive date boundary", () => {
    const r = invoke(["list", "--category", "food", "--from", "2024-05-02", "--to", "2024-05-02"]);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /left/);
    assert.doesNotMatch(r.stdout, /truck|duplicate|old/);
  });
  test("report --json uses the same filtered cents and deduplication as the table", () => {
    const r = invoke(["report", "--json", "--from", "2024-05-02"]);
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), {
      months: { "2024-05": { total: 123456, byCategory: { food: 123456, "food truck": 0 } } }, total: 123456,
    });
  });
} else throw Error("Set QUALITY_TASK=feature or multi");
