import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

/** Pi's SDK can dispose a runner without session_shutdown. Its guarded
 * getters then throw, including the UI used to report an async failure. */
export function sessionActive(ctx: ExtensionContext): boolean {
	try {
		void ctx.sessionManager;
		return true;
	} catch {
		return false;
	}
}
