/**
 * How anything opens in the new look (carried over from ui-settle.js):
 * - What opens comes out from behind the button pressed and goes back behind it
 *   (clip starts at the button's own edges).
 * - The sides arrive a little before the lower edge (OPEN.side = 0.24s vs OPEN.down = 0.29s).
 * - Lines inside appear one after the other as the lower edge passes them (ROOM = 44px).
 * - Springs never bounce; a press in the middle turns it round from live position & velocity.
 * - What is below moves smoothly with the lower edge (0px jump at start and end).
 * - Questions (`use:answers` or `use:settle={{ answers: ... }}`): the pressed button
 *   slides and grows into its primary answer while the other answers come out from behind it.
 * - Reduced motion (`prefers-reduced-motion: reduce`): fade only.
 * - Without JavaScript: `<details>` opens and closes natively.
 */
import { OPEN, ROOM, SHUT, Spring, clamp, mix, moves } from './spring';
import { wakeFocusRing } from './focusRing';

export type SettleOptions = {
	/** Selector or element for the trigger whose edges the clip starts from. */
	from?: string | HTMLElement | null;
	/**
	 * Marks this disclosure as a question whose answers replace the pressed button.
	 * Pass `true` to match `.ask-actions, .answers, [data-answers]`, or a custom CSS selector.
	 */
	answers?: boolean | string;
};

type Rect = { x: number; y: number; w: number; h: number };
type LineItem = { n: HTMLElement; y: number; h: number };
type AnswerButton = { n: HTMLElement; box: Rect; main: boolean };

type MotionState = {
	node: HTMLDetailsElement;
	body: HTMLElement;
	summary: HTMLElement;
	side: Spring;
	down: Spring;
	part: Spring;
	from: Rect;
	box: Rect;
	addedH: number;
	margin: number;
	replacesSummary: boolean;
	lines: LineItem[];
	buttons: AnswerButton[];
	under: boolean;
	opening: boolean;
	fade: Animation | null;
};

const ANSWERS_DEFAULT = '.ask-actions, .answers, [data-answers]';
const MAIN_ANSWER = '.next-primary, .confirm, .btn-primary, button[type="submit"]';
const liveByNode = new WeakMap<HTMLDetailsElement, MotionState>();
const controllers = new WeakMap<HTMLDetailsElement, { toggle: (wantOpen?: boolean) => void }>();

function boxOf(n: Element): Rect {
	const r = n.getBoundingClientRect();
	return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
}

/** First level inside `card` that holds more than one line, excluding any answers row. */
function linesOf(card: HTMLElement, skip: Element | null): HTMLElement[] {
	if (card.matches('ul, ol')) {
		return [...card.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== skip).slice(0, 40);
	}
	let n: Element = card;
	while (n.children.length === 1 && !n.firstElementChild!.matches('button, table, ul, ol, dl, p')) {
		n = n.firstElementChild!;
	}
	const out: HTMLElement[] = [];
	for (const c of n.children) {
		if (skip && (c === skip || c.contains(skip))) continue;
		if (c.matches('ul, ol, dl')) {
			for (const item of c.children) {
				if (item instanceof HTMLElement && (!skip || (item !== skip && !item.contains(skip)))) out.push(item);
			}
		} else if (c instanceof HTMLElement) {
			out.push(c);
		}
		if (out.length >= 40) break;
	}
	return out.slice(0, 40);
}

function clearStyles(m: MotionState) {
	m.body.style.clipPath = '';
	m.body.style.marginBottom = '';
	m.body.style.willChange = '';
	for (const l of m.lines) l.n.style.opacity = '';
	for (const b of m.buttons) {
		b.n.removeAttribute('data-moving');
		b.n.style.transform = '';
		b.n.style.opacity = '';
		b.n.style.clipPath = '';
	}
}

function drawAnswers(m: MotionState) {
	if (m.buttons.length === 0) return;
	const t = m.part.x;
	const ride = m.under ? Math.min(m.box.h, m.box.h * (1 - m.down.x)) : 0;
	for (const b of m.buttons) {
		const byLeft = m.from.x - b.box.x;
		const byRight = byLeft + m.from.w - b.box.w;
		const left = Math.abs(byLeft) < Math.abs(byRight);
		b.n.style.transform = `translate(${mix(left ? byLeft : byRight, 0, t).toFixed(2)}px, ${mix(m.from.y - b.box.y + ride, 0, t).toFixed(2)}px)`;
		if (b.main) {
			const cut = Math.max(0, b.box.w - mix(m.from.w, b.box.w, t));
			b.n.style.clipPath =
				cut <= 0.5
					? ''
					: left
						? `inset(0 ${cut.toFixed(2)}px 0 0 round 4px)`
						: `inset(0 0 0 ${cut.toFixed(2)}px round 4px)`;
		} else {
			b.n.style.opacity = String(clamp((t - 0.3) / 0.4));
		}
	}
}

function draw(m: MotionState) {
	const side = m.side.x;
	const down = m.down.x;
	const { from, box } = m;

	const rawLeft = Math.max(0, mix(from.x - box.x, 0, side));
	const rawRight = Math.max(0, mix(box.x + box.w - from.x - from.w, 0, side));
	// Prevent clip inversion if a trigger is narrower or slightly outside box
	const maxInset = Math.max(0, box.w - 1);
	const sumLR = rawLeft + rawRight;
	const left = sumLR > maxInset && sumLR > 0 ? (rawLeft / sumLR) * maxInset : rawLeft;
	const right = sumLR > maxInset && sumLR > 0 ? (rawRight / sumLR) * maxInset : rawRight;

	const minSeen = m.replacesSummary ? Math.min(box.h, from.h) : 0;
	const seen = Math.max(0, mix(minSeen, box.h, down));
	const round = mix(6, 0, side);

	if (down >= 0.999 && side >= 0.999) {
		m.body.style.clipPath = '';
	} else {
		m.body.style.clipPath = `inset(0 ${right.toFixed(2)}px ${Math.max(0, box.h - seen).toFixed(2)}px ${left.toFixed(2)}px round ${round.toFixed(2)}px)`;
	}
	// Everything below moves with the lower edge, zero jump at down=0 and down=1
	m.body.style.marginBottom = `${(m.margin - m.addedH * (1 - down)).toFixed(2)}px`;

	for (const l of m.lines) {
		l.n.style.opacity = String(clamp((seen - l.y) / Math.min(ROOM, l.h + 8)));
	}
	drawAnswers(m);
}

function stopSprings(m: MotionState) {
	m.side.stop();
	m.down.stop();
	m.part.stop();
	m.fade?.cancel();
	m.fade = null;
}

function run(m: MotionState, to: 0 | 1, done: () => void) {
	const feel = to === 1 ? OPEN : SHUT;
	let left = 3;
	const end = () => {
		left -= 1;
		if (left > 0) return;
		if (liveByNode.get(m.node) === m) liveByNode.delete(m.node);
		clearStyles(m);
		done();
	};
	for (const part of ['side', 'down', 'part'] as const) {
		const sp = m[part];
		sp.setResponse(feel[part]);
		sp.go(to, sp.v, end);
	}
}

function findTrigger(node: HTMLDetailsElement, summary: HTMLElement, fromOpt: SettleOptions['from']): HTMLElement {
	if (typeof fromOpt === 'string') {
		return summary.querySelector<HTMLElement>(fromOpt) ?? node.querySelector<HTMLElement>(fromOpt) ?? summary;
	}
	if (fromOpt instanceof HTMLElement) return fromOpt;
	if (summary.matches('.key, .next-key, .next-primary')) return summary;
	return summary.querySelector<HTMLElement>('.key, .next-key, .next-primary') ?? summary;
}

function findAnswersRow(body: HTMLElement, answersOpt: SettleOptions['answers']): HTMLElement | null {
	if (!answersOpt) return null;
	const sel = typeof answersOpt === 'string' ? answersOpt : ANSWERS_DEFAULT;
	return body.querySelector<HTMLElement>(sel);
}

function measureAnswers(at: HTMLElement): AnswerButton[] {
	const list = at.matches('button') ? [at] : [...at.querySelectorAll<HTMLElement>('button')];
	if (list.length === 0) return [];
	const main = list.find((b) => b.matches(MAIN_ANSWER)) ?? list[list.length - 1];
	return list.map((n) => ({ n, box: boxOf(n), main: n === main }));
}

function closedHeightOf(node: HTMLDetailsElement, summary: HTMLElement): number {
	const nodeRect = node.getBoundingClientRect();
	const sumRect = summary.getBoundingClientRect();
	const nodeCS = getComputedStyle(node);
	const sumCS = getComputedStyle(summary);
	return (
		sumRect.bottom -
		nodeRect.top +
		(parseFloat(sumCS.marginBottom) || 0) +
		(parseFloat(nodeCS.paddingBottom) || 0) +
		(parseFloat(nodeCS.borderBottomWidth) || 0)
	);
}

/** Smoothly closes a `<details use:settle>` element programmatically (for example from a "Keep" button). */
export function closeSettle(node: HTMLDetailsElement | null | undefined) {
	if (!node) return;
	const ctrl = controllers.get(node);
	if (ctrl) ctrl.toggle(false);
	else node.open = false;
}

export function settle(node: HTMLDetailsElement, opts: SettleOptions = {}) {
	const summary = node.querySelector<HTMLElement>(':scope > summary');
	if (!summary) return { destroy: () => {} };

	const isQuestion = Boolean(opts.answers);
	if (isQuestion) node.dataset.answersReady = 'yes';
	let savedTriggerSize: { w: number; h: number } | null = null;

	function finishState(m: MotionState) {
		delete node.dataset.settling;
		delete node.dataset.shutting;
		if (!m.opening) {
			delete node.dataset.answersOpen;
			node.open = false;
		}
	}

	function toggle(wantOpen?: boolean) {
		const body = summary!.nextElementSibling as HTMLElement | null;
		if (!body) return;

		const existing = liveByNode.get(node);
		const currentlyOpening = existing ? existing.opening : node.open;
		const nextOpen = wantOpen !== undefined ? wantOpen : !currentlyOpening;
		if (nextOpen === currentlyOpening && !existing) return;

		wakeFocusRing(450);

		// Reduced motion: fade only, interruptible
		if (!moves()) {
			if (existing) {
				stopSprings(existing);
				clearStyles(existing);
				liveByNode.delete(node);
			}
			delete node.dataset.settling;
			if (nextOpen) {
				node.open = true;
				delete node.dataset.shutting;
				if (isQuestion) node.dataset.answersOpen = 'yes';
				if (typeof body.animate === 'function') {
					body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
				}
			} else {
				node.dataset.shutting = 'yes';
				if (typeof body.animate === 'function') {
					const a = body.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out' });
					a.onfinish = () => {
						delete node.dataset.shutting;
						delete node.dataset.answersOpen;
						node.open = false;
					};
				} else {
					delete node.dataset.shutting;
					delete node.dataset.answersOpen;
					node.open = false;
				}
			}
			return;
		}

		// Mid-flight reversal: keep live spring positions and velocities, zero jump
		if (existing) {
			existing.opening = nextOpen;
			node.dataset.settling = 'yes';
			if (nextOpen) delete node.dataset.shutting;
			else node.dataset.shutting = 'yes';
			run(existing, nextOpen ? 1 : 0, () => finishState(existing));
			return;
		}

		const trigger = findTrigger(node, summary!, opts.from);
		let from: Rect;
		let closedH: number;
		let openH: number;

		if (nextOpen) {
			// Pass 1a: measure closed state before opening
			closedH = node.getBoundingClientRect().height;
			from = boxOf(trigger);
			if (isQuestion) savedTriggerSize = { w: from.w, h: from.h };

			// Open DOM synchronously before paint
			delete node.dataset.shutting;
			node.dataset.settling = 'yes';
			if (isQuestion) node.dataset.answersOpen = 'yes';
			node.open = true;

			// Pass 1b: measure open state
			openH = node.getBoundingClientRect().height;
		} else {
			// Closing from resting open
			node.dataset.settling = 'yes';
			node.dataset.shutting = 'yes';
			openH = node.getBoundingClientRect().height;
			if (isQuestion) {
				const bRect = boxOf(body);
				const sz = savedTriggerSize ?? { w: Math.min(bRect.w, 160), h: 36 };
				from = { x: bRect.x, y: bRect.y, w: sz.w, h: sz.h };
				closedH = sz.h;
			} else {
				from = boxOf(trigger);
				closedH = closedHeightOf(node, summary!);
			}
		}

		const box = boxOf(body);
		const margin = parseFloat(getComputedStyle(body).marginBottom) || 0;
		const addedH = Math.max(0, openH - closedH);
		const at = findAnswersRow(body, opts.answers);
		const buttons = at ? measureAnswers(at) : [];
		const replacesSummary = isQuestion && buttons.length > 0;
		const lines = linesOf(body, at).map((n) => ({
			n,
			y: n.getBoundingClientRect().top + window.scrollY - box.y,
			h: n.offsetHeight
		}));
		const under = Boolean(at && !body.contains(at) && (body.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING));

		const start = nextOpen ? 0 : 1;
		const m: MotionState = {
			node,
			body,
			summary: summary!,
			side: null as unknown as Spring,
			down: null as unknown as Spring,
			part: null as unknown as Spring,
			from,
			box,
			addedH,
			margin,
			replacesSummary,
			lines,
			buttons,
			under,
			opening: nextOpen,
			fade: null
		};

		const onTick = () => {
			if (!m.body.isConnected) {
				stopSprings(m);
				if (liveByNode.get(node) === m) liveByNode.delete(node);
				return;
			}
			draw(m);
		};
		m.side = new Spring(start, onTick, 0.36, 0.002, 0.02);
		m.down = new Spring(start, onTick, 0.36, 0.002, 0.02);
		m.part = new Spring(start, onTick, 0.36, 0.002, 0.02);

		for (const b of buttons) {
			if (b.main) b.n.setAttribute('data-moving', '');
		}

		liveByNode.set(node, m);
		draw(m);

		// For questions, move focus safely to the cancel/safe answer when opened
		if (nextOpen && replacesSummary) {
			const safe = buttons.find((b) => !b.main)?.n ?? buttons[0]?.n;
			if (safe) safe.focus({ preventScroll: true });
		}

		run(m, nextOpen ? 1 : 0, () => {
			finishState(m);
			if (!nextOpen && replacesSummary) summary!.focus({ preventScroll: true });
		});
	}

	function onSummaryClick(e: MouseEvent) {
		const target = e.target as Element | null;
		// A link inside the summary keeps its own job
		if (target?.closest('a')) return;
		const body = summary!.nextElementSibling as HTMLElement | null;
		if (!body) return;
		e.preventDefault();
		toggle();
	}

	function onNodeClick(e: MouseEvent) {
		if (!isQuestion || !node.open) return;
		const target = e.target as Element | null;
		const btn = target?.closest<HTMLButtonElement>('button[type="button"]');
		if (!btn || !node.contains(btn)) return;
		const at = findAnswersRow(summary!.nextElementSibling as HTMLElement, opts.answers);
		if (at && at.contains(btn)) {
			e.preventDefault();
			e.stopPropagation();
			toggle(false);
		}
	}

	function onKeyDown(e: KeyboardEvent) {
		if (!isQuestion || e.key !== 'Escape' || !node.open) return;
		e.preventDefault();
		e.stopPropagation();
		toggle(false);
	}

	controllers.set(node, { toggle });
	summary.addEventListener('click', onSummaryClick);
	if (isQuestion) {
		node.addEventListener('click', onNodeClick, true);
		node.addEventListener('keydown', onKeyDown);
	}

	return {
		destroy() {
			const m = liveByNode.get(node);
			if (m) {
				stopSprings(m);
				clearStyles(m);
				liveByNode.delete(node);
			}
			controllers.delete(node);
			summary.removeEventListener('click', onSummaryClick);
			if (isQuestion) {
				node.removeEventListener('click', onNodeClick, true);
				node.removeEventListener('keydown', onKeyDown);
			}
		}
	};
}

/**
 * Action for a `<details>` question: the pressed button slides and grows into
 * its primary answer while the other answers come out from behind it.
 */
export function answers(node: HTMLDetailsElement, selector?: string) {
	return settle(node, { answers: selector ?? true });
}

/**
 * Shared spring settle for a non-`<details>` panel (such as the narrow-window
 * page list or an inline facts card) coming out from behind a trigger button.
 */
export function settlePanel(panel: HTMLElement, trigger: HTMLElement | null) {
	if (typeof window === 'undefined') return () => {};
	wakeFocusRing(400);

	if (!moves()) {
		if (typeof panel.animate === 'function') {
			panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
		}
		return () => {};
	}

	const box = boxOf(panel);
	const from = trigger ? boxOf(trigger) : { x: box.x, y: box.y, w: box.w, h: 0 };
	const margin = parseFloat(getComputedStyle(panel).marginBottom) || 0;
	const lines = linesOf(panel, null).map((n) => ({
		n,
		y: n.getBoundingClientRect().top + window.scrollY - box.y,
		h: n.offsetHeight
	}));

	const clear = () => {
		panel.style.clipPath = '';
		panel.style.marginBottom = '';
		for (const l of lines) l.n.style.opacity = '';
	};

	const render = () => {
		const s = side.x;
		const d = down.x;
		const rawLeft = Math.max(0, mix(from.x - box.x, 0, s));
		const rawRight = Math.max(0, mix(box.x + box.w - from.x - from.w, 0, s));
		const maxInset = Math.max(0, box.w - 1);
		const sumLR = rawLeft + rawRight;
		const left = sumLR > maxInset && sumLR > 0 ? (rawLeft / sumLR) * maxInset : rawLeft;
		const right = sumLR > maxInset && sumLR > 0 ? (rawRight / sumLR) * maxInset : rawRight;
		const seen = Math.max(0, mix(0, box.h, d));
		panel.style.clipPath =
			d >= 0.999 && s >= 0.999
				? ''
				: `inset(0 ${right.toFixed(2)}px ${Math.max(0, box.h - seen).toFixed(2)}px ${left.toFixed(2)}px round ${mix(6, 0, s).toFixed(2)}px)`;
		panel.style.marginBottom = `${(margin - (box.h - seen)).toFixed(2)}px`;
		for (const l of lines) l.n.style.opacity = String(clamp((seen - l.y) / Math.min(ROOM, l.h + 8)));
	};

	const side = new Spring(0, render, OPEN.side, 0.002, 0.02);
	const down = new Spring(0, render, OPEN.down, 0.002, 0.02);
	let left = 2;
	const end = () => {
		left -= 1;
		if (left <= 0) clear();
	};
	render();
	side.go(1, 0, end);
	down.go(1, 0, end);

	return () => {
		side.stop();
		down.stop();
		clear();
	};
}
