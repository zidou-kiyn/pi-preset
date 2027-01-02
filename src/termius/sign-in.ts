import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { chooseValue, showMenu } from "../preset-menu.ts";
import { promptMaskedWithUi } from "../preset-ui.ts";
import { loginJson, type LoginResponse } from "./install.ts";
import { messages } from "./messages.ts";

/** Run a login request, asking for an authenticator code or app approval when needed. */
async function loginWithRetries(ctx: ExtensionCommandContext, request: Record<string, unknown>, active: () => boolean): Promise<LoginResponse | undefined> {
	const m = messages();
	let response = await loginJson(request);
	for (let attempt = 0; active() && attempt < 3 && !response.ok; attempt++) {
		if (response.code === "otp_required") {
			const otp = await promptMaskedWithUi(ctx, m.otpTitle, m.otpHint);
			if (!active() || !otp) return undefined;
			response = await loginJson({ ...request, otp: otp.trim() });
		} else if (response.code === "approve_required") {
			const next = await showMenu(ctx, () => ({
				title: m.approveTitle,
				status: [m.approveStatus],
				items: [{ value: "retry", label: m.approveRetry }],
				cancelLabel: m.cancel,
			}));
			if (!active() || next !== "retry") return undefined;
			response = await loginJson(request);
		} else {
			break;
		}
	}
	return active() ? response : undefined;
}

/** Check ownership between every prompt and request, including retries. */
export async function requestSignIn(ctx: ExtensionCommandContext, active: () => boolean): Promise<LoginResponse | undefined> {
	const m = messages();
	const method = await chooseValue(
		ctx,
		m.signInWith,
		[
			{ value: "email", label: m.emailPassword },
			{ value: "google", label: m.google, description: m.googleHelp },
		],
		"email",
	);
	if (!active() || !method) return undefined;
	let storage = await loginJson({ action: "storage" });
	if (!active()) return;
	if (!storage.ok && storage.code === "file_consent_required") {
		const choice = await showMenu(ctx, () => ({
			title: m.fileStore,
			status: [m.fileWarning],
			items: [
				{ value: "cancel", label: m.cancel },
				{ value: "file", label: m.useFile },
			],
			cancelLabel: m.cancel,
		}));
		if (!active() || choice !== "file") return undefined;
		storage = await loginJson({ action: "storage", allow_file: true });
	}
	if (!active()) return;
	if (!storage.ok) return storage;
	if (method === "google") {
		const start = await loginJson({ action: "google_url" });
		if (!active()) return;
		if (!start.ok) return start;
		await ctx.ui.editor(m.googleEditor, String(start.url));
		if (!active()) return;
		const callback = await promptMaskedWithUi(ctx, m.callbackTitle, "termius://app/continue-sso?...");
		if (!active() || !callback) return undefined;
		const password = await promptMaskedWithUi(ctx, m.vaultPasswordTitle, m.vaultPasswordHint);
		if (!active() || !password) return undefined;
		return loginWithRetries(ctx, { action: "google", callback_url: callback.trim(), password }, active);
	}
	const username = await ctx.ui.input(m.emailTitle, "you@example.com");
	if (!active() || !username) return undefined;
	const password = await promptMaskedWithUi(ctx, m.passwordTitle, m.passwordHint);
	if (!active() || !password) return undefined;
	return loginWithRetries(ctx, { action: "email", username: username.trim(), password }, active);
}
