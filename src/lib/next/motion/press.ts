/**
 * The press (carried over from ui-feel.js):
 * A pressed button gives by 4%, and a wide button by at most 10 pixels (--give).
 * A click at the very edge still counts even if scaling pulls the edge away.
 */

export const PRESS_GIVE = 0.04;
export const PRESS_MAX_PX = 10;

/** Returns the CSS `--give` scale factor for a button of `width` pixels. */
export function pressScale(width: number): number {
	if (!Number.isFinite(width) || width <= 0) return 1 - PRESS_GIVE;
	if (width * PRESS_GIVE > PRESS_MAX_PX) return 1 - PRESS_MAX_PX / width;
	return 1 - PRESS_GIVE;
}

const PRESSABLE = 'button, a.key, summary.key, .next-key, .next-primary';

export function mountPress(root: HTMLElement): () => void {
	if (typeof document === 'undefined') return () => {};

	let held: { el: HTMLElement; box: DOMRect } | null = null;

	function onPointerDown(e: PointerEvent) {
		const target = e.target as Element | null;
		const b = target?.closest?.(PRESSABLE) as HTMLElement | null;
		if (!b || !root.contains(b)) {
			held = null;
			return;
		}
		held = { el: b, box: b.getBoundingClientRect() };
		if (b.offsetWidth * PRESS_GIVE > PRESS_MAX_PX) {
			b.style.setProperty('--give', String(pressScale(b.offsetWidth)));
		} else {
			b.style.removeProperty('--give');
		}
	}

	function onClick(e: MouseEvent) {
		const was = held;
		held = null;
		const target = e.target as Node | null;
		if (!was || !target || !was.el.isConnected) return;
		if (was.el.contains(target) || !target.contains(was.el)) return;
		const { left, right, top, bottom } = was.box;
		if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) return;
		e.stopPropagation();
		was.el.click();
	}

	root.addEventListener('pointerdown', onPointerDown, true);
	root.addEventListener('click', onClick, true);

	return () => {
		root.removeEventListener('pointerdown', onPointerDown, true);
		root.removeEventListener('click', onClick, true);
		held = null;
	};
}
