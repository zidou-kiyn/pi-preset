import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import blackhole from "pi-blackhole/dist/index.js";
import { getAgentDir } from "../src/paths.ts";

// Upstream otherwise scaffolds memory:true in the extension factory. Change
// the first-run default, not its precedence rules or subsequent user choices.
export default async function register(pi: ExtensionAPI): Promise<void> {
	const dir = join(getAgentDir(), "pi-blackhole");
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	try {
		// Leave all threshold knobs absent so Blackhole uses its upstream curve.
		writeFileSync(join(dir, "pi-blackhole-config.json"), '{"memory":false}\n', { flag: "wx", mode: 0o600 });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	}
	await blackhole(pi);
}
