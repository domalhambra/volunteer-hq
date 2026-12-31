/**
 * Browser-local Display preferences for `/next`: colors (light, dark, or match
 * the computer) and movement (match the computer, or less movement). Stored in
 * one cookie scoped to `/next` so the server renders `data-colors` and
 * `data-movement` on `.new-look` before the first paint with zero flash.
 */

export const DISPLAY_COOKIE = 'vhq_next_display';
export const DISPLAY_MAX_AGE = 60 * 60 * 24 * 365;

export type ColorChoice = 'computer' | 'light' | 'dark';
export type MovementChoice = 'computer' | 'less';

export type DisplayPrefs = {
	colors: ColorChoice;
	movement: MovementChoice;
};

export const DEFAULT_DISPLAY: DisplayPrefs = {
	colors: 'computer',
	movement: 'computer'
};

export const COLOR_OPTIONS: readonly { value: ColorChoice; label: string }[] = [
	{ value: 'computer', label: 'Same as the Computer' },
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' }
];

export const MOVEMENT_OPTIONS: readonly { value: MovementChoice; label: string }[] = [
	{ value: 'computer', label: 'Same as the Computer' },
	{ value: 'less', label: 'Less Movement' }
];

export const DISPLAY_SAVED_WORDS = {
	colors: {
		computer: 'Saved. The pages are light or dark when the computer is.',
		light: 'Saved. The pages are always light in your browser.',
		dark: 'Saved. The pages are always dark in your browser.'
	},
	movement: {
		computer: 'Saved. Cards and numbers move, unless the computer asks for less movement.',
		less: 'Saved. Cards open at once and numbers change in place.'
	}
} as const;

export function isColorChoice(raw: string | null | undefined): raw is ColorChoice {
	return raw === 'computer' || raw === 'light' || raw === 'dark';
}

export function isMovementChoice(raw: string | null | undefined): raw is MovementChoice {
	return raw === 'computer' || raw === 'less';
}

/** Reads the display cookie safely; unknown or malformed values fall back to computer defaults. */
export function parseDisplayCookie(raw: string | null | undefined): DisplayPrefs {
	if (!raw) return { ...DEFAULT_DISPLAY };
	const params = new URLSearchParams(raw);
	const c = params.get('colors');
	const m = params.get('movement');
	return {
		colors: isColorChoice(c) ? c : 'computer',
		movement: isMovementChoice(m) ? m : 'computer'
	};
}

export function serializeDisplayCookie(prefs: DisplayPrefs): string {
	return new URLSearchParams({
		colors: isColorChoice(prefs.colors) ? prefs.colors : 'computer',
		movement: isMovementChoice(prefs.movement) ? prefs.movement : 'computer'
	}).toString();
}
