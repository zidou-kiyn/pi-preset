import { join } from "node:path";
import { type JsonObject, type JsonValue, jsonEquals, readJsonObject, writeJsonObjectAtomicWithoutBackup } from "./json-merge.ts";
import { getAgentDir } from "./paths.ts";

/** Separate from Pi's own settings.json, which Pi rewrites from its own snapshot. */
export function presetSettingsPath(): string {
	return join(getAgentDir(), "pi-preset", "settings.json");
}

/** Broken preferences must not stop Pi starting. Never use this fallback for writes. */
export function readPreferences(path = presetSettingsPath()): JsonObject {
	try {
		return readJsonObject(path).data;
	} catch {
		return {};
	}
}

export function savePreference(key: "language" | "secretRedact", value: JsonValue | undefined, path = presetSettingsPath()): void {
	const { data } = readJsonObject(path);
	if (jsonEquals(data[key], value)) return;
	if (value === undefined) delete data[key];
	else data[key] = value;
	writeJsonObjectAtomicWithoutBackup(path, data);
}
