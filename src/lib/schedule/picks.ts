import { narrowParams, narrowsNothing, parseSpotNarrow, type SpotNarrow } from './spotFilter';

/**
 * The volunteer's picks, carried in the address until Book. Pure: the page
 * reads them from the query and writes them back with picksQuery.
 */
export type SheetsPick = { have: true } | { have: false; count: number; how: 'pickup' | 'dropoff'; instructions?: string | null };
export type Picks = {
	shifts: string[];
	step: 'pick' | 'sheets' | 'check';
	sheets: SheetsPick | null;
	swap: string | null;
	day: string | null;
	/** The booking area's day, time and ward filters (left out when none is set), kept in every link so they stay on. */
	filter?: SpotNarrow;
};

const STEPS = ['pick', 'sheets', 'check'] as const;
const HOW = ['pickup', 'dropoff'] as const;
const MAX_INSTRUCTIONS = 500;

/** Picks from the address. Keeps at most one open shift (each shift is booked on its own); a key that is empty or not open is dropped; a step with nothing to show falls back to pick. */
export function readPicks(q: URLSearchParams, open: Set<string>): Picks {
	const shifts: string[] = [];
	for (const key of q.getAll('pick')) {
		if (key && open.has(key) && shifts.length === 0) shifts.push(key);
	}
	const asked = STEPS.find((s) => s === q.get('step')) ?? 'pick';
	const step = shifts.length === 0 ? 'pick' : asked;

	let sheets: SheetsPick | null = null;
	if (q.get('have') === '1') {
		sheets = { have: true };
	} else {
		const n = q.get('n');
		const count = n !== null && /^\d+$/.test(n) ? Number(n) : 0;
		const how = HOW.find((h) => h === q.get('how'));
		const rawInstructions = q.get('instructions')?.trim().slice(0, MAX_INSTRUCTIONS) || null;
		if (count > 0 && how) sheets = { have: false, count, how, ...(how === 'dropoff' && rawInstructions ? { instructions: rawInstructions } : {}) };
	}
	const filter = parseSpotNarrow(q);
	return { shifts, step, sheets, swap: q.get('swap') || null, day: q.get('day') || null, ...(narrowsNothing(filter) ? {} : { filter }) };
}

/** The query string for picks, without a leading "?". Empty values are left out. */
export function picksQuery(p: Picks): string {
	const q = new URLSearchParams();
	for (const key of p.shifts) q.append('pick', key);
	if (p.step !== 'pick') q.set('step', p.step);
	if (p.sheets) {
		if (p.sheets.have) q.set('have', '1');
		else {
			q.set('n', String(p.sheets.count));
			q.set('how', p.sheets.how);
			if (p.sheets.how === 'dropoff' && p.sheets.instructions) q.set('instructions', p.sheets.instructions);
		}
	}
	if (p.swap) q.set('swap', p.swap);
	if (p.day) q.set('day', p.day);
	if (p.filter) for (const [k, v] of narrowParams(p.filter)) q.set(k, v);
	return q.toString();
}

/** Pick one shift (each shift is booked on its own, replacing any earlier pick). */
export function addPick(p: Picks, key: string): Picks {
	return !key ? p : { ...p, shifts: [key] };
}

/** Take a shift out. With none left, the step goes back to pick. */
export function removePick(p: Picks, key: string): Picks {
	const shifts = p.shifts.filter((k) => k !== key);
	return { ...p, shifts, step: shifts.length === 0 ? 'pick' : p.step };
}
