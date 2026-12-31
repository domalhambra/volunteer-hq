import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/schedule/locations'),
		data: {},
		state: {}
	}
}));

import * as timesMod from '../../src/lib/next/locations/times';
import TimesRowsEditor from '../../src/lib/next/locations/TimesRowsEditor.svelte';
import EmailHistory from '../../src/lib/next/emails/EmailHistory.svelte';
import { emailHistoryPage } from '../../src/lib/server/next/emails';
import { parseTimeLinesFromForm } from '../../src/lib/server/next/saves/placeTimes';
import type { EmailHistoryData, EmailHistoryRow } from '../../src/lib/next/emails/types';
import LocationsPage from '../../src/routes/(next)/next/schedule/locations/+page.svelte';

describe('Item 1: TimesRowsEditor Remove Undo', () => {
	test('removing a weekly time line produces a quiet Undo notice and restores the row in place with its values', () => {
		const mod = timesMod as Record<string, unknown>;
		expect(typeof mod.removeTimeLineAt).toBe('function');
		expect(typeof mod.restoreRemovedTimeLine).toBe('function');

		const removeAt = mod.removeTimeLineAt as (
			lines: timesMod.TimeLineDraft[],
			idx: number,
			mode: 'weekly' | 'once'
		) => {
			lines: timesMod.TimeLineDraft[];
			removed: { index: number; row: timesMod.TimeLineDraft; words: string } | null;
		};
		const restore = mod.restoreRemovedTimeLine as (
			lines: timesMod.TimeLineDraft[],
			removed: { index: number; row: timesMod.TimeLineDraft; words: string }
		) => { lines: timesMod.TimeLineDraft[]; restoredIndex: number };

		const initial: timesMod.TimeLineDraft[] = [
			{ sheetId: 'r1', weekdays: [1], date: '', start: '10:00', end: '12:00', spots: '2' },
			{ sheetId: 'r2', weekdays: [2, 3], date: '', start: '17:00', end: '19:00', spots: '3' },
			{ sheetId: 'r3', weekdays: [6], date: '', start: '09:00', end: '11:00', spots: '4' }
		];

		const afterRemove = removeAt(initial, 1, 'weekly');
		expect(afterRemove.lines).toHaveLength(2);
		expect(afterRemove.removed?.index).toBe(1);
		expect(afterRemove.removed?.words).toBe('Removed Tue, Wed, 5 to 7 pm.');

		const afterUndo = restore(afterRemove.lines, afterRemove.removed!);
		expect(afterUndo.restoredIndex).toBe(1);
		expect(afterUndo.lines).toEqual(initial);
	});

	test('TimesRowsEditor wires Remove to inline Undo, focuses Undo, and clears on reset', () => {
		const src = readFileSync('src/lib/next/locations/TimesRowsEditor.svelte', 'utf8');
		expect(src).toMatch(/removed-line/);
		expect(src).toMatch(/undoRemove/);
		expect(src).toMatch(/undoBtn\?\.focus/);
		expect(src).toMatch(/resetSignal/);

		// Ensure the component renders cleanly on SSR
		const { body } = render(TimesRowsEditor, {
			props: {
				mode: 'weekly',
				locationName: 'Elm Street Library',
				idPrefix: 't',
				lines: [{ sheetId: 'r2', weekdays: [2, 3], date: '', start: '17:00', end: '19:00', spots: '2' }]
			}
		});
		expect(body).toContain('Tue, Wed');
	});
});

describe('Item 2: Priority stars quick Undo in SaveForm', () => {
	test('SaveForm quick path keeps the star form mounted, shows inline Undo without moving the row or stealing focus', () => {
		const src = readFileSync('src/lib/next/SaveForm.svelte', 'utf8');
		// Currently `if (quick) { await invalidateAll(); return; }` skips Undo completely.
		expect(src).toMatch(/quickDone/);
		expect(src).toMatch(/quick-saved/);
		// Must position the quick Undo notice out of flow so the row does not move
		expect(src).toMatch(/\.quick-saved[\s\S]*?position:\s*absolute/);
		// Must not replace the form with done on quick saves, and must not steal focus onto quick-saved
		expect(src).not.toMatch(/quickSavedEl\?\.focus/);
	});
});

describe('Item 3: Without JavaScript (Email History & TimesRowsEditor)', () => {
	function sampleHistoryRows(count: number): EmailHistoryRow[] {
		return Array.from({ length: count }, (_, i) => ({
			id: `row-${i}`,
			personKey: `p-${i}`,
			personName: `Volunteer ${String(i).padStart(3, '0')}`,
			personHref: `/next/people/p-${i}`,
			personEmail: `v${i}@example.org`,
			emailKey: i % 2 === 0 ? 'welcome' : 'booked',
			emailName: i % 2 === 0 ? 'Welcome Email' : 'You’re Booked',
			emailHref: i % 2 === 0 ? '/next/emails/welcome' : '/next/emails/booked',
			about: i % 2 === 0 ? '' : `Sat, Jan ${String((i % 20) + 1).padStart(2, '0')}`,
			record: i % 2 === 0 ? 'Welcome Sent' : 'Confirmation',
			tone: 'ok',
			source: i % 2 === 0 ? 'People' : 'Shifts',
			sortDate: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`
		}));
	}

	test('EmailHistory renders sort headers and Show All as plain GET links that preserve filters', () => {
		const data: EmailHistoryData = {
			rows: sampleHistoryRows(60),
			total: 60,
			emailOptions: [
				{ key: 'welcome', name: 'Welcome Email' },
				{ key: 'booked', name: 'You’re Booked' }
			],
			initialEmail: 'welcome',
			initialQuery: 'Volunteer'
		};

		const { body } = render(EmailHistory, { props: { data } });
		// Sort headers must be <a class="sent-sort" href="..."> links, not <button type="button">
		expect(body).toMatch(/<a[^>]+class="[^"]*sent-sort[^"]*"[^>]+href="\/next\/emails\/history\?[^"]*sort=name/);
		// Must preserve active filters in sort links
		expect(body).toMatch(/href="\/next\/emails\/history\?[^"]*email=welcome[^"]*q=Volunteer/);
		// Show All must be a GET link with all=1 when > 50 rows
		const allData: EmailHistoryData = { ...data, initialEmail: '', initialQuery: '' };
		const { body: allBody } = render(EmailHistory, { props: { data: allData } });
		expect(allBody).toMatch(/<a[^>]+href="\/next\/emails\/history\?[^"]*all=1"[^>]*>[\s\S]*Show All 60/);
	});

	test('EmailHistory respects initialSort, initialDir, and initialAll on SSR', () => {
		const rows = sampleHistoryRows(60);
		const data = {
			rows,
			total: 60,
			emailOptions: [{ key: 'welcome', name: 'Welcome Email' }],
			initialEmail: '',
			initialQuery: '',
			initialSort: 'name',
			initialDir: 'asc',
			initialAll: true
		} as EmailHistoryData;

		const { body } = render(EmailHistory, { props: { data } });
		// All 60 rows rendered when initialAll is true (no Show All button)
		expect(body).not.toContain('Show All 60');
		expect(body).toContain('Volunteer 059');
		// Volunteer column marked ascending
		expect(body).toContain('aria-sort="ascending"');
	});

	test('TimesRowsEditor renders a nojs-only spare empty row when allowNoJsSpare is enabled', () => {
		const { body } = render(TimesRowsEditor, {
			props: {
				mode: 'weekly',
				locationName: 'Elm Street Library',
				idPrefix: 't',
				lines: [{ sheetId: 'r1', weekdays: [2], date: '', start: '10:00', end: '12:00', spots: '2' }],
				allowNoJsSpare: true
			} as Record<string, unknown>
		});
		expect(body).toContain('nojs-spare');
		expect(body).toContain('name="lineCount" value="2"');
		expect(body).toContain('name="start_1"');

		// Confirm placeTimes (skipBlank false) refuses an empty spare row while addPlace (skipBlank true) ignores it
		const form = new FormData();
		form.set('lineCount', '2');
		form.append('days_0', 'Tue');
		form.set('start_0', '10:00');
		form.set('end_0', '12:00');
		form.set('spots_0', '2');
		form.set('start_1', '');
		form.set('end_1', '');
		form.set('spots_1', '2');
		const strictDrafts = parseTimeLinesFromForm(form, 'weekly');
		expect(timesMod.validateTimeLines('weekly', strictDrafts, 'Elm Street Library').ok).toBe(false);
		const skippedDrafts = parseTimeLinesFromForm(form, 'weekly', { skipBlank: true });
		expect(timesMod.validateTimeLines('weekly', skippedDrafts, 'Elm Street Library').ok).toBe(true);
	});
});

describe('Item 4: Locations pages main heading', () => {
	const baseLocations = {
		tab: 'recurring' as const,
		sort: 'name' as const,
		dir: 'asc' as const,
		resultsSort: 'reported' as const,
		q: '',
		upcomingShiftsCount: 3,
		recurringCount: 2,
		oneOffCount: 1,
		canEdit: true,
		today: '2027-01-14',
		upcomingDays: [],
		existingLocations: [],
		sortLinks: [],
		items: []
	};

	test.each([
		['recurring', 'Recurring Locations'],
		['oneoff', 'One-Off Locations'],
		['results', 'Results by Location']
	] as const)('/next/schedule/locations (%s) renders a screen-reader <h1>', (tab, expected) => {
		const { body } = render(LocationsPage, {
			props: {
				data: {
					locations: { ...baseLocations, tab }
				}
			} as never
		});
		expect(body).toMatch(new RegExp(`<h1[^>]*class="[^"]*sr[^"]*"[^>]*>${expected}<\\/h1>`));
	});
});

describe('Item 5: Add a Person button on every page that has it in the mockup', () => {
	const pagesWithAdder = [
		'src/lib/next/today/StepFilter.svelte',
		'src/lib/next/people/PeopleToolbar.svelte',
		'src/routes/(next)/next/pipeline/+page.svelte',
		'src/routes/(next)/next/people/[key]/+page.svelte',
		'src/routes/(next)/next/schedule/+page.svelte',
		'src/lib/next/locations/LocationList.svelte',
		'src/lib/next/locations/LocationResults.svelte',
		'src/routes/(next)/next/schedule/locations/[key]/+page.svelte',
		'src/routes/(next)/next/signatures/+page.svelte',
		'src/routes/(next)/next/emails/+page.svelte',
		'src/routes/(next)/next/emails/[key]/+page.svelte',
		'src/routes/(next)/next/emails/history/+page.svelte',
		'src/routes/(next)/next/settings/+page.svelte'
	];

	test.each(pagesWithAdder)('%s includes AddPerson', (file) => {
		const src = readFileSync(file, 'utf8');
		expect(src).toMatch(/AddPerson/);
	});

	test('Overview page does not include AddPerson (matches mockup exclusion of campaign screen)', () => {
		const src = readFileSync('src/routes/(next)/next/overview/+page.svelte', 'utf8');
		expect(src).not.toMatch(/AddPerson/);
	});
});
