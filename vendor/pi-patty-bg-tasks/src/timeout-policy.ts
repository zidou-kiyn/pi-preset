import { DEFAULT_TIMEOUT_MS } from "./types.ts";

export function foregroundTimeoutMs(seconds?: number): number {
    return seconds ? seconds * 1000 : DEFAULT_TIMEOUT_MS;
}

export function timeoutParameterDescription(): string {
    return `Timeout in seconds (default: ${DEFAULT_TIMEOUT_MS / 1000})`;
}
