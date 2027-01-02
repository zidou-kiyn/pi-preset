/**
 * idle-keepwarm — keep the Anthropic prompt cache warm for as long as pi's
 * interactive UI stays open.
 *
 * Why: pi's built-in cache warmer (settings `cacheWarming`) stops idle warming
 * 30 minutes after the last real request, while a 1h cache entry is first
 * refreshed at 54 minutes. With PI_CACHE_RETENTION=long (extensions/
 * cache-retention.ts) that means nothing refreshes the cache once you have
 * been idle for an hour, and the next message rewrites the whole prefix.
 *
 * How: every real Anthropic request of the session is captured in
 * `before_provider_request`. While the agent is idle, shortly before the
 * entry expires (90% of the TTL), the captured payload is re-sent unchanged
 * except for `max_tokens: 1`. The provider serves the identical prefix from
 * cache and restarts its lifetime. Nothing enters the conversation; each
 * refresh is recorded as a `pi-preset-keepwarm` custom session entry. During
 * runs pi's own `cacheWarming: "streaming"` (the default) covers long tool
 * calls, and this extension stops pi's idle warming so both never refresh.
 *
 * Guards — the cache write is the billed part on a Claude subscription:
 *   - a refresh that would fire after (or within 5s of) expiry, e.g. after
 *     the machine slept, is skipped; warming resumes after the next message
 *   - a refresh that misses the cache stops warming at once with a warning
 *   - model switch, compaction, and /tree navigation pause warming until the
 *     next real request
 *
 * Env:
 *   PI_PRESET_KEEPWARM=off               disable the extension
 *   PI_PRESET_KEEPWARM_MAX_IDLE=3h       stop after this long without a real
 *                                        request (default: no limit)
 *   PI_PRESET_KEEPWARM_MAX_WARMS=5       stop after this many refreshes without
 *                                        a real request (default: 3, off = no
 *                                        limit)
 *
 * Runtime: pi-preset/extensions/idle-keepwarm.ts
 * Command: /keepwarm toggles the refresh limit off for the current session
 *          ("∞" in the status bar segment "keepwarm")
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	detectRetention,
	formatClock,
	formatRemaining,
	isCacheMiss,
	isWarmReplay,
	LATE_MARGIN_MS,
	type KeepwarmConfig,
	type KeepwarmSnapshot,
	publishSnapshot,
	type Retention,
	readConfig,
	refreshDelayMs,
	ttlMsFor,
	type WarmUsage,
	warmPayload,
} from "../src/idle-keepwarm.ts";
import { messages } from "../src/idle-keepwarm-messages.ts";
import { sessionActive } from "../src/session-active.ts";

const STATUS_KEY = "keepwarm";
const ENTRY_TYPE = "pi-preset-keepwarm";

interface Captured {
	payload: Record<string, unknown>;
	model: NonNullable<ExtensionContext["model"]>;
	retention: Retention;
	ttlMs: number;
}

/** Repaint cadence of the countdown; the footer shows whole minutes. */
const TICK_MS = 30_000;

export default function idleKeepwarm(pi: ExtensionAPI): void {
	const config: KeepwarmConfig = readConfig();
	if (!config.enabled) return;

	let ctxRef: ExtensionContext | undefined;
	let captured: Captured | undefined;
	/** Start of the last request that touched the cache entry; TTLs run from request start. */
	let lastTouch = 0;
	/** Start of the last real (non-refresh) request, for the optional idle limit. */
	let lastRealRequest = 0;
	let running = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let inflight: AbortController | undefined;
	let note: string | undefined;
	let warms = 0;
	/** /keepwarm lifted the refresh limit for this session. */
	let unlimited = false;
	const maxWarms = (): number => (unlimited ? Number.POSITIVE_INFINITY : config.maxWarms);

	const setStatus = (text: string | undefined): void => {
		try {
			if (ctxRef?.hasUI) ctxRef.ui.setStatus(STATUS_KEY, text);
		} catch {
			// UI can be gone after session replacement.
		}
	};

	let ticker: ReturnType<typeof setInterval> | undefined;

	const snapshot = (): KeepwarmSnapshot | undefined => {
		if (!captured) return note ? { warms, note } : undefined;
		return {
			expiresAt: lastTouch + captured.ttlMs,
			...(timer ? { nextWarmAt: lastTouch + refreshDelayMs(captured.ttlMs, config.everyMs) } : {}),
			warms,
			...(inflight ? { warming: true } : {}),
			...(warms >= maxWarms() ? { limited: true } : {}),
			...(unlimited ? { unlimited: true } : {}),
		};
	};

	/** Plain-text form for pi's default footer; vibrant-footer renders the snapshot itself. */
	const statusText = (state: KeepwarmSnapshot | undefined): string | undefined => {
		if (!state) return undefined;
		const m = messages();
		if (state.note) return m.status(state.note);
		const parts: string[] = [];
		if (state.expiresAt !== undefined) {
			const left = state.expiresAt - Date.now();
			parts.push(left > 0 ? m.cacheLeft(formatRemaining(left)) : m.cacheExpired);
		}
		if (state.warming) parts.push(m.warming);
		else if (state.nextWarmAt !== undefined) {
			parts.push(m.nextWarm(formatClock(state.nextWarmAt), state.warms));
		} else if (state.limited) parts.push(m.warmLimit(state.warms));
		if (state.unlimited) parts.push("∞");
		return parts.join(" · ") || undefined;
	};

	const render = (): void => {
		const state = snapshot();
		publishSnapshot(state);
		setStatus(statusText(state));
		if (state?.expiresAt !== undefined && !ticker) {
			ticker = setInterval(() => {
				if (ctxRef && !sessionActive(ctxRef)) return dispose();
				render();
			}, TICK_MS);
			ticker.unref?.();
		} else if (state?.expiresAt === undefined && ticker) {
			clearInterval(ticker);
			ticker = undefined;
		}
	};

	const notify = (message: string, level: "info" | "warning" = "info"): void => {
		try {
			ctxRef?.ui.notify(`keepwarm: ${message}`, level);
		} catch {}
	};

	const clearTimer = (): void => {
		if (timer) clearTimeout(timer);
		timer = undefined;
	};

	const abortInflight = (): void => {
		inflight?.abort();
		inflight = undefined;
	};

	function dispose(): void {
		clearTimer();
		abortInflight();
		ctxRef = undefined;
		captured = undefined;
		note = undefined;
		if (ticker) clearInterval(ticker);
		ticker = undefined;
		publishSnapshot(undefined);
	}

	/** Forget the captured request; the next real request re-arms warming. */
	const pause = (why?: string, ctx = ctxRef): void => {
		ctxRef = ctx;
		note = captured && ctxRef?.model?.api === "anthropic-messages" ? why : undefined;
		captured = undefined;
		clearTimer();
		abortInflight();
		render();
	};

	const schedule = (): void => {
		clearTimer();
		// At the refresh limit the entry is left to run out; the next real request resets the count.
		if (!captured || running || !ctxRef?.hasUI || warms >= maxWarms()) return render();
		const at = lastTouch + refreshDelayMs(captured.ttlMs, config.everyMs);
		timer = setTimeout(() => void refresh(), Math.max(0, at - Date.now()));
		timer.unref?.();
		note = undefined;
		render();
	};

	const refresh = async (): Promise<void> => {
		timer = undefined;
		const last = captured;
		const ctx = ctxRef;
		if (ctx && !sessionActive(ctx)) return dispose();
		if (!last || !ctx || running || !ctx.isIdle()) return render();

		if (Date.now() - lastRealRequest >= config.maxIdleMs) return pause(messages().idleLimit);
		const model = ctx.model;
		if (!model || model.provider !== last.model.provider || model.id !== last.model.id) {
			return pause(messages().modelChanged);
		}
		// Timer ran late (sleep, blocked loop): the entry is likely gone and a
		// refresh would be a full cache write, the billed part.
		if (Date.now() >= lastTouch + last.ttlMs - LATE_MARGIN_MS) return pause(messages().expiredResumes);

		const controller = new AbortController();
		inflight = controller;
		const sentAt = Date.now();
		render();
		try {
			const message = await ctx.modelRegistry
				.streamSimple(
					last.model,
					{ systemPrompt: "", messages: [{ role: "user", content: "keepwarm", timestamp: sentAt }] },
					{
						maxTokens: 1,
						maxRetries: 0,
						signal: controller.signal,
						sessionId: ctx.sessionManager.getSessionId(),
						cacheRetention: last.retention,
						onPayload: () => warmPayload(last.payload),
					},
				)
				.result();
			// Superseded by a real request or a pause while in flight.
			if (controller.signal.aborted || inflight !== controller || captured !== last) return;
			if (!sessionActive(ctx)) return dispose();
			inflight = undefined;
			if (message.stopReason === "error" || message.stopReason === "aborted") {
				return pause(messages().refreshFailed(message.errorMessage ?? message.stopReason));
			}
			const usage: WarmUsage = message.usage;
			pi.appendEntry(ENTRY_TYPE, { provider: message.provider, model: message.model, usage });
			if (isCacheMiss(usage)) {
				notify(messages().cacheMiss(usage.cacheRead ?? 0, usage.cacheWrite ?? 0), "warning");
				return pause(messages().stoppedAfterMiss);
			}
			warms++;
			lastTouch = sentAt;
			schedule();
		} catch (error) {
			if (controller.signal.aborted || inflight !== controller) return;
			if (!sessionActive(ctx)) return dispose();
			inflight = undefined;
			pause(messages().refreshFailed((error as Error)?.message ?? String(error)));
		}
	};

	pi.on("session_start", async (_event, ctx) => {
		clearTimer();
		abortInflight();
		ctxRef = ctx;
		captured = undefined;
		note = undefined;
		running = false;
		warms = 0;
		unlimited = false;
		render();
	});

	pi.on("session_shutdown", dispose);

	pi.on("before_provider_request", (event, ctx) => {
		const payload = event.payload as Record<string, unknown> | undefined;
		if (!payload || typeof payload !== "object" || isWarmReplay(payload)) return undefined;
		ctxRef = ctx;
		const model = ctx.model;
		const retention = model?.api === "anthropic-messages" ? detectRetention(payload) : undefined;
		if (!model || !retention || payload.model !== model.id) {
			if (captured || note) pause();
			return undefined;
		}
		abortInflight(); // a real request supersedes an in-flight refresh
		note = undefined;
		captured = {
			payload: structuredClone(payload),
			model,
			retention,
			ttlMs: ttlMsFor(model.promptCache, retention),
		};
		lastTouch = Date.now();
		lastRealRequest = lastTouch;
		warms = 0;
		if (running) render();
		else schedule();
		return undefined;
	});

	pi.on("agent_start", async (_event, ctx) => {
		ctxRef = ctx;
		running = true;
		clearTimer();
		abortInflight();
		render();
	});

	pi.on("agent_settled", async (_event, ctx) => {
		ctxRef = ctx;
		running = false;
		schedule();
	});

	// The captured prefix is no longer what the next request extends.
	pi.on("model_select", async (_event, ctx) => pause(messages().modelChanged, ctx));
	pi.on("session_compact", async (_event, ctx) => pause(messages().compacted, ctx));
	pi.on("session_tree", async (_event, ctx) => pause(messages().treeNavigation, ctx));

	pi.registerCommand("keepwarm", {
		description: messages().commandDescription,
		handler: async (_args, ctx) => {
			ctxRef = ctx;
			if (config.maxWarms === Number.POSITIVE_INFINITY) {
				ctx.ui.notify(messages().noLimitConfigured, "info");
				return;
			}
			unlimited = !unlimited;
			// Re-arms a session that stopped at the limit, or stops one already past it.
			if (!inflight) schedule();
			ctx.ui.notify(unlimited ? messages().unlimitedOn : messages().unlimitedOff(config.maxWarms), "info");
		},
	});

	// While idle this extension owns refreshes; during runs pi's streaming warmer does.
	pi.on("cache_warming_decision", async () => (!running && captured ? { action: "stop" as const } : undefined));
}
