import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import * as schema from '../../../../lib/server/db/schema';
import { forOrg } from '../../../../lib/server/db/scope';
import { answerer, flash } from '../../../../lib/server/app/guard';
import { nameCollector, type Collector } from '../../../../lib/server/app/report';
import { planFor } from '../../../../lib/server/app/sheetPlan';
import { firstName } from '../../../../lib/server/app/petition';
import { openPickupRun, runnerChoices, townMap } from '../../../../lib/server/app/planForm';
import { areaWords } from '../../../../lib/schedule/planWords';
import { members } from '../../../../lib/server/app/settings';
import { writesWorkbook } from '../../../../lib/server/app/mode';
import { dateField } from '../../../../lib/server/app/forms';
import { safeBack } from '../../../../lib/server/safeBack';
import { bookingPerson, stopMove, stopNow } from '../../../../lib/server/app/pipeline';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { todayIn, weekdayWords, whenPhrase } from '../../../../lib/schedule/dates';

const BACK = '/petition/sheets';

/** `time` is "Add the time"; `receive` "Choose who receives them"; `pickup` "Name who picks up" (synced) or "Choose who picks up" (moved). */
type Job = 'pickup' | 'receive' | 'time';
const JOBS: readonly Job[] = ['pickup', 'receive', 'time'];

/**
 * The job page that names who collects a volunteer's signed sheets (9, S10,
 * G24): "Name who picks up" in a synced group (it writes Who collects, Collect
 * at and Collection scheduled on the stack's Sheet log row), "Choose who picks up" in a
 * moved one (a runner fills the open pickup run), "Choose who receives them"
 * for a drop-off, and "Add the time" for the volunteer's time. Guarded by
 * `answerer` (PF29): mirror answers 403.
 */
export const load: PageServerLoad = async (event) => {
	const { org } = answerer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const q = event.url.searchParams;
	const bookingKey = q.get('booking') ?? '';
	const scoped = forOrg(db, org.id);
	const [booking] = bookingKey ? await scoped.select(schema.booking, eq(schema.booking.source_key, bookingKey)) : [];
	if (!booking || !schema.HOLDS_SPOT.includes(booking.state)) error(404, 'That shift is not one of the bookings on your list.');
	const [[person], [shift], [report], plan] = await Promise.all([
		scoped.select(schema.person, eq(schema.person.source_key, booking.person_key)),
		scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key)),
		scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, bookingKey)),
		planFor(db, org.id, bookingKey)
	]);
	const asked = q.get('job') as Job;
	const job: Job = JOBS.includes(asked) ? asked : report?.return_how === 'dropoff' ? 'receive' : 'pickup';
	const first = firstName(person?.name);
	const title =
		job === 'time' ? 'Add the time' : job === 'receive' ? 'Choose who receives them' : writesWorkbook(group.mode) ? 'Name who picks up' : 'Choose who picks up';
	// M12: Choose who picks up (moved) offers runners only; a drop-off's receiver, and the workbook's
	// Who collects (synced), can be someone on the team.
	const offersTeam = job === 'receive' || (job === 'pickup' && writesWorkbook(group.mode));
	const team = offersTeam ? await members(db, org.id) : [];
	const choices =
		job === 'pickup'
			? await runnerChoices(db, org.id, booking.person_key, todayIn(org.time_zone), await openPickupRun(db, org.id, booking.person_key))
			: { runners: [], map: townMap(first, null, []) };
	const home = [person?.home_address, person?.unit].map((v) => v?.trim()).filter(Boolean).join(', ');
	return {
		title,
		job,
		first,
		name: person?.name ?? 'Someone',
		booking: bookingKey,
		from: safeBack(q.get('from'), BACK),
		shiftDay: shift ? weekdayWords(shift.date) : null,
		signatures: report?.signatures ?? null,
		where: report?.return_where ?? plan?.return_where ?? (home || null),
		time: report?.return_when ?? null,
		// B9: a dated way back reads "on Mon Dec 7", never "2026-12-07".
		timeWords: report?.return_when?.trim() ? whenPhrase(report.return_when) : null,
		day: plan?.collect_on ?? null,
		collector: plan?.collector ?? null,
		// M12: the plan form's runner list, runners only, nearest first, with the map.
		// G18: a runner recommended for the open pickup comes first, "recommended by Alex".
		runners: choices.runners.map((r) => ({ ...r, area: areaWords(r) })),
		map: choices.map,
		members: offersTeam ? team.map((m) => ({ email: m.email, name: m.name?.trim() || m.email.split('@')[0] })) : []
	};
};

/** "runner:<key>", "member:<email>" or "name:" with the typed name, as the collector it names. */
function whoFrom(raw: string, typed: string): Pick<Collector, 'who' | 'whoKind'> | null {
	const at = raw.indexOf(':');
	if (at < 1) return null;
	const kind = raw.slice(0, at);
	if (kind === 'name') return { who: typed.trim(), whoKind: 'name' };
	if (kind !== 'runner' && kind !== 'member') return null;
	return { who: raw.slice(at + 1), whoKind: kind };
}

export const actions: Actions = {
	default: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const booking = String(form.get('booking') ?? '');
		const text = (k: string) => String(form.get(k) ?? '').trim() || null;
		const job = String(form.get('job') ?? '');
		if (job === 'time' && !text('when')) return fail(400, { error: 'Type when the sheets can be collected.' });
		const who = job === 'time' ? { who: '', whoKind: 'name' as const } : whoFrom(String(form.get('who') ?? ''), String(form.get('typed') ?? ''));
		if (!who) return fail(400, { error: 'Choose who collects them.' });
		const personKey = await bookingPerson(getDb(), org.id, booking);
		const before = personKey ? await stopNow(getDb(), org, personKey) : null;
		const done = await nameCollector(getDb(), org.id, member.email, booking, {
			...who,
			where: job === 'time' ? null : text('where'),
			day: job === 'time' ? null : dateField(form.get('day')),
			when: text('when')
		});
		if (!done.ok) return fail(400, { error: done.why });
		const next = personKey ? await stopMove(getDb(), org, personKey, before, new Date(), booking) : null;
		flash(event.cookies, done.words, done.change, next);
		redirect(303, safeBack(form.get('from'), BACK));
	}
};
