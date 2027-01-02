/**
 * secret-redact settings: `secretRedact` in the preset's own settings file
 * (<agent dir>/pi-preset/settings.json, shared with the language choice).
 *
 *   enabled  false = no redaction at all (default true)
 *   named    true = also the rules that guess from a variable name,
 *            generic-api-key and generic-password (default false)
 *
 * PI_PRESET_SECRET_REDACT=off turns it off for one process, whatever the file says.
 */

import { presetSettingsPath, readPreferences, savePreference } from "../preset-settings.ts";

export interface SecretRedactSettings {
	enabled: boolean;
	named: boolean;
}

export function readSettings(path = presetSettingsPath()): SecretRedactSettings {
	const section = readPreferences(path).secretRedact;
	const data = section && typeof section === "object" ? (section as Record<string, unknown>) : {};
	return { enabled: data.enabled !== false, named: data.named === true };
}

/** Save, keeping every other key of the file; defaults are left out. */
export function writeSettings(settings: SecretRedactSettings, path = presetSettingsPath()): void {
	const section: Record<string, boolean> = {};
	if (!settings.enabled) section.enabled = false;
	if (settings.named) section.named = true;
	savePreference("secretRedact", Object.keys(section).length ? section : undefined, path);
}

/** Off for this process through the environment. */
export function envDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
	return /^(?:off|0|false|no)$/iu.test(env.PI_PRESET_SECRET_REDACT ?? "");
}
