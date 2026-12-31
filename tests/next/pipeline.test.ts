import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { testDb } from '../helpers/db';
import * as schema from '../../src/lib/server/db/schema';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { peoplePage } from '../../src/lib/server/next/people';
import { pipelinePage, formatPreviewNames } from '../../src/lib/server/next/pipeline';
import {
	computePipelineMoves,
	formatArrivedSummary,
	MAX_FLIGHTS,
	movedSentence,
	STAGGER_MS
} from '../../src/lib/next/pipeline/flight';
import { placeBarLabels } from '../../src/lib/next/pipeline/barLayout';
import { RESTING, STEPS, type StepId } from '../../src/lib/next/types';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/pipeline'),
		state: {},
		data: { choices: { runners: [], team: [], spots: [], today: '2026-01-14' } }
	}
}));
import PipelinePage from '../../src/routes/(next)/next/pipeline/+page.svelte';

const flat = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

describe('pipelinePage server loader', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('matches the People page total and per-step volunteer counts exactly', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);

		const [pipeline, people] = await Promise.all([
			pipelinePage(db, org),
			peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false })
		]);

		expect(pipeline.total).toBe(people.total);
		expect(pipeline.total).toBe(96);
		expect(pipeline.steps.map((s) => s.id)).toEqual(STEPS.map((s) => s.id));
		expect(pipeline.resting.id).toBe('resting');

		// Count every person by step on the People page and compare to Pipeline.
		const peopleCounts = new Map<StepId, number>();
		for (const g of people.groups) {
			for (const row of g.people) {
				peopleCounts.set(row.step, (peopleCounts.get(row.step) ?? 0) + 1);
			}
		}

		let pipelineSum = 0;
		for (const step of [...pipeline.steps, pipeline.resting]) {
			expect(step.count, `count mismatch at ${step.id}`).toBe(peopleCounts.get(step.id) ?? 0);
			expect(step.people.length).toBe(step.count);
			pipelineSum += step.count;
		}
		expect(pipelineSum).toBe(people.total);
	});

	it('still matches People page step counts when volunteers are starred as priority', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const firstKey = (await pipelinePage(db, org)).steps[0].people[0].person.who.key;
		await db.update(schema.person).set({ priority: '1 High' }).where(eq(schema.person.source_key, firstKey));

		const [pipeline, people] = await Promise.all([
			pipelinePage(db, org),
			peoplePage(db, org, { q: '', step: null, ward: null, missing: null, stars: false })
		]);

		const peopleCounts = new Map<StepId, number>();
		for (const row of people.groups.flatMap((g) => g.people)) {
			peopleCounts.set(row.step, (peopleCounts.get(row.step) ?? 0) + 1);
		}
		for (const step of [...pipeline.steps, pipeline.resting]) {
			expect(step.count, `starred count mismatch at ${step.id}`).toBe(peopleCounts.get(step.id) ?? 0);
		}
		const starred = [...pipeline.steps, pipeline.resting]
			.flatMap((s) => s.people)
			.find((p) => p.person.who.key === firstKey);
		expect(starred?.person.star).toBe(true);
	});

	it('orders volunteers with tasks first, tracks earlier-shift tasks, and covers all 8 steps in emailPath', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const pipeline = await pipelinePage(db, org);

		// Step 3 (Booked, But Needs Sheets) has both tasks and waiting volunteers; tasks come first.
		const step3 = pipeline.steps.find((s) => s.id === 'needs_sheets')!;
		const taskFlags = step3.people.map((p) => p.tasks.length > 0);
		expect(taskFlags).toEqual([...taskFlags].sort((a, b) => Number(b) - Number(a)));
		expect(step3.taskCount).toBeGreaterThan(0);

		// Step 7 (Signatures Being Counted) includes earlier-shift tasks for rebooked volunteers.
		const step7 = pipeline.steps.find((s) => s.id === 'being_counted')!;
		expect(step7.earlier.length).toBeGreaterThan(0);
		expect(step7.taskCount).toBe(
			step7.people.reduce((sum, p) => sum + p.tasks.length, 0) + step7.earlier.length
		);

		// Email path covers all 8 steps in order and says "if switched on in the spreadsheet" once.
		const emailStepIds = pipeline.emailPath.flatMap((b) => b.steps.map((s) => s.id));
		expect(emailStepIds).toEqual(STEPS.map((s) => s.id));
		expect(pipeline.emailIntro).toContain('if switched on in the spreadsheet');
	});
});

describe('pipeline flight diffing and formatting', () => {
	it('returns no moves on first draw (prevSteps === null)', () => {
		const people = [
			{ key: 'p1', name: 'Nell Avery', step: 'new' as StepId },
			{ key: 'p2', name: 'Milo Oduya', step: 'needs_sheets' as StepId }
		];
		const res = computePipelineMoves(null, people);
		expect(res.moved).toEqual([]);
		expect(res.flights).toEqual([]);
		expect(res.nextSteps.get('p1')).toBe('new');
		expect(res.nextSteps.get('p2')).toBe('needs_sheets');
	});

	it('detects step changes by person key, orders lower steps first, and caps flights at 7', () => {
		const prev = new Map<string, StepId>();
		const next: { key: string; name: string; step: StepId }[] = [];
		const pairs: [StepId, StepId][] = [
			['new', 'talked'],
			['talked', 'needs_sheets'],
			['needs_sheets', 'ready'],
			['ready', 'waiting_report'],
			['waiting_report', 'sheets_coming'],
			['sheets_coming', 'being_counted'],
			['being_counted', 'done_ask_again'],
			['done_ask_again', 'needs_sheets'],
			['new', 'resting'],
			['talked', 'resting']
		];
		pairs.forEach(([from, to], i) => {
			const key = `p${i + 1}`;
			prev.set(key, from);
			next.push({ key, name: `Volunteer ${i + 1}`, step: to });
		});

		const res = computePipelineMoves(prev, next);
		expect(res.moved).toHaveLength(10);
		expect(res.flights).toHaveLength(MAX_FLIGHTS);
		// First flight starts from the highest step number (step 8 -> step 3).
		expect(res.flights[0].fromStep).toBe('done_ask_again');
		expect(res.flights[0].delayMs).toBe(0);
		expect(res.flights[1].delayMs).toBe(STAGGER_MS);
		expect(res.flights[6].delayMs).toBe(6 * STAGGER_MS);
	});

	it('formats arrival summaries, preview names, and move announcements', () => {
		expect(formatArrivedSummary([])).toBe('');
		expect(formatArrivedSummary(['Nell Avery'])).toBe('Just arrived: Nell Avery');
		expect(formatArrivedSummary(['Nell Avery', 'Milo Oduya'])).toBe('Just arrived: Nell Avery and Milo Oduya');
		expect(formatArrivedSummary(['Nell Avery', 'Milo Oduya', 'Tova Adler'])).toBe(
			'Just arrived: Nell Avery, Milo Oduya and 1 more'
		);

		expect(formatPreviewNames([])).toBe('Nobody');
		expect(formatPreviewNames(['Nell Avery'])).toBe('Nell Avery');
		expect(formatPreviewNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');

		expect(movedSentence('Nell Avery', 'talked')).toBe(
			'Nell Avery moved to step 2: Contacted, But Not Booked Yet.'
		);
		expect(movedSentence('Nell Avery', 'resting')).toBe('Nell Avery is now temporarily unavailable.');
	});
});

describe('bar label placement', () => {
	it('places wide labels in 1 row, tighter labels in 2 rows, and falls back to list on phones', () => {
		const wide = placeBarLabels(
			[
				{ w: 100, mid: 60, half: 60 },
				{ w: 100, mid: 200, half: 60 }
			],
			400
		);
		expect(wide.mode).toBe('placed');
		expect(wide.rows).toBe(1);

		const tight = placeBarLabels(
			[
				{ w: 140, mid: 60, half: 60 },
				{ w: 140, mid: 140, half: 40 },
				{ w: 140, mid: 220, half: 40 }
			],
			320
		);
		expect(tight.mode).toBe('placed');
		expect(tight.rows).toBe(2);

		const phone = placeBarLabels([{ w: 100, mid: 60, half: 60 }], 320, { isPhone: true });
		expect(phone.mode).toBe('list');
	});
});

describe('/next/pipeline server rendering', () => {
	const prevDev = process.env.VHQ_DEV;
	beforeEach(() => {
		process.env.VHQ_DEV = 'newlook';
	});
	afterEach(() => {
		if (prevDev === undefined) delete process.env.VHQ_DEV;
		else process.env.VHQ_DEV = prevDev;
	});

	it('renders the proportional bar, all 8 steps + Temporarily Unavailable, tasks, facts, Show N More, and VHQ 1.0 emails', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const pipeline = await pipelinePage(db, org);

		const { body } = render(PipelinePage as never, {
			props: { data: { pipeline, openStep: 'needs_sheets' } } as never
		});
		const text = flat(body);

		// Proportional bar links to every non-zero step.
		for (const step of [...pipeline.steps, pipeline.resting]) {
			if (step.count > 0) {
				expect(body).toContain(`href="/next/pipeline?open=${step.id}#pipe-step-${step.id}"`);
			}
		}

		// All 8 steps + Temporarily Unavailable appear with headings, move text, and counts.
		for (const step of pipeline.steps) {
			expect(text).toContain(step.heading);
			expect(text).toContain(step.moveText);
			expect(body).toContain(`id="pipe-step-${step.id}"`);
		}
		expect(text).toContain(RESTING);
		expect(body).toContain('id="pipe-step-resting"');

		// ?open=needs_sheets opens step 3 natively for no-JS support.
		expect(body).toMatch(/<details[^>]*\bopen(?:\b|=)[^>]*data-stage-details="needs_sheets"/);

		// Ten first, then Show N More (step 3 has 13 -> Show 3 More; step 4 has 37 -> Show 27 More).
		expect(text).toContain('Show 3 More');
		expect(text).toContain('Show 27 More');

		// Volunteer profile links, PersonRow facts, and Today's Checklist TaskRow buttons are rendered.
		const step3 = pipeline.steps.find((s) => s.id === 'needs_sheets')!;
		const firstPerson = step3.people[0];
		expect(body).toContain(`href="${firstPerson.person.who.href}"`);
		expect(text).toContain(firstPerson.person.who.name);
		for (const fact of firstPerson.person.facts) {
			expect(text).toContain(fact.label);
			expect(text).toContain(fact.value);
		}
		if (firstPerson.tasks[0]) {
			expect(text).toContain(firstPerson.tasks[0].action);
		}

		// Emails and Contacts section: says "if switched on in the spreadsheet" once, lists real VHQ 1.0 emails.
		expect(text).toContain('Emails and Contacts at Each Step');
		expect(text.match(/if switched on in the spreadsheet/g)).toHaveLength(1);
		for (const emailName of ['Welcome', 'You’re Booked', 'Day-Before Reminder', 'Shift Changed', 'How Did It Go?']) {
			expect(text).toContain(emailName);
		}

		// No em dashes anywhere in rendered HTML.
		expect(body).not.toContain('—');
	});
});
