/**
 * Shared motion runtime for every page under `/next`.
 * Call `mountMotion(root)` once in `(next)/+layout.svelte` so every page gets
 * the button press give, gliding focus outline, and descender-clear ink underlines.
 */
import { mountFocusRing, wakeFocusRing } from './focusRing';
import { inkOf, mountInk, penStretches } from './ink';
import { capturePageNames, glidePageNames, type PageNamesSnapshot } from './pageNames';
import { mountPress, pressScale } from './press';
import { cascade, collapseOut, collapseRow, springDecay, watchNewRows } from './rows';
import { answers, closeSettle, settle, settlePanel, type SettleOptions } from './settle';
import { OPEN, ROOM, SHUT, Spring, clamp, mix, moves, stepSpring } from './spring';
import { formatFigure, pairDigits, rollDirection, type DigitCell } from './figure';
import { SIGNUPS_COOKIE, newSignupsFrom, type NewSignupItem } from './signups';

export {
	OPEN,
	ROOM,
	SHUT,
	SIGNUPS_COOKIE,
	Spring,
	answers,
	capturePageNames,
	cascade,
	clamp,
	closeSettle,
	collapseOut,
	collapseRow,
	formatFigure,
	glidePageNames,
	inkOf,
	mix,
	mountFocusRing,
	mountInk,
	mountPress,
	moves,
	newSignupsFrom,
	pairDigits,
	penStretches,
	pressScale,
	rollDirection,
	settle,
	settlePanel,
	springDecay,
	stepSpring,
	wakeFocusRing,
	watchNewRows,
	type DigitCell,
	type NewSignupItem,
	type PageNamesSnapshot,
	type SettleOptions
};

/** Activates press give, gliding focus ring, and on-screen ink underlines inside `.new-look`. */
export function mountMotion(root: HTMLElement): () => void {
	const stopPress = mountPress(root);
	const stopRing = mountFocusRing(root);
	const stopInk = mountInk(root);
	return () => {
		stopInk();
		stopRing();
		stopPress();
	};
}
