/**
 * Tracks volunteer movement across Pipeline steps before and after `invalidateAll`,
 * and glides each moved volunteer's name from the old step to the new one.
 * At most seven names fly; any extras update directly. When reduced motion is
 * preferred, nothing flies and the new step is marked with words.
 */
import { RESTING, STEPS, type StepId } from '../types';
import { stepOf } from '../steps';

export const MAX_FLIGHTS = 7;
export const STAGGER_MS = 90;
const FLIGHT_MS = 520;
const LAUNCH_WAIT_MS = 180;
const POST_MS = 1900;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export type StepPersonRef = {
	key: string;
	name: string;
	step: StepId;
};

export type StepMove = {
	personKey: string;
	name: string;
	fromStep: StepId;
	toStep: StepId;
	fromNum: number;
	toNum: number;
	order: number;
};

export type PlannedFlight = StepMove & { delayMs: number };

export function stepOrder(step: StepId): number {
	if (step === 'resting') return STEPS.length + 1;
	return stepOf(step)?.n ?? 0;
}

export function movedSentence(name: string, toStep: StepId): string {
	if (toStep === 'resting') return `${name} is now temporarily unavailable.`;
	const info = stepOf(toStep);
	return info ? `${name} moved to step ${info.n}: ${info.name}.` : `${name} moved.`;
}

export function formatArrivedSummary(names: readonly string[]): string {
	if (names.length === 0) return '';
	if (names.length === 1) return `Just arrived: ${names[0]}`;
	if (names.length === 2) return `Just arrived: ${names[0]} and ${names[1]}`;
	const extra = names.length - 2;
	return `Just arrived: ${names[0]}, ${names[1]} and ${extra} more`;
}

/**
 * Compares previous person-key -> step map against the new list after `invalidateAll`.
 * Returns no moves on the first draw (`prevSteps === null`).
 */
export function computePipelineMoves(
	prevSteps: ReadonlyMap<string, StepId> | null,
	people: readonly StepPersonRef[],
	opts?: { maxFlights?: number; staggerMs?: number }
): {
	nextSteps: Map<string, StepId>;
	moved: StepMove[];
	flights: PlannedFlight[];
} {
	const maxFlights = opts?.maxFlights ?? MAX_FLIGHTS;
	const staggerMs = opts?.staggerMs ?? STAGGER_MS;
	const nextSteps = new Map<string, StepId>();
	const moved: StepMove[] = [];

	people.forEach((p, index) => {
		nextSteps.set(p.key, p.step);
		if (!prevSteps || !prevSteps.has(p.key)) return;
		const fromStep = prevSteps.get(p.key)!;
		if (fromStep === p.step) return;
		moved.push({
			personKey: p.key,
			name: p.name,
			fromStep,
			toStep: p.step,
			fromNum: stepOrder(fromStep),
			toNum: stepOrder(p.step),
			order: index
		});
	});

	// Lower steps fly first so the path empties downward, capped at maxFlights.
	const flights: PlannedFlight[] = moved
		.slice()
		.sort((a, b) => b.fromNum - a.fromNum || b.toNum - a.toNum || a.order - b.order)
		.slice(0, maxFlights)
		.map((item, idx) => ({
			...item,
			delayMs: idx * staggerMs
		}));

	return { nextSteps, moved, flights };
}

export function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

function isRectInView(r: DOMRect): boolean {
	return r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
}

export type FlightTarget = {
	flight: PlannedFlight;
	fromEl: HTMLElement | null;
	toEl: HTMLElement | null;
	targetHeading: string;
	targetNum: number;
	shownCountBefore: number;
	onLand: () => void;
};

function createEdgeSignpost(
	targetHeading: string,
	targetNum: number,
	above: boolean,
	targetLeft: number,
	initialCount: number
): { box: HTMLDivElement; updateCount: (next: number) => void; remove: () => void } {
	const box = document.createElement('div');
	box.className = `pipe-post${above ? ' is-above' : ''}`;
	box.setAttribute('aria-hidden', 'true');

	if (targetNum > 0) {
		const num = document.createElement('span');
		num.className = 'pipe-post-num';
		num.textContent = String(targetNum);
		box.append(num);
	}

	const title = document.createElement('span');
	title.className = 'pipe-post-title';
	title.textContent = targetHeading || RESTING;

	const count = document.createElement('span');
	count.className = 'pipe-post-count';
	count.textContent = `${initialCount} ${initialCount === 1 ? 'volunteer' : 'volunteers'}`;

	const way = document.createElement('span');
	way.className = 'pipe-post-way';
	way.textContent = above ? '↑' : '↓';

	box.append(title, count, way);
	const left = Math.max(8, Math.round(targetLeft));
	box.style.left = `${left}px`;
	box.style.maxWidth = `calc(100vw - ${left * 2}px)`;
	(document.querySelector('.next') ?? document.body).append(box);

	let fadeTimer: ReturnType<typeof setTimeout> | undefined;
	let dropTimer: ReturnType<typeof setTimeout> | undefined;

	return {
		box,
		updateCount(next: number) {
			count.textContent = `${next} ${next === 1 ? 'volunteer' : 'volunteers'}`;
			fadeTimer = setTimeout(() => {
				box.classList.add('is-going');
				dropTimer = setTimeout(() => box.remove(), 220);
			}, POST_MS);
		},
		remove() {
			clearTimeout(fadeTimer);
			clearTimeout(dropTimer);
			box.remove();
		}
	};
}

/**
 * Runs smooth non-bouncing name glides for a batch of planned flights.
 * Always calls each flight's `onLand` callback even if interrupted.
 */
export function runFlights(targets: readonly FlightTarget[]): () => void {
	const cleanups: (() => void)[] = [];

	if (prefersReducedMotion() || typeof document === 'undefined') {
		for (const t of targets) t.onLand();
		return () => {};
	}

	for (const t of targets) {
		let landed = false;
		const finish = () => {
			if (landed) return;
			landed = true;
			t.onLand();
		};

		if (!t.fromEl || !t.toEl) {
			finish();
			continue;
		}

		const fromRect = t.fromEl.getBoundingClientRect();
		const toRect = t.toEl.getBoundingClientRect();
		if (fromRect.width === 0 || toRect.width === 0) {
			finish();
			continue;
		}

		let destinationEl: HTMLElement = t.toEl;
		let signpost: ReturnType<typeof createEdgeSignpost> | null = null;
		if (!isRectInView(toRect)) {
			signpost = createEdgeSignpost(
				t.targetHeading,
				t.targetNum,
				toRect.top < 0,
				toRect.left,
				t.shownCountBefore
			);
			destinationEl = signpost.box;
			cleanups.push(() => signpost?.remove());
		}

		const chip = document.createElement('div');
		chip.className = 'pipe-fly-chip';
		chip.setAttribute('aria-hidden', 'true');
		chip.textContent = t.flight.name;
		(document.querySelector('.next') ?? document.body).append(chip);

		const chipRect = chip.getBoundingClientRect();
		const x0 = fromRect.left + 16;
		const y0 = fromRect.top + 10;
		chip.style.transform = `translate3d(${x0.toFixed(1)}px, ${y0.toFixed(1)}px, 0)`;

		let anim: Animation | null = null;
		const complete = () => {
			chip.remove();
			if (signpost) signpost.updateCount(t.shownCountBefore + 1);
			finish();
		};

		const launchTimer = setTimeout(() => {
			if (!chip.isConnected) return;
			const destRect = destinationEl.getBoundingClientRect();
			const x1 = destRect.left + Math.max(0, (destRect.width - chipRect.width) / 2);
			const y1 = destRect.top + Math.max(0, (destRect.height - chipRect.height) / 2);
			if (typeof chip.animate !== 'function') {
				complete();
				return;
			}
			anim = chip.animate(
				[
					{ transform: `translate3d(${x0.toFixed(1)}px, ${y0.toFixed(1)}px, 0)` },
					{ transform: `translate3d(${x1.toFixed(1)}px, ${y1.toFixed(1)}px, 0)` }
				],
				{ duration: FLIGHT_MS, easing: EASE, fill: 'forwards' }
			);
			anim.onfinish = complete;
			anim.oncancel = complete;
		}, LAUNCH_WAIT_MS + t.flight.delayMs);

		const safetyTimer = setTimeout(complete, 2400 + t.flight.delayMs);

		cleanups.push(() => {
			clearTimeout(launchTimer);
			clearTimeout(safetyTimer);
			anim?.cancel();
			chip.remove();
			finish();
		});
	}

	return () => {
		for (const fn of cleanups) fn();
	};
}
