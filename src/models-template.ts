/**
 * models.json template.
 *
 * The preset's provider catalogue ships as `templates/models.json`: every
 * provider, model, compat flag, thinking map, and price is real, but each
 * provider's `baseUrl` is a `*.example.invalid` placeholder and its `apiKey`
 * is a `$ENV_VAR` reference. `templates/settings.json` carries the default
 * provider and model.
 *
 * Applying the template REPLACES models.json as a whole (the previous file is
 * kept as models.json.preset-bak) and merges defaultProvider and defaultModel
 * into settings.json. Fill missing per-model thinking levels; the shipped
 * template retires only exact matches for legacy compaction overrides.
 * Everything here is read-only except applyModelsTemplate().
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	deepMerge,
	isPlainObject,
	type JsonObject,
	type JsonValue,
	jsonEquals,
	readJsonObject,
	writeJsonObjectAtomic,
} from "./json-merge.ts";
import { messages } from "./pi-preset-messages.ts";
import { sanitizeTerminalText } from "./terminal-text.ts";

const TEMPLATE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");

export interface TemplateModel {
	id: string;
	name: string;
}

export interface TemplateProvider {
	id: string;
	api: string;
	/** Placeholder endpoint from the template. */
	baseUrl: string;
	/** Placeholder key from the template: a `$ENV_VAR` reference. */
	apiKey: string;
	models: TemplateModel[];
}

export interface ModelsTemplate {
	/** The full template document, placeholders included. */
	document: JsonObject;
	providers: TemplateProvider[];
	defaultProvider: string;
	defaultModel: string;
	/** Startup thinking levels keyed by `provider/modelId` (each model's sweet-spot level). */
	modelThinkingLevels: Record<string, string>;
	modelReserves: Record<string, number>;
}

const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

const LEGACY_RESERVES: Record<string, readonly number[]> = {
	"anthropic-proxy/claude-fable-5-2": [250000],
	"anthropic-proxy/claude-opus-5-6": [250000],
	"anthropic-proxy/claude-sonnet-5-6": [250000],
	"anthropic-proxy/claude-haiku-5-5": [250000],
	"openai-proxy/gpt-6.1-sol": [500000],
	"anthropic-proxy/claude-fable-5-1": [500000],
	"anthropic-proxy/claude-opus-5-5": [500000],
	"anthropic-proxy/claude-opus-4-6": [500000],
	"anthropic-proxy/claude-sonnet-5-5": [500000],
	"deepseek-proxy/deepseek-flash": [500000, 470000],
	"deepseek-proxy/deepseek-v4-pro": [500000],
	"openai-proxy/gpt-6.3-astra": [180000, 232000],
	"openai-proxy/gpt-6.2-sol": [180000, 232000],
	"openai-proxy/gpt-6.1-terra": [180000, 232000],
	"openai-proxy/gpt-6-luna": [180000, 232000],
};

/** The template model behind a `provider/modelId` key, or undefined. */
function findTemplateModel(document: JsonObject, key: string): JsonObject | undefined {
	const slash = key.indexOf("/");
	if (slash <= 0) return undefined;
	const raw = (document.providers as JsonObject)[key.slice(0, slash)];
	const modelId = key.slice(slash + 1);
	const model =
		isPlainObject(raw) && Array.isArray(raw.models)
			? raw.models.find((entry) => isPlainObject(entry) && entry.id === modelId)
			: undefined;
	return isPlainObject(model) ? model : undefined;
}

function readTemplateJson(path: string): JsonObject {
	const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
	if (!isPlainObject(parsed)) throw new Error(`${path} does not contain a JSON object`);
	return parsed;
}

/** Load and validate the shipped template. Throws on a malformed template. */
export function loadModelsTemplate(dir: string = TEMPLATE_DIR): ModelsTemplate {
	const document = readTemplateJson(resolve(dir, "models.json"));
	const settings = readTemplateJson(resolve(dir, "settings.json"));

	if (!isPlainObject(document.providers)) throw new Error("template models.json has no providers object");
	const providers: TemplateProvider[] = [];
	for (const [id, raw] of Object.entries(document.providers)) {
		if (!isPlainObject(raw)) throw new Error(`template provider "${id}" is not an object`);
		const { api, baseUrl, apiKey, models } = raw;
		if (typeof api !== "string" || typeof baseUrl !== "string" || typeof apiKey !== "string") {
			throw new Error(`template provider "${id}" needs string api, baseUrl, and apiKey`);
		}
		if (!Array.isArray(models) || models.length === 0) throw new Error(`template provider "${id}" has no models`);
		const list: TemplateModel[] = models.map((model) => {
			if (!isPlainObject(model) || typeof model.id !== "string") {
				throw new Error(`template provider "${id}" has a model without an id`);
			}
			return { id: model.id, name: typeof model.name === "string" ? model.name : model.id };
		});
		providers.push({ id, api, baseUrl, apiKey, models: list });
	}

	const { defaultProvider, defaultModel } = settings;
	if (typeof defaultProvider !== "string" || typeof defaultModel !== "string") {
		throw new Error("template settings.json needs string defaultProvider and defaultModel");
	}
	const provider = providers.find((entry) => entry.id === defaultProvider);
	if (!provider) throw new Error(`template default provider "${defaultProvider}" is not in models.json`);
	if (!provider.models.some((model) => model.id === defaultModel)) {
		throw new Error(`template default model "${defaultModel}" is not a model of "${defaultProvider}"`);
	}

	const modelThinkingLevels: Record<string, string> = {};
	const rawLevels = settings.modelThinkingLevels;
	if (rawLevels !== undefined) {
		if (!isPlainObject(rawLevels)) throw new Error("template settings.json modelThinkingLevels is not an object");
		for (const [key, level] of Object.entries(rawLevels)) {
			const model = findTemplateModel(document, key);
			if (!model) throw new Error(`template thinking level for "${key}": no such model in models.json`);
			if (typeof level !== "string" || !THINKING_LEVELS.includes(level)) {
				throw new Error(`template thinking level for "${key}" is not a thinking level`);
			}
			const map = model.thinkingLevelMap;
			if (isPlainObject(map) && map[level] === null) {
				throw new Error(`template thinking level "${level}" is not supported by "${key}"`);
			}
			modelThinkingLevels[key] = level;
		}
	}

	const modelReserves: Record<string, number> = {};
	const compaction = settings.compaction;
	if (compaction !== undefined) {
		if (!isPlainObject(compaction) || Object.keys(compaction).length !== 1 || !isPlainObject(compaction.modelOverrides)) {
			throw new Error("template compaction may only set modelOverrides");
		}
		for (const [key, override] of Object.entries(compaction.modelOverrides)) {
			const model = findTemplateModel(document, key);
			if (!model) throw new Error(`template compaction for "${key}": no such model in models.json`);
			if (!isPlainObject(override) || Object.keys(override).length !== 1 ||
				typeof override.reserveTokens !== "number" || !Number.isSafeInteger(override.reserveTokens) ||
				override.reserveTokens < 0 || typeof model.contextWindow !== "number" || override.reserveTokens >= model.contextWindow) {
				throw new Error(`template compaction for "${key}" requires only reserveTokens below the context window`);
			}
			modelReserves[key] = override.reserveTokens;
		}
	}

	return { document, providers, defaultProvider, defaultModel, modelThinkingLevels, modelReserves };
}

// ── values ──────────────────────────────────────────────────────────────────

export function isPlaceholderBaseUrl(value: string): boolean {
	try {
		return new URL(value).hostname.endsWith(".invalid");
	} catch {
		return false;
	}
}

/** `$NAME` / `${NAME}`: pi reads the key from that environment variable. */
export function isEnvReference(value: string): boolean {
	return /^\$(?:\{[A-Za-z_][A-Za-z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*)$/.test(value.trim());
}

export function validateBaseUrl(value: string): string | undefined {
	const m = messages();
	const input = value.trim();
	if (!input) return m.baseUrlEmpty;
	let parsed: URL;
	try {
		parsed = new URL(input);
	} catch {
		return m.baseUrlInvalid;
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return m.baseUrlProtocol;
	if (!parsed.hostname) return m.baseUrlHostname;
	if (parsed.username || parsed.password) return m.baseUrlCredentials;
	if (parsed.search || parsed.hash || input.includes("?") || input.includes("#")) {
		return m.baseUrlQuery;
	}
	return undefined;
}

/** Trim and drop trailing slashes; pi appends its own path segments. */
export function normalizeBaseUrl(value: string): string {
	return value.trim().replace(/\/+$/, "");
}

/** Where a provider's value came from; drives the summary wording. */
export type ValueSource = "entered" | "current" | "template";

export interface ProviderValues {
	baseUrl: string;
	baseUrlSource: ValueSource;
	apiKey: string;
	apiKeySource: ValueSource;
}

// ── existing models.json ────────────────────────────────────────────────────

/** Strip pi-supported `//` comments and trailing commas outside strings. */
export function stripJsonComments(input: string): string {
	return input
		.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) => (match[0] === '"' ? match : ""))
		.replace(/"(?:\\.|[^"\\])*"|,(\s*[}\]])/g, (match, tail: string | undefined) => {
			if (match[0] === '"') return match;
			return tail ?? "";
		});
}

export interface ExistingModels {
	exists: boolean;
	/** Parsed document; undefined when the file is missing or unparseable. */
	data?: JsonObject;
	/** Why the existing file could not be parsed. It is replaced as a whole anyway. */
	error?: string;
}

export function readExistingModels(path: string): ExistingModels {
	if (!existsSync(path)) return { exists: false };
	let raw: string;
	try {
		raw = readFileSync(path, "utf8");
	} catch (error) {
		return { exists: true, error: (error as Error).message };
	}
	if (raw.trim() === "") return { exists: true, data: {} };
	try {
		const parsed: unknown = JSON.parse(stripJsonComments(raw));
		if (!isPlainObject(parsed)) return { exists: true, error: "not a JSON object" };
		return { exists: true, data: parsed };
	} catch (error) {
		return { exists: true, error: (error as Error).message };
	}
}

function existingProviders(existing: ExistingModels): JsonObject {
	const providers = existing.data?.providers;
	return isPlainObject(providers) ? providers : {};
}

/** Current baseUrl/apiKey of a provider in the existing file, so a re-run can keep them. */
export function currentProviderValues(
	existing: ExistingModels,
	providerId: string,
): { baseUrl?: string; apiKey?: string } {
	const provider = existingProviders(existing)[providerId];
	if (!isPlainObject(provider)) return {};
	const result: { baseUrl?: string; apiKey?: string } = {};
	if (typeof provider.baseUrl === "string" && provider.baseUrl.trim() !== "") result.baseUrl = provider.baseUrl;
	if (typeof provider.apiKey === "string" && provider.apiKey.trim() !== "") result.apiKey = provider.apiKey;
	return result;
}

// ── plan ────────────────────────────────────────────────────────────────────

/** The template with each provider's baseUrl/apiKey substituted. */
export function buildModelsDocument(template: ModelsTemplate, values: Readonly<Record<string, ProviderValues>>): JsonObject {
	const document = JSON.parse(JSON.stringify(template.document)) as JsonObject;
	const providers = document.providers as JsonObject;
	for (const provider of template.providers) {
		const value = values[provider.id];
		if (!value) continue;
		const entry = providers[provider.id] as JsonObject;
		entry.baseUrl = value.baseUrl;
		entry.apiKey = value.apiKey;
	}
	return document;
}

export interface SettingsChange {
	/** `defaultProvider`, `defaultModel`, `modelThinkingLevels.<provider/model>`, or `compaction.modelOverrides.<provider/model>`. */
	key: string;
	from: JsonValue | undefined;
	/** Undefined: the key is removed. */
	to: JsonValue | undefined;
}

/** Template thinking levels for models the user has not given one yet. */
function missingThinkingLevels(settings: JsonObject, levels: Record<string, string>): Record<string, string> {
	const current = isPlainObject(settings.modelThinkingLevels) ? settings.modelThinkingLevels : {};
	const missing: Record<string, string> = {};
	for (const [key, level] of Object.entries(levels)) {
		if (current[key] === undefined) missing[key] = level;
	}
	return missing;
}

export function mergeModelReserves(settings: JsonObject, reserves: Record<string, number>, changes?: SettingsChange[]): JsonObject {
	const compaction = isPlainObject(settings.compaction) ? settings.compaction : {};
	const current = isPlainObject(compaction.modelOverrides) ? compaction.modelOverrides : {};
	const modelOverrides = { ...current };
	for (const key of new Set([...Object.keys(LEGACY_RESERVES), ...Object.keys(reserves)])) {
		const from = current[key];
		const legacy = LEGACY_RESERVES[key]?.some(reserveTokens => jsonEquals(from, { reserveTokens }));
		const reserveTokens = reserves[key];
		if (reserveTokens === undefined) {
			if (!legacy) continue;
			delete modelOverrides[key];
		} else {
			if (!legacy && from !== undefined && (!isPlainObject(from) || from.reserveTokens !== undefined)) continue;
			modelOverrides[key] = { ...(isPlainObject(from) ? from : {}), reserveTokens };
		}
		changes?.push({ key: `compaction.modelOverrides.${key}`, from, to: modelOverrides[key] });
	}
	if (jsonEquals(current, modelOverrides)) return settings;
	const merged: JsonObject = { ...compaction, modelOverrides };
	if (Object.keys(modelOverrides).length === 0) delete merged.modelOverrides;
	const result: JsonObject = { ...settings, compaction: merged };
	if (Object.keys(merged).length === 0) delete result.compaction;
	return result;
}

export interface ModelsTemplatePlan {
	modelsPath: string;
	settingsPath: string;
	document: JsonObject;
	modelsChanged: boolean;
	modelsExisted: boolean;
	settingsPatch: { defaultProvider: string; defaultModel: string };
	/** Template thinking levels; only those still unset are written (re-checked at apply time). */
	thinkingLevels: Record<string, string>;
	modelReserves: Record<string, number>;
	settingsChanges: SettingsChange[];
	/** Providers still carrying a template placeholder, with the fields involved. */
	placeholders: { providerId: string; fields: string[] }[];
	/** Redacted summary for the confirmation screen. API keys never appear. */
	lines: string[];
}

function show(value: string): string {
	return sanitizeTerminalText(value, 300).replace(/\n+/g, " ");
}

function describeBaseUrl(value: ProviderValues): string {
	const m = messages();
	const suffix =
		value.baseUrlSource === "template" ? ` (${m.reviewPlaceholder})` : value.baseUrlSource === "current" ? ` (${m.reviewCurrent})` : "";
	return `${show(value.baseUrl)}${suffix}`;
}

function describeApiKey(value: ProviderValues): string {
	const m = messages();
	if (value.apiKeySource === "template") return `${show(value.apiKey)} (${m.reviewKeyPlaceholder})`;
	if (isEnvReference(value.apiKey)) return `${show(value.apiKey)} (${m.reviewEnvVariable(value.apiKeySource === "current")})`;
	return value.apiKeySource === "current" ? m.reviewKeyCurrentHidden : m.reviewKeyEnteredHidden;
}

export interface PlanModelsTemplateInput {
	template: ModelsTemplate;
	values: Readonly<Record<string, ProviderValues>>;
	defaultProvider: string;
	defaultModel: string;
	modelsPath: string;
	settingsPath: string;
	existing?: ExistingModels;
}

/**
 * Compute what applying the template would change. Throws when settings.json
 * cannot be parsed: nothing may be written in that case, models.json included.
 */
export function planModelsTemplate(input: PlanModelsTemplateInput): ModelsTemplatePlan {
	const { template, values, modelsPath, settingsPath } = input;
	const provider = template.providers.find((entry) => entry.id === input.defaultProvider);
	if (!provider) throw new Error(`unknown provider "${input.defaultProvider}"`);
	if (!provider.models.some((model) => model.id === input.defaultModel)) {
		throw new Error(`"${input.defaultModel}" is not a model of "${input.defaultProvider}"`);
	}

	const existing = input.existing ?? readExistingModels(modelsPath);
	const settings = readJsonObject(settingsPath).data;
	const document = buildModelsDocument(template, values);
	const modelsChanged = existing.data === undefined || !jsonEquals(existing.data, document);

	const settingsPatch = { defaultProvider: input.defaultProvider, defaultModel: input.defaultModel };
	const settingsChanges: SettingsChange[] = [];
	for (const key of ["defaultProvider", "defaultModel"] as const) {
		if (settings[key] !== settingsPatch[key]) settingsChanges.push({ key, from: settings[key], to: settingsPatch[key] });
	}
	for (const [key, level] of Object.entries(missingThinkingLevels(settings, template.modelThinkingLevels))) {
		settingsChanges.push({ key: `modelThinkingLevels.${key}`, from: undefined, to: level });
	}
	mergeModelReserves(settings, template.modelReserves, settingsChanges);

	const placeholders: ModelsTemplatePlan["placeholders"] = [];
	for (const entry of template.providers) {
		const value = values[entry.id];
		if (!value) continue;
		const fields: string[] = [];
		if (isPlaceholderBaseUrl(value.baseUrl)) fields.push("baseUrl");
		if (value.apiKey === entry.apiKey) fields.push("apiKey");
		if (fields.length > 0) placeholders.push({ providerId: entry.id, fields });
	}

	const m = messages();
	const lines: string[] = [];
	if (modelsChanged) {
		lines.push(`~ ${m.reviewReplaceModels}`);
		lines.push(`    ${show(modelsPath)}`);
		if (existing.exists) lines.push(`    ${m.reviewBackup}`);
		if (existing.error) lines.push(`  ! ${m.reviewUnparsable(show(existing.error))}`);
		const templateIds = new Set(template.providers.map((entry) => entry.id));
		for (const id of Object.keys(existingProviders(existing))) {
			if (!templateIds.has(id)) lines.push(`  - ${m.reviewProviderRemoved(show(id))}`);
		}
		for (const entry of template.providers) {
			const value = values[entry.id];
			if (!value) continue;
			lines.push(`  + ${m.reviewProvider(entry.id, entry.api, entry.models.length)}`);
			lines.push(`      baseUrl  ${describeBaseUrl(value)}`);
			lines.push(`      apiKey   ${describeApiKey(value)}`);
		}
	} else {
		lines.push(`= ${m.reviewModelsMatch}`);
	}

	if (settingsChanges.length > 0) {
		lines.push(`~ ${m.reviewSettingsChange(settingsChanges.length)}`);
		for (const change of settingsChanges) {
			const from = change.from === undefined ? m.planUnset : show(JSON.stringify(change.from));
			const to = change.to === undefined ? m.reviewRemoved : JSON.stringify(change.to);
			lines.push(`    ${change.key}: ${from} -> ${to}`);
		}
	} else {
		lines.push(`= ${m.reviewDefaultAlready(settingsPatch.defaultProvider, settingsPatch.defaultModel)}`);
	}

	for (const entry of placeholders) {
		lines.push(`! ${m.reviewStillPlaceholder(entry.providerId, entry.fields.join(m.reviewFieldsJoin))}`);
	}

	return {
		modelsPath,
		settingsPath,
		document,
		modelsChanged,
		modelsExisted: existing.exists,
		settingsPatch,
		thinkingLevels: template.modelThinkingLevels,
		modelReserves: template.modelReserves,
		settingsChanges,
		placeholders,
		lines,
	};
}

// ── apply ───────────────────────────────────────────────────────────────────

export interface ModelsTemplateApplyResult {
	modelsWritten: boolean;
	settingsWritten: boolean;
}

/**
 * Write the plan. settings.json is re-read right before its merge so keys
 * changed since planning survive, including per-model levels and reserves.
 */
export function applyModelsTemplate(plan: ModelsTemplatePlan): ModelsTemplateApplyResult {
	// Parse settings.json first: if it broke since planning, fail before
	// models.json is touched rather than leaving a half-applied template.
	const settings = readJsonObject(plan.settingsPath).data;

	let modelsWritten = false;
	if (plan.modelsChanged) {
		writeJsonObjectAtomic(plan.modelsPath, plan.document, {
			newFileMode: 0o600,
			forceMode: 0o600,
			rejectDanglingSymlink: true,
		});
		modelsWritten = true;
	}

	let settingsWritten = false;
	const patch: JsonObject = { ...plan.settingsPatch };
	const levels = missingThinkingLevels(settings, plan.thinkingLevels);
	if (Object.keys(levels).length > 0) patch.modelThinkingLevels = levels;
	const merged = deepMerge(mergeModelReserves(settings, plan.modelReserves), patch);
	if (!jsonEquals(merged, settings)) {
		writeJsonObjectAtomic(plan.settingsPath, merged);
		settingsWritten = true;
	}

	return { modelsWritten, settingsWritten };
}
