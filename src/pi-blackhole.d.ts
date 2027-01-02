// The npm distribution ships a JS bundle without a declaration for its entry.
declare module "pi-blackhole/dist/index.js" {
	export default function register(pi: import("@earendil-works/pi-coding-agent").ExtensionAPI): Promise<void>;
}
