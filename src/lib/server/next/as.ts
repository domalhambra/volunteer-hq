/**
 * Server loaders for See As a Volunteer (`/next/as`, `/next/as/[key]`, and
 * `/next/as/[key]/[sub]`).
 *
 * Security invariants:
 * - Never queries `schema.token` or puts any volunteer token or `/v/` URL
 *   anywhere in returned data.
 * - Uses the exact same loaders as `/v/[token]` and `/join/[slug]` so
 *   organizers see the real volunteer components with live group data.
 * - Uses `clockNow()` so local `VHQ_DEV=newlook` preview dates align with `/next`.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { HOLDS_SPOT } from '../db/schema';
import { forOrg } from '../db/scope';
import { loadVolunteerSchedulingPage } from '../app/volunteerPage';
import { myShifts, openSpots } from '../app/volunteer';
import { plansFor } from '../app/sheetPlan';
import { canSuggestToWorkbook } from '../app/suggestPlace';
import { lockedWords } from '../app/report';
import { describeShiftByKey } from '../app/schedule';
import { firstOf } from '../app/signupNote';
import { appEdits, canChange, writesWorkbook } from '../app/mode';
import { readGroup } from '../mirror/screens';
import { addressOnFileOf } from '../../schedule/address';
import { groupContact } from '../../schedule/contact';
import {
	dateWords,
	dayMonthWords,
	monthDayOrdinal,
	timeWords,
	todayIn,
	weekdayWords
} from '../../schedule/dates';
import {
	applySet,
	draftQuery,
	hasFlaggedSheets,
	nextStep,
	prevStep,
	problemAt,
	readDraft,
	stepOf,
	stepsOf,
	wentElsewhere,
	type Draft,
	type FuStep,
	type Shape
} from '../../schedule/followUp';
import { inLastHour } from '../../schedule/lastHour';
import { parseSpotQuery, spotFilter, wardChoices } from '../../schedule/spotFilter';
import { ALL_DAYS, isIsoDate, SUGGEST_TIMES } from '../../schedule/suggestPlace';
import { USUAL_DAY_TOKENS } from '../../schedule/usualDays';
import { WARDS } from '../../schedule/wards';
import { followBookingKey } from '../../workbook/keys';
import { stepWords } from '../../next/steps';
import { now as clockNow } from './clock';
import { loadNextState, type PersonView } from './state';

export type PickerItem = {
	kind: 'newcomer' | 'volunteer';
	key: string;
	name: string;
	sub: string;
	href: string;
};

/** Accepts only a `/next` return URL outside `/next/as`, else falls back to `/next`. */
export function safeBackHref(raw: string | null | undefined): string {
	const s = (raw ?? '').trim();
	if (!s || s.includes('\\')) return '/next';
	if (!/^\/next(?:[/?#]|$)/.test(s)) return '/next';
	if (/^\/next\/as(?:[/?#]|$)/.test(s)) return '/next';
	return s;
}

function pickerHref(key: string, from: string | null): string {
	const base = `/next/as/${encodeURIComponent(key)}`;
	if (!from || from === '/next') return base;
	return `${base}?from=${encodeURIComponent(from)}`;
}

function volunteerSummary(pv: PersonView): string {
	const nextShift = pv.upcoming[0];
	const stepLabel = stepWords(pv.step);
	if (nextShift) {
		const when = `${weekdayWords(nextShift.shift.date)}, ${dayMonthWords(nextShift.shift.date)}`;
		return `${stepLabel} · ${when} at ${nextShift.placeName}`;
	}
	return stepLabel;
}

/** Builds the searchable volunteer picker list (Someone New first, then active volunteers). */
export async function asPickerData(
	db: Db,
	org: typeof schema.org.$inferSelect,
	opts: { query?: string; currentKey?: string | null; from?: string | null } = {}
): Promise<{ items: PickerItem[]; total: number; query: string; backHref: string }> {
	const state = await loadNextState(db, org);
	const backHref = safeBackHref(opts.from);
	const fromParam = backHref === '/next' ? null : backHref;
	const currentKey = opts.currentKey ?? null;

	const all: PickerItem[] = [
		{
			kind: 'newcomer',
			key: 'new',
			name: 'Someone New',
			sub: 'Sign up and pick a shift from the sign-up page.',
			href: pickerHref('new', fromParam)
		}
	];

	const currentPerson = currentKey ? state.personByKey.get(currentKey) : undefined;
	if (currentPerson) {
		all.push({
			kind: 'volunteer',
			key: currentPerson.who.key,
			name: currentPerson.who.name,
			sub: volunteerSummary(currentPerson),
			href: pickerHref(currentPerson.who.key, fromParam)
		});
	}

	const rest = state.people
		.filter((pv) => pv.who.key !== currentKey)
		.sort((a, b) => a.who.name.localeCompare(b.who.name));

	for (const pv of rest) {
		all.push({
			kind: 'volunteer',
			key: pv.who.key,
			name: pv.who.name,
			sub: volunteerSummary(pv),
			href: pickerHref(pv.who.key, fromParam)
		});
	}

	const query = (opts.query ?? '').trim();
	const qLower = query.toLowerCase();
	const items = qLower
		? all.filter((it) => it.name.toLowerCase().includes(qLower) || it.sub.toLowerCase().includes(qLower))
		: all;

	return { items, total: all.length, query, backHref };
}

const AREAS = ['Northwest', 'Northeast', 'Southeast', 'Southwest'];

export async function asNewcomerPreview(
	db: Db,
	org: typeof schema.org.$inferSelect,
	url: URL,
	fromRaw: string | null
) {
	const group = (await readGroup(db, org.id)) ?? org;
	const now = clockNow();
	const backHref = safeBackHref(fromRaw);
	const picker = await asPickerData(db, group, { currentKey: 'new', from: backHref });
	const contact = groupContact(group);
	const moved = appEdits(group.mode);
	const requestedPage = url.searchParams.get('page');
	const view: 'link' | 'form' =
		requestedPage === 'form'
			? 'form'
			: requestedPage === 'link'
				? 'link'
				: moved
					? 'form'
					: 'link';

	const bandText = 'You are seeing what someone new sees. Nothing you press here is saved.';

	if (view === 'form') {
		const open = await openSpots(db, group, now, 14);
		const today = todayIn(group.time_zone, now);
		const query = parseSpotQuery(url.searchParams);
		const { shown, total } = spotFilter(open, query, today);
		const wards = wardChoices(spotFilter(open, { ...query, ward: null }, today).shown, query.ward);
		return {
			kind: 'join-new' as const,
			whoName: 'Someone New',
			bandText,
			backHref,
			picker: picker.items,
			contact,
			moved,
			mode: group.mode,
			view,
			pageData: {
				group: group.name,
				contact,
				areas: AREAS,
				spots: shown,
				total,
				query,
				wards,
				done: null as string | null,
				notes: [] as string[],
				first: '',
				petition: group.petition_on,
				printOwn: group.print_own,
				has: null,
				confirmAddress: false,
				buddy: null as string | null,
				took: [],
				formAction: '/next/as/new?/preview'
			}
		};
	}

	const setupUrl = group.setup_form_url ?? (moved ? '/next/as/new?page=form' : null);
	return {
		kind: 'join' as const,
		whoName: 'Someone New',
		bandText,
		backHref,
		picker: picker.items,
		contact,
		moved,
		mode: group.mode,
		view,
		pageData: {
			group: group.name,
			slug: '',
			setupUrl,
			petition: group.petition_on,
			contact,
			formAction: '/next/as/new?/preview'
		}
	};
}

export async function asVolunteerPreview(
	db: Db,
	org: typeof schema.org.$inferSelect,
	personKey: string,
	url: URL,
	fromRaw: string | null
) {
	const group = (await readGroup(db, org.id)) ?? org;
	const [person] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, personKey));
	if (!person || person.archived) return null;

	const whoName = person.name?.trim() || 'This volunteer';
	const backHref = safeBackHref(fromRaw);
	const basePath = `/next/as/${encodeURIComponent(person.source_key)}`;
	const now = clockNow();

	const [pageData, picker] = await Promise.all([
		loadVolunteerSchedulingPage({
			db,
			group,
			person,
			q: url.searchParams,
			cookies: null,
			now,
			token: '',
			basePath,
			preview: true
		}),
		asPickerData(db, group, { currentKey: person.source_key, from: backHref })
	]);

	return {
		kind: 'volunteer' as const,
		whoName,
		personKey: person.source_key,
		bandText: `You are seeing what ${whoName} sees. Nothing you press here is saved.`,
		backHref,
		basePath,
		picker: picker.items,
		contact: pageData.contact,
		pageData
	};
}

export type PreviewSub = 'cant' | 'sheets' | 'suggest' | 'request' | 'report';
export const isPreviewSub = (raw: string): raw is PreviewSub =>
	raw === 'cant' || raw === 'sheets' || raw === 'suggest' || raw === 'request' || raw === 'report';

const WENT_WORDS = {
	yes: 'Yes, I went',
	place: 'I petitioned somewhere else',
	no: "No, I couldn't make it"
} as const;
const PLACE_WORDS = {
	good: 'Busy. Worth going back.',
	time: 'Worth going back, at a different time',
	no: 'Not worth going back'
} as const;
const BACK_WORDS = {
	pickup: 'Please pick them up from me',
	bring: "I'll bring them to you"
} as const;
const STEP_WORDS = {
	shift: 'Your shift',
	sheets: 'Your sheets',
	place: 'The place',
	check: 'Check and send'
} as const;
const REPORT_OWN: Record<FuStep, (keyof Draft)[]> = {
	shift: ['went', 'instead', 'insteadOther', 'sig', 'back', 'n', 'how'],
	sheets: ['checked', 'flag'],
	place: ['time', 'note'],
	check: []
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const withNote = (words: string, note: string | null | undefined) =>
	note ? `${words}${/[.!?]$/.test(words) ? '' : '.'} ${note}` : words;

/** Loads one of the five volunteer sub-pages inside the token-free read-only preview frame. */
export async function asVolunteerSubPreview(
	db: Db,
	org: typeof schema.org.$inferSelect,
	personKey: string,
	sub: PreviewSub,
	url: URL,
	fromRaw: string | null
) {
	const group = (await readGroup(db, org.id)) ?? org;
	const [person] = await forOrg(db, group.id).select(schema.person, eq(schema.person.source_key, personKey));
	if (!person || person.archived) return null;

	const whoName = person.name?.trim() || 'Volunteer';
	const backHref = safeBackHref(fromRaw);
	const basePath = `/next/as/${encodeURIComponent(person.source_key)}`;
	const now = clockNow();
	const contact = groupContact(group);
	const picker = await asPickerData(db, group, { currentKey: person.source_key, from: backHref });
	const frame = {
		whoName,
		personKey: person.source_key,
		bandText: `You are seeing what ${whoName} sees. Nothing you press here is saved.`,
		backHref,
		basePath,
		picker: picker.items,
		contact
	};

	if (sub === 'suggest') {
		const rawDate = url.searchParams.get('date')?.trim() ?? '';
		const datePrefill = isIsoDate(rawDate) ? rawDate : '';
		return {
			...frame,
			sub: 'suggest' as const,
			pageData: {
				off: false as const,
				token: '',
				basePath,
				formAction: '?/preview',
				group: group.name,
				thanks: false,
				noWorkbook: !canSuggestToWorkbook(group),
				noWorkbookNotice: 'This group has no workbook connected, so suggestions cannot be saved right now.',
				datePrefill,
				wards: WARDS,
				days: USUAL_DAY_TOKENS,
				allDays: ALL_DAYS,
				times: SUGGEST_TIMES
			}
		};
	}

	if (sub === 'request') {
		if (!writesWorkbook(group.mode) || !group.petition_on) return null;
		return {
			...frame,
			sub: 'request' as const,
			pageData: {
				off: false as const,
				token: '',
				basePath,
				formAction: '?/preview',
				group: group.name,
				today: todayIn(group.time_zone, now),
				addressOnFile: addressOnFileOf(person)
			}
		};
	}

	if (sub === 'cant') {
		const mine = await myShifts(db, group, person.source_key, now);
		const known = mine.map((m) => ({ key: m.bookingKey, shiftKey: m.shift.key, live: true }));
		const key = followBookingKey(url.searchParams.get('booking') ?? '', person.source_key, known);
		const m = mine.find((x) => x.bookingKey === key);
		if (!m) return null;
		return {
			...frame,
			sub: 'cant' as const,
			pageData: {
				off: false as const,
				token: '',
				basePath,
				booking: key,
				where: m.shift.where,
				words: `${dateWords(m.shift.date)}, ${timeWords(m.shift.start, m.shift.end)}`,
				state: m.state,
				done: false,
				moved: appEdits(group.mode),
				group: group.name
			}
		};
	}

	if (sub === 'sheets') {
		if (!group.petition_on) return null;
		const asked = url.searchParams.getAll('booking').filter(Boolean);
		if (!asked.length) return null;
		const mine = await myShifts(db, group, person.source_key, now);
		const known = mine.map((m) => ({ key: m.bookingKey, shiftKey: m.shift.key, live: HOLDS_SPOT.includes(m.state) }));
		const keys = [...new Set(asked.map((k) => followBookingKey(k, person.source_key, known)))];
		const picked = keys.map((k) => mine.find((m) => m.bookingKey === k && HOLDS_SPOT.includes(m.state)));
		if (!picked.every(Boolean)) return null;
		const shifts = picked as typeof mine;
		const plan = (await plansFor(db, group.id, person.source_key)).find((p) => p.booking_key === keys[0]) ?? null;
		const saved = plan?.has === 'pickup' || plan?.has === 'dropoff' ? 'need' : plan?.has === 'have' ? 'have' : null;
		const want: 'need' | 'have' | null = url.searchParams.get('want') === 'need' ? 'need' : saved;
		const lastHour =
			shifts.map((m) => inLastHour(m.shift.date, m.shift.start, group.time_zone, now)).find((x) => x !== null) ?? null;
		return {
			...frame,
			sub: 'sheets' as const,
			pageData: {
				off: false as const,
				token: '',
				basePath,
				group: group.name,
				contact,
				keys,
				bookingQs: keys.map((k) => `booking=${encodeURIComponent(k)}`).join('&'),
				count: keys.length,
				want,
				lastHour,
				addressOnFile: addressOnFileOf(person),
				typed: {
					n: saved === 'need' && plan?.sheets ? String(plan.sheets) : '',
					how: saved === 'need' ? String(plan?.has ?? '') : '',
					deliverTo: saved === 'need' && plan?.deliver_to ? plan.deliver_to : undefined,
					instructions: saved === 'need' ? (plan?.delivery_instructions ?? '') : ''
				}
			}
		};
	}

	// sub === 'report'
	if (!canChange(group.mode)) return null;
	const q = url.searchParams;
	const requestedBooking = q.get('booking');
	if (!requestedBooking) return null;
	const scoped = forOrg(db, group.id);
	const theirs = await scoped.select(schema.booking, eq(schema.booking.person_key, person.source_key));
	const current = followBookingKey(
		requestedBooking,
		person.source_key,
		theirs.map((b) => ({ key: b.source_key, shiftKey: b.shift_key, live: HOLDS_SPOT.includes(b.state) }))
	);
	const booking = theirs.find((b) => b.source_key === current);
	if (!booking || !HOLDS_SPOT.includes(booking.state)) return null;
	const [shift] = await scoped.select(schema.shift, eq(schema.shift.source_key, booking.shift_key));
	if (!shift) return null;
	const view = await describeShiftByKey(db, group.id, shift.source_key, group.time_zone);
	if (!view) return null;
	const where = view.where.name;
	const base = {
		off: false as const,
		token: '',
		basePath,
		group: group.name,
		contact,
		petitionOn: group.petition_on,
		bookingKey: booking.source_key,
		where,
		when: `${weekdayWords(shift.date)}, ${monthDayOrdinal(shift.date)}, ${timeWords(view.start, view.end)}, ${where}`,
		first: firstOf(person.name) || 'there'
	};

	const locked = await lockedWords(db, group, booking, shift);
	if (locked) {
		return { ...frame, sub: 'report' as const, pageData: { ...base, step: 'locked' as const, locked } };
	}

	const [report] = await scoped.select(schema.shift_report, eq(schema.shift_report.booking_key, booking.source_key));
	if (report?.finished_at) {
		const sig = report.went === 'yes' && group.petition_on ? report.signatures : null;
		const flagged = sig !== null && sig > 0 && hasFlaggedSheets(report);
		const lines =
			report.went === 'no'
				? ['Thanks for telling us.', group.petition_on ? 'Keep any blank sheets for your next shift.' : null]
				: [
						sig !== null && sig > 0 ? `We have you down for ${plural(sig, 'signature', 'signatures')} from ${where}.` : null,
						sig !== null && sig > 0 ? "You'll hear from the team soon to schedule getting your signed sheets back." : null,
						!wentElsewhere(report) && report.go_back ? `Your answer about ${where} helps us time the next shift there.` : null
					];
		return {
			...frame,
			sub: 'report' as const,
			pageData: {
				...base,
				step: 'thanks' as const,
				lines: lines.filter((l): l is string => !!l),
				hasSignedSheets: sig !== null && sig > 0,
				flagged,
				places: report.places ?? '',
				saved: false
			}
		};
	}

	const ahead = (await myShifts(db, group, person.source_key, now)).filter(
		(m) => m.state !== 'cancelled' && m.bookingKey !== booking.source_key
	);
	const places = (await scoped.select(schema.place, eq(schema.place.archived, false)))
		.filter((p) => !p.to_confirm && p.name.trim() !== '')
		.map((p) => p.name.trim())
		.filter((name, i, all) => all.indexOf(name) === i)
		.sort((a, b) => a.localeCompare(b));
	const shape: Shape = { petitionOn: group.petition_on, nextShift: false };

	let draft = readDraft(q, shape, places);
	const set = q.get('set');
	if (set !== null) draft = applySet(draft, set);
	let step = stepOf(q.get('step'), draft, shape);
	let problem: string | null = null;
	if (q.get('go') === 'next') {
		problem = problemAt(step, draft, shape);
		if (!problem) step = nextStep(step, draft, shape);
	}
	const at = (s: FuStep) =>
		`${basePath}/report?${[`booking=${encodeURIComponent(booking.source_key)}`, draftQuery(draft), `step=${s}`].filter(Boolean).join('&')}`;
	const back = prevStep(step, draft, shape);
	const nextDay = ahead[0] ? dayMonthWords(ahead[0].shift.date, true) : null;
	const hidden = Object.entries(draft)
		.filter(([k, v]) => v !== null && !REPORT_OWN[step].includes(k as keyof Draft))
		.map(([name, value]) => ({ name, value: String(value) }));

	const rows: { label: string; words: string; href: string }[] = [];
	if (step === 'check' && draft.went) {
		const wentDetail =
			draft.went === 'place'
				? draft.instead && draft.insteadOther
					? `${draft.instead} (${draft.insteadOther})`
					: (draft.instead ?? draft.insteadOther)
				: null;
		rows.push({
			label: 'Did you go',
			words: WENT_WORDS[draft.went] + (wentDetail ? `: ${wentDetail}` : ''),
			href: at('shift')
		});
		if (draft.went !== 'no') {
			if (shape.petitionOn && draft.sig !== null) {
				rows.push({
					label: 'Signatures',
					words:
						plural(draft.sig, 'signature', 'signatures') +
						(draft.sig > 0 && draft.back ? `. ${BACK_WORDS[draft.back]}.` : ''),
					href: at('shift')
				});
				if (draft.sig > 0 && draft.checked) {
					rows.push({
						label: 'Your sheets',
						words: draft.checked === 'flag' && draft.flag ? `Checked. Flagged: ${draft.flag}` : 'Checked. All good.',
						href: at('sheets')
					});
				}
			}
			if (draft.place) {
				rows.push({
					label: 'The place',
					words: withNote(PLACE_WORDS[draft.place] + (draft.time ? ` (${draft.time})` : ''), draft.note),
					href: at('place')
				});
			}
		}
	}

	return {
		...frame,
		sub: 'report' as const,
		pageData: {
			...base,
			step,
			steps: stepsOf(draft, shape).map((s) => ({ key: s, words: STEP_WORDS[s] })),
			draft,
			placeChoices: places,
			hidden,
			problem,
			backHref: back ? at(back) : basePath,
			nextDay: shape.nextShift ? nextDay : null,
			rows,
			sendAction: `?/send&${at('check').split('?')[1]}`
		}
	};
}
