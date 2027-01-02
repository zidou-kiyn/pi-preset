/**
 * inherit-model — carry the active model and thinking level across `/new`.
 *
 * Why: `/new` rebuilds the session from settings (`defaultModel`,
 * `defaultThinkingLevel`) or CLI flags, so a model picked with `/model` or
 * ctrl+p is dropped every time a fresh session starts. `/resume` and `/fork`
 * already restore their own session's model and are left alone.
 *
 * Fix: on `session_shutdown` with reason "new" stash the current
 * provider/model/thinking level; on the paired `session_start` reapply it.
 * The value lives on `globalThis` because `/new` recreates the resource
 * loader and every extension instance, so module-level state would not
 * survive the switch. If the model is no longer available or its provider
 * has no auth, pi's default is kept and nothing else is touched.
 *
 * Runtime: pi-preset/extensions/inherit-model.ts
 * Command: none (event hooks only)
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type ThinkingLevel = ReturnType<ExtensionAPI["getThinkingLevel"]>;

interface Saved {
	provider: string;
	id: string;
	thinking: ThinkingLevel;
}

const KEY = Symbol.for("pi-preset.inherit-model.pending");
interface Transfers {
	files: Map<string, Saved>;
	anonymous: number;
	single?: Saved;
}
const store = globalThis as typeof globalThis & { [KEY]?: Transfers };
const pending: Transfers = store[KEY] ??= { files: new Map(), anonymous: 0 };

export default function inheritModel(pi: ExtensionAPI): void {
	pi.on("session_shutdown", async (event, ctx) => {
		if (event.reason !== "new") return;
		const file = event.targetSessionFile;
		const saved = ctx.model && {
			provider: ctx.model.provider,
			id: ctx.model.id,
			thinking: pi.getThinkingLevel(),
		};
		if (file) {
			if (saved) pending.files.set(file, saved);
			return;
		}
		// The SDK cannot pair overlapping in-memory replacements. Discard the
		// entire ambiguous batch, even if more replacements start as it drains.
		pending.single = ++pending.anonymous === 1 ? saved : undefined;
	});

	pi.on("session_start", async (event, ctx) => {
		if (event.reason !== "new") return;
		const file = ctx.sessionManager.getSessionFile();
		const saved = file ? pending.files.get(file) : pending.single;
		if (file) pending.files.delete(file);
		else {
			pending.anonymous = Math.max(0, pending.anonymous - 1);
			pending.single = undefined;
		}
		if (!saved) return;

		const model = ctx.modelRegistry.find(saved.provider, saved.id);
		if (!model) return;

		const alreadyActive = ctx.model?.provider === model.provider && ctx.model?.id === model.id;
		if (!alreadyActive && !(await pi.setModel(model))) return; // false = no auth for provider
		pi.setThinkingLevel(saved.thinking);
	});
}
