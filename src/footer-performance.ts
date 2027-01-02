import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export type PerformanceStats = { speed?: number; ttft?: number; estimated?: boolean; active?: boolean };

export function installPerformance(pi: ExtensionAPI, refresh: () => void, now = () => Date.now()) {
    let stats: PerformanceStats = {};
    let start: number | undefined;
    let first: number | undefined;
    let sample = 0;
    let tokens = 0;
    const reset = () => {
        stats = {};
        start = first = undefined;
        tokens = 0;
    };
    pi.on("session_start", reset);
    pi.on("model_select", reset);
    pi.on("message_start", ({ message }) => {
        if (message.role !== "assistant") return;
        reset();
        start = message.timestamp;
        stats.active = true;
    });
    pi.on("message_update", ({ assistantMessageEvent: event }) => {
        if (start === undefined || (event.type !== "text_delta" && event.type !== "thinking_delta" &&
            event.type !== "toolcall_delta") || !event.delta) return;
        const time = now();
        if (first === undefined) {
            first = sample = time;
            stats.ttft = Math.max(0, time - start) / 1000;
            refresh();
            return;
        }
        // Providers stream arbitrary strings, not token boundaries.
        for (const char of event.delta) tokens += char.codePointAt(0)! < 128 ? 0.25 : 1;
        if (time - sample < 400) return;
        const rate = tokens * 1000 / (time - sample);
        stats.speed = stats.speed === undefined ? rate : stats.speed * 0.65 + rate * 0.35;
        stats.estimated = true;
        sample = time;
        tokens = 0;
        refresh();
    });
    pi.on("message_end", ({ message }) => {
        if (message.role !== "assistant" || start === undefined) return;
        const elapsed = first === undefined ? 0 : now() - first;
        if (elapsed >= 100 && message.usage.output > 0) {
            stats.speed = message.usage.output * 1000 / elapsed;
            stats.estimated = false;
        }
        stats.active = false;
        start = undefined;
        refresh();
    });
    return () => stats;
}
