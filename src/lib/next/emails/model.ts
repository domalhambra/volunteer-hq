/**
 * Rich-text document model for email templates, with bidirectional conversion to
 * the exact marks used on the workbook's `Email templates` tab and parsed by
 * `emailFormat` / `emailStripMarks` in `apps-script/welcome/Core.js`.
 *
 * Marks supported:
 *   - `**bold**`
 *   - `_italic_` (at word edges only; underscores inside words stay literal)
 *   - `- ` bullet list items
 *   - `[words](address)` links (web URL, email address, or link fill-in)
 *   - `{fill-in}` fill-in chips
 *   - `\*` and `\_` for literal stars and underscores
 *   - `[bracketed]` organizer note lines kept whole and held out of sent emails
 */
import { LINK_RE } from '../../schedule/templates';

export type TextRun = {
	kind: 'text';
	text: string;
	bold?: boolean;
	italic?: boolean;
};

export type FillRun = {
	kind: 'fill';
	/** Normalized fill-in name (trimmed, lowercased), e.g. `first name`. */
	name: string;
	/** Original inner text when parsed from marks, so untouched fill-ins round-trip verbatim. */
	raw?: string;
	bold?: boolean;
	italic?: boolean;
};

export type InlineAtom = TextRun | FillRun;

export type LinkRun = {
	kind: 'link';
	runs: InlineAtom[];
	address: string;
	bold?: boolean;
	italic?: boolean;
};

export type Run = TextRun | FillRun | LinkRun;

export type EmailBlock =
	| { kind: 'p'; lines: Run[][]; tightBefore?: boolean }
	| { kind: 'li'; runs: Run[]; tightBefore?: boolean }
	| { kind: 'note'; raw: string; tightBefore?: boolean };

export type EmailDoc = {
	blocks: EmailBlock[];
	leadingNewlines?: number;
	trailingNewlines?: number;
};

const FILL_RE = /\{([^{}]*)\}/g;
const BOLD_RE = /\*\*([^\s*](?:(?:[^*\n]|\*(?!\*))*?[^\s*])??)\*\*/g;
const ITALIC_RE = /(^|[\s(])_([^\s_](?:[^\n]*?[^\s_])??)_(?=$|[\s.,;:!?)])/gm;
const ADDR_RE = /[A-Za-z0-9][A-Za-z0-9._%*+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const LINK_FILL_INS = new Set(['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'runs link']);

const normFill = (s: string) => s.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");

/** True when a line has a `[bracketed]` organizer note (a typed `[words](address)` link is not one). */
export function isHeldLine(line: string): boolean {
	return /\[[^\]]*\]/.test(line.replace(new RegExp(LINK_RE.source, 'gi'), '$1'));
}

function escapeHtml(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
	return escapeHtml(s).replace(/"/g, '&quot;');
}

/** Matches `emailHref_` in `apps-script/welcome/Core.js`. */
export function hrefForAddress(address: string): string {
	const a = address.trim();
	if (/^https?:\/\//i.test(a)) return a;
	if (/^[^\s@/?#]+@[^\s@/?#]+$/.test(a)) return `mailto:${a}`;
	return /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#:]\S*)?$/i.test(a) ? `https://${a}` : '';
}

function plainLink(words: string, address: string): string {
	const bare = (x: string) => x.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
	if (!address) return words;
	return bare(words) === bare(address) ? address : `${words} (${address})`;
}

function hasOpenMarks(prefix: string): { bold: boolean; italic: boolean } {
	if (!prefix) return { bold: false, italic: false };
	const scratch = prefix.replace(/\\[*_]/g, 'xx');
	const remBold = scratch.replace(new RegExp(BOLD_RE.source, 'g'), '');
	const remItalic = scratch.replace(new RegExp(ITALIC_RE.source, 'gm'), '$1');
	return {
		bold: /\*\*(?:[^\s*]|$)/.test(remBold),
		italic: /(?:^|[\s(])_(?:[^\s_]|$)/.test(remItalic)
	};
}

function splitTrailingLinkPunct(url: string, prefix = ''): { url: string; rest: string } {
	const open = hasOpenMarks(prefix);
	let end = url.length;
	while (end > 0) {
		const ch = url.charAt(end - 1);
		if (/[.,;:!?]/.test(ch)) {
			end--;
		} else if (ch === ')') {
			const sub = url.slice(0, end);
			const opens = (sub.match(/\(/g) || []).length;
			const closes = (sub.match(/\)/g) || []).length;
			if (closes > opens) end--;
			else break;
		} else if (open.bold && end >= 2 && url.slice(end - 2, end) === '**') {
			end -= 2;
			open.bold = false;
		} else if (open.italic && ch === '_') {
			end--;
			open.italic = false;
		} else {
			break;
		}
	}
	return { url: url.slice(0, end), rest: url.slice(end) };
}

// =========================================================================
// MARKS -> MODEL
// =========================================================================

type FormatFlags = { bold?: boolean; italic?: boolean };

function mergeRuns<T extends Run>(runs: T[]): T[] {
	const out: T[] = [];
	for (const r of runs) {
		if (r.kind === 'text' && r.text === '') continue;
		const prev = out[out.length - 1];
		if (
			r.kind === 'text' &&
			prev &&
			prev.kind === 'text' &&
			Boolean(prev.bold) === Boolean(r.bold) &&
			Boolean(prev.italic) === Boolean(r.italic)
		) {
			prev.text += r.text;
		} else {
			out.push({ ...r });
		}
	}
	return out;
}

function withFlags<T extends { bold?: boolean; italic?: boolean }>(run: T, flags: FormatFlags): T {
	const out = { ...run };
	if (flags.bold) out.bold = true;
	else delete out.bold;
	if (flags.italic) out.italic = true;
	else delete out.italic;
	return out;
}

type ProtectedToken =
	| { kind: 'F'; name: string; raw: string }
	| { kind: 'L'; text: string }
	| { kind: 'E'; text: string }
	| { kind: 'X'; ch: string }
	| { kind: 'A'; words: string; address: string };

function parseInlineString(src: string, allowLinks: boolean): Run[] {
	if (!src) return [];
	let openTok = '\uE000';
	let closeTok = '\uE001';
	while (src.includes(openTok) || src.includes(closeTok)) {
		openTok += '\uE000';
		closeTok += '\uE001';
	}
	const tokens: ProtectedToken[] = [];
	const pushTok = (t: ProtectedToken) => {
		const idx = tokens.length;
		tokens.push(t);
		return `${openTok}P${idx}${closeTok}`;
	};
	const linkRe = new RegExp(`https?:\\/\\/[^\\s<>"{}${openTok}${closeTok}]+`, 'gi');
	const protect = (s: string) =>
		s
			.replace(FILL_RE, (_m, inner: string) => pushTok({ kind: 'F', name: normFill(inner), raw: inner }))
			.replace(linkRe, (match, offset: number, whole: string) => {
				const lineStart = offset > 0 ? whole.lastIndexOf('\n', offset - 1) + 1 : 0;
				const { url, rest } = splitTrailingLinkPunct(match, whole.slice(lineStart, offset));
				return pushTok({ kind: 'L', text: url }) + rest;
			})
			.replace(new RegExp(ADDR_RE.source, 'g'), (match) => pushTok({ kind: 'E', text: match }))
			.replace(/\\([*_])/g, (_m, ch: string) => pushTok({ kind: 'X', ch }));

	const withTyped = allowLinks
		? src.replace(new RegExp(LINK_RE.source, 'gi'), (_m, words: string, address: string) =>
				pushTok({ kind: 'A', words: words.trim(), address })
			)
		: src;
	const work = protect(withTyped);

	// Stage 1: match bold spans first (matching `emailHtmlMarks_` order in Core.js).
	const boldBodies: string[] = [];
	const afterBold = work.replace(new RegExp(BOLD_RE.source, 'g'), (_m, inner: string) => {
		const idx = boldBodies.length;
		boldBodies.push(inner);
		return `${openTok}B${idx}${closeTok}`;
	});

	const tokReSrc = `${openTok}([PB])(\\d+)${closeTok}`;

	const emitSegment = (seg: string, flags: FormatFlags, out: Run[]) => {
		let last = 0;
		const tokRe = new RegExp(tokReSrc, 'g');
		let m: RegExpExecArray | null;
		while ((m = tokRe.exec(seg)) !== null) {
			if (m.index > last) {
				out.push(withFlags<TextRun>({ kind: 'text', text: seg.slice(last, m.index) }, flags));
			}
			const kind = m[1];
			const idx = Number(m[2]);
			if (kind === 'B') {
				// Inside <strong>...</strong>, `emailHtmlMarks_` runs ITALIC_RE where left char is `>` and right is `<`.
				const inner = boldBodies[idx];
				const padded = `>${inner}<`;
				const nextFlags: FormatFlags = { ...flags, bold: true };
				parseItalicsInSegment(padded, 1, padded.length - 1, nextFlags, out);
			} else {
				const t = tokens[idx];
				if (t.kind === 'F') {
					out.push(withFlags<FillRun>({ kind: 'fill', name: t.name, ...(t.raw !== t.name ? { raw: t.raw } : {}) }, flags));
				} else if (t.kind === 'L' || t.kind === 'E') {
					out.push(withFlags<TextRun>({ kind: 'text', text: t.text }, flags));
				} else if (t.kind === 'X') {
					out.push(withFlags<TextRun>({ kind: 'text', text: t.ch }, flags));
				} else if (t.kind === 'A') {
					const innerRuns = parseInlineString(t.words, false) as InlineAtom[];
					out.push(withFlags<LinkRun>({ kind: 'link', runs: innerRuns, address: t.address }, flags));
				}
			}
			last = m.index + m[0].length;
		}
		if (last < seg.length) {
			out.push(withFlags<TextRun>({ kind: 'text', text: seg.slice(last) }, flags));
		}
	};

	const parseItalicsInSegment = (full: string, start: number, end: number, flags: FormatFlags, out: Run[]) => {
		const re = new RegExp(ITALIC_RE.source, 'gm');
		let cursor = start;
		let m: RegExpExecArray | null;
		while ((m = re.exec(full)) !== null) {
			const matchStart = m.index + m[1].length;
			const matchEnd = m.index + m[0].length;
			if (matchStart < start || matchEnd > end) continue;
			if (matchStart > cursor) emitSegment(full.slice(cursor, matchStart), flags, out);
			emitSegment(m[2], { ...flags, italic: true }, out);
			cursor = matchEnd;
		}
		if (cursor < end) emitSegment(full.slice(cursor, end), flags, out);
	};

	const out: Run[] = [];
	parseItalicsInSegment(afterBold, 0, afterBold.length, {}, out);
	return mergeRuns(out);
}

/** Parses a subject template string into runs (no bullets or newlines). */
export function subjectMarksToRuns(subject: string): Run[] {
	const clean = String(subject ?? '').replace(/\r\n?/g, '\n').replace(/\n/g, ' ');
	return parseInlineString(clean, true);
}

/** Parses a body template string into an `EmailDoc` preserving exact block structure and held notes. */
export function marksToDoc(body: string): EmailDoc {
	const src = String(body ?? '').replace(/\r\n?/g, '\n');
	if (src === '') return { blocks: [] };
	const rawLines = src.split('\n');
	let leadingNewlines = 0;
	while (leadingNewlines < rawLines.length && rawLines[leadingNewlines].trim() === '') leadingNewlines++;
	let trailingNewlines = 0;
	while (trailingNewlines < rawLines.length - leadingNewlines && rawLines[rawLines.length - 1 - trailingNewlines].trim() === '') {
		trailingNewlines++;
	}
	const slice = rawLines.slice(leadingNewlines, rawLines.length - trailingNewlines);
	const blocks: EmailBlock[] = [];

	let curPara: Run[][] | null = null;
	let curParaTight = false;
	let sawBlank = false;
	let hasAnyBlock = false;

	const flushPara = () => {
		if (!curPara) return;
		blocks.push({ kind: 'p', lines: curPara, ...(curParaTight ? { tightBefore: true } : {}) });
		curPara = null;
		curParaTight = false;
		hasAnyBlock = true;
	};

	for (const line of slice) {
		if (line.trim() === '') {
			flushPara();
			sawBlank = true;
			continue;
		}
		if (isHeldLine(line)) {
			flushPara();
			const tightBefore = hasAnyBlock && !sawBlank;
			blocks.push({ kind: 'note', raw: line, ...(tightBefore ? { tightBefore: true } : {}) });
			hasAnyBlock = true;
			sawBlank = false;
			continue;
		}
		if (line.startsWith('- ')) {
			flushPara();
			const prev = blocks[blocks.length - 1];
			const tightBefore = hasAnyBlock && !sawBlank && prev?.kind !== 'li';
			blocks.push({
				kind: 'li',
				runs: parseInlineString(line.slice(2), true),
				...(tightBefore ? { tightBefore: true } : {})
			});
			hasAnyBlock = true;
			sawBlank = false;
			continue;
		}
		if (!curPara) {
			curPara = [];
			curParaTight = hasAnyBlock && !sawBlank;
		}
		curPara.push(parseInlineString(line, true));
		sawBlank = false;
	}
	flushPara();
	return {
		blocks,
		...(leadingNewlines > 0 ? { leadingNewlines } : {}),
		...(trailingNewlines > 0 ? { trailingNewlines } : {})
	};
}

// =========================================================================
// MODEL -> MARKS
// =========================================================================

const URL_OR_ADDR_RE = /https?:\/\/[^\s<>"{}]+|[A-Za-z0-9][A-Za-z0-9._%*+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/gi;

/**
 * Escapes literal `*` and `_` inside a plain text run only where unescaped
 * characters could form `**bold**` or word-edge `_italic_`, leaving URLs,
 * email addresses, snake_case, and standalone single `*` intact.
 */
function escapeLiteralText(text: string, prevChar: string, nextChar: string): string {
	if (!text.includes('*') && !text.includes('_')) return text;
	// Keep bare URLs and email addresses completely untouched (Core.js protects them before marks).
	const parts: { text: string; raw: boolean }[] = [];
	let last = 0;
	URL_OR_ADDR_RE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = URL_OR_ADDR_RE.exec(text)) !== null) {
		if (m.index > last) parts.push({ text: text.slice(last, m.index), raw: false });
		parts.push({ text: m[0], raw: true });
		last = m.index + m[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last), raw: false });

	const escapeChunk = (chunk: string, leftBoundary: string, rightBoundary: string): string => {
		let out = '';
		for (let i = 0; i < chunk.length; i++) {
			const ch = chunk[i];
			const before = i === 0 ? leftBoundary : chunk[i - 1];
			const after = i === chunk.length - 1 ? rightBoundary : chunk[i + 1];
			if (ch === '*') {
				// Escape `*` if it forms `**` with a neighbor or touches a bold delimiter.
				if (before === '*' || after === '*') out += '\\*';
				else out += '*';
			} else if (ch === '_') {
				const leftEdge = before === '' || /[\s(]/.test(before);
				const rightEdge = after === '' || /[\s.,;:!?)]/.test(after);
				if (leftEdge || rightEdge) out += '\\_';
				else out += '_';
			} else {
				out += ch;
			}
		}
		return out;
	};

	let result = '';
	for (let i = 0; i < parts.length; i++) {
		const p = parts[i];
		if (p.raw) {
			result += p.text;
		} else {
			const lb = i === 0 ? prevChar : parts[i - 1].text.slice(-1);
			const rb = i === parts.length - 1 ? nextChar : parts[i + 1].text.charAt(0);
			result += escapeChunk(p.text, lb, rb);
		}
	}
	return result;
}

/** Normalizes edge spaces out of bold/italic runs so `**...**` and `_..._` always satisfy Core.js's non-space boundaries. */
function normalizeFormattedEdgeSpaces(runs: Run[]): Run[] {
	const merged = mergeRuns(runs);
	const out: Run[] = [];
	for (let i = 0; i < merged.length; i++) {
		const r = merged[i];
		if (r.kind !== 'text' || (!r.bold && !r.italic)) {
			out.push(r);
			continue;
		}
		const prev = merged[i - 1];
		const next = merged[i + 1];
		const samePrev = prev && Boolean(prev.bold) === Boolean(r.bold) && Boolean(prev.italic) === Boolean(r.italic);
		const sameNext = next && Boolean(next.bold) === Boolean(r.bold) && Boolean(next.italic) === Boolean(r.italic);
		let body = r.text;
		let lead = '';
		let trail = '';
		if (!samePrev) {
			const m = /^(\s+)/.exec(body);
			if (m) {
				lead = m[1];
				body = body.slice(lead.length);
			}
		}
		if (!sameNext) {
			const m = /(\s+)$/.exec(body);
			if (m) {
				trail = m[1];
				body = body.slice(0, body.length - trail.length);
			}
		}
		if (lead) out.push({ kind: 'text', text: lead });
		if (body) out.push({ ...r, text: body });
		if (trail) out.push({ kind: 'text', text: trail });
	}
	return mergeRuns(out);
}

function serializeAtom(run: Run, prevChar: string, nextChar: string): string {
	if (run.kind === 'fill') return `{${run.raw ?? run.name}}`;
	if (run.kind === 'link') {
		const label = serializeRuns(run.runs, true);
		return `[${label}](${run.address})`;
	}
	return escapeLiteralText(run.text, prevChar, nextChar);
}

/**
 * Serializes runs into workbook marks. Groups adjacent runs with the same bold
 * or italic flags, always placing `_` outside `**` when both apply so Core.js's
 * `emailFormat` renders `<em><strong>...</strong></em>`.
 */
export function serializeRuns(rawRuns: readonly Run[], insideLink = false): string {
	const runs = normalizeFormattedEdgeSpaces([...rawRuns]);
	if (runs.length === 0) return '';

	// Group contiguous runs by italic first, then by bold inside each italic group.
	type ItalicGroup = { italic: boolean; runs: Run[] };
	const italicGroups: ItalicGroup[] = [];
	for (const r of runs) {
		const it = Boolean(r.italic);
		const last = italicGroups[italicGroups.length - 1];
		if (last && last.italic === it) last.runs.push(r);
		else italicGroups.push({ italic: it, runs: [r] });
	}

	const serializeBoldGrouped = (groupRuns: Run[], outerPrev: string, outerNext: string): string => {
		type BoldGroup = { bold: boolean; runs: Run[] };
		const boldGroups: BoldGroup[] = [];
		for (const r of groupRuns) {
			const b = Boolean(r.bold);
			const last = boldGroups[boldGroups.length - 1];
			if (last && last.bold === b) last.runs.push(r);
			else boldGroups.push({ bold: b, runs: [r] });
		}
		let out = '';
		for (let gi = 0; gi < boldGroups.length; gi++) {
			const bg = boldGroups[gi];
			const prev = gi === 0 ? outerPrev : boldGroups[gi - 1].bold ? '*' : out.slice(-1);
			const next =
				gi === boldGroups.length - 1
					? outerNext
					: boldGroups[gi + 1].bold
						? '*'
						: firstCharOf(boldGroups[gi + 1].runs[0]);
			let inner = '';
			for (let ri = 0; ri < bg.runs.length; ri++) {
				const r = bg.runs[ri];
				const p = ri === 0 ? (bg.bold ? '*' : prev) : inner.slice(-1);
				const n = ri === bg.runs.length - 1 ? (bg.bold ? '*' : next) : firstCharOf(bg.runs[ri + 1]);
				inner += serializeAtom(r, p, n);
			}
			if (bg.bold && inner !== '') out += `**${inner}**`;
			else out += inner;
		}
		return out;
	};

	let out = '';
	for (let i = 0; i < italicGroups.length; i++) {
		const ig = italicGroups[i];
		const prevChar = i === 0 ? '' : out.slice(-1);
		const nextChar = i === italicGroups.length - 1 ? '' : firstCharOf(italicGroups[i + 1].runs[0]);
		const canItalic =
			ig.italic &&
			(prevChar === '' || /[\s(]/.test(prevChar)) &&
			(nextChar === '' || /[\s.,;:!?)]/.test(nextChar));
		const inner = serializeBoldGrouped(ig.runs, canItalic ? '_' : prevChar, canItalic ? '_' : nextChar);
		if (canItalic && inner !== '') {
			out += `_${inner}_`;
		} else {
			// If italic is inside bold or link text, emit inner text; word-edge check protects Core.js compatibility.
			out += insideLink && ig.italic && prevChar === '' && nextChar === '' && inner !== '' ? `_${inner}_` : inner;
		}
	}
	return out;
}

function firstCharOf(run: Run | undefined): string {
	if (!run) return '';
	if (run.kind === 'fill') return '{';
	if (run.kind === 'link') return '[';
	return run.text.charAt(0);
}

/** Converts subject runs back into the workbook's subject mark string. */
export function runsToSubjectMarks(runs: readonly Run[]): string {
	return serializeRuns(runs).replace(/\r?\n/g, ' ');
}

/** Converts an `EmailDoc` back into the workbook's exact body mark string. */
export function docToMarks(doc: EmailDoc): string {
	const parts: string[] = [];
	for (let i = 0; i < doc.blocks.length; i++) {
		const b = doc.blocks[i];
		const prev = doc.blocks[i - 1];
		let text: string;
		if (b.kind === 'note') {
			text = b.raw;
		} else if (b.kind === 'li') {
			text = `- ${serializeRuns(b.runs)}`;
		} else {
			text = b.lines.map((line) => serializeRuns(line)).join('\n');
		}
		if (i === 0) {
			parts.push(text);
		} else {
			const singleNewline = (b.kind === 'li' && prev?.kind === 'li') || Boolean(b.tightBefore);
			parts.push((singleNewline ? '\n' : '\n\n') + text);
		}
	}
	const lead = doc.leadingNewlines ? '\n'.repeat(doc.leadingNewlines) : '';
	const trail = doc.trailingNewlines ? '\n'.repeat(doc.trailingNewlines) : '';
	return lead + parts.join('') + trail;
}

// =========================================================================
// PREVIEW RENDERER (1:1 with `emailFormat` and `emailStripMarks` in Core.js)
// =========================================================================

function prepareForFormat(template: string) {
	const src = String(template ?? '').replace(/\r\n?/g, '\n');
	let openTok = '\uE000';
	let closeTok = '\uE001';
	while (src.includes(openTok) || src.includes(closeTok)) {
		openTok += '\uE000';
		closeTok += '\uE001';
	}
	const fills: { raw: string; norm: string }[] = [];
	const links: string[] = [];
	const emails: string[] = [];
	const escapes: string[] = [];
	const typed: { words: string; address: string; fill: { raw: string; norm: string } | null }[] = [];
	const tok = (kind: string, idx: number) => `${openTok}${kind}${idx}${closeTok}`;
	const linkRe = new RegExp(`https?:\\/\\/[^\\s<>"{}${openTok}${closeTok}]+`, 'gi');

	const setAside = (str: string) =>
		str
			.replace(FILL_RE, (raw, name: string) => {
				const idx = fills.length;
				fills.push({ raw, norm: normFill(name) });
				return tok('F', idx);
			})
			.replace(linkRe, (match, offset: number, whole: string) => {
				const lineStart = offset > 0 ? whole.lastIndexOf('\n', offset - 1) + 1 : 0;
				const split = splitTrailingLinkPunct(match, whole.slice(lineStart, offset));
				const idx = links.length;
				links.push(split.url);
				return tok('L', idx) + split.rest;
			})
			.replace(new RegExp(ADDR_RE.source, 'g'), (match) => {
				const idx = emails.length;
				emails.push(match);
				return tok('E', idx);
			})
			.replace(/\\([*_])/g, (_m, ch: string) => {
				const idx = escapes.length;
				escapes.push(ch);
				return tok('X', idx);
			});

	const work = setAside(
		src.replace(new RegExp(LINK_RE.source, 'gi'), (_m, words: string, address: string) => {
			const idx = typed.length;
			const fill = /^\{([^{}]*)\}$/.exec(address);
			typed.push({
				words: setAside(words.trim()),
				address,
				fill: fill ? { raw: address, norm: normFill(fill[1]) } : null
			});
			return tok('A', idx);
		})
	);
	const tokRe = new RegExp(`${openTok}([FLXEA])(\\d+)${closeTok}`, 'g');
	return { work, fills, links, emails, escapes, typed, tokRe };
}

function restoreTokens(
	str: string,
	prep: ReturnType<typeof prepareForFormat>,
	fillFn: (f: { raw: string; norm: string }) => string,
	linkFn: (u: string) => string,
	emailFn: (e: string) => string,
	typedFn?: (a: { words: string; address: string; fill: { raw: string; norm: string } | null }) => string
): string {
	return str.replace(new RegExp(prep.tokRe.source, 'g'), (_m, kind: string, idxStr: string) => {
		const idx = Number(idxStr);
		if (kind === 'X') return prep.escapes[idx];
		if (kind === 'A' && typedFn) return typedFn(prep.typed[idx]);
		if (kind === 'L') return linkFn(prep.links[idx]);
		if (kind === 'E') return emailFn(prep.emails[idx]);
		return fillFn(prep.fills[idx]);
	});
}

const plainMarks = (str: string) =>
	str.replace(new RegExp(BOLD_RE.source, 'g'), '$1').replace(new RegExp(ITALIC_RE.source, 'gm'), '$1$2');

const htmlMarks = (str: string) =>
	escapeHtml(str)
		.replace(new RegExp(BOLD_RE.source, 'g'), '<strong>$1</strong>')
		.replace(new RegExp(ITALIC_RE.source, 'gm'), '$1<em>$2</em>');

/** Exact TypeScript equivalent of `emailFormat` in `apps-script/welcome/Core.js`. */
export function formatEmailBody(
	template: string,
	valueOf: (name: string) => string | undefined
): { text: string; html: string } {
	const prep = prepareForFormat(template);
	const cache: Record<string, string> = {};
	const lookup = (fill: { raw: string; norm: string }) => {
		if (!Object.hasOwn(cache, fill.norm)) {
			const v = valueOf(fill.norm);
			cache[fill.norm] = v === undefined || v === null ? '' : String(v).replace(/\r\n?/g, '\n');
		}
		return cache[fill.norm];
	};
	const addressOf = (link: { address: string; fill: { raw: string; norm: string } | null }) =>
		link.fill ? lookup(link.fill).trim() : link.address;

	const text = restoreTokens(plainMarks(prep.work), prep, lookup, (x) => x, (x) => x, (link) => {
		const words = restoreTokens(plainMarks(link.words), prep, lookup, (x) => x, (x) => x);
		return plainLink(words, addressOf(link));
	});

	const lines = htmlMarks(prep.work).split('\n');
	const blocks: string[] = [];
	let para: string[] = [];
	let list: string[] = [];
	const flushPara = () => {
		if (!para.length) return;
		blocks.push(`<p>${para.join('<br>')}</p>`);
		para = [];
	};
	const flushList = () => {
		if (!list.length) return;
		blocks.push(`<ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul>`);
		list = [];
	};
	for (const line of lines) {
		if (line.trim() === '') {
			flushPara();
			flushList();
		} else if (line.startsWith('- ')) {
			flushPara();
			list.push(line.slice(2));
		} else {
			flushList();
			para.push(line);
		}
	}
	flushPara();
	flushList();

	const htmlValue = (fill: { raw: string; norm: string }) => escapeHtml(lookup(fill)).replace(/\n/g, '<br>');
	const anchor = (href: string, inner: string) => `<a href="${escapeAttr(href)}">${inner}</a>`;

	const html = restoreTokens(
		blocks.join('\n'),
		prep,
		(fill) => {
			const v = lookup(fill);
			if (LINK_FILL_INS.has(fill.norm) && /^https?:\/\//i.test(v)) {
				return anchor(v, escapeHtml(v));
			}
			return htmlValue(fill);
		},
		(u) => anchor(u, escapeHtml(u)),
		escapeHtml,
		(link) => {
			const words = restoreTokens(htmlMarks(link.words), prep, htmlValue, escapeHtml, escapeHtml);
			const href = hrefForAddress(addressOf(link));
			return href ? anchor(href, words) : words;
		}
	);
	return { text, html };
}

/** Exact TypeScript equivalent of `emailStripMarks` in `apps-script/welcome/Core.js`. */
export function stripEmailMarks(text: string): string {
	const prep = prepareForFormat(text);
	const raw = (fill: { raw: string; norm: string }) => fill.raw;
	return restoreTokens(plainMarks(prep.work), prep, raw, (x) => x, (x) => x, (link) =>
		restoreTokens(plainMarks(link.words), prep, raw, (x) => x, (x) => x)
	);
}

/**
 * Renders a full preview of subject and body as the workbook's scripts will
 * send them: drops `[bracketed]` organizer notes and lines whose fill-in has no
 * value, collapses double blank lines, and produces `{ subject, text, html, heldCount }`.
 */
export function renderEmailPreview(
	subjectMarks: string,
	bodyMarks: string,
	values: Record<string, string | undefined>
): { subject: string; text: string; html: string; heldCount: number } {
	const valueOf = (name: string) => (Object.hasOwn(values, name) ? values[name] : undefined);
	const has = (name: string) => {
		const v = valueOf(name);
		return v !== undefined && v !== null && v !== '';
	};
	const fillNamesIn = (line: string) => [...line.matchAll(FILL_RE)].map((m) => normFill(m[1]));

	const cleanText = (s: string) =>
		String(s ?? '')
			.replace(/\r/g, '')
			.split('\n')
			.map((l) => l.trimEnd())
			.join('\n');

	let heldCount = 0;
	const kept: string[] = [];
	for (const raw of cleanText(bodyMarks).split('\n')) {
		if (isHeldLine(raw)) {
			heldCount++;
			continue;
		}
		if (fillNamesIn(raw).some((n) => !has(n))) continue;
		if (raw === '' && (kept.length === 0 || kept[kept.length - 1] === '')) continue;
		kept.push(raw);
	}
	while (kept.length && kept[kept.length - 1] === '') kept.pop();

	const formatted = formatEmailBody(kept.join('\n'), valueOf);
	const subject = stripEmailMarks(cleanText(subjectMarks))
		.replace(FILL_RE, (_all, n: string) => valueOf(normFill(n)) ?? '')
		.replace(/\s+/g, ' ')
		.trim();

	return { subject, text: formatted.text, html: formatted.html, heldCount };
}
