import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { answerer, changer, flash, linker, organizer, workbookLink } from '../../../../lib/server/app/guard';
import { buddyLine, saveBuddyRequest } from '../../../../lib/server/app/buddy';
import { personStops } from '../../../../lib/server/app/pipeline';
import { AREAS, GOOD_TO_KNOW, personDetail } from '../../../../lib/server/app/people';
import {
	addNote,
	CONTACT_KINDS,
	isHeld,
	logContact,
	markReviewed,
	PERSON_FIELDS,
	setFollowUp,
	setLabel,
	updatePerson,
	type ContactKind,
	type PersonField
} from '../../../../lib/server/app/personEdit';
import { personToken, replacePersonToken } from '../../../../lib/server/app/tokens';
import { queueNewLink } from '../../../../lib/server/sync/personLinks';
import { addDays, daysBetween, dateWords, monthDayWords, shortDateWords, todayIn, weekdayWords } from '../../../../lib/schedule/dates';
import { spotsFor } from '../../../../lib/server/app/refill';
import { appEdits, canChange, keepsReading, writesWorkbook } from '../../../../lib/server/app/mode';
import { arrangeKey, firstName, gaveWithGap, openRun, type ArrangeRow } from '../../../../lib/server/app/petition';
import { plansFor } from '../../../../lib/server/app/sheetPlan';
import { answerForPerson } from '../../../../lib/server/app/sheetsAnswer';
import { enterReport, reportFormFor } from '../../../../lib/server/app/reportEntry';
import { linkAgain, sheetLogDiffers, workbookGivers } from '../../../../lib/server/sync/sheetLog';
import { flush } from '../../../../lib/server/app/book';
import { forOrg } from '../../../../lib/server/db/scope';
import * as schema from '../../../../lib/server/db/schema';
import { HOLDS_SPOT } from '../../../../lib/server/db/schema';
import { bookingSheets } from '../../../../lib/schedule/bookingSheets';
import { droppedSince, isDrop, ownRows, sheetsOutFrom } from '../../../../lib/schedule/handoffs';
import { reportLine, returnLine } from '../../../../lib/schedule/sheets';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { chosenLine, sheetCounts } from '../../../../lib/server/app/sheetCounts';


type Group = Awaited<ReturnType<typeof organizer>>['org'];
const filled = (v: string | null | undefined) => (v ?? '').trim() !== '';

/**
 * The Petition sheets panel (8.2), with the petition on: one line per shift
 * ahead (its tag, return line and the key that moves it on, the one Who has
 * sheets offers), what the person has, and in a synced group what the Sheet log
 * says when it differs from the app's last write, or that the link was dropped.
 */
async function sheetsPanel(org: Group, key: string, found: NonNullable<Awaited<ReturnType<typeof personDetail>>>, today: string, viewer: string) {
	const db = getDb();
	const scoped = forOrg(db, org.id);
	const person = found.person;
	const first = firstName(person.name);
	const back = `/people/${encodeURIComponent(key)}`;
	const [plans, handoffs, runs] = await Promise.all([
		plansFor(db, org.id, key),
		scoped.select(schema.handoff, eq(schema.handoff.person_key, key)),
		scoped.select(schema.sheet_run, eq(schema.sheet_run.person_key, key))
	]);
	const out = sheetsOutFrom(handoffs);
	const since = ownRows(handoffs).filter((h) => isDrop(h.what_happened)).map((h) => h.date).sort().at(-1) ?? null;
	const reads = keepsReading(org.mode);
	const givers = reads ? await workbookGivers(db, org.id) : new Map<string, string>();
	const home = [person.home_address, person.unit].filter(filled).join(', ') || null;
	const ahead = found.onShifts.filter((x) => x.shift.date >= today && HOLDS_SPOT.includes(x.booking.state));
	const lines = ahead.map(({ shift, booking }) => {
		const plan = plans.find((p) => p.booking_key === booking.bookingKey) ?? null;
		const { assigned, tag } = bookingSheets({
			plan,
			runs,
			sheetsOut: out,
			droppedSince: !!plan && droppedSince(handoffs, todayIn(org.time_zone, plan.answered_at)),
			workbookGiver: givers.get(booking.bookingKey) ?? null,
			readsWorkbook: reads,
			setupOnFile: writesWorkbook(org.mode) ? !!person.setup_on_file : null,
			home,
			shiftDate: shift.date,
			today
		});
		const row = {
			bookingKey: booking.bookingKey,
			personKey: key,
			name: person.name ?? '',
			has: plan?.has ?? null,
			sheets: plan?.sheets ?? null,
			openRun: runs.find((r) => r.kind === 'delivery' && openRun(r) && !r.runner)?.id ?? null
		} as ArrangeRow;
		const next = assigned ? null : arrangeKey(row, org.mode, back);
		const count = plan?.sheets ?? null;
		return {
			bookingKey: booking.bookingKey,
			where: shift.where.name,
			date: shift.date,
			start: shift.start,
			end: shift.end,
			tag,
			assigned,
			returnLine: plan ? returnLine(plan.return_how, plan.return_where) : null,
			key: next,
			// "A different number": the handoff form, prefilled with the count given.
			different:
				next && 'post' in next && plan?.has === 'have' && appEdits(org.mode) && count !== null
					? `/petition/handoff?person=${encodeURIComponent(key)}&kind=dropped-off&sheets=${count}`
					: null,
			answerHref: `/people/${encodeURIComponent(key)}/sheets?booking=${encodeURIComponent(booking.bookingKey)}&from=${encodeURIComponent(back)}`
		};
	});
	// What they say against what the record shows (S2): the first guess given for sheets they have.
	const said = plans.find((p) => p.has === 'have' && p.sheets !== null && ahead.some((a) => a.booking.bookingKey === p.booking_key))?.sheets ?? null;
	const differs = said !== null && out > 0 && said !== out;
	const synced = writesWorkbook(org.mode);
	const diffs = synced
		? (await sheetLogDiffers(db, org.id, { personKey: key, headers: ['Who delivers', 'Who collects'] }))
				.map((d) => `${d.header} reads ${d.workbook} on the Sheet log, the app planned ${filled(d.app) ? d.app.trim() : 'nobody'}.`)
		: [];
	const dropped = synced
		? (await scoped.select(schema.sheet_stack, and(eq(schema.sheet_stack.person_key, key), isNotNull(schema.sheet_stack.unlinked_at), isNull(schema.sheet_stack.closed_at)))).length > 0
		: false;
	// "Enter <first>'s report": the latest shift begun with no finished report and custody not moved (8.2).
	const reports = await scoped.select(schema.shift_report, eq(schema.shift_report.person_key, key));
	const done = new Set(reports.filter((r) => r.finished_at).map((r) => r.booking_key));
	const past = found.onShifts
		.filter((x) => x.shift.date <= today && HOLDS_SPOT.includes(x.booking.state) && !done.has(x.booking.bookingKey))
		.sort((a, b) => b.shift.date.localeCompare(a.shift.date));
	// The last finished report, as one line (8.2).
	const last = reports
		.filter((r) => r.finished_at)
		.flatMap((r) => {
			const x = found.onShifts.find((o) => o.booking.bookingKey === r.booking_key);
			return x ? [{ r, x }] : [];
		})
		.sort((a, b) => b.x.shift.date.localeCompare(a.x.shift.date) || b.x.shift.start.localeCompare(a.x.shift.start))[0];
	let lastReport: string | null = null;
	if (last) {
		const whoKey = last.r.return_how === 'handover' ? last.r.return_who_key : null;
		const who = whoKey
			? ((await scoped.select(schema.member)).find((m) => m.id === whoKey)?.name ??
				(await scoped.select(schema.person, eq(schema.person.source_key, whoKey)))[0]?.name ??
				null)
			: null;
		lastReport = reportLine(last.r, { date: last.x.shift.date, where: last.x.shift.where.name }, today, who);
	}
	let report: Awaited<ReturnType<typeof reportFormFor>> = null;
	// A few at most: older shifts are reached from Updates and the job page.
	for (const x of past.slice(0, 3)) {
		const r = await reportFormFor(db, org, key, x.booking.bookingKey);
		if (r && !r.locked) {
			report = r;
			break;
		}
	}
	// G13: two sheet counts for a pickup. Both as badges with the three keys, or once chosen, one line with Undo.
	const counts = await Promise.all(
		(await sheetCounts(db, org.id, key)).map(async (c) => ({
			bookingKey: c.bookingKey,
			// W14: "Shay's sheets from Saturday: two counts", and without ": two counts" once chosen.
			heading: `${c.first}'s sheets${c.shiftDate ? ` from ${daysBetween(c.shiftDate, todayIn(org.time_zone)) < 7 ? weekdayWords(c.shiftDate) : shortDateWords(c.shiftDate)}` : ''}`,
			// The two counts as sheet badges, each a guess until one is chosen (limonite edge).
			badges: [
				{ n: c.reported, unit: c.reported === 1 ? 'sheet' : 'sheets', what: `${c.first} reported${c.signatures !== null ? `, ${c.signatures} ${c.signatures === 1 ? 'signature' : 'signatures'}` : ''}`, tone: 'said' as const },
				{ n: c.taken, unit: c.taken === 1 ? 'sheet' : 'sheets', what: `${c.runner} picked up`, tone: 'said' as const }
			],
			reported: `${c.reported} ${c.reported === 1 ? 'sheet' : 'sheets'}, ${c.first} reported${c.signatures !== null ? `, ${c.signatures} ${c.signatures === 1 ? 'signature' : 'signatures'}` : ''}`,
			taken: `${c.taken} ${c.taken === 1 ? 'sheet' : 'sheets'}, ${c.runner} picked up`,
			// Before a choice, the totals take the lower count (G13); the mockup says so under the badges.
			lower: `Until you choose, totals use the lower count, ${c.counts}.`,
			keys: {
				run: `${c.runner}'s ${c.taken} is right`,
				report: `${c.first}'s ${c.reported} is right`,
				other: `/petition/count?booking=${encodeURIComponent(c.bookingKey)}&from=${encodeURIComponent(back)}`
			},
			chosen: await chosenLine(db, org.id, c, viewer, org.time_zone)
		}))
	);
	const toLine = (x: (typeof ahead)[number]) => ({ key: x.booking.bookingKey, label: `${x.shift.where.name}, ${dateWords(x.shift.date)}`, checked: true });
	const mine = plans.find((p) => ahead.some((a) => a.booking.bookingKey === p.booking_key));
	return {
		first,
		lines,
		out,
		since,
		says: differs ? `${first} says about ${said}. The record shows ${out} out${since ? ` since ${monthDayWords(since)}` : ''}.` : null,
		diffs,
		dropped: dropped ? `The app stopped writing to ${first}'s stack.` : null,
		lastReport,
		counts,
		report,
		// The fold: the sheets questions for the shifts ahead.
		form: {
			bookings: ahead.map(toLine),
			values: {
				has: mine?.has && mine.has !== 'unsure' ? mine.has : null,
				sheets: mine?.sheets ?? null,
				deliverTo: mine?.deliver_to ?? home ?? '',
				wantBy: mine?.want_by ?? ahead[0]?.shift.date ?? '',
				pickupAt: mine?.pickup_at ?? ''
			},
			spots: org.drop_spots.map((s) => s.name),
			printOwn: org.print_own
		}
	};
}

export const load: PageServerLoad = async (event) => {
	const { org, member } = organizer(event);
	const key = event.params.key;
	const found = await personDetail(getDb(), org.id, key, org.time_zone, member.email);
	if (!found) error(404, 'That person is not on your list.');
	const today = todayIn(org.time_zone);
	const spots = await spotsFor(getDb(), org.id, key, today, org.time_zone);
	const last = [found.person.last_contact, ...found.contacts.map((c) => todayIn(org.time_zone, c.at))]
		.filter((d): d is string => !!d)
		.sort()
		.pop();
	const moved = appEdits(org.mode);
	// A person's scheduling link: synced or moved, never mirror (no volunteer pages there).
	const links = canChange(org.mode);
	// The stop marker (Task 15): the strip and the next step.
	const marks = await personStops(getDb(), org, new Date());
	return {
		...found,
		key,
		stop: marks.of.get(key) ?? null,
		stopList: marks.stops.map((s) => ({ n: s.n, name: s.name })),
		today,
		lastWords: last
			? `You last talked on ${shortDateWords(last)}, ${daysBetween(last, today)} ${daysBetween(last, today) === 1 ? 'day' : 'days'} ago.`
			: 'No contact written down yet.',
		moved,
		canAnswer: canChange(org.mode),
		// A new sign-up nobody has looked at: held on the sign-up link until an organizer marks it reviewed.
		held: isHeld(found.person),
		spots,
		links,
		petitionOn: org.petition_on,
		// S2: a handoff given with a gap in the record shows that gap in red.
		gaveWithGap: org.petition_on ? await gaveWithGap(getDb(), org.id, key) : null,
		sheetsPanel: org.petition_on ? await sheetsPanel(org, key, found, today, member.email) : null,
		fields: Object.entries(PERSON_FIELDS).map(([k, label]) => ({
			key: k,
			label,
			value: (found.person as Record<string, unknown>)[k] as string | null
		})),
		editing: event.url.searchParams.get('edit') === '1' && moved,
		// Requested buddy: organizers see the name and who it matches; a synced group reads People's Buddy column (2026-12-10).
		buddy: {
			...(await buddyLine(getDb(), org.id, key)),
			workbook: moved ? null : workbookLink(org.workbook_id),
			wantsBuddy: found.person.wants_buddy,
			// Legacy per-shift answers when People's Buddy is unset.
			wantsOn: found.onShifts
				.filter((x) => x.shift.date >= today && HOLDS_SPOT.includes(x.booking.state) && x.booking.wantsBuddy === true)
				.map((x) => ({ key: x.booking.bookingKey, words: `${x.shift.where.name}, ${dateWords(x.shift.date)}` }))
		},
		goodToKnow: GOOD_TO_KNOW,
		areas: AREAS,
		link: links && found.link ? `${event.url.origin}/v/${found.link}` : null,
		contactKinds: Object.entries(CONTACT_KINDS).slice(0, 4)
	};
};

const back = (key: string) => `/people/${encodeURIComponent(key)}`;

async function done(
	event: Parameters<Actions[string]>[0],
	result: { words: string; change?: string; error?: boolean } | null
) {
	if (!result) return fail(404, { error: 'That person is not on your list.' });
	if (result.error) return fail(400, { error: result.words });
	flash(event.cookies, result.words, result.change);
	redirect(303, back(event.params.key!));
}

export const actions: Actions = {
	contact: async (event) => {
		const { member, org } = answerer(event);
		const kind = String((await event.request.formData()).get('kind') ?? '') as ContactKind;
		if (!(kind in CONTACT_KINDS)) return fail(400, { error: 'Pick what happened.' });
		return done(event, await logContact(getDb(), org.id, member.email, event.params.key!, kind));
	},
	followup: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const today = todayIn(org.time_zone);
		const when = String(form.get('when') ?? '');
		const picked = String(form.get('date') ?? '');
		const due =
			when === 'tomorrow'
				? addDays(today, 1)
				: when === '3'
					? addDays(today, 3)
					: when === 'week'
						? addDays(today, 7)
						: when === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(picked)
							? picked
							: null;
		if (when === 'date' && !due) return fail(400, { error: 'Pick a date.' });
		const text = String(form.get('text') ?? '');
		return done(event, await setFollowUp(getDb(), org.id, member.email, event.params.key!, due, text));
	},
	note: async (event) => {
		const { member, org } = answerer(event);
		const text = String((await event.request.formData()).get('text') ?? '');
		if (!text.trim()) return fail(400, { error: 'Write the note first.' });
		return done(event, await addNote(getDb(), org.id, member.email, event.params.key!, text));
	},
	label: async (event) => {
		const { member, org } = answerer(event);
		const form = await event.request.formData();
		const kind = String(form.get('kind') ?? '') as 'good-to-know' | 'group' | 'area';
		if (!['good-to-know', 'group', 'area'].includes(kind)) return fail(400, { error: 'Pick a label.' });
		const id = String(form.get('id') ?? '') || undefined;
		const name = String(form.get('name') ?? '') || undefined;
		const on = form.get('on') === '1';
		return done(event, await setLabel(getDb(), org.id, member.email, event.params.key!, { id, kind, name }, on));
	},
	edit: async (event) => {
		const { member, org } = changer(event);
		const form = await event.request.formData();
		const fields: Partial<Record<PersonField, string>> = {};
		for (const k of Object.keys(PERSON_FIELDS) as PersonField[]) {
			if (form.has(k)) fields[k] = String(form.get(k));
		}
		return done(event, await updatePerson(getDb(), org.id, member.email, event.params.key!, fields));
	},
	/** "Answer for <first>": the sheets questions, saved with the member as author (8.2). */
	sheets: async (event) => {
		const { member, org } = answerer(event);
		const done = await answerForPerson(getDb(), org.id, member.email, event.params.key!, await event.request.formData());
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words, done.change);
		redirect(303, back(event.params.key!));
	},
	/** "Enter <first>'s report": the report as one form, saved with the member as author (8.2). */
	report: async (event) => {
		const { member, org } = answerer(event);
		const done = await enterReport(getDb(), org, member.email, event.params.key!, await event.request.formData());
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, done.words);
		redirect(303, back(event.params.key!));
	},
	/** "Mark reviewed": an organizer has looked at a new sign-up, so the sign-up link lets them through. */
	reviewed: async (event) => {
		// Reviewed lives only in the app, so a synced group's organizers mark it too, not only a moved group's.
		const { member, org } = answerer(event);
		return done(event, await markReviewed(getDb(), org.id, member.email, event.params.key!));
	},
	/** Requested buddy, moved groups: a name picked from People or typed. */
	buddy: async (event) => {
		const { member, org } = changer(event);
		const typed = String((await event.request.formData()).get('buddy') ?? '');
		const done = await saveBuddyRequest(getDb(), org, event.params.key!, typed, member.email);
		if (!done) error(404, 'Not found');
		flash(event.cookies, done.words);
		redirect(303, `${back(event.params.key!)}#buddy`);
	},
	runner: async (event) => {
		const { member, org } = changer(event);
		const on = (await event.request.formData()).get('on') === '1';
		return done(event, await updatePerson(getDb(), org.id, member.email, event.params.key!, { can_run_sheets: on }));
	},
	archive: async (event) => {
		const { member, org } = changer(event);
		const result = await updatePerson(getDb(), org.id, member.email, event.params.key!, { archived: true });
		if (!result) return fail(404, { error: 'That person is not on your list.' });
		flash(event.cookies, result.words, result.change);
		redirect(303, '/people');
	},
	/** "Link again" (W5): each of the person's open stacks whose Sheet log row changed is written again. */
	linkagain: async (event) => {
		const { member, org } = organizer(event);
		if (!writesWorkbook(org.mode)) error(403, 'Change this in the workbook.');
		const db = getDb();
		const st = schema.sheet_stack;
		const dropped = await forOrg(db, org.id).select(st, and(eq(st.person_key, event.params.key!), isNotNull(st.unlinked_at), isNull(st.closed_at)));
		if (dropped.length === 0) return fail(400, { error: 'The app is writing to this stack already.' });
		// Each stack in its own transaction, sent as soon as it commits.
		const linked: { words: string; change: string }[] = [];
		for (const s of dropped) {
			const r = await linkAgain(db, org.id, member.email, s.id);
			if (!r.ok) continue;
			if (r.queued) await flush(db, org.id, new Date());
			linked.push(r);
		}
		if (linked.length === 0) return fail(400, { error: 'The app is writing to this stack already.' });
		if (linked.length === 1) flash(event.cookies, linked[0].words, linked[0].change);
		else flash(event.cookies, `Linked ${linked.length} stacks on the Sheet log again.`);
		redirect(303, back(event.params.key!));
	},
	link: async (event) => {
		const { org } = linker(event);
		await personToken(getDb(), org.id, event.params.key!);
		redirect(303, `${back(event.params.key!)}#link`);
	},
	newlink: async (event) => {
		const { org } = linker(event);
		const db = getDb();
		await replacePersonToken(db, org.id, event.params.key!);
		// People's Web app link column follows at once (synced groups that have it).
		if (await queueNewLink(db, org, event.params.key!, event.url.origin)) await flush(db, org.id, new Date());
		flash(event.cookies, 'The old link is turned off. Send the new one.');
		redirect(303, `${back(event.params.key!)}#link`);
	}
};
