/**
 * Critically damped spring (zero overshoot, interruptible from live velocity)
 * and shared motion timing constants carried over from the Volunteer HQ mockup.
 */

export const OPEN = { side: 0.24, down: 0.29, part: 0.3 } as const;
export const SHUT = { side: 0.22, down: 0.19, part: 0.19 } as const;
export const ROOM = 44;

export const clamp = (n: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, n));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** True when motion is allowed: respects the system setting and any page-level opt-out. */
export function moves(): boolean {
	if (typeof window === 'undefined' || typeof document === 'undefined') return false;
	if (document.documentElement.dataset.movement === 'less') return false;
	if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		return false;
	}
	return true;
}

/** Pure analytical step for a critically damped spring (damping ratio = 1). */
export function stepSpring(
	x: number,
	v: number,
	to: number,
	w: number,
	dt: number
): { x: number; v: number } {
	const d = x - to;
	const c = v + w * d;
	const e = Math.exp(-w * dt);
	return {
		x: to + (d + c * dt) * e,
		v: (v - w * c * dt) * e
	};
}

export class Spring {
	x: number;
	to: number;
	v: number;
	set: (x: number) => void;
	w: number;
	epsX: number;
	epsV: number;
	raf: number;
	done: (() => void) | null;
	private last: number;

	constructor(x: number, set: (x: number) => void, response = 0.42, epsX = 0.4, epsV = 8) {
		this.x = x;
		this.to = x;
		this.v = 0;
		this.set = set;
		this.w = (2 * Math.PI) / response;
		this.epsX = epsX;
		this.epsV = epsV;
		this.raf = 0;
		this.done = null;
		this.last = 0;
	}

	setResponse(response: number) {
		this.w = (2 * Math.PI) / response;
	}

	stop() {
		if (this.raf && typeof cancelAnimationFrame === 'function') {
			cancelAnimationFrame(this.raf);
		}
		this.raf = 0;
		this.done = null;
	}

	jump(x: number) {
		this.stop();
		this.x = x;
		this.to = x;
		this.v = 0;
		this.set(x);
	}

	step(dt: number): boolean {
		const next = stepSpring(this.x, this.v, this.to, this.w, dt);
		this.x = next.x;
		this.v = next.v;
		return Math.abs(this.x - this.to) < this.epsX && Math.abs(this.v) < this.epsV;
	}

	go(to: number, v = this.v, done?: (() => void) | null) {
		this.to = to;
		this.v = v;
		this.done = done ?? null;
		if (!this.raf && typeof requestAnimationFrame === 'function') {
			this.last = performance.now();
			this.raf = requestAnimationFrame((t) => this.tick(t));
		}
	}

	private tick(t: number) {
		const dt = Math.min(0.05, Math.max(0, (t - this.last) / 1000));
		this.last = t;
		if (this.step(dt)) {
			const f = this.done;
			this.done = null;
			this.raf = 0;
			this.x = this.to;
			this.v = 0;
			this.set(this.to);
			if (f) f();
			return;
		}
		this.set(this.x);
		this.raf = requestAnimationFrame((n) => this.tick(n));
	}
}
