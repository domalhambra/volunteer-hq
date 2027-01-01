<script lang="ts">
	/**
	 * WYSIWYG email template editor built directly on `contenteditable` + our own
	 * document model (`model.ts`), with live side-by-side preview as a made-up
	 * volunteer gets the email. Without JavaScript, falls back to plain Subject
	 * and Body fields with a clear explanation of the workbook marks.
	 */
	import { checkEmail } from './check';
	import { onMount, tick, untrack } from 'svelte';
	import SaveForm from '../SaveForm.svelte';
	import TestEmailPanel from './TestEmailPanel.svelte';
	import type { TestEmailClientState } from '../../server/next/testEmails';
	import { usable } from '../../schedule/templates';
	import {
		docToMarks,
		marksToDoc,
		renderEmailPreview,
		runsToSubjectMarks,
		subjectMarksToRuns,
		type EmailBlock,
		type EmailDoc,
		type InlineAtom,
		type LinkRun,
		type Run
	} from './model';
	import type { EmailSummary, FillInChoice } from './types';

	let {
		email,
		fillIns,
		exampleValues,
		exampleVolunteer,
		fromLine,
		saveRefusal = null,
		heldNotice = null,
		testEmails = null
	}: {
		email: EmailSummary;
		fillIns: readonly FillInChoice[];
		exampleValues: Record<string, string>;
		exampleVolunteer: { name: string; email: string };
		fromLine: string;
		saveRefusal?: string | null;
		heldNotice?: string | null;
		testEmails?: TestEmailClientState | null;
	} = $props();

	let jsReady = $state(false);
	// svelte-ignore state_referenced_locally
	let savedSubject = $state(email.subject);
	// svelte-ignore state_referenced_locally
	let savedBody = $state(email.body);
	// svelte-ignore state_referenced_locally
	let subjectMarks = $state(email.subject);
	// svelte-ignore state_referenced_locally
	let bodyMarks = $state(email.body);

	let subjEl = $state<HTMLDivElement | null>(null);
	let bodyEl = $state<HTMLDivElement | null>(null);
	let linkInputEl = $state<HTMLInputElement | null>(null);
	let addSelectValue = $state('');

	let boldOn = $state(false);
	let italicOn = $state(false);
	let listOn = $state(false);
	let inSubject = $state(false);

	let linkOpen = $state(false);
	let linkAddress = $state('');
	let linkError = $state('');

	let savedRange: Range | null = null;

	// Explicit undo/redo snapshot stack so Cmd/Ctrl+Z cleanly reverses typing, chips, links, and formatting.
	type Snap = { subject: string; body: string };
	let undoStack = $state<Snap[]>([]);
	let redoStack = $state<Snap[]>([]);

	// Sync state when email prop changes (e.g., after SaveForm invalidates or navigation).
	$effect(() => {
		const nextSubj = email.subject;
		const nextBody = email.body;
		if (savedSubject !== nextSubj || savedBody !== nextBody) {
			savedSubject = nextSubj;
			savedBody = nextBody;
			subjectMarks = nextSubj;
			bodyMarks = nextBody;
			undoStack = [];
			redoStack = [];
			if (jsReady) {
				void tick().then(() => hydrateEditors(nextSubj, nextBody));
			}
		}
	});

	// The save form takes the boxes away to say "Saved" and puts new, empty ones back
	// (after Undo, say). Fill them each time they appear, or the words look lost.
	$effect(() => {
		if (subjEl && bodyEl) untrack(() => hydrateEditors(subjectMarks, bodyMarks));
	});

	const fillLabelByKey = $derived(new Map(fillIns.map((f) => [f.key as string, f.label])));
	const linkFillChoices = $derived(fillIns.filter((f) => f.key.endsWith('link')));

	const isDirty = $derived(subjectMarks !== savedSubject || bodyMarks !== savedBody);
	const liveCheck = $derived(checkEmail(email.key, { subject: subjectMarks, body: bodyMarks }));
	const canSave = $derived(!saveRefusal && isDirty && usable(liveCheck));

	const checkProblemText = $derived.by(() => {
		if (usable(liveCheck)) return '';
		if (liveCheck.kind === 'blank') return 'Enter both a subject and an email body before saving.';
		if (liveCheck.kind === 'needs') return `Add the required detail (${fillLabelByKey.get(liveCheck.fillIn ?? '') ?? liveCheck.fillIn}) using “Add a Detail”.`;
		if (liveCheck.kind === 'unknown') {
			return liveCheck.fillIn === '{' || liveCheck.fillIn === '}'
				? 'Remove the stray curly bracket before saving.'
				: `Remove the unknown detail {${liveCheck.fillIn}} before saving.`;
		}
		if (liveCheck.kind === 'unfit') return `Remove {${liveCheck.fillIn}}, which does not fit “${email.sentenceName}”.`;
		if (liveCheck.kind === 'subject-lines') return `Move {${liveCheck.fillIn}} out of the subject into the email body.`;
		return 'Fix the email before saving.';
	});

	const preview = $derived(renderEmailPreview(subjectMarks, bodyMarks, exampleValues));

	onMount(() => {
		jsReady = true;

		const onSelChange = () => updateToolbarState();
		document.addEventListener('selectionchange', onSelChange);
		return () => document.removeEventListener('selectionchange', onSelChange);
	});

	// ---- DOM <-> Model conversion ----

	function chipLabel(name: string): string {
		return fillLabelByKey.get(name) ?? name;
	}

	function createFillChip(name: string, raw?: string): HTMLSpanElement {
		const chip = document.createElement('span');
		chip.className = 'email-field';
		chip.contentEditable = 'false';
		chip.dataset.fill = name;
		if (raw && raw !== name) chip.dataset.raw = raw;
		chip.textContent = chipLabel(name);
		chip.title = `Filled in automatically for each volunteer ({${name}})`;
		return chip;
	}

	function appendAtomsToDom(parent: Node, runs: readonly Run[]) {
		for (const r of runs) {
			let node: Node;
			if (r.kind === 'fill') {
				node = createFillChip(r.name, r.raw);
			} else if (r.kind === 'link') {
				const a = document.createElement('a');
				a.setAttribute('href', r.address);
				a.dataset.linkAddr = r.address;
				appendAtomsToDom(a, r.runs);
				node = a;
			} else {
				node = document.createTextNode(r.text);
			}
			if (r.italic) {
				const em = document.createElement('em');
				em.appendChild(node);
				node = em;
			}
			if (r.bold) {
				const strong = document.createElement('strong');
				strong.appendChild(node);
				node = strong;
			}
			parent.appendChild(node);
		}
		if (runs.length > 0 && runs[runs.length - 1].kind === 'fill') {
			parent.appendChild(document.createTextNode('\u200B'));
		}
	}

	function hydrateEditors(subj: string, body: string) {
		if (subjEl) {
			subjEl.replaceChildren();
			const runs = subjectMarksToRuns(subj);
			appendAtomsToDom(subjEl, runs);
		}
		if (bodyEl) {
			bodyEl.replaceChildren();
			const doc = marksToDoc(body);
			let ul: HTMLUListElement | null = null;
			for (const b of doc.blocks) {
				if (b.kind === 'li') {
					if (!ul) {
						ul = document.createElement('ul');
						if (b.tightBefore) ul.dataset.tightBefore = '1';
						bodyEl.appendChild(ul);
					}
					const li = document.createElement('li');
					appendAtomsToDom(li, b.runs);
					if (!li.textContent) li.appendChild(document.createElement('br'));
					ul.appendChild(li);
					continue;
				}
				ul = null;
				if (b.kind === 'note') {
					const noteDiv = document.createElement('div');
					noteDiv.className = 'email-note-block';
					noteDiv.dataset.noteBlock = '1';
					if (b.tightBefore) noteDiv.dataset.tightBefore = '1';
					noteDiv.textContent = b.raw;
					bodyEl.appendChild(noteDiv);
					continue;
				}
				const p = document.createElement('p');
				if (b.tightBefore) p.dataset.tightBefore = '1';
				b.lines.forEach((lineRuns, li) => {
					if (li > 0) p.appendChild(document.createElement('br'));
					appendAtomsToDom(p, lineRuns);
				});
				if (!p.textContent && p.children.length === 0) p.appendChild(document.createElement('br'));
				bodyEl.appendChild(p);
			}
			if (doc.blocks.length === 0) {
				const p = document.createElement('p');
				p.appendChild(document.createElement('br'));
				bodyEl.appendChild(p);
			}
		}
	}

	type DomFmt = { bold?: boolean; italic?: boolean };

	function readInlineRuns(root: Node, fmt: DomFmt, allowLinks: boolean, out: Run[]) {
		for (const child of Array.from(root.childNodes)) {
			if (child.nodeType === Node.TEXT_NODE) {
				const t = (child.nodeValue ?? '').replace(/\u200B/g, '');
				if (t) out.push({ kind: 'text', text: t, ...(fmt.bold ? { bold: true } : {}), ...(fmt.italic ? { italic: true } : {}) });
				continue;
			}
			if (child.nodeType !== Node.ELEMENT_NODE) continue;
			const el = child as HTMLElement;
			if (el.dataset.fill) {
				out.push({
					kind: 'fill',
					name: el.dataset.fill,
					...(el.dataset.raw ? { raw: el.dataset.raw } : {}),
					...(fmt.bold ? { bold: true } : {}),
					...(fmt.italic ? { italic: true } : {})
				});
				continue;
			}
			const tag = el.tagName;
			const nextFmt: DomFmt = { ...fmt };
			if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(el.style.fontWeight)) nextFmt.bold = true;
			if (tag === 'I' || tag === 'EM' || el.style.fontStyle === 'italic') nextFmt.italic = true;
			if (tag === 'A' && allowLinks) {
				const addr = el.dataset.linkAddr || el.getAttribute('href') || '';
				const inner: Run[] = [];
				readInlineRuns(el, {}, false, inner);
				const atoms = inner.filter((r): r is InlineAtom => r.kind === 'text' || r.kind === 'fill');
				if (addr && atoms.length > 0) {
					const linkRun: LinkRun = {
						kind: 'link',
						runs: atoms,
						address: addr,
						...(nextFmt.bold ? { bold: true } : {}),
						...(nextFmt.italic ? { italic: true } : {})
					};
					out.push(linkRun);
				} else {
					for (const r of inner) out.push(r);
				}
				continue;
			}
			readInlineRuns(el, nextFmt, allowLinks, out);
		}
	}

	function readParagraphLines(el: HTMLElement): Run[][] {
		const lines: Run[][] = [[]];
		const walk = (node: Node, fmt: DomFmt) => {
			for (const child of Array.from(node.childNodes)) {
				if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'BR') {
					lines.push([]);
					continue;
				}
				if (child.nodeType === Node.TEXT_NODE) {
					const t = (child.nodeValue ?? '').replace(/\u200B/g, '');
					if (t) {
						lines[lines.length - 1].push({
							kind: 'text',
							text: t,
							...(fmt.bold ? { bold: true } : {}),
							...(fmt.italic ? { italic: true } : {})
						});
					}
					continue;
				}
				if (child.nodeType !== Node.ELEMENT_NODE) continue;
				const sub = child as HTMLElement;
				if (sub.dataset.fill) {
					lines[lines.length - 1].push({
						kind: 'fill',
						name: sub.dataset.fill,
						...(sub.dataset.raw ? { raw: sub.dataset.raw } : {}),
						...(fmt.bold ? { bold: true } : {}),
						...(fmt.italic ? { italic: true } : {})
					});
					continue;
				}
				const tag = sub.tagName;
				const nextFmt: DomFmt = { ...fmt };
				if (tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(sub.style.fontWeight)) nextFmt.bold = true;
				if (tag === 'I' || tag === 'EM' || sub.style.fontStyle === 'italic') nextFmt.italic = true;
				if (tag === 'A') {
					const addr = sub.dataset.linkAddr || sub.getAttribute('href') || '';
					const inner: Run[] = [];
					readInlineRuns(sub, {}, false, inner);
					const atoms = inner.filter((r): r is InlineAtom => r.kind === 'text' || r.kind === 'fill');
					if (addr && atoms.length > 0) {
						lines[lines.length - 1].push({
							kind: 'link',
							runs: atoms,
							address: addr,
							...(nextFmt.bold ? { bold: true } : {}),
							...(nextFmt.italic ? { italic: true } : {})
						});
					}
					continue;
				}
				walk(sub, nextFmt);
			}
		};
		walk(el, {});
		// Drop a lone trailing empty line caused by contenteditable's placeholder <br>.
		while (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop();
		return lines;
	}

	function readBodyDoc(root: HTMLElement): EmailDoc {
		const blocks: EmailBlock[] = [];
		const isBlockTag = (n: Node) =>
			n.nodeType === Node.ELEMENT_NODE && ['P', 'DIV', 'UL', 'OL', 'LI'].includes((n as HTMLElement).tagName);

		let looseRuns: Run[] | null = null;
		const flushLoose = () => {
			if (looseRuns && looseRuns.length > 0) {
				blocks.push({ kind: 'p', lines: [looseRuns] });
			}
			looseRuns = null;
		};

		const walkContainer = (container: HTMLElement) => {
			for (const child of Array.from(container.childNodes)) {
				if (child.nodeType === Node.ELEMENT_NODE) {
					const el = child as HTMLElement;
					if (el.dataset.noteBlock === '1') {
						flushLoose();
						const raw = (el.textContent ?? '').replace(/\u200B/g, '').trim();
						if (raw) {
							blocks.push({
								kind: 'note',
								raw,
								...(el.dataset.tightBefore === '1' ? { tightBefore: true } : {})
							});
						}
						continue;
					}
					if (el.tagName === 'UL' || el.tagName === 'OL') {
						flushLoose();
						const tight = el.dataset.tightBefore === '1';
						Array.from(el.children).forEach((li, idx) => {
							const runs: Run[] = [];
							readInlineRuns(li, {}, true, runs);
							if (runs.length > 0) {
								blocks.push({
									kind: 'li',
									runs,
									...(idx === 0 && tight ? { tightBefore: true } : {})
								});
							}
						});
						continue;
					}
					if (el.tagName === 'P' || el.tagName === 'DIV') {
						flushLoose();
						if (Array.from(el.childNodes).some(isBlockTag)) {
							walkContainer(el);
						} else {
							const lines = readParagraphLines(el).filter((l) => l.length > 0);
							if (lines.length > 0) {
								blocks.push({
									kind: 'p',
									lines,
									...(el.dataset.tightBefore === '1' ? { tightBefore: true } : {})
								});
							}
						}
						continue;
					}
					if (el.tagName === 'BR') {
						flushLoose();
						continue;
					}
				}
				if (!looseRuns) looseRuns = [];
				const holder = document.createElement('span');
				holder.appendChild(child.cloneNode(true));
				readInlineRuns(holder, {}, true, looseRuns);
			}
		};

		walkContainer(root);
		flushLoose();
		return { blocks };
	}

	function pushUndoSnapshot() {
		const top = undoStack[undoStack.length - 1];
		if (top && top.subject === subjectMarks && top.body === bodyMarks) return;
		undoStack = [...undoStack.slice(-40), { subject: subjectMarks, body: bodyMarks }];
		redoStack = [];
	}

	function syncFromDom(recordUndo = true) {
		const prevSubj = subjectMarks;
		const prevBody = bodyMarks;
		const nextSubj = subjEl ? runsToSubjectMarks(readRunsFromEl(subjEl)) : subjectMarks;
		const nextBody = bodyEl ? docToMarks(readBodyDoc(bodyEl)) : bodyMarks;
		if (nextSubj !== prevSubj || nextBody !== prevBody) {
			if (recordUndo) {
				undoStack = [...undoStack.slice(-40), { subject: prevSubj, body: prevBody }];
				redoStack = [];
			}
			subjectMarks = nextSubj;
			bodyMarks = nextBody;
		}
		updateToolbarState();
	}

	function readRunsFromEl(el: HTMLElement): Run[] {
		const runs: Run[] = [];
		readInlineRuns(el, {}, true, runs);
		return runs;
	}

	// ---- Selection & Toolbar ----

	function keepSelection() {
		const sel = window.getSelection();
		if (!sel || sel.rangeCount === 0) return;
		const node = sel.anchorNode;
		if (node && (bodyEl?.contains(node) || subjEl?.contains(node))) {
			savedRange = sel.getRangeAt(0).cloneRange();
			inSubject = Boolean(subjEl?.contains(node));
		}
	}

	function restoreSelection(preferBody = false): boolean {
		const sel = window.getSelection();
		if (!sel) return false;
		const valid =
			savedRange &&
			((!preferBody && subjEl?.contains(savedRange.startContainer)) || bodyEl?.contains(savedRange.startContainer));
		if (valid && savedRange) {
			const target = subjEl?.contains(savedRange.startContainer) ? subjEl : bodyEl;
			target?.focus({ preventScroll: true });
			sel.removeAllRanges();
			sel.addRange(savedRange);
			return true;
		}
		const target = preferBody ? bodyEl : bodyEl ?? subjEl;
		if (!target) return false;
		target.focus({ preventScroll: true });
		const r = document.createRange();
		r.selectNodeContents(target);
		r.collapse(false);
		sel.removeAllRanges();
		sel.addRange(r);
		savedRange = r.cloneRange();
		return true;
	}

	function updateToolbarState() {
		const sel = window.getSelection();
		const node = sel?.anchorNode ?? null;
		const insideBody = Boolean(node && bodyEl?.contains(node));
		const insideSubj = Boolean(node && subjEl?.contains(node));
		if (insideSubj) inSubject = true;
		else if (insideBody) inSubject = false;

		if (insideBody) {
			try {
				boldOn = document.queryCommandState('bold');
				italicOn = document.queryCommandState('italic');
				listOn = document.queryCommandState('insertUnorderedList');
			} catch {
				boldOn = false;
				italicOn = false;
				listOn = false;
			}
		} else {
			boldOn = false;
			italicOn = false;
			listOn = false;
		}
	}

	function runFormat(cmd: 'bold' | 'italic' | 'insertUnorderedList') {
		restoreSelection(true);
		const sel = window.getSelection();
		if (!sel?.anchorNode || !bodyEl?.contains(sel.anchorNode)) return;
		pushUndoSnapshot();
		document.execCommand(cmd, false);
		keepSelection();
		syncFromDom(false);
	}

	function openLinkBar() {
		keepSelection();
		linkError = '';
		linkOpen = !linkOpen;
		if (linkOpen) {
			void tick().then(() => linkInputEl?.focus());
		}
	}

	function applyLink() {
		let addr = linkAddress.trim();
		const isLinkFill = /^\{[ \t]*(?:your|yes or no|form|sheets|report|runs) link[ \t]*\}$/i.test(addr);
		if (!isLinkFill && addr && !/^[a-z]+:/i.test(addr) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
			addr = `https://${addr}`;
		}
		const okAddr =
			isLinkFill ||
			/^https?:\/\/\S+\.\S+$/i.test(addr) ||
			/^(?:mailto:)?[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(addr);

		const chosen = savedRange && !savedRange.collapsed && bodyEl?.contains(savedRange.startContainer);
		if (!chosen) {
			linkError = 'Select the words in the email body first.';
			return;
		}
		if (!okAddr) {
			linkError = 'Enter a web address (https://example.org), an email address, or choose a link detail.';
			return;
		}

		pushUndoSnapshot();
		restoreSelection(true);
		const cleanAddr = addr.replace(/^mailto:/i, '');
		const sel = window.getSelection();
		if (sel && sel.rangeCount > 0) {
			const range = sel.getRangeAt(0);
			const text = range.toString();
			const a = document.createElement('a');
			a.setAttribute('href', isLinkFill ? '#' : addr);
			a.dataset.linkAddr = cleanAddr;
			a.textContent = text;
			range.deleteContents();
			range.insertNode(a);
			range.setStartAfter(a);
			range.collapse(true);
			sel.removeAllRanges();
			sel.addRange(range);
		}
		linkAddress = '';
		linkError = '';
		linkOpen = false;
		keepSelection();
		syncFromDom(false);
	}

	function insertDetailChip(fillKey: string) {
		addSelectValue = '';
		if (!fillKey) return;
		const choice = fillIns.find((f) => f.key === fillKey);
		if (!choice) return;
		const targetBodyOnly = choice.bodyOnly;
		restoreSelection(targetBodyOnly);
		const sel = window.getSelection();
		if (!sel || sel.rangeCount === 0) return;

		pushUndoSnapshot();
		const range = sel.getRangeAt(0);
		range.deleteContents();
		const chip = createFillChip(choice.key);
		const spacer = document.createTextNode('\u200B');
		range.insertNode(spacer);
		range.insertNode(chip);
		range.setStartAfter(spacer);
		range.collapse(true);
		sel.removeAllRanges();
		sel.addRange(range);
		keepSelection();
		syncFromDom(false);
	}

	function undoEdit() {
		const prev = undoStack[undoStack.length - 1];
		if (!prev) return;
		redoStack = [...redoStack, { subject: subjectMarks, body: bodyMarks }];
		undoStack = undoStack.slice(0, -1);
		subjectMarks = prev.subject;
		bodyMarks = prev.body;
		void tick().then(() => hydrateEditors(prev.subject, prev.body));
	}

	function redoEdit() {
		const next = redoStack[redoStack.length - 1];
		if (!next) return;
		undoStack = [...undoStack, { subject: subjectMarks, body: bodyMarks }];
		redoStack = redoStack.slice(0, -1);
		subjectMarks = next.subject;
		bodyMarks = next.body;
		void tick().then(() => hydrateEditors(next.subject, next.body));
	}

	function discardChanges() {
		subjectMarks = savedSubject;
		bodyMarks = savedBody;
		undoStack = [];
		redoStack = [];
		linkOpen = false;
		linkError = '';
		void tick().then(() => hydrateEditors(savedSubject, savedBody));
	}

	// ---- Keyboard shortcuts (Cmd/Ctrl + B, I, K, Z) ----

	function onEditorKeydown(ev: KeyboardEvent, target: 'subject' | 'body') {
		if (target === 'subject' && ev.key === 'Enter') {
			ev.preventDefault();
			return;
		}
		const mod = ev.metaKey || ev.ctrlKey;
		if (!mod) return;
		const key = ev.key.toLowerCase();
		if (key === 'z') {
			ev.preventDefault();
			if (ev.shiftKey) redoEdit();
			else undoEdit();
			return;
		}
		if (target === 'body' && key === 'b') {
			ev.preventDefault();
			runFormat('bold');
			return;
		}
		if (target === 'body' && key === 'i') {
			ev.preventDefault();
			runFormat('italic');
			return;
		}
		if (target === 'body' && key === 'k') {
			ev.preventDefault();
			openLinkBar();
		}
	}

	// ---- Sanitized paste: keeps only what our model holds ----

	function sanitizeHtmlToFragment(html: string): DocumentFragment {
		const parser = new DOMParser();
		const parsed = parser.parseFromString(html, 'text/html');
		const doc = readBodyDoc(parsed.body);
		const frag = document.createDocumentFragment();
		let ul: HTMLUListElement | null = null;
		for (const b of doc.blocks) {
			if (b.kind === 'li') {
				if (!ul) {
					ul = document.createElement('ul');
					frag.appendChild(ul);
				}
				const li = document.createElement('li');
				appendAtomsToDom(li, b.runs);
				ul.appendChild(li);
				continue;
			}
			ul = null;
			if (b.kind === 'note') {
				const p = document.createElement('p');
				p.textContent = b.raw;
				frag.appendChild(p);
				continue;
			}
			if (doc.blocks.length === 1 && b.lines.length === 1) {
				appendAtomsToDom(frag, b.lines[0]);
			} else {
				const p = document.createElement('p');
				b.lines.forEach((line, idx) => {
					if (idx > 0) p.appendChild(document.createElement('br'));
					appendAtomsToDom(p, line);
				});
				frag.appendChild(p);
			}
		}
		return frag;
	}

	function onPaste(ev: ClipboardEvent, target: 'subject' | 'body') {
		ev.preventDefault();
		const cd = ev.clipboardData;
		if (!cd) return;
		pushUndoSnapshot();
		const sel = window.getSelection();
		if (!sel || sel.rangeCount === 0) return;
		const range = sel.getRangeAt(0);
		range.deleteContents();

		if (target === 'subject') {
			const plain = cd.getData('text/plain').replace(/\s+/g, ' ');
			const tn = document.createTextNode(plain);
			range.insertNode(tn);
			range.setStartAfter(tn);
			range.collapse(true);
			sel.removeAllRanges();
			sel.addRange(range);
			syncFromDom(false);
			return;
		}

		const html = cd.getData('text/html');
		if (html && /<(strong|b|em|i|a|ul|ol|li|p)\b/i.test(html)) {
			const frag = sanitizeHtmlToFragment(html);
			const last = frag.lastChild;
			range.insertNode(frag);
			if (last) {
				range.setStartAfter(last);
				range.collapse(true);
				sel.removeAllRanges();
				sel.addRange(range);
			}
		} else {
			const plain = cd.getData('text/plain');
			const tn = document.createTextNode(plain);
			range.insertNode(tn);
			range.setStartAfter(tn);
			range.collapse(true);
			sel.removeAllRanges();
			sel.addRange(range);
		}
		keepSelection();
		syncFromDom(false);
	}
</script>

{#if heldNotice}
	<p class="email-alert is-held" role="alert">{heldNotice}</p>
{/if}

{#if saveRefusal}
	<p class="email-alert" role="status">{saveRefusal}</p>
{/if}

<div class="editor-layout">
	<div class="editor-col">
		<h2 class="col-head">Edit the Email</h2>
		<p class="role-help">
			<span class="role-help-mark" aria-hidden="true">?</span>
			<span>
				{#if jsReady}
					Press the subject or the email content to edit. Add volunteer details from “Add a Detail”; the spreadsheet fills each detail in automatically.
				{:else}
					Use **bold**, _italic_ at word edges, - for bullet lines, [words](address) for links, {'{detail}'} for fill-ins, \* or \_ for literal marks, and [brackets] for organizer notes that stay out of the email.
				{/if}
			</span>
		</p>

		{#if jsReady}
			<div class="email-editor">
				<div class="email-tools" role="toolbar" aria-label="Edit the Look of the Words">
					<button
						type="button"
						class="key next-key email-tool is-b"
						aria-pressed={boldOn}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => runFormat('bold')}
					>
						Bold
					</button>
					<button
						type="button"
						class="key next-key email-tool is-i"
						aria-pressed={italicOn}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => runFormat('italic')}
					>
						Italic
					</button>
					<button
						type="button"
						class="key next-key email-tool"
						aria-pressed={listOn}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => runFormat('insertUnorderedList')}
					>
						List
					</button>
					<button
						type="button"
						class="key next-key email-tool"
						aria-expanded={linkOpen}
						onmousedown={(e) => e.preventDefault()}
						onclick={openLinkBar}
					>
						Link
					</button>

					<select
						class="email-tool-add"
						aria-label="Add a Detail the Spreadsheet Fills In"
						bind:value={addSelectValue}
						onchange={() => insertDetailChip(addSelectValue)}
					>
						<option value="">Add a Detail…</option>
						{#each fillIns as choice (choice.key)}
							<option value={choice.key} disabled={inSubject && choice.bodyOnly}>
								{choice.label}{choice.required ? ' (required)' : ''}
							</option>
						{/each}
					</select>

					<button
						type="button"
						class="key next-key email-tool"
						disabled={undoStack.length === 0}
						onmousedown={(e) => e.preventDefault()}
						onclick={undoEdit}
					>
						Undo Edit
					</button>
				</div>

				{#if linkOpen}
					<div class="email-link-bar">
						<label class="email-label" for="email-link-input">Web Address or Email Address for the Selected Words</label>
						<div class="email-link-row">
							<input
								id="email-link-input"
								type="text"
								placeholder="https://example.org"
								bind:this={linkInputEl}
								bind:value={linkAddress}
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										applyLink();
									} else if (e.key === 'Escape') {
										e.preventDefault();
										linkOpen = false;
									}
								}}
							/>
							<button type="button" class="key next-key" onclick={applyLink}>Add the Link</button>
							<button type="button" class="key next-key" onclick={() => (linkOpen = false)}>Close</button>
						</div>
						{#if linkFillChoices.length > 0}
							<div class="email-link-chips">
								<span class="role-count">Or use a volunteer link:</span>
								{#each linkFillChoices as lf (lf.key)}
									<button
										type="button"
										class="key next-key email-link-pick"
										onclick={() => (linkAddress = `{${lf.key}}`)}
									>
										{lf.label}
									</button>
								{/each}
							</div>
						{/if}
						{#if linkError}
							<p class="email-link-err" role="alert">{linkError}</p>
						{/if}
					</div>
				{/if}

				<div class="email-paper is-editing">
					<p class="email-paper-to">{fromLine}</p>
					<p class="email-paper-to">To: {exampleVolunteer.name} ({exampleVolunteer.email})</p>

					<p class="email-label" aria-hidden="true">Subject</p>
					<div
						bind:this={subjEl}
						class="email-paper-subject"
						contenteditable="true"
						role="textbox"
						tabindex="0"
						aria-label="Subject"
						spellcheck="true"
						oninput={() => syncFromDom(true)}
						onkeyup={keepSelection}
						onmouseup={keepSelection}
						onblur={keepSelection}
						onkeydown={(e) => onEditorKeydown(e, 'subject')}
						onpaste={(e) => onPaste(e, 'subject')}
						ondrop={(e) => e.preventDefault()}
					></div>

					<p class="email-label" aria-hidden="true">Email Content</p>
					<div
						bind:this={bodyEl}
						class="email-paper-body"
						contenteditable="true"
						role="textbox"
						tabindex="0"
						aria-label="Email Content"
						aria-multiline="true"
						spellcheck="true"
						oninput={() => syncFromDom(true)}
						onkeyup={keepSelection}
						onmouseup={keepSelection}
						onblur={keepSelection}
						onkeydown={(e) => onEditorKeydown(e, 'body')}
						onpaste={(e) => onPaste(e, 'body')}
						ondrop={(e) => e.preventDefault()}
					></div>
				</div>
			</div>

			{#if checkProblemText}
				<p class="email-warn" role="alert">{checkProblemText}</p>
			{/if}

			<p class="email-meaning">Every “{email.sentenceName}” email sent from now on uses these words.</p>

			<div class="editor-save-slot">
				<div class="editor-primary-row">
					<SaveForm
						save="emailWords"
						fields={{ email: email.key, subject: subjectMarks, body: bodyMarks }}
						label="Save the Email"
						primary
						disabled={!canSave}
						onsaved={(res) => {
							if (res.ok) {
								savedSubject = subjectMarks;
								savedBody = bodyMarks;
								undoStack = [];
								redoStack = [];
							}
						}}
					/>
					{#if testEmails}
						<TestEmailPanel
							emailKey={email.key}
							{subjectMarks}
							{bodyMarks}
							initialState={testEmails}
							wordingOk={usable(liveCheck)}
						/>
					{/if}
				</div>
				{#if isDirty}
					<div class="editor-secondary">
						<button type="button" class="key next-key" onclick={discardChanges}>Discard Unsaved Changes</button>
						<span class="role-count">Not saved yet.</span>
					</div>
				{/if}
			</div>
		{:else}
			<SaveForm
				save="emailWords"
				fields={{ email: email.key }}
				label="Save the Email"
				primary
				disabled={!canSave}
			>
				<div class="nojs-fields">
					<div class="nojs-field">
						<label class="email-label" for="nojs-subject">Subject</label>
						<input id="nojs-subject" name="subject" type="text" value={subjectMarks} required />
					</div>
					<div class="nojs-field">
						<label class="email-label" for="nojs-body">Email Content</label>
						<textarea id="nojs-body" name="body" rows="12" required>{bodyMarks}</textarea>
					</div>
					{#if fillIns.length > 0}
						<p class="role-count">
							Allowed details: {fillIns.map((f) => `{${f.key}}${f.required ? ' (required)' : ''}`).join(', ')}.
						</p>
					{/if}
				</div>

				{#if checkProblemText}
					<p class="email-warn" role="alert">{checkProblemText}</p>
				{/if}

				<p class="email-meaning">Every “{email.sentenceName}” email sent from now on uses these words.</p>

				{#if testEmails}
					<div class="nojs-test-slot">
						<TestEmailPanel
							emailKey={email.key}
							{subjectMarks}
							{bodyMarks}
							initialState={testEmails}
							insideForm
						/>
					</div>
				{/if}
			</SaveForm>
		{/if}
	</div>

	<aside class="preview-col" aria-label="Volunteer Email Preview">
		<h2 class="col-head">As {exampleVolunteer.name} Gets the Email</h2>
		<p class="role-help">
			<span class="role-help-mark" aria-hidden="true">?</span>
			<span>Updated as you type, using made-up volunteer details for {exampleVolunteer.name}.</span>
		</p>

		<div class="email-paper">
			<p class="email-paper-to">{fromLine}</p>
			<p class="email-paper-to">To: {exampleVolunteer.name} ({exampleVolunteer.email})</p>
			<p class="email-label">Subject</p>
			<p class="email-paper-subject">{preview.subject || '(Blank subject)'}</p>
			<p class="email-label">Email Content</p>
			<div class="email-paper-body">
				{@html preview.html}
			</div>
		</div>

		{#if preview.heldCount > 0}
			<p class="role-count">
				{preview.heldCount === 1
					? '1 bracketed organizer note stays out of the volunteer email.'
					: `${preview.heldCount} bracketed organizer notes stay out of the volunteer email.`}
			</p>
		{/if}
	</aside>
</div>

<style>
	.email-alert {
		margin: 0 0 var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--next-sand);
		color: var(--text);
		font-weight: 600;
	}
	.email-alert.is-held {
		background: var(--danger-wash);
		border-color: var(--danger);
		color: var(--danger);
	}
	.editor-layout {
		display: grid;
		gap: var(--space-6);
		align-items: start;
	}
	@media (min-width: 1000px) {
		.editor-layout {
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
		}
	}
	.editor-col,
	.preview-col {
		display: grid;
		gap: var(--space-3);
		min-width: 0;
	}
	.col-head {
		margin: 0;
		font-size: var(--fs-h2);
		font-weight: 600;
		color: var(--text);
	}
	.role-help {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		margin: 0;
		max-width: 72ch;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.role-help-mark {
		flex: none;
		display: grid;
		place-items: center;
		width: calc(var(--space-4) + var(--space-1));
		height: calc(var(--space-4) + var(--space-1));
		border: 1px solid var(--border);
		border-radius: var(--radius-key);
		font-size: var(--fs-label);
		font-weight: 600;
		line-height: 1;
	}
	.role-count {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.email-editor {
		width: 100%;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		overflow: hidden;
	}
	.email-tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2);
		border-bottom: 1px solid var(--next-row);
	}
	.email-tool {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
		font-size: var(--fs-label);
	}
	.email-tool.is-b {
		font-weight: 600;
	}
	.email-tool.is-i {
		font-style: italic;
	}
	.email-tool[aria-pressed='true'],
	.email-tool[aria-expanded='true'] {
		background: var(--text);
		color: var(--surface-raised);
		border-color: var(--text);
	}
	.email-tool-add {
		flex: 0 1 26ch;
		min-height: var(--control-h);
		font-size: var(--fs-label);
	}
	.email-link-bar {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-bottom: 1px solid var(--next-row);
		background: var(--section-150);
	}
	.email-link-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.email-link-row input {
		flex: 1 1 22ch;
	}
	.email-link-row .key {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
	}
	.email-link-chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}
	.email-link-pick {
		min-height: var(--control-min);
		padding: var(--space-1) var(--space-2);
		font-size: var(--fs-label);
	}
	.email-link-err {
		margin: 0;
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--danger);
	}
	.email-paper {
		padding: var(--space-4);
		background: var(--surface-raised);
		border: 1px solid var(--next-row);
		border-radius: var(--radius);
		overflow-wrap: anywhere;
	}
	.email-paper.is-editing {
		border: 0;
		border-radius: 0;
		padding: var(--space-4);
	}
	.email-paper-to {
		margin: 0;
		font-size: var(--fs-label);
		color: var(--text-muted);
	}
	.email-label {
		margin: var(--space-3) 0 var(--space-1);
		font-size: var(--fs-label);
		font-weight: 600;
		color: var(--text-muted);
	}
	.email-paper-subject {
		margin: 0;
		padding-bottom: var(--space-3);
		border-bottom: 1px solid var(--next-row);
		font-size: var(--fs-h2);
		font-weight: 600;
		line-height: 1.35;
		color: var(--text);
	}
	.email-paper-body {
		min-height: 12em;
		margin-top: var(--space-2);
		color: var(--text);
	}
	.email-paper-body :global(p) {
		min-height: 1.4em;
		margin: 0 0 var(--space-3);
	}
	.email-paper-body :global(p:last-child),
	.email-paper-body :global(ul:last-child) {
		margin-bottom: 0;
	}
	.email-paper-body :global(ul) {
		/* The site takes list dots away; an email has them. */
		list-style: disc;
		margin: 0 0 var(--space-3);
		padding-inline-start: var(--space-6);
	}
	.email-paper-body :global(li) {
		margin: 0 0 var(--space-1);
	}
	.email-paper-body :global(a) {
		color: var(--next-action-deep);
		text-decoration: underline;
	}
	.email-paper.is-editing [contenteditable='true'] {
		cursor: text;
		outline-offset: var(--space-1);
	}
	.email-paper.is-editing [contenteditable='true']:focus {
		outline: 2px solid var(--focus-ring);
	}
	.email-paper :global(.email-field) {
		display: inline-block;
		padding: 0 var(--space-2);
		border: 1px dashed var(--border);
		border-radius: var(--radius-key);
		background: var(--section-150);
		color: var(--text);
		font-weight: 600;
		user-select: all;
	}
	.email-paper :global(.email-note-block) {
		margin: 0 0 var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-inline-start: 3px solid var(--limonite-fill);
		border-radius: var(--radius-key);
		background: var(--limonite-wash);
		color: var(--limonite-ink);
		font-size: var(--fs-label);
	}
	.email-paper :global(.email-note-block)::before {
		content: 'Organizer note (stays out of the email): ';
		font-weight: 600;
	}
	.email-warn {
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--danger);
		border-radius: var(--radius-key);
		background: var(--danger-wash);
		color: var(--danger);
		font-size: var(--fs-label);
		font-weight: 600;
	}
	.email-meaning {
		margin: 0;
		font-size: var(--fs-body);
		font-weight: 600;
		color: var(--text);
	}
	.editor-save-slot {
		display: grid;
		gap: var(--space-3);
	}
	.editor-primary-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}
	.nojs-test-slot {
		width: 100%;
	}
	.editor-secondary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}
	.editor-secondary .key {
		min-height: var(--control-h);
		padding: var(--space-1) var(--space-3);
	}
	.nojs-fields {
		display: grid;
		gap: var(--space-3);
		width: 100%;
	}
	.nojs-field {
		display: grid;
		gap: var(--space-1);
	}
	.nojs-field input,
	.nojs-field textarea {
		width: 100%;
	}
</style>
