/**
 * Smooth, non-bouncing disclosure and checklist-line closing transitions
 * matching `settle.ts`. When reduced motion is requested, uses opacity fade only.
 */
import type { TransitionConfig } from 'svelte/transition';

const cubicOut = (t: number) => {
	const f = t - 1;
	return f * f * f + 1;
};

function reducedMotion(): boolean {
	return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
		? window.matchMedia('(prefers-reduced-motion: reduce)').matches
		: false;
}

/** Grows a sub-panel downward without bouncing; fades when reduced motion is preferred. */
export function grow(node: Element, { duration = 220 }: { duration?: number } = {}): TransitionConfig {
	if (reducedMotion()) {
		return {
			duration: 180,
			css: (t) => `opacity: ${t};`
		};
	}
	const h = node.getBoundingClientRect().height;
	return {
		duration,
		easing: cubicOut,
		css: (t) => `height: ${(t * h).toFixed(2)}px; opacity: ${(0.2 + 0.8 * t).toFixed(3)}; overflow: clip;`
	};
}

/**
 * Smoothly closes a finished checklist row after SaveForm's pause so rows
 * below move up gently. Inactive rows unmount immediately with zero delay.
 */
export function collapseLine(node: Element, { active = false }: { active?: boolean } = {}): TransitionConfig {
	if (!active) return { duration: 0 };
	if (reducedMotion()) {
		return {
			duration: 220,
			css: (t) => `opacity: ${t};`
		};
	}
	const h = node.getBoundingClientRect().height;
	return {
		duration: 260,
		easing: cubicOut,
		css: (t) => `height: ${(t * h).toFixed(2)}px; opacity: ${t.toFixed(3)}; overflow: clip;`
	};
}
