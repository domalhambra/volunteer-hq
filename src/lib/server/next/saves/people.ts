import { and, eq, isNull } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import { inGroup, insertTracked, newBatch, updateTracked } from '../../app/history';
import { writesWorkbook } from '../../app/mode';
import * as schema from '../../db/schema';
import { forOrg } from '../../db/scope';
import { knownCells, queueWrite } from '../../sync/outbox';
import { newSheetId, type Cells } from '../../sync/sheets';
import { todayIn } from '../../../schedule/dates';
import { usualDaysCell, usualTimesCell, type UsualDay, type UsualTime } from '../../../schedule/usualDays';
import { parseFullYearTextDate, parsePhone, statusKey } from '../../../workbook/cells';
import { norm, personKey } from '../../../workbook/keys';
import {
	CAN_DELIVER_HEADER,
	FOLLOW_UP_ON_HEADER,
	INTERACTION_NOTES_HEADER,
	PRIORITY_HEADER
} from '../../../workbook/shape';
import { formatPhone, possessive, shortDayWords, wardsWords } from '../words';
import type { SaveContext, SaveRun } from './index';
import {
	CAN_DELIVER_NO,
	CAN_DELIVER_YES,
	canMarkCallDone,
	flushIfSynced,
	isHighPriority,
	isMediumPriority,
	isSendingStatus,
	loadEditablePerson,
	peopleColumnStatus,
	highWord,
	QUADRANTS,
	queuePeopleUpdate,
	STATUS_CALL_DONE_NO_WELCOME,
	STATUS_UNINTERESTED
} from './personSync';
import { runNextUndo } from './personUndo';

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const ZIP_RE = /^\d{5}(-\d{4})?$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

function parseBool(raw: string): boolean | null {
	const v = raw.trim().toLowerCase();
	if (v === '1' || v === 'true' || v === 'on' || v === 'yes') return true;
	if (v === '0' || v === 'false' || v === 'off' || v === 'no' || v === '') return false;
	return null;
}

function parseIsoDate(raw: string): string | null {
	const s = raw.trim();
	if (!ISO_DATE_RE.test(s)) return null;
	return parseFullYearTextDate(s);
}

const DAY_MAP: Record<string, UsualDay> = {
	mon: 'Mon',
	monday: 'Mon',
	mondays: 'Mon',
	tue: 'Tue',
	tues: 'Tue',
	tuesday: 'Tue',
	tuesdays: 'Tue',
	wed: 'Wed',
	wednesday: 'Wed',
	wednesdays: 'Wed',
	thu: 'Thu',
	thur: 'Thu',
	thurs: 'Thu',
	thursday: 'Thu',
	thursdays: 'Thu',
	fri: 'Fri',
	friday: 'Fri',
	fridays: 'Fri',
	sat: 'Sat',
	saturday: 'Sat',
	saturdays: 'Sat',
	sun: 'Sun',
	sunday: 'Sun',
	sundays: 'Sun'
};

const TIME_MAP: Record<string, UsualTime> = {
	morning: 'Morning',
	mornings: 'Morning',
	afternoon: 'Afternoon',
	afternoons: 'Afternoon',
	evening: 'Evening',
	evenings: 'Evening'
};

const CONTACT_WORDS = {
	talked: (name: string, day: string) => `Talked with ${name} on ${day}.`,
	'left-message': (name: string, day: string) => `Left a message for ${name} on ${day}.`,
	'no-answer': (name: string, day: string) => `No answer from ${name} on ${day}.`,
	texted: (name: string, day: string) => `Texted ${name} on ${day}.`,
	emailed: (name: string, day: string) => `Emailed ${name} on ${day}.`
} as const;
type ContactHow = keyof typeof CONTACT_WORDS;

const FOLLOW_UP_HOW = ['call', 'email', 'text'] as const;
type FollowUpHow = (typeof FOLLOW_UP_HOW)[number];

/** Runs a save for an existing person inside `inGroup`, flushing after commit when queued. */
async function onPerson(
	at: SaveContext,
	form: FormData,
	work: (ctx: {
		t: SaveContext['db'];
		person: typeof schema.person.$inferSelect;
		name: string;
		batch: string;
		markQueued: () => void;
	}) => Promise<Saved>
): Promise<Saved> {
	const personKeyVal = str(form, 'person');
	let queued = false;
	const result = await inGroup(at.db, at.org.id, async (t) => {
		const loaded = await loadEditablePerson(t, at.org, personKeyVal);
		if (!loaded.ok) return loaded;
		return work({
			t,
			person: loaded.person,
			name: loaded.name,
			batch: newBatch(),
			markQueued: () => {
				queued = true;
			}
		});
	});
	if (result.ok && queued) await flushIfSynced(at.db, at.org, at.now);
	return result;
}

const star: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const on = parseBool(str(form, 'on'));
		if (on === null) return { ok: false, why: 'Not saved. Choose whether the priority star is on or off.' };

		const synced = writesWorkbook(at.org.mode);
		if (synced && (await peopleColumnStatus(t, at.org.id, PRIORITY_HEADER)) === 'missing') {
			return { ok: false, why: 'Not saved. The People tab in the spreadsheet does not have a Priority column yet.' };
		}

		const knownPriority =
			synced && person.sheet_id
				? (await knownCells(t, at.org.id, 'People', person.sheet_id, [PRIORITY_HEADER]))[PRIORITY_HEADER]
				: undefined;
		const effectivePriority = knownPriority !== undefined ? knownPriority : (person.priority ?? '');

		if (on) {
			if (isHighPriority(person.priority)) {
				return { ok: true, words: `${name} is already a priority volunteer.` };
			}
			const words = `${name} is now a priority volunteer.`;
			const high = await highWord(t, at.org.id);
			const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
				priority: high
			});
			if (await queuePeopleUpdate(t, at.org, person, person, { [PRIORITY_HEADER]: high }, `${name}: Priority`)) {
				markQueued();
			}
			return { ok: true, words: `Saved. ${words}`, change: done?.change };
		}

		// Star off never removes the lower Priority level (2, or 2 Medium).
		if (isMediumPriority(person.priority) || isMediumPriority(effectivePriority)) {
			return {
				ok: false,
				why: `Not saved. ${name} has priority 2 in the spreadsheet, so removing the star leaves the 2 in place.`
			};
		}
		if (!(person.priority ?? '').trim()) {
			return { ok: true, words: `${name} is not a priority volunteer.` };
		}
		const words = `Removed the priority star from ${name}.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			priority: null
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { [PRIORITY_HEADER]: '' }, `${name}: Priority`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const runner: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const on = parseBool(str(form, 'on'));
		if (on === null) return { ok: false, why: 'Not saved. Choose whether the runner mark is on or off.' };

		if (writesWorkbook(at.org.mode) && (await peopleColumnStatus(t, at.org.id, CAN_DELIVER_HEADER)) === 'missing') {
			return { ok: false, why: 'Not saved. The People tab in the spreadsheet does not have a Can deliver column yet.' };
		}
		if (person.can_run_sheets === on) {
			return { ok: true, words: on ? `${name} is already a runner.` : `${name} is already not a runner.` };
		}
		const words = on ? `${name} is now a runner.` : `${name} is no longer a runner.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			can_run_sheets: on
		});
		const cell = on ? CAN_DELIVER_YES : CAN_DELIVER_NO;
		if (await queuePeopleUpdate(t, at.org, person, person, { [CAN_DELIVER_HEADER]: cell }, `${name}: Can deliver`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const phone: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const raw = str(form, 'phone');
		let digits: string | null = null;
		let cell = '';
		if (raw) {
			const parsed = parsePhone(raw);
			if (!parsed.digits || parsed.short) {
				return { ok: false, why: 'Not saved. Enter a 10-digit phone number, or leave the phone number blank.' };
			}
			digits = parsed.digits;
			cell = formatPhone(digits) ?? digits;
		}
		const words = digits
			? `Saved ${possessive(name)} phone number: ${cell}.`
			: `Cleared ${possessive(name)} phone number.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			phone: digits
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { Phone: cell }, `${name}: Phone`)) {
			markQueued();
		}
		return { ok: true, words: digits ? words : `Saved. ${words}`, change: done?.change };
	});

const email: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const raw = str(form, 'email').toLowerCase();
		if (raw && !EMAIL_RE.test(raw)) {
			return { ok: false, why: 'Not saved. Enter a valid email address, or leave the email address blank.' };
		}
		const next = raw || null;
		const words = next
			? `Saved ${possessive(name)} email address: ${next}.`
			: `Cleared ${possessive(name)} email address.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			email: next
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { Email: next ?? '' }, `${name}: Email`)) {
			markQueued();
		}
		return { ok: true, words: next ? words : `Saved. ${words}`, change: done?.change };
	});

const home: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const street = str(form, 'street') || null;
		const unit = str(form, 'unit') || null;
		const rawQuad = str(form, 'quadrant').toUpperCase();
		if (rawQuad && !(QUADRANTS as readonly string[]).includes(rawQuad)) {
			return { ok: false, why: 'Not saved. Choose NW, NE, SE, SW, or leave the quadrant blank.' };
		}
		const quadrant = rawQuad || null;
		const rawZip = str(form, 'zip');
		if (rawZip && !ZIP_RE.test(rawZip)) {
			return { ok: false, why: 'Not saved. Enter a 5-digit ZIP code, or leave the ZIP code blank.' };
		}
		const zip = rawZip || null;

		const words = `Saved ${possessive(name)} home address.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			home_address: street,
			unit,
			home_quadrant: quadrant,
			zip
		});
		const cells: Cells = {
			'Home address': street ?? '',
			Unit: unit ?? '',
			'Home quadrant': quadrant ?? '',
			ZIP: zip ?? ''
		};
		if (await queuePeopleUpdate(t, at.org, person, person, cells, `${name}: Home address`)) {
			markQueued();
		}
		return { ok: true, words, change: done?.change };
	});

const wards: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const picked = new Set<number>();
		for (const raw of form.getAll('ward')) {
			const s = String(raw ?? '').trim();
			if (!s) continue;
			const m = /^(?:ward\s*)?([1-8])$/i.exec(s);
			if (!m) return { ok: false, why: 'Not saved. Choose wards from Ward 1 to Ward 8.' };
			picked.add(Number(m[1]));
		}
		const sorted = [...picked].sort((a, b) => a - b).map((n) => `Ward ${n}`);
		const cell = sorted.join(', ');
		const words = cell
			? `Saved ${possessive(name)} wards: ${wardsWords(sorted)}.`
			: `Cleared ${possessive(name)} preferred wards.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			wants_to_petition_near: cell || null
		});
		if (
			await queuePeopleUpdate(
				t,
				at.org,
				person,
				person,
				{ 'Preferred areas to volunteer': cell },
				`${name}: Preferred areas`
			)
		) {
			markQueued();
		}
		return { ok: true, words: cell ? words : `Saved. ${words}`, change: done?.change };
	});

const canWork: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const days: UsualDay[] = [];
		for (const raw of form.getAll('day')) {
			const s = String(raw ?? '').trim().toLowerCase();
			if (!s) continue;
			const mapped = DAY_MAP[s];
			if (!mapped) return { ok: false, why: 'Not saved. Choose weekdays from Monday to Sunday.' };
			days.push(mapped);
		}
		const times: UsualTime[] = [];
		for (const raw of form.getAll('time')) {
			const s = String(raw ?? '').trim().toLowerCase();
			if (!s) continue;
			const mapped = TIME_MAP[s];
			if (!mapped) return { ok: false, why: 'Not saved. Choose mornings, afternoons, or evenings.' };
			times.push(mapped);
		}
		const daysCell = usualDaysCell(days);
		const timesCell = usualTimesCell(times);
		const words = `Saved when ${name} can work.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			usual_days: daysCell || null,
			usual_times: timesCell || null
		});
		const cells: Cells = { 'Usual days': daysCell, 'Usual times': timesCell };
		if (await queuePeopleUpdate(t, at.org, person, person, cells, `${name}: Usual days`)) {
			markQueued();
		}
		return { ok: true, words, change: done?.change };
	});

const note: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const text = str(form, 'text');
		if (!text) return { ok: false, why: 'Not saved. Write a note before saving.' };

		const today = todayIn(at.org.time_zone, at.now);
		const line = `${shortDayWords(today)}: ${text}`;
		const synced = writesWorkbook(at.org.mode);
		const hasNotesCol = !synced || (await peopleColumnStatus(t, at.org.id, INTERACTION_NOTES_HEADER)) !== 'missing';

		const known =
			synced && hasNotesCol && person.sheet_id
				? await knownCells(t, at.org.id, 'People', person.sheet_id, [INTERACTION_NOTES_HEADER])
				: {};
		const existingRaw =
			INTERACTION_NOTES_HEADER in known ? known[INTERACTION_NOTES_HEADER] : (person.interaction_notes ?? '');
		const trimmed = existingRaw.trimEnd();
		const nextCell = trimmed ? `${trimmed}\n${line}` : line;

		const words = `Saved a note for ${name}.`;
		const inserted = await insertTracked(t, at.org.id, { by: at.by, batch, words }, 'note', {
			person_key: person.source_key,
			at: at.now,
			by: at.by,
			text
		});
		// Keep `before.interaction_notes` aligned with the sheet's actual cell so Undo restores those exact words.
		if (INTERACTION_NOTES_HEADER in known && (person.interaction_notes ?? '') !== existingRaw) {
			await forOrg(t, at.org.id).update(
				schema.person,
				{ interaction_notes: existingRaw === '' ? null : existingRaw },
				eq(schema.person.source_key, person.source_key)
			);
		}
		await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			interaction_notes: nextCell
		});
		if (synced && hasNotesCol) {
			if (
				await queuePeopleUpdate(
					t,
					at.org,
					person,
					{ ...person, interaction_notes: existingRaw },
					{ [INTERACTION_NOTES_HEADER]: nextCell },
					`${name}: Interaction notes`
				)
			) {
				markQueued();
			}
		}
		return { ok: true, words, change: inserted.change };
	});

const followUp: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const due = parseIsoDate(str(form, 'due'));
		if (!due) return { ok: false, why: 'Not saved. Pick a valid follow-up date.' };
		const howRaw = str(form, 'how').toLowerCase();
		if (howRaw && !(FOLLOW_UP_HOW as readonly string[]).includes(howRaw)) {
			return { ok: false, why: 'Not saved. Choose Call, Email, or Text for the follow-up.' };
		}
		const how: FollowUpHow | null = howRaw ? (howRaw as FollowUpHow) : null;
		const text = str(form, 'text');
		const today = todayIn(at.org.time_zone, at.now);
		const words = `Follow up with ${name} on ${shortDayWords(due)}.`;

		const open = await forOrg(t, at.org.id).select(
			schema.follow_up,
			and(eq(schema.follow_up.person_key, person.source_key), isNull(schema.follow_up.done_at))
		);
		for (const f of open) {
			await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'follow_up', f.id, { done_at: at.now });
		}
		const inserted = await insertTracked(t, at.org.id, { by: at.by, batch, words }, 'follow_up', {
			person_key: person.source_key,
			due,
			text,
			how,
			set_on: today,
			done_at: null
		});
		await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			follow_up_on: due,
			next_step: text || null
		});

		const synced = writesWorkbook(at.org.mode);
		const hasFollowUpCol = !synced || (await peopleColumnStatus(t, at.org.id, FOLLOW_UP_ON_HEADER)) !== 'missing';
		const cells: Cells = {
			...(hasFollowUpCol ? { [FOLLOW_UP_ON_HEADER]: due } : {}),
			'Next step': text
		};
		if (await queuePeopleUpdate(t, at.org, person, person, cells, `${name}: Follow-up`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: inserted.change };
	});

const clearFollowUp: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const words = `Cleared the follow-up for ${name}.`;
		const open = await forOrg(t, at.org.id).select(
			schema.follow_up,
			and(eq(schema.follow_up.person_key, person.source_key), isNull(schema.follow_up.done_at))
		);
		for (const f of open) {
			await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'follow_up', f.id, { done_at: at.now });
		}
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			follow_up_on: null,
			next_step: null
		});
		const synced = writesWorkbook(at.org.mode);
		const hasFollowUpCol = !synced || (await peopleColumnStatus(t, at.org.id, FOLLOW_UP_ON_HEADER)) !== 'missing';
		const cells: Cells = {
			...(hasFollowUpCol ? { [FOLLOW_UP_ON_HEADER]: '' } : {}),
			'Next step': ''
		};
		if (await queuePeopleUpdate(t, at.org, person, person, cells, `${name}: Clear follow-up`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const contacted: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const howRaw = str(form, 'how').toLowerCase();
		if (!(howRaw in CONTACT_WORDS)) {
			return { ok: false, why: 'Not saved. Choose how contact went: talked, left-message, no-answer, texted, or emailed.' };
		}
		const how = howRaw as ContactHow;
		const today = todayIn(at.org.time_zone, at.now);
		const words = CONTACT_WORDS[how](name, shortDayWords(today));

		const synced = writesWorkbook(at.org.mode);
		const knownStatus =
			synced && person.sheet_id
				? (await knownCells(t, at.org.id, 'People', person.sheet_id, ['Status'])).Status
				: undefined;
		const currentStatus = knownStatus !== undefined ? knownStatus : person.status;
		const updateStatus = how === 'talked' && canMarkCallDone(person.status) && canMarkCallDone(currentStatus);

		const inserted = await insertTracked(t, at.org.id, { by: at.by, batch, words }, 'contact', {
			person_key: person.source_key,
			at: at.now,
			kind: how,
			by: at.by
		});
		await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			last_contact: today,
			...(updateStatus ? { status: STATUS_CALL_DONE_NO_WELCOME } : {})
		});

		const cells: Cells = {
			'Last contact': today,
			...(updateStatus ? { Status: STATUS_CALL_DONE_NO_WELCOME } : {})
		};
		if (await queuePeopleUpdate(t, at.org, person, person, cells, `${name}: Last contact`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: inserted.change };
	});

const away: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		const raw = str(form, 'until');
		const until = raw ? parseIsoDate(raw) : null;
		if (raw && !until) {
			return { ok: false, why: 'Not saved. Pick a valid return date, or leave the date blank.' };
		}
		if (writesWorkbook(at.org.mode) && (await peopleColumnStatus(t, at.org.id, 'Away until')) === 'missing') {
			return { ok: false, why: 'Not saved. The People tab in the spreadsheet does not have an Away until column yet.' };
		}
		const words = until
			? `${name} is away until ${shortDayWords(until)}.`
			: `Cleared the away date for ${name}.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			away_until: until
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { 'Away until': until ?? '' }, `${name}: Away until`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const uninterested: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		if (statusKey(person.status ?? '') === statusKey(STATUS_UNINTERESTED)) {
			return { ok: true, words: `${name} is already marked currently uninterested.` };
		}
		const words = `Marked ${name} currently uninterested.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			status: STATUS_UNINTERESTED
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { Status: STATUS_UNINTERESTED }, `${name}: Status`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const interested: SaveRun = (at, form) =>
	onPerson(at, form, async ({ t, person, name, batch, markQueued }) => {
		// Look up the status the volunteer held just before becoming Currently Uninterested.
		const history = await forOrg(t, at.org.id).select(
			schema.change,
			and(
				eq(schema.change.table_name, 'person'),
				eq(schema.change.record_key, person.source_key),
				isNull(schema.change.undoes)
			)
		);
		history.sort((a, b) => b.at.getTime() - a.at.getTime());
		const marked = history.find(
			(l) =>
				statusKey(String(l.after?.status ?? '')) === statusKey(STATUS_UNINTERESTED) &&
				statusKey(String(l.before?.status ?? '')) !== statusKey(STATUS_UNINTERESTED)
		);

		let nextStatus: string = STATUS_CALL_DONE_NO_WELCOME;
		if (marked) {
			const prior = String(marked.before?.status ?? '').trim();
			if (!isSendingStatus(prior)) {
				nextStatus = prior;
			}
		}

		const words = `Marked ${name} interested again.`;
		const done = await updateTracked(t, at.org.id, { by: at.by, batch, words }, 'person', person.source_key, {
			status: nextStatus || null
		});
		if (await queuePeopleUpdate(t, at.org, person, person, { Status: nextStatus }, `${name}: Status`)) {
			markQueued();
		}
		return { ok: true, words: `Saved. ${words}`, change: done?.change };
	});

const addPerson: SaveRun = async (at, form) => {
	const name = str(form, 'name');
	if (!name) return { ok: false, why: 'Not saved. Enter a full name.' };

	const rawPhone = str(form, 'phone');
	let phoneDigits: string | null = null;
	let phoneCell = '';
	if (rawPhone) {
		const parsed = parsePhone(rawPhone);
		if (!parsed.digits || parsed.short) {
			return { ok: false, why: 'Not saved. Enter a 10-digit phone number, or leave the phone number blank.' };
		}
		phoneDigits = parsed.digits;
		phoneCell = formatPhone(phoneDigits) ?? phoneDigits;
	}

	const rawEmail = str(form, 'email').toLowerCase();
	if (rawEmail && !EMAIL_RE.test(rawEmail)) {
		return { ok: false, why: 'Not saved. Enter a valid email address, or leave the email address blank.' };
	}
	const emailVal = rawEmail || null;

	if (!phoneDigits && !emailVal) return { ok: false, why: `Not saved. Enter a phone number or an email address for ${name}.` };

	let queued = false;
	let createdSheetId: string | null = null;
	const result = await inGroup(at.db, at.org.id, async (t): Promise<Saved> => {
		const existing = await forOrg(t, at.org.id).select(schema.person);
		for (const p of existing) {
			if (p.archived) continue;
			const owner = (p.name ?? '').trim() || p.email || 'another volunteer';
			if (emailVal && (p.email ?? '').trim().toLowerCase() === emailVal) {
				return { ok: false, why: `Not saved. ${emailVal} already belongs to ${owner}.` };
			}
			if (phoneDigits && p.phone && parsePhone(p.phone).digits === phoneDigits) {
				return { ok: false, why: `Not saved. ${phoneCell} already belongs to ${owner}.` };
			}
		}

		const usedKeys = new Set(existing.map((p) => p.source_key));
		const baseKey = personKey({ email: emailVal, phone: phoneDigits, name });
		let key = baseKey;
		for (let n = 2; usedKeys.has(key); n++) key = `${baseKey}#${n}`;

		const synced = writesWorkbook(at.org.mode);
		const sheetId = synced ? newSheetId() : null;
		createdSheetId = sheetId;
		const batch = newBatch();
		const words = `Added ${name}.`;
		const { change } = await insertTracked(t, at.org.id, { by: at.by, batch, words }, 'person', {
			source_key: key,
			source_row: 0,
			sheet_id: sheetId,
			name,
			phone: phoneDigits,
			email: emailVal,
			source_tab: 'People',
			is_new: false
		});

		if (synced && sheetId) {
			const cells: Cells = { Name: name };
			if (phoneCell) cells.Phone = phoneCell;
			if (emailVal) cells.Email = emailVal;
			await queueWrite(t, at.org.id, {
				tab: 'People',
				sheetId,
				kind: 'append',
				cells,
				recordKey: key,
				about: `New person: ${name}`
			});
			queued = true;
		}
		return { ok: true, words, change, person: key };
	});

	if (result.ok && queued) {
		await flushIfSynced(at.db, at.org, at.now);
		if (createdSheetId) {
			const writes = await forOrg(at.db, at.org.id).select(
				schema.sheet_write,
				and(eq(schema.sheet_write.tab, 'People'), eq(schema.sheet_write.sheet_id, createdSheetId))
			);
			const tried = writes.some(
				(w) => w.written_at !== null || w.tries > 0 || w.next_try_at !== null || w.held_at !== null || w.given_up_at !== null
			);
			if (tried) {
				return {
					ok: true,
					words: `${result.words} To undo, remove the row for ${name} on the People tab.`,
					...(result.person ? { person: result.person } : {})
				};
			}
		}
	}
	return result;
};

const undoSave: SaveRun = (at, form) => runNextUndo(at.db, at.org, at.by, at.now, str(form, 'change'));

/** Saves on a person's own row, and Undo. */
export const peopleSaves: Partial<Record<SaveName, SaveRun>> = {
	star,
	runner,
	phone,
	email,
	home,
	wards,
	canWork,
	note,
	followUp,
	clearFollowUp,
	contacted,
	away,
	uninterested,
	interested,
	addPerson,
	undo: undoSave
};
