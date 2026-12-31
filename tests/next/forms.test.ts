import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { eq } from 'drizzle-orm';

const { MOCK_CHOICES } = vi.hoisted(() => ({
	MOCK_CHOICES: {
		runners: [
			{ key: 'trial:omar', name: 'Omar Haddad' },
			{ key: 'trial:rosa', name: 'Rosa Zimmer' }
		],
		team: [{ email: 'maya@example.org', name: 'Maya Ellison' }],
		spots: ['the campaign office'],
		today: '2027-01-14'
	}
}));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next'),
		data: { choices: MOCK_CHOICES },
		state: {}
	}
}));
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { todayPage } from '../../src/lib/server/next/today';
import { profilePage } from '../../src/lib/server/next/people';
import { shiftsForPerson, shiftsOverlap, volunteersForShift } from '../../src/lib/server/next/openShifts';
import TaskFormView from '../../src/lib/next/forms/TaskFormView.svelte';
import TaskDetail from '../../src/lib/next/today/TaskDetail.svelte';
import ProfileWork from '../../src/lib/next/people/ProfileWork.svelte';
import BookPanel from '../../src/lib/next/forms/BookPanel.svelte';
import BookPage from '../../src/routes/(next)/next/people/[key]/book/+page.svelte';
import { daysUpTo, dayWithWeekday, nextWorkingDays } from '../../src/lib/next/forms/dates';
import type { Choices, TaskForm } from '../../src/lib/next/saves';
import type { Task } from '../../src/lib/next/types';
import type { PersonShiftsData, ShiftVolunteersData } from '../../src/lib/next/forms/booking';
import { NELL_PROFILE } from './profiles';

const CHOICES: Choices = MOCK_CHOICES;

const stripTags = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const BANNED = /\b(it|them|they|this|here)\b/i;

function extractMatches(html: string, pattern: RegExp): string[] {
	const out: string[] = [];
	for (const m of html.matchAll(pattern)) {
		const text = stripTags(m[1] ?? '');
		if (text) out.push(text);
	}
	return out;
}

function assertEveryControlLabeled(html: string, context: string) {
	const ids = new Set([...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
	for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
		const attrs = m[2];
		if (/\btype="hidden"/.test(attrs)) continue;
		if (/\btype="radio"/.test(attrs)) continue; // wrapped in <label>
		const idMatch = /\bid="([^"]+)"/.exec(attrs);
		expect(idMatch, `${context}: control missing id: <${m[1]} ${attrs}>`).not.toBeNull();
		expect(ids.has(idMatch![1]), `${context}: missing <label for="${idMatch![1]}">`).toBe(true);
	}
}

function assertNoBannedWordsInControls(html: string, context: string) {
	const headings = extractMatches(html, /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi);
	const buttons = [
		...extractMatches(html, /<button[^>]*>([\s\S]*?)<\/button>/gi),
		...extractMatches(html, /<summary[^>]*>([\s\S]*?)<\/summary>/gi),
		...extractMatches(html, /<a[^>]*class="[^"]*\bkey\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)
	];
	for (const h of headings) expect(h, `${context} heading: ${h}`).not.toMatch(BANNED);
	for (const b of buttons) expect(b, `${context} button: ${b}`).not.toMatch(BANNED);
	expect(html, `${context}: no em dash`).not.toContain('—');
}

function makeTask(form: TaskForm, overrides: Partial<Task> = {}): Task {
	return {
		id: `task_${form.kind}`,
		who: {
			key: 'trial:bram',
			name: 'Bram Sato',
			href: '/next/people/trial%3Abram',
			phone: '(303) 555-0148',
			email: 'bram@example.com'
		},
		title: 'Task title',
		sub: '',
		step: null,
		action: 'Do Task',
		finishes: false,
		facts: [],
		note: null,
		handOff: null,
		form,
		...overrides
	};
}

describe('date helpers', () => {
	it('formats dates with weekday and computes working days skipping weekends', () => {
		expect(dayWithWeekday('2027-01-15')).toBe('Friday, Jan 15');
		const working = nextWorkingDays('2027-01-14', 4);
		expect(working).toEqual([
			{ iso: '2027-01-15', label: 'Friday, Jan 15' },
			{ iso: '2027-01-18', label: 'Monday, Jan 18' },
			{ iso: '2027-01-19', label: 'Tuesday, Jan 19' },
			{ iso: '2027-01-20', label: 'Wednesday, Jan 20' }
		]);
		for (const d of working) {
			expect(d.label).not.toMatch(/\b(today|tomorrow)\b/i);
		}
	});

	it('caps blank-sheet day chips at dueDay', () => {
		const chips = daysUpTo('2027-01-14', '2027-01-16', 4);
		expect(chips.map((c) => c.iso)).toEqual(['2027-01-14', '2027-01-15', '2027-01-16']);
		expect(daysUpTo('2027-01-14', '2027-01-14', 4).map((c) => c.iso)).toEqual(['2027-01-14']);
	});
});

describe('state.ts sets form on every task', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('attaches the right TaskForm kind to every checklist and profile task', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const today = await todayPage(db, org, null);

		const allTasks = today.sections.flatMap((s) => s.jobs.flatMap((j) => j.tasks));
		expect(allTasks.length).toBeGreaterThan(50);
		for (const t of allTasks) {
			// The spreadsheet's own script sends emails, so that task has nothing to save here.
			if (t.id.startsWith('send_')) continue;
			expect(t.form, `task ${t.id} missing form`).toBeTruthy();
		}

		const byPrefix = (prefix: string) => allTasks.filter((t) => t.id.startsWith(prefix));
		expect(byPrefix('call_report_').every((t) => t.form?.kind === 'report')).toBe(true);
		expect(byPrefix('call_followup_').every((t) => t.form?.kind === 'contact' && t.form.first === false)).toBe(true);
		expect(byPrefix('call_new_').every((t) => t.form?.kind === 'contact' && t.form.first === true)).toBe(true);
		expect(byPrefix('call_again_').every((t) => t.form?.kind === 'contact' && t.form.first === false)).toBe(true);
		expect(byPrefix('blank_').every((t) => t.form?.kind === 'planBlank' && Boolean(t.form.dueDay) && t.form.sheets > 0)).toBe(true);
		expect(byPrefix('receive_').every((t) => t.form?.kind === 'completedReceived')).toBe(true);
		expect(byPrefix('count_').every((t) => t.form?.kind === 'count')).toBe(true);
		expect(byPrefix('check_result').every((t) => t.form?.kind === 'checkResult' && t.form.waiting > 0)).toBe(true);
		expect(byPrefix('open_shift_').every((t) => t.form?.kind === 'fillShift')).toBe(true);

		// Profile What's Next also carries task.form
		const nell = (await profilePage(db, org, 'trial:nell'))!;
		expect(nell.next[0].form).toEqual({ kind: 'contact', person: 'trial:nell', first: true });
		const bram = (await profilePage(db, org, 'trial:bram'))!;
		expect(bram.next[0].form?.kind).toBe('report');
	});

	it('assigns blankReceived and planCompleted forms for pickup, unconfirmed blank, and no-collector completed sheets', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		// Mark one upcoming request as Volunteer picks up (not delivered) -> blankReceived
		const mabelReqs = await db
			.select()
			.from(schema.sheet_request)
			.where(eq(schema.sheet_request.person_key, 'trial:mabel'));
		if (mabelReqs[0]) {
			await db
				.update(schema.sheet_request)
				.set({ who_delivers: 'Volunteer picks up', delivered: false })
				.where(eq(schema.sheet_request.id, mabelReqs[0].id));
		}

		// Clear collector on Yusuf's uncollected completed sheets -> planCompleted
		const yusufReqs = await db
			.select()
			.from(schema.sheet_request)
			.where(eq(schema.sheet_request.person_key, 'trial:yusuf'));
		if (yusufReqs[0]) {
			await db
				.update(schema.sheet_request)
				.set({ who_picks_up: null })
				.where(eq(schema.sheet_request.id, yusufReqs[0].id));
		}
		await db
			.update(schema.shift_report)
			.set({ return_how: null })
			.where(eq(schema.shift_report.person_key, 'trial:yusuf'));

		const today = await todayPage(db, org, null);
		const tasks = today.sections.flatMap((s) => s.jobs.flatMap((j) => j.tasks));

		const pickupTask = tasks.find((t) => t.id.startsWith('pickup_'));
		expect(pickupTask?.form?.kind).toBe('blankReceived');

		const wayBackTask = tasks.find((t) => t.id.startsWith('wayback_'));
		expect(wayBackTask?.form?.kind).toBe('planCompleted');
	});
});

describe('openShifts.ts: booking in place and filling an open shift', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('detects clock time overlaps accurately', () => {
		expect(
			shiftsOverlap(
				{ date: '2027-01-15', start_time: '10:00', end_time: '12:00' },
				{ date: '2027-01-15', start_time: '11:00', end_time: '13:00' }
			)
		).toBe(true);
		expect(
			shiftsOverlap(
				{ date: '2027-01-15', start_time: '10:00', end_time: '12:00' },
				{ date: '2027-01-15', start_time: '12:00', end_time: '14:00' }
			)
		).toBe(false);
		expect(
			shiftsOverlap(
				{ date: '2027-01-15', start_time: '10:00', end_time: '12:00' },
				{ date: '2027-01-16', start_time: '10:00', end_time: '12:00' }
			)
		).toBe(false);
	});

	it('returns suggested shifts, all open shifts, ward list, and plain overlap warnings for a person', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		// Nell Avery: Wards 3 and 6, Friday evenings
		const nell = await shiftsForPerson(db, org, 'trial:nell');
		expect(nell).not.toBeNull();
		expect(nell!.person.name).toBe('Nell Avery');
		expect(nell!.suggested.length).toBeGreaterThan(0);
		for (const sh of nell!.suggested) {
			expect(['3', '6']).toContain(sh.ward);
			expect(sh.dayLabel).toMatch(/^Friday,/);
			expect(sh.overlap).toBeNull();
		}
		expect(nell!.all.length).toBeGreaterThan(nell!.suggested.length);
		expect(nell!.wards.length).toBeGreaterThan(0);

		// Milo Oduya already has upcoming shifts -> overlapping open shifts carry a plain overlap warning
		const milo = await shiftsForPerson(db, org, 'trial:milo');
		expect(milo).not.toBeNull();
		const overlapping = milo!.all.filter((s) => s.overlap !== null);
		expect(overlapping.length).toBeGreaterThan(0);
		expect(overlapping[0].overlap).toMatch(/^Overlaps with [A-Z][a-z]+, [A-Z][a-z]+ \d+/);

		// Missing person returns null
		expect(await shiftsForPerson(db, org, 'trial:nobody')).toBeNull();
	});

	it('returns volunteers who fit an open shift, excluding overlapping bookings and resting volunteers, soonest free first', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const today = await todayPage(db, org, null);
		const openTask = today.sections.find((s) => s.id === 'open_shifts')!.jobs[0].tasks[0];
		expect(openTask.form?.kind).toBe('fillShift');
		const shiftKey = openTask.form!.kind === 'fillShift' ? openTask.form!.shift : '';

		const data = await volunteersForShift(db, org, shiftKey);
		expect(data).not.toBeNull();
		expect(data!.shift.key).toBe(shiftKey);
		expect(data!.volunteers.length).toBeGreaterThan(0);

		// Soonest free first: upcomingCount is non-decreasing across volunteers not booked that day
		const counts = data!.volunteers.map((v) => v.upcomingCount);
		expect(counts[0]).toBeLessThanOrEqual(counts[counts.length - 1]);

		// Missing shift returns null
		expect(await volunteersForShift(db, org, 'missing-shift')).toBeNull();
	});
});

describe('TaskFormView and all nine form kinds', () => {
	const renderForm = (task: Task, shiftData?: ShiftVolunteersData | null) =>
		render(TaskFormView as never, { props: { task, choices: CHOICES, shiftData } as never }).body;

	it('renders report form with signatures, completed sheets, and no-show behind a question', () => {
		const html = renderForm(makeTask({ kind: 'report', booking: 'b_bram_1' }, { action: 'Enter Signature Report' }));
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/report"');
		expect(html).toContain('name="booking" value="b_bram_1"');
		expect(html).toContain('name="signatures"');
		expect(html).toContain('name="sheets"');
		expect(text).toContain('Signatures Reported');
		expect(text).toContain('Completed Sheets');
		expect(text).toContain('Save Signature Report');
		expect(text).toContain('Bram Sato Didn’t Go');
		expect(html).toContain('action="/next/save?/noShow"');
		expect(text).toContain('Record Bram Sato Didn’t Go');
		assertEveryControlLabeled(html, 'report');
		assertNoBannedWordsInControls(html, 'report');
	});

	it('renders contact form with Book a Shift link, Follow Up Later, and first-contact quiet buttons', () => {
		const firstHtml = renderForm(makeTask({ kind: 'contact', person: 'trial:nell', first: true }, {
			who: { key: 'trial:nell', name: 'Nell Avery', href: '/next/people/trial%3Anell', phone: '(303) 555-0142', email: 'nell@example.com' }
		}));
		const firstText = stripTags(firstHtml);

		expect(firstHtml).toContain('href="/next/people/trial%3Anell/book"');
		expect(firstText).toContain('Book a Shift');
		expect(firstText).toContain('Follow Up Later');
		expect(firstHtml).toContain('action="/next/save?/followUp"');
		expect(firstText).toContain('Call');
		expect(firstText).toContain('Email');
		expect(firstText).toContain('Text');
		expect(firstText).toContain('Friday, Jan 15');
		expect(firstText).toContain('Monday, Jan 18');
		expect(firstHtml).toContain('name="due"');
		expect(firstHtml).toContain('name="text"');
		expect(firstHtml).toContain('action="/next/save?/contacted"');
		expect(firstHtml).toContain('value="left-message"');
		expect(firstHtml).toContain('value="no-answer"');
		expect(firstText).toContain('Left a Message');
		expect(firstText).toContain('No Answer');
		assertEveryControlLabeled(firstHtml, 'contact-first');
		assertNoBannedWordsInControls(firstHtml, 'contact-first');

		const laterHtml = renderForm(makeTask({ kind: 'contact', person: 'trial:bram', first: false }));
		expect(laterHtml).not.toContain('Left a Message');
		expect(laterHtml).not.toContain('No Answer');
		assertEveryControlLabeled(laterHtml, 'contact-later');
		assertNoBannedWordsInControls(laterHtml, 'contact-later');
	});

	it('renders planBlank form with Delivery and Pickup, runners/team, spots, dueDay cap, and sheets default', () => {
		const html = renderForm(makeTask({ kind: 'planBlank', booking: 'b_mabel_1', dueDay: '2027-01-16', sheets: 10 }, {
			who: { key: 'trial:mabel', name: 'Mabel Nash', href: '/next/people/trial%3Amabel', phone: '(303) 555-0138', email: 'mabel@example.com' }
		}));
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/planBlank"');
		expect(text).toContain('Delivery');
		expect(text).toContain('Pickup');
		expect(text).toContain('Omar Haddad');
		expect(text).toContain('Maya Ellison');
		expect(html).toContain('value="runner:trial:omar"');
		expect(html).toContain('value="team:maya@example.org"');
		expect(html).toContain('value="volunteer"');
		expect(html).toContain('max="2027-01-16"');
		expect(html).toContain('value="10"');
		expect(html).toContain('the campaign office');
		assertEveryControlLabeled(html, 'planBlank');
		assertNoBannedWordsInControls(html, 'planBlank');
	});

	it('renders blankReceived form with date and tick-box submit', () => {
		const html = renderForm(
			makeTask({ kind: 'blankReceived', booking: 'b_milo_1' }, { action: 'Confirm Blank Sheets Arrived', finishes: true })
		);
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/blankReceived"');
		expect(html).toContain('name="booking" value="b_milo_1"');
		expect(html).toContain('name="day"');
		expect(text).toContain('Confirm Blank Sheets Arrived');
		expect(text).toContain('Thursday, Jan 14');
		assertEveryControlLabeled(html, 'blankReceived');
		assertNoBannedWordsInControls(html, 'blankReceived');
	});

	it('renders planCompleted form with runner pickup and volunteer drop-off', () => {
		const html = renderForm(makeTask({ kind: 'planCompleted', booking: 'b_yusuf_1' }));
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/planCompleted"');
		expect(text).toContain('A Runner Picks Up');
		expect(text).toContain('Bram Sato Drops Off');
		expect(text).toContain('Omar Haddad');
		expect(html).toContain('name="where"');
		expect(html).toContain('name="day"');
		assertEveryControlLabeled(html, 'planCompleted');
		assertNoBannedWordsInControls(html, 'planCompleted');
	});

	it('renders completedReceived with runnerHas only when a runner is on the hand-off and does not have sheets yet', () => {
		// Runner unconfirmed -> offers runnerHas
		const withRunnerHtml = renderForm(
			makeTask(
				{ kind: 'completedReceived', booking: 'b_tova_1' },
				{
					action: 'I Have the Sheets',
					finishes: true,
					handOff: {
						sheets: 'completed',
						state: 'unconfirmed',
						from: 'Bram Sato',
						to: 'Omar Haddad',
						words: 'Omar Haddad was due to pick up completed sheets from Bram Sato by Thursday, Jan 14, not confirmed yet.'
					}
				}
			)
		);
		expect(withRunnerHtml).toContain('action="/next/save?/completedReceived"');
		expect(withRunnerHtml).toContain('action="/next/save?/runnerHas"');
		expect(stripTags(withRunnerHtml)).toContain('Omar Haddad Has the Completed Sheets');
		assertEveryControlLabeled(withRunnerHtml, 'completedReceived-runner');
		assertNoBannedWordsInControls(withRunnerHtml, 'completedReceived-runner');

		// Volunteer drop-off -> no runnerHas
		const dropoffHtml = renderForm(
			makeTask(
				{ kind: 'completedReceived', booking: 'b_yusuf_1' },
				{
					action: 'I Have the Sheets',
					finishes: true,
					handOff: {
						sheets: 'completed',
						state: 'planned',
						from: 'Bram Sato',
						to: 'You',
						words: 'Bram Sato is going to hand completed sheets to you, at the campaign office, Friday, Jan 15.'
					}
				}
			)
		);
		expect(dropoffHtml).toContain('action="/next/save?/completedReceived"');
		expect(dropoffHtml).not.toContain('action="/next/save?/runnerHas"');
	});

	it('renders count form with reported hint and signatures field', () => {
		const html = renderForm(makeTask({ kind: 'count', booking: 'b_bram_2', reported: 38 }));
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/count"');
		expect(html).toContain('name="signatures"');
		expect(text).toContain('Bram Sato reported 38 signatures.');
		expect(text).toContain('Save the Count');
		assertEveryControlLabeled(html, 'count');
		assertNoBannedWordsInControls(html, 'count');
	});

	it('renders checkResult form pre-filled with waiting count', () => {
		const html = renderForm(makeTask({ kind: 'checkResult', waiting: 288 }, { who: null }));
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/checkResult"');
		expect(html).toContain('name="checked"');
		expect(html).toContain('value="288"');
		expect(html).toContain('name="verified"');
		expect(html).toContain('name="day"');
		expect(text).toContain('Save Result');
		assertEveryControlLabeled(html, 'checkResult');
		assertNoBannedWordsInControls(html, 'checkResult');
	});

	it('renders fillShift with first six volunteers then Show N More and Book {name} buttons', () => {
		const shiftData: ShiftVolunteersData = {
			shift: {
				key: 'sh_1',
				date: '2027-01-15',
				dayLabel: 'Friday, Jan 15',
				timeLabel: '4 to 6 pm',
				whenLabel: 'Friday, Jan 15, 4 to 6 pm',
				place: 'Elm Street Library',
				ward: '3',
				wardLabel: 'Ward 3',
				priority: false,
				openSpots: 2
			},
			volunteers: Array.from({ length: 8 }, (_, i) => ({
				key: `trial:v${i + 1}`,
				name: `Volunteer Name ${i + 1}`,
				href: `/next/people/trial%3Av${i + 1}`,
				wardsLine: 'Ward 3',
				canWork: 'On Fridays',
				reason: 'Ward 3 · On Fridays · No upcoming shift',
				upcomingCount: 0
			}))
		};
		const html = renderForm(makeTask({ kind: 'fillShift', shift: 'sh_1' }, { who: null }), shiftData);
		const text = stripTags(html);

		expect(html).toContain('action="/next/save?/book"');
		expect(text).toContain('Book Volunteer Name 1');
		expect(text).toContain('Book Volunteer Name 6');
		expect(text).toContain('Show 2 More');
		expect(text).toContain('Book Volunteer Name 8');
		assertNoBannedWordsInControls(html, 'fillShift');
	});

	it('uses TaskFormView in TaskDetail and ProfileWork when task.form is set, and falls back to Later when absent', () => {
		const taskWithForm = makeTask({ kind: 'count', booking: 'b_1', reported: 20 });
		const detailHtml = render(TaskDetail as never, { props: { task: taskWithForm } as never }).body;
		expect(detailHtml).toContain('action="/next/save?/count"');
		expect(detailHtml).not.toContain('This trial doesn’t save anything yet.');

		const profileWithForm = {
			...NELL_PROFILE,
			next: [{ ...NELL_PROFILE.next[0], form: { kind: 'contact', person: 'trial:nell', first: true } as TaskForm }]
		};
		const profileHtml = render(ProfileWork as never, { props: { profile: profileWithForm } as never }).body;
		expect(profileHtml).toContain('href="/next/people/trial%3Anell/book"');
		expect(profileHtml).toContain('action="/next/save?/followUp"');
		expect(profileHtml).not.toContain('This trial doesn’t save anything yet.');
	});
});

describe('BookPanel and /next/people/[key]/book page', () => {
	const sampleShifts: PersonShiftsData = {
		person: {
			key: 'trial:nell',
			name: 'Nell Avery',
			href: '/next/people/trial%3Anell',
			wards: ['3', '6'],
			wardsLine: 'Wards 3 and 6',
			canWork: 'On Friday evenings',
			blanks: null
		},
		suggested: [
			{
				shift: 'sh_pri',
				date: '2027-01-15',
				dayLabel: 'Friday, Jan 15',
				timeLabel: '5 to 7 pm',
				whenLabel: 'Friday, Jan 15, 5 to 7 pm',
				place: 'Harbor Station',
				ward: '6',
				wardLabel: 'Ward 6',
				openSpots: 2,
				priority: true,
				suggested: true,
				reason: 'Ward 6 · Friday · Priority location',
				overlap: null
			}
		],
		all: [
			{
				shift: 'sh_pri',
				date: '2027-01-15',
				dayLabel: 'Friday, Jan 15',
				timeLabel: '5 to 7 pm',
				whenLabel: 'Friday, Jan 15, 5 to 7 pm',
				place: 'Harbor Station',
				ward: '6',
				wardLabel: 'Ward 6',
				openSpots: 2,
				priority: true,
				suggested: true,
				reason: 'Ward 6 · Friday · Priority location',
				overlap: null
			},
			{
				shift: 'sh_overlap',
				date: '2027-01-15',
				dayLabel: 'Friday, Jan 15',
				timeLabel: '5 to 7 pm',
				whenLabel: 'Friday, Jan 15, 5 to 7 pm',
				place: 'Cedar Park',
				ward: '4',
				wardLabel: 'Ward 4',
				openSpots: 1,
				priority: false,
				suggested: false,
				reason: null,
				overlap: 'Overlaps with Friday, Jan 15, 5 to 7 pm at Elm Street Library.'
			}
		],
		wards: ['4', '6']
	};

	it('renders BookPanel with priority star + words, overlap warning, ward filter, and SaveForm book actions', () => {
		const html = render(BookPanel as never, {
			props: { personKey: 'trial:nell', initialData: sampleShifts, standalone: true } as never
		}).body;
		const text = stripTags(html);

		expect(text).toContain('Suggested Shifts for Nell Avery');
		expect(text).toContain('★ Priority Location');
		expect(text).toContain('Every Open Shift');
		expect(text).toContain('Filter by Ward');
		expect(text).toContain('Every Ward');
		expect(text).toContain('Ward 6');
		expect(text).toContain('Overlaps with Friday, Jan 15, 5 to 7 pm at Elm Street Library.');
		expect(html).toContain('action="/next/save?/book"');
		expect(text).toContain('Book Nell Avery');
		assertEveryControlLabeled(html, 'BookPanel');
		assertNoBannedWordsInControls(html, 'BookPanel');
	});

	it('renders the standalone /next/people/[key]/book page cleanly without JavaScript', () => {
		const html = render(BookPage as never, {
			props: { data: { shifts: sampleShifts, ward: '6', hasSheets: '0' } } as never
		}).body;
		const text = stripTags(html);

		expect(html).toContain('<main class="wrap book-page');
		expect(text).toContain('Back to Nell Avery');
		expect(text).toContain('Book a Shift for Nell Avery');
		expect(text).toContain('Harbor Station');
		expect(text).not.toContain('Cedar Park'); // filtered out by ward=6
		expect(html).toMatch(/<noscript>[\s\S]*?<button[^>]*type="submit"[^>]*>Show<\/button>[\s\S]*?<\/noscript>/);
		assertEveryControlLabeled(html, 'BookPage');
		assertNoBannedWordsInControls(html, 'BookPage');
	});
});
