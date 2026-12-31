/**
 * Smooth, non-bouncing disclosure and checklist-line closing transitions
 * backed by the shared critically damped spring motion in `src/lib/next/motion/`.
 * When reduced motion is requested, uses opacity fade only.
 */
import type { TransitionConfig } from 'svelte/transition';
import { OPEN, collapseOut, moves, springDecay } from '../motion';

/** Grows a sub-panel downward on the shared spring curve; fades when reduced motion is preferred. */
export function grow(node: Element, { duration = 290 }: { duration?: number } = {}): TransitionConfig {
	if (!moves()) {
		return {
			duration: 180,
			css: (t) => `opacity: ${t};`
		};
	}
	const h = node.getBoundingClientRect().height;
	return {
		duration,
		css: (t) => {
			const k = 1 - springDecay(t, OPEN.down, duration / 1000);
			return `height: ${(k * h).toFixed(2)}px; opacity: ${(0.2 + 0.8 * k).toFixed(3)}; overflow: clip;`;
		}
	};
}

/**
 * Smoothly closes a finished checklist row after SaveForm's pause so rows
 * below move up gently. Inactive rows unmount immediately with zero delay.
 */
export function collapseLine(node: Element, { active = false }: { active?: boolean } = {}): TransitionConfig {
	if (!active) return { duration: 0 };
	return collapseOut(node as HTMLElement);
}
