import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { mattFiles, mattReferences } from "../src/matt-skills.ts";

/** Pi discovers the skills via package.json. Only bridge explicit cross-skill calls. */
export default function mattSkills(pi: ExtensionAPI): void {
	const files = mattFiles();
	pi.on("before_agent_start", event => {
		if (event.messageType !== "user" || !event.prompt.startsWith("<skill ")) return;
		const content = mattReferences(event.prompt, files);
		if (content) return { message: { customType: "matt-skill-context", content, display: false } };
	});
}
