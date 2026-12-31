import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next'),
		data: { choices: { runners: [], team: [], spots: [], today: '2027-01-14' } },
		state: {}
	}
}));

import Page from '../../src/routes/(next)/next/+page.svelte';
import { STEPS, type StepId, type Today } from '../../src/lib/next/types';
import { taskTitleAddsInfo } from '../../src/lib/next/today/title';

type Samples = { today: Today; steps: Record<StepId, Today> };
const samples: Samples = JSON.parse(readFileSync('tests/fixtures/newLook.samples.json', 'utf8'));

const draw = (today: Today) => render(Page as never, { props: { data: { today } } as never }).body;
const stripTags = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const BANNED = /\b(it|them|they|this|here)\b/i;

function extractMatches(html: string, pattern: RegExp): string[] {
	const out: string[] = [];
	for (const m of html.matchAll(pattern)) {
		const text = stripTags(m[1] ?? '');
		if (text) out.push(text);
	}
	return out;
}

describe('Today’s Checklist (/next)', () => {
	const html = draw(samples.today);
	const text = stripTags(html);

	test('shows the day, every section title and count in order, and sheet headings with flow', () => {
		expect(text).toContain(samples.today.day);

		let last = -1;
		for (const sec of samples.today.sections) {
			const needle = `${sec.title} (${sec.count})`;
			const at = text.indexOf(needle);
			expect(at, needle).toBeGreaterThan(last);
			last = at;
		}

		// Blank sheets dashed outline with You -> Volunteers
		expect(html).toMatch(/class="[^"]*\bsheet-head\b[^"]*\bis-out\b[^"]*"/);
		expect(text).toContain('Blank Sheets to Deliver (5) You → Volunteers');

		// Completed sheets filled dark heading with Volunteers -> You and You have the sheets
		expect(html).toMatch(/class="[^"]*\bsheet-head\b[^"]*\bis-in\b[^"]*"/);
		expect(text).toContain('Completed Sheets to Retrieve (5) Volunteers → You');
		expect(text).toContain('Completed Sheets to Count and Check (9) You have the sheets');
	});

	test('shows every job title, its button, Close while open, and StepTrack where set', () => {
		for (const sec of samples.today.sections) {
			for (const job of sec.jobs) {
				expect(text, `job title: ${job.title}`).toContain(job.title);
				expect(text, `job button: ${job.button}`).toContain(job.button);
				if (job.sub) expect(text, `job sub: ${job.sub}`).toContain(job.sub);
			}
		}
		expect(text).toContain('Close');
		expect(text).toContain('Step 5 of 8: Receiving the After-Shift Report');
		expect(text).toContain('Step 3 of 8: Booked, But Needs Sheets');
	});

	test('links every person’s full name to their profile and exposes phone, email, facts, notes, and Later actions', () => {
		for (const sec of samples.today.sections) {
			for (const job of sec.jobs) {
				for (const task of job.tasks) {
					if (task.who) {
						expect(html, `profile link for ${task.who.name}`).toContain(`href="${task.who.href}"`);
						expect(text, `name ${task.who.name}`).toContain(task.who.name);
						if (task.who.phone) {
							expect(html, `tel link for ${task.who.name}`).toContain(`href="tel:${task.who.phone.replace(/[^+\d]/g, '')}"`);
						}
						if (task.who.email) {
							expect(html, `mailto link for ${task.who.name}`).toContain(`href="mailto:${task.who.email}"`);
						} else {
							expect(text).toContain('No email address');
						}
					}
					expect(text, `action ${task.action}`).toContain(task.action);
					if (task.note) {
						expect(text).toContain(task.note.from.replace(/\s+/g, ' '));
						expect(text).toContain(task.note.text.replace(/\s+/g, ' '));
					}
				}
			}
		}

		// One-press finish tasks render the tick box
		expect(html).toMatch(/<span class="box[^"]*" aria-hidden="true"><\/span>(?:<!--[^>]*-->)?I Have the Sheets/);
		// Single-task job with distinct task title shows that task directly
		expect(text).toContain('Find someone for Friday, Jan 15, 5 to 7 pm');
		expect(text).toContain('Find Someone');
	});

	test('shows each task title once without repeating the name above it, and draws hand-off strips', () => {
		const calls = samples.today.sections.find((s) => s.id === 'calls')!;
		const askReport = calls.jobs.find((j) => j.id === 'ask_report')!;
		const followup = calls.jobs.find((j) => j.id === 'followup')!;
		const signup = calls.jobs.find((j) => j.id === 'new')!;
		const receive = samples.today.sections.find((s) => s.id === 'completed_sheets')!.jobs[0];

		expect(taskTitleAddsInfo(askReport.title, askReport.tasks[0])).toBe(false);
		expect(taskTitleAddsInfo(signup.title, signup.tasks[0])).toBe(false);
		expect(taskTitleAddsInfo(followup.title, followup.tasks[0])).toBe(true);
		expect(taskTitleAddsInfo(receive.title, receive.tasks[0])).toBe(true);

		expect(text).toContain('Get Bram Sato’s signature count');
		expect(text).toContain('New VHQ signup: Nell Avery');
		expect(text).toContain('Call June Castillo');
		expect(text).toContain('Text Wes Castro');
		expect(text).toContain('Email Beau Bishop');
		expect(text).toContain('Get 10 blank sheets to Noor Ramos');
		expect(text).toContain('Omar Haddad has Tova Adler’s completed sheets for you');

		// Completed-sheets hand-off strip draws From -> To and the rest of the line without repeating From
		const withReceiveHandOff: Today = {
			day: 'Thursday, January 14',
			step: null,
			sections: [
				{
					id: 'completed_sheets',
					title: 'Completed Sheets to Retrieve',
					count: 1,
					sheets: 'completed',
					flow: ['Volunteers', 'You'],
					jobs: [
						{
							id: 'receive_sheets',
							title: 'Receive completed sheets from 2 volunteers',
							sub: '',
							step: 'sheets_coming',
							button: 'Show All 2',
							tasks: [
								{
									id: 'receive_b1',
									who: { key: 'trial:tova', name: 'Tova Adler', href: '/next/people/trial%3Atova', phone: '(303) 555-0136', email: 'tova@example.com' },
									title: 'Omar Haddad has Tova Adler’s completed sheets for you',
									sub: 'Tova Adler reported 38 signatures',
									step: 'sheets_coming',
									action: 'I Have the Sheets',
									finishes: true,
									facts: [],
									note: null,
									handOff: {
										sheets: 'completed',
										state: 'unconfirmed',
										from: 'Omar Haddad',
										to: 'You',
										held: { by: 'Omar Haddad', since: '2027-01-13' },
										words: 'Omar Haddad has Tova Adler’s completed sheets.'
									}
								},
								{
									id: 'receive_b2',
									who: { key: 'trial:yusuf', name: 'Yusuf Winslow', href: '/next/people/trial%3Ayusuf', phone: '(303) 555-0137', email: 'yusuf@example.com' },
									title: 'Yusuf Winslow is going to hand completed sheets to you',
									sub: 'Yusuf Winslow reported 29 signatures',
									step: 'sheets_coming',
									action: 'I Have the Sheets',
									finishes: true,
									facts: [],
									note: null,
									handOff: {
										sheets: 'completed',
										state: 'planned',
										from: 'Yusuf Winslow',
										to: 'You',
										words: 'Yusuf Winslow is going to hand completed sheets to you.'
									}
								}
							]
						}
					]
				}
			],
			others: null,
			totals: []
		};
		const handText = stripTags(draw(withReceiveHandOff));
		expect(handText).toContain('Omar Haddad → You has Tova Adler’s completed sheets for you');
		expect(handText).toContain('Yusuf Winslow → You is going to hand completed sheets to you');
	});

	test('send_booked opens to See Who with the pending names and one sentence, without a save form', () => {
		const sendBookedToday: Today = {
			day: 'Thursday, January 14',
			step: null,
			sections: [
				{
					id: 'messages',
					title: 'External Messaging',
					count: 1,
					sheets: null,
					flow: [],
					jobs: [
						{
							id: 'send_booked',
							title: 'Send “You’re booked” to 2 people',
							sub: '',
							step: null,
							button: 'See Who',
							tasks: [
								{
									id: 'send_booked',
									who: null,
									title: 'Send “You’re booked” to 2 people',
									sub: '',
									step: null,
									action: 'See Who',
									finishes: false,
									facts: [
										{ label: 'Saturday, Jan 16, 5 to 7 pm, Alder Commons', value: 'Opal Stone', href: '/next/people/trial%3Aopal' },
										{ label: 'Sunday, Jan 17, 12 to 2 pm, North Gate Mall', value: 'Quinn Vega', href: '/next/people/trial%3Aquinn' }
									],
									note: null,
									handOff: null
								}
							]
						}
					]
				}
			],
			others: null,
			totals: []
		};
		const outHtml = draw(sendBookedToday);
		const outText = stripTags(outHtml);
		expect(outText).toContain('See Who');
		expect(outText).toContain('Opal Stone');
		expect(outText).toContain('Quinn Vega');
		expect(outHtml).toContain('href="/next/people/trial%3Aopal"');
		expect(outText).toContain('The spreadsheet’s script sends the “You’re booked” email automatically if that email is switched on.');
		expect(outText).not.toContain('This trial doesn’t save anything yet.');
	});

	test('does not repeat "Pickup or delivery not chosen" in both facts and hand-off box when a blank sheets form is present', () => {
		const blankToday: Today = {
			day: 'Thursday, January 14',
			step: null,
			sections: [
				{
					id: 'blank_sheets',
					title: 'Blank Sheets to Deliver',
					count: 1,
					sheets: 'blank',
					flow: ['You', 'Volunteers'],
					jobs: [
						{
							id: 'blank_one',
							title: 'Get 10 blank sheets to Noor Ramos',
							sub: 'By Saturday, Jan 16, 9 am',
							step: 'needs_sheets',
							button: 'Choose Pickup or Delivery',
							tasks: [
								{
									id: 'blank_b1',
									who: { key: 'trial:noor', name: 'Noor Ramos', href: '/next/people/trial%3Anoor', phone: '(303) 555-0148', email: 'noor@example.com' },
									title: 'Get 10 blank sheets to Noor Ramos',
									sub: 'By Saturday, Jan 16, 9 am',
									step: 'needs_sheets',
									action: 'Choose Pickup or Delivery',
									finishes: false,
									facts: [
										{ label: 'Shift', value: 'Saturday, Jan 16, 9 am, Alder Commons' },
										{ label: 'Blank sheets', value: 'Pickup or delivery not chosen', open: true }
									],
									note: null,
									handOff: {
										sheets: 'blank',
										state: 'nobody',
										from: 'You',
										to: 'Noor Ramos',
										words: 'Pickup or delivery not chosen.'
									},
									form: { kind: 'planBlank', booking: 'b1', dueDay: '2027-01-16', sheets: 10 }
								}
							]
						}
					]
				}
			],
			others: null,
			totals: []
		};
		const outText = stripTags(draw(blankToday));
		expect(outText.match(/Pickup or delivery not chosen/gi) ?? []).toHaveLength(0);
	});

	test('starts long lists at five with Show N More inside a <details>', () => {
		const openShifts = samples.today.sections.find((s) => s.id === 'open_shifts')!;
		expect(text).toContain(`Show ${openShifts.jobs.length - 5} More Locations`);
		// Welcome 9 new VHQ signups -> first 5 + Show 4 More
		expect(text).toContain('Show 4 More');
		// Count sheets from 8 volunteers -> first 5 + Show 3 More
		expect(text).toContain('Show 3 More');
		// Show Fewer is available when open
		expect(text).toContain('Show Fewer');
	});

	test('renders the step filter GET form, all eight steps, no-JS Show button, and Add a Person', () => {
		expect(html).toContain('<form');
		expect(html).toContain('method="get"');
		expect(html).toContain('action="/next"');
		expect(html).toMatch(/<label for="step-filter"[^>]*>Filter by step<\/label>/);
		expect(html).toContain('<option value="" selected');
		expect(text).toContain('Every Step');
		for (const s of STEPS) {
			expect(text).toContain(`${s.n}. ${s.name}`);
		}
		expect(html).toMatch(/<noscript>[\s\S]*?<button[^>]*type="submit"[^>]*>Show<\/button>[\s\S]*?<\/noscript>/);
		expect(text).not.toContain('Show Every Step');
		expect(html).toContain('next-primary');
		expect(text).toContain('Add a Person');
	});

	test('shows Signatures totals and handles null totals', () => {
		expect(text).toContain('Signatures');
		expect(text).toContain('Reported');
		expect(text).toContain('1,599');
		expect(text).toContain('What Volunteers Reported');
		expect(text).toContain('Counted');
		expect(text).toContain('999');
		expect(text).toContain('Verified');
		expect(text).toContain('675');

		const withNull = draw({
			...samples.today,
			totals: [
				{ label: 'Reported', n: 120, note: 'What Volunteers Reported' },
				{ label: 'Counted', n: null, note: 'What the Campaign Counted by Hand' },
				{ label: 'Verified', n: null, note: 'What the Signature Checker Verified' }
			]
		});
		expect(stripTags(withNull)).toContain('Not in the spreadsheet yet');
	});

	test('renders a hand-off with both names, state in words, and description', () => {
		const withHandOff: Today = {
			day: 'Thursday, January 14',
			step: 'needs_sheets',
			sections: [
				{
					id: 'blank_sheets',
					title: 'Blank Sheets to Deliver',
					count: 1,
					sheets: 'blank',
					flow: ['You', 'Volunteers'],
					jobs: [
						{
							id: 'blank_one',
							title: 'Get 10 blank sheets to Mabel Nash',
							sub: 'By Saturday, Jan 16',
							step: 'needs_sheets',
							button: 'Choose Pickup or Delivery',
							tasks: [
								{
									id: 't1',
									who: { key: 'trial:mabel', name: 'Mabel Nash', href: '/next/people/trial%3Amabel', phone: '(303) 555-0138', email: 'mabel@example.com' },
									title: 'Get 10 blank sheets to Mabel Nash',
									sub: 'By Saturday, Jan 16',
									step: 'needs_sheets',
									action: 'Choose Pickup or Delivery',
									finishes: false,
									facts: [],
									note: null,
									handOff: {
										sheets: 'blank',
										state: 'planned',
										from: 'Omar Haddad',
										to: 'Mabel Nash',
										words: 'Omar Haddad is going to deliver 10 blank sheets by Saturday, Jan 16.'
									}
								}
							]
						}
					]
				}
			],
			others: null,
			totals: []
		};
		const out = stripTags(draw(withHandOff));
		expect(out).toContain('Omar Haddad → Mabel Nash');
		expect(out).toContain('Planned');
		expect(out).toContain('Omar Haddad is going to deliver 10 blank sheets by Saturday, Jan 16.');
	});

	test('shows others and Show Every Step link when a step is picked', () => {
		const ready = samples.steps.ready;
		const readyHtml = draw(ready);
		const readyText = stripTags(readyHtml);

		expect(readyHtml).toContain('href="/next"');
		expect(readyText).toContain('Show Every Step');
		expect(readyText).toContain(`${ready.others!.title} (${ready.others!.people.length})`);
		expect(readyText).toContain('Show 32 More');
		for (const person of ready.others!.people) {
			expect(readyHtml).toContain(`href="${person.who.href}"`);
			expect(readyText).toContain(person.who.name);
		}
		expect(readyText).toContain('Thursday, Jan 14, 8 am, North Gate Mall');
	});

	test('shows the right empty state with and without a picked step', () => {
		const emptyDay = stripTags(draw({ day: 'Thursday, January 14', step: null, sections: [], others: null, totals: [] }));
		expect(emptyDay).toContain('No tasks are left for Thursday, January 14.');

		const emptyStep = stripTags(draw({ day: 'Thursday, January 14', step: 'ready', sections: [], others: null, totals: [] }));
		expect(emptyStep).toContain('Nobody is at this step.');
	});

	test('markup works without JavaScript: <details> disclosures and GET form', () => {
		expect(html).toMatch(/<details class="job-row\b/);
		expect(html).toMatch(/<details class="task-row\b/);
		expect(html).toMatch(/<details class="more-rows\b/);
		expect(html).toMatch(/<details class="later\b/);
		expect(html).toMatch(/<form class="step-form\b[^"]*" method="get" action="\/next"/);
	});

	test('no banned word appears in any button or heading across all samples and empty states', () => {
		const pages = [
			samples.today,
			...Object.values(samples.steps),
			{ day: 'Thursday, January 14', step: null, sections: [], others: null, totals: [] } satisfies Today,
			{ day: 'Thursday, January 14', step: 'new' as StepId, sections: [], others: null, totals: [] } satisfies Today
		];

		for (const sample of pages) {
			const out = draw(sample);
			const headings = extractMatches(out, /<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi);
			const buttons = [
				...extractMatches(out, /<button[^>]*>([\s\S]*?)<\/button>/gi),
				...extractMatches(out, /<summary[^>]*class="[^"]*\b(?:key|more-btn)\b[^"]*"[^>]*>([\s\S]*?)<\/summary>/gi),
				...extractMatches(out, /<span[^>]*class="[^"]*\b(?:job-btn|row-btn)\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi),
				...extractMatches(out, /<a[^>]*class="[^"]*\bkey\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)
			];
			expect(headings.length + buttons.length).toBeGreaterThan(0);
			for (const h of headings) expect(h, `heading: ${h}`).not.toMatch(BANNED);
			for (const b of buttons) expect(b, `button: ${b}`).not.toMatch(BANNED);
		}
	});
});
