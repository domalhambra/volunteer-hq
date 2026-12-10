/**
 * Reading rendered HTML the way a person or a screen reader does: the words,
 * the list items, the links and buttons with their names. Tests assert these,
 * not class names, attribute order or Svelte's comment markers.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ENTITIES[e]);

/** The words of a piece of HTML: no style, script, comments or tags; spaces collapsed, none before a stop. */
export function textOf(html: string): string {
	return decode(
		html
			.replace(/<style[\s\S]*?<\/style>/g, ' ')
			.replace(/<script[\s\S]*?<\/script>/g, ' ')
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/<[^>]*>/g, ' ')
	)
		.replace(/\s+/g, ' ')
		// A tag ending just before a stop leaves no space in the words: "write to a@example.org."
		.replace(/ ([.,;:!?])(?=\s|$)/g, '$1')
		.trim();
}

/** One element's attributes, by name, in any order. */
export function attrsOf(tag: string): Record<string, string> {
	const out: Record<string, string> = {};
	const open = tag.match(/^<[a-zA-Z][\w-]*([\s\S]*?)\/?>/)?.[1] ?? '';
	for (const m of open.matchAll(/([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) out[m[1]] = decode(m[2] ?? m[3] ?? m[4] ?? '');
	return out;
}

export type El = { tag: string; attrs: Record<string, string>; html: string; text: string };

/**
 * Every element of a tag, in page order, with its attributes, inner HTML and
 * words. Nested elements of the same tag are matched by depth.
 */
export function elements(html: string, tag: string): El[] {
	const out: { at: number; el: El }[] = [];
	const isVoid = /^(input|img|meta|link|br|hr)$/i.test(tag);
	const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
	const stack: { at: number; open: string; inner: number }[] = [];
	for (const m of html.matchAll(re)) {
		if (isVoid || m[0].endsWith('/>')) {
			if (!m[1]) out.push({ at: m.index!, el: { tag, attrs: attrsOf(m[0]), html: '', text: '' } });
		} else if (!m[1]) {
			stack.push({ at: m.index!, open: m[0], inner: m.index! + m[0].length });
		} else {
			const o = stack.pop();
			if (!o) continue;
			const inner = html.slice(o.inner, m.index!);
			out.push({ at: o.at, el: { tag, attrs: attrsOf(o.open), html: inner, text: textOf(inner) } });
		}
	}
	return out.sort((a, b) => a.at - b.at).map((o) => o.el);
}

/** The links and buttons, in page order, each with its words. */
export function controls(html: string): El[] {
	const found: { at: number; el: El }[] = [];
	for (const tag of ['a', 'button']) {
		const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
		for (const m of html.matchAll(re)) found.push({ at: m.index!, el: { tag, attrs: attrsOf(m[0]), html: m[1], text: textOf(m[1]) } });
	}
	return found.sort((a, b) => a.at - b.at).map((f) => f.el);
}

/** The words of each list item, in page order. */
export const listItems = (html: string): string[] => elements(html, 'li').map((e) => e.text);

/** The top-level elements of a piece of HTML, in order (a grid's cells, a list's rows). */
export function children(html: string): El[] {
	const out: El[] = [];
	const clean = html.replace(/<!--[\s\S]*?-->/g, '');
	const re = /<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g;
	let depth = 0;
	let open: { tag: string; text: string; inner: number } | null = null;
	for (const m of clean.matchAll(re)) {
		const [whole, close, tag, self] = m;
		const isVoid = self === '/' || /^(input|img|meta|link|br|hr)$/i.test(tag);
		if (!close) {
			if (depth === 0) {
				if (isVoid) out.push({ tag, attrs: attrsOf(whole), html: '', text: '' });
				else open = { tag, text: whole, inner: m.index! + whole.length };
			}
			if (!isVoid) depth++;
		} else {
			depth--;
			if (depth === 0 && open) {
				const inner = clean.slice(open.inner, m.index!);
				out.push({ tag: open.tag, attrs: attrsOf(open.text), html: inner, text: textOf(inner) });
				open = null;
			}
		}
	}
	return out;
}
