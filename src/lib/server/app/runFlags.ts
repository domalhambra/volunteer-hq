/**
 * Flags on a planned run when plans change (S11, G14, W12 in moved groups).
 * Nothing is deleted: a cancelled booking flags the delivery that serves it
 * `cancelled`, a moved booking flags it `moved:<date>`, and choosing a new
 * giver closes a run flagged `not_come` or `moved:<date>` as `replaced`.
 * Imports only the database and the history, so `book.ts` and `petition.ts`
 * may both use it.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { HOLDS_SPOT, type BookingState, type RunFlag } from '../db/schema';
import { shortDateWords, shortName } from '../../schedule/dates';
import { isLiveRun } from '../../schedule/custody';
import { updateTracked } from './history';
import { appEdits } from './mode';

type Run = typeof schema.sheet_run.$inferSelect;
type Booking = typeof schema.booking.$inferSelect;
type Who = { by: string; batch: string };

/** A delivery still to do and on the plan, with a runner named. */
const liveDelivery = (r: Pick<Run, 'kind' | 'done_at' | 'flag'>) => r.kind === 'delivery' && !r.done_at && isLiveRun(r);

/**
 * G14, G20: a delivery whose runner is named and whose sheets are not in hand
 * the day after its date, or that the volunteer said has not come. Its
 * `run-not-come` item replaces `petition-late` for the same run.
 */
export const notComeDue = (r: Pick<Run, 'kind' | 'done_at' | 'flag' | 'runner' | 'date'>, today: string): boolean =>
	liveDelivery(r) && !!r.runner && (r.flag === 'not_come' || r.date < today);

/** The flag a moved booking gives its delivery: "moved:2025-12-12". */
export const movedFlag = (date: string): RunFlag => `moved:${date}`;
/** The new day of a `moved:<date>` flag, or null. */
export const movedTo = (flag: string | null): string | null => (flag?.startsWith('moved:') ? flag.slice('moved:'.length) : null);

/**
 * The booking a delivery serves: of the person's bookings in `states` on a
 * shift `from` today on, the first on or after the run's day, else the
 * soonest (as Who has sheets reads it, S2). Null with none.
 */
export function servedBy<B extends { source_key: string; state: BookingState }>(run: Pick<Run, 'date'>, bookings: { b: B; date: string }[], from: string, states: readonly BookingState[]): B | null {
	const mine = bookings.filter((x) => states.includes(x.b.state) && x.date >= from).sort((a, b) => a.date.localeCompare(b.date) || a.b.source_key.localeCompare(b.b.source_key));
	return (mine.find((x) => x.date >= run.date) ?? mine[0])?.b ?? null;
}

/** The person's bookings with their shift days. */
export async function bookingsWithDays(t: Db, orgId: string, personKey: string) {
	const scoped = forOrg(t, orgId);
	const bookings = await scoped.select(schema.booking, eq(schema.booking.person_key, personKey));
	const shifts = bookings.length ? await scoped.select(schema.shift, inArray(schema.shift.source_key, bookings.map((b) => b.shift_key))) : [];
	const dateOf = new Map(shifts.map((s) => [s.source_key, s.date]));
	return bookings.filter((b) => dateOf.has(b.shift_key)).map((b) => ({ b, date: dateOf.get(b.shift_key)! }));
}

/**
 * Before a booking is cancelled or moved (S11): flags the live deliveries
 * that serve it, in the caller's batch, so one Undo puts them back. A cancel
 * flags `cancelled`; a move flags `moved:<new day>`, and so does any other
 * live delivery of the person dated on or after the new shift's day. Moved
 * groups only (`appEdits`); a synced group's Sheet log is never touched here
 * (W12). Answers how many runs were flagged.
 */
export async function flagForBooking(
	t: Db,
	orgId: string,
	who: Who,
	b: Booking,
	change: { kind: 'cancelled' } | { kind: 'moved'; date: string },
	today: string,
	/** Shifts just booked in the same save (a swap), which the old delivery did not serve. */
	justBooked: string[] = []
): Promise<number> {
	const [group] = await t.select({ mode: schema.org.mode }).from(schema.org).where(eq(schema.org.id, orgId));
	if (!group || !appEdits(group.mode)) return 0;
	const scoped = forOrg(t, orgId);
	const runs = (await scoped.select(schema.sheet_run, and(eq(schema.sheet_run.person_key, b.person_key), eq(schema.sheet_run.kind, 'delivery')))).filter(liveDelivery);
	if (runs.length === 0) return 0;
	const days = (await bookingsWithDays(t, orgId, b.person_key)).filter((x) => x.b.source_key === b.source_key || !justBooked.includes(x.b.shift_key));
	const [p] = await scoped.select(schema.person, eq(schema.person.source_key, b.person_key));
	const name = shortName(p?.name);
	const flag: RunFlag = change.kind === 'cancelled' ? 'cancelled' : movedFlag(change.date);
	let n = 0;
	for (const r of runs) {
		const serves = servedBy(r, days, today, HOLDS_SPOT)?.source_key === b.source_key;
		const late = change.kind === 'moved' && r.date >= change.date;
		if (!serves && !late) continue;
		const words =
			change.kind === 'cancelled'
				? `${name} cancelled. The delivery planned for ${shortDateWords(r.date)} is off the plan.`
				: `${name} moved to a shift on ${shortDateWords(change.date)}. The delivery planned for ${shortDateWords(r.date)} is flagged.`;
		await updateTracked(t, orgId, { ...who, words }, 'sheet_run', r.id, { flag });
		n++;
	}
	return n;
}

/**
 * G14, S11: a new giver is chosen for the person, so their delivery flagged
 * `not_come` or `moved:<date>` closes as `replaced`: it leaves stop 3's late
 * count and the first runner's link. `keep` is a run that stays (the new one).
 */
export async function replaceFlagged(t: Db, orgId: string, who: Who, personKey: string, keep: string | null = null): Promise<number> {
	const scoped = forOrg(t, orgId);
	const runs = (await scoped.select(schema.sheet_run, and(eq(schema.sheet_run.person_key, personKey), eq(schema.sheet_run.kind, 'delivery')))).filter(
		(r) => liveDelivery(r) && r.id !== keep && (r.flag === 'not_come' || movedTo(r.flag) !== null)
	);
	for (const r of runs) await updateTracked(t, orgId, { ...who, words: `The delivery planned for ${shortDateWords(r.date)} is replaced by a new giver.` }, 'sheet_run', r.id, { flag: 'replaced' });
	return runs.length;
}
