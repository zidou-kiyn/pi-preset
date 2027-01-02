import { readFileSync, writeFileSync } from "node:fs";

/** The caller chooses the backup path and prepares its parent directory. */
export function copyPrivateBackup(source: string, target: string): void {
	writeFileSync(target, readFileSync(source), { flag: "wx", mode: 0o600, flush: true });
}
