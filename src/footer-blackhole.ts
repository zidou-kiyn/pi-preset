import { createRequire } from "node:module";
import { stripVTControlCharacters } from "node:util";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

type Key = "X" | "O" | "P";
export type Blackhole = {
    gauges: { key: Key; cells: number; percent?: number }[];
    badges: Partial<Record<Key, string>>;
    tail: string;
};

// The native status is authoritative for visibility, including session memory overrides.
export function parseBlackhole(raw: string): Blackhole | undefined {
    const text = stripVTControlCharacters(raw).replace(/\s+/g, " ").trim();
    const match = /^bh (?:O▕([█░]{8})▏ P▕([█░]{8})▏ )?X▕([█░]{8})▏(?: (.*))?$/.exec(text);
    if (!match) return;
    const gauges: Blackhole["gauges"] = [];
    for (const [key, bar] of [["X", match[3]], ["O", match[1]], ["P", match[2]]] as const) {
        if (bar) gauges.push({ key, cells: bar.split("█").length - 1 });
    }
    const badges: Blackhole["badges"] = {};
    const tail = (match[4] ?? "").replace(/([✓\u2800-\u28ff]) \[(compact|observer)\](?: (\+\d+))?/g,
        (text, mark, worker, delta) => {
            const key = worker === "compact" ? "X" : "O";
            if (key === "O" && !match[1]) return text;
            badges[key] = mark + (delta ?? "");
            return "";
        }).trim();
    return { gauges, badges, tail };
}

// Optional private bridge for the pinned release. Jiti resolves upstream's
// .js imports to TS sources; a bundle-only installation keeps native cells.
function loadReader() {
    const require = createRequire(import.meta.url);
    const root = "../node_modules/pi-blackhole";
    if (require(`${root}/package.json`).version !== "0.6.2") return;
    const load = require("jiti").createJiti(import.meta.url);
    const ledger = load(`${root}/src/om/ledger/progress.ts`);
    const { loadConfig } = load(`${root}/src/om/config.ts`);
    const { autoCompactThreshold } = load(`${root}/src/om/model-budget.ts`);
    return (ctx: ExtensionContext, memory: boolean): Record<Key, number> => {
        const cfg = loadConfig(ctx.cwd);
        const entries = ctx.sessionManager.getBranch();
        return {
            X: ledger.rawTokensSinceLastCompaction(entries) / autoCompactThreshold(cfg, ctx.model),
            O: memory ? ledger.rawTokensSinceObservationCoverage(entries) / cfg.observeAfterTokens : 0,
            P: memory ? ledger.observationPoolTokens(entries).tokens / cfg.observationsPoolMaxTokens : 0,
        };
    };
}

export function createBlackhole() {
    let reader: ReturnType<typeof loadReader> | null;
    let lastKey = "";
    let ratios: Record<Key, number> | undefined;
    return (raw: string, ctx: ExtensionContext) => {
        const state = parseBlackhole(raw);
        if (!state) return;
        // Spinner frames and streamed text must never trigger a ledger scan.
        const key = `${ctx.sessionManager.getLeafId?.()}:${state.gauges.map(g => g.cells).join(",")}`;
        if (key !== lastKey) {
            lastKey = key;
            ratios = undefined;
            try {
                if (reader === undefined) reader = loadReader() ?? null;
                ratios = reader?.(ctx, state.gauges.length > 1);
            } catch {
                if (!reader) reader = null;
            }
        }
        for (const gauge of state.gauges) {
            const ratio = ratios?.[gauge.key];
            if (ratio !== undefined && Number.isFinite(ratio) && ratio >= 0 &&
                Math.min(8, Math.round(ratio * 8)) === gauge.cells) gauge.percent = ratio * 100;
        }
        return state;
    };
}
