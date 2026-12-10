import type { NewPlace } from './places';
import { wardOf } from '../../schedule/wards';

/** "17:00" from a time field, or null. */
export const timeField = (v: FormDataEntryValue | null) => {
	const s = String(v ?? '').trim();
	return /^\d{2}:\d{2}$/.test(s) ? s : null;
};

/** A count from a number field: finite, never below zero, rounded; else null (blank or not a number). */
export const count = (v: FormDataEntryValue | null) => {
	const s = String(v ?? '').trim();
	if (s === '') return null;
	const n = Number(s);
	return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
};

export const dateField = (v: FormDataEntryValue | null) => {
	const s = String(v ?? '').trim();
	return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

/** Pairs of `start`/`end` fields, in order, skipping a pair left empty. */
export function timesFrom(form: FormData) {
	const starts = form.getAll('start').map(timeField);
	const ends = form.getAll('end').map(timeField);
	const out: { start: string; end: string }[] = [];
	starts.forEach((s, i) => {
		const e = ends[i];
		if (s && e) out.push({ start: s, end: e });
	});
	return out;
}

/** The add-a-place form, read. */
export function placeFrom(form: FormData): NewPlace {
	return {
		name: String(form.get('name') ?? ''),
		address: String(form.get('address') ?? '').trim() || null,
		quadrant: String(form.get('quadrant') ?? '').trim() || null,
		ward: wardOf(String(form.get('ward') ?? '')),
		once: form.get('often') === 'once',
		days: form.getAll('day').map(Number).filter((d) => d >= 1 && d <= 7),
		date: dateField(form.get('date')),
		times: timesFrom(form),
		spots: Number(form.get('spots') ?? 2),
		private: form.get('who') === 'private'
	};
}
