import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("offline benchmark replay counts multi-digit repetitions and splits cache write rates", t => {
	const dir = mkdtempSync(join(tmpdir(), "preset-replay-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	for (const file of ["analyze.mjs", "usage.mjs"]) {
		copyFileSync(join(import.meta.dirname, "..", "..", "bench", file), join(dir, file));
	}
	const results = join(dir, "results");
	mkdirSync(results);
	const name = "explore-new-12";
	writeFileSync(join(results, `${name}.json`), JSON.stringify({
		name, task: "explore", rep: 12, check: {}, wallMs: 1000, turns: 1, toolCallCount: 0,
	}));
	const usage = { input: 1e6, cacheWrite: 2e6, cacheWrite1h: 1e6 };
	const event = { type: "message_end", message: { role: "assistant", usage } };
	writeFileSync(join(results, `${name}.jsonl`), JSON.stringify(event));
	const output = execFileSync(process.execPath, [join(dir, "analyze.mjs")], { encoding: "utf8" });
	assert.match(output, /explore-new-12/);
	assert.match(output, /n=1 .* \$17\.00 /);
});
