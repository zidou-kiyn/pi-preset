/**
 * compact-tools — keep edit and apply_patch previews short.
 *
 * pi draws an edit's whole diff even while the row is collapsed. This
 * wraps the active renderer without taking ownership of the tool. The default
 * budget of six lines includes the ctrl+o hint.
 * Nothing the model sends or receives changes.
 *
 * The built-in bash tool keeps its own preview; read/grep/find/ls/write already collapse in pi. Set
 * PI_PRESET_EDIT_LINES=off to keep pi's renderer.
 *
 * Runtime: pi-preset/extensions/compact-tools.ts
 * Command: none
 */

import { type ExtensionAPI, keyHint } from "@earendil-works/pi-coding-agent";
import { readLineBudget, withLineCap } from "../src/compact-tools.ts";
import { messages } from "../src/compact-tools-messages.ts";

export default function compactTools(pi: ExtensionAPI): void {
	const editLines = readLineBudget(process.env.PI_PRESET_EDIT_LINES, 6);
	if (editLines === undefined) return;

	const hint = (hidden: number, theme: { fg(color: string, text: string): string }) => {
		const m = messages();
		return `${theme.fg("muted", m.moreLines(hidden))}${keyHint("app.tools.expand", m.toExpand)}${theme.fg("muted", m.close)}`;
	};

	pi.registerToolRenderer((name, next) => {
		const base = next();
		if (!base || (name !== "edit" && name !== "apply_patch")) return base;
		return withLineCap(base, { callLines: editLines, resultLines: editLines, hint });
	});
}
