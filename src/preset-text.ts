/** Shared display-width rules for preset menus, descriptions and confirmations. */
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

export function fit(text: string, width: number): string {
	return width <= 0 ? "" : truncateToWidth(text, width, "");
}

export function wrapText(text: string, width: number): string[] {
	return wrapPlain(text, width).filter((line) => line !== "");
}

/** The longest start of `text` that fits in `width` columns (CJK characters take two). */
function headToWidth(text: string, width: number): string {
	let head = "";
	let used = 0;
	for (const char of text) {
		const size = visibleWidth(char);
		if (used + size > width && head) break;
		head += char;
		used += size;
	}
	return head;
}

/** Wide (CJK) characters: text that may break between any two of them. */
const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/u;

/** Punctuation that must not start a line (kinsoku): it stays with the character before it. */
const NO_LINE_START = /^[\u3001\u3002\uff0c\uff0e\uff1a\uff1b\uff01\uff1f\uff09\u300d\u300f\u300b\u3009\u3011\u201d\u2019,.;:!?)\]]/u;

/**
 * The longest start of `text` within `width` that ends where a line may
 * break: next to a wide character (never inside a Latin run such as
 * PI_PRESET_LANG) and not before closing punctuation. Empty when there is none.
 */
function cjkHead(text: string, width: number): string {
	const chars = [...text];
	let used = 0;
	let best = 0;
	let length = 0;
	for (let i = 0; i < chars.length; i++) {
		used += visibleWidth(chars[i]!);
		if (used > width) break;
		length += chars[i]!.length;
		const next = chars[i + 1];
		if (next === undefined) break;
		const breakable = WIDE.test(chars[i]!) || WIDE.test(next);
		if (breakable && !NO_LINE_START.test(next)) best = length;
	}
	return text.slice(0, best);
}

/** Where to hard-split a word wider than a line: at a CJK break if there is one, else by width. */
function breakHead(text: string, width: number): string {
	return cjkHead(text, width) || headToWidth(text, width);
}

/**
 * Word wrap that keeps long words (paths, URLs) by hard-splitting them.
 * Chinese text has no spaces, so a sentence is one long "word": it fills the
 * rest of the current line and breaks between characters, never before
 * closing punctuation.
 */
export function wrapPlain(text: string, width: number): string[] {
	if (width <= 0) return [];
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		let current = "";
		for (const word of paragraph.split(/\s+/)) {
			if (!word) continue;
			let rest = word;
			// CJK text continues on the current line instead of starting a new one.
			if (current && WIDE.test(rest) && visibleWidth(`${current} ${rest}`) > width) {
				const room = width - visibleWidth(current) - 1;
				const head = room >= 2 ? cjkHead(rest, room) : "";
				if (head) {
					lines.push(`${current} ${head}`);
					current = "";
					rest = rest.slice(head.length);
				}
			}
			while (visibleWidth(rest) > width) {
				if (current) {
					lines.push(current);
					current = "";
				}
				const head = breakHead(rest, width);
				lines.push(head);
				rest = rest.slice(head.length);
			}
			const candidate = current ? `${current} ${rest}` : rest;
			if (visibleWidth(candidate) <= width) current = candidate;
			else {
				lines.push(current);
				current = rest;
			}
		}
		lines.push(current);
	}
	while (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
	return lines;
}
