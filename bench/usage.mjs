// Historical claude-opus-5-5 benchmark, USD per million tokens. Keep the
// same rates for live runs, scripted interviews and replay of archived runs.
const RATES = { input: 4, output: 20, cacheRead: 0.2, cacheWrite5m: 5, cacheWrite1h: 8 };

export function estimateCost(usage) {
  const hour = usage.cacheWrite1h ?? 0;
  const short = (usage.cacheWrite ?? 0) - hour;
  return ((usage.input ?? 0) * RATES.input + (usage.output ?? 0) * RATES.output +
    (usage.cacheRead ?? 0) * RATES.cacheRead + short * RATES.cacheWrite5m + hour * RATES.cacheWrite1h) / 1e6;
}
