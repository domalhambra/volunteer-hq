import { describe, expect, test } from 'vitest';
import type { PersonOnShift, ShiftView } from '../../src/lib/server/app/schedule';
import { ARRANGE_HEADING, groupPetition, needKind, needsYou, notNowUntil, type NeedItem } from '../../src/lib/schedule/needs';

const ZONE = 'America/New_York';

function person(over: Partial<PersonOnShift>): PersonOnShift {
	return {
		bookingKey: 'b1',
		personKey: 'email:avery@example.org',
		name: 'Avery Example',
		short: 'Avery E.',
		state: 'booked',
		cancelReason: null,
		plusOne: false,
		askedAt: null,
		attendance: null,
		afterDone: false,
		signatures: null,
		shiftDate: '2025-12-04',
		isNew: false,
		source: 'workbook',
		sheet: null,
		...over
	};
}

function shift(over: Partial<ShiftView>): ShiftView {
	return {
		key: 's1',
		date: '2025-12-04',
		start: '09:00',
		end: '12:00',
		spots: 2,
		where: { kind: 'place', key: 'place:example market', name: 'Example Market', address: null, private: false, offered: true },
		people: [],
		gone: [],
		open: 2,
		...over
	};
}

const run = (shifts: ShiftView[], now: string, mode: 'mirror' | 'moved' | 'synced' = 'mirror', snoozed = new Set<string>()) =>
	needsYou({ shifts, now: new Date(now), zone: ZONE, mode, snoozed });

const petition = (prefix: string, n: number, plan = true): NeedItem[] =>
	Array.from({ length: n }, (_, i) => ({
		id: `${prefix}:p${i}`,
		kind: 'petition' as const,
		who: ['Avery E.', 'Blake R.', 'Casey T.', 'Dana W.', 'Eli F.'][i % 5],
		words: `one ${i}`,
		actions: [{ label: plan ? 'Plan a delivery' : 'See who has sheets', href: '/x' }],
		at: new Date(`2025-12-0${i + 1}T12:00:00Z`)
	}));

describe('groupPetition', () => {
	test('five requests become one row with four names and "and 1 more"', () => {
		const [row, ...rest] = groupPetition(petition('petition-deliver', 5));
		expect(rest).toEqual([]);
		expect(row.id).toBe('petition-deliver');
		expect(row.words).toBe('5 people asked for sheets and have no delivery planned. Avery E., Blake R., Casey T., Dana W. and 1 more.');
		expect(row.actions).toEqual([{ label: 'Plan deliveries', href: '/petition/sheets?show=asked' }]);
		expect(row.at).toEqual(new Date('2025-12-01T12:00:00Z'));
	});

	test('held sheets and late runs fold the same way; a lone item stays as it is', () => {
		const held = groupPetition(petition('petition-held', 3));
		expect(held[0].words).toBe('3 people have held sheets over 10 days with no pickup planned. Avery E., Blake R. and Casey T.');
		expect(held[0].actions[0]).toEqual({ label: 'Plan pickups', href: '/petition/sheets?show=held' });
		const late = groupPetition(petition('petition-late', 2));
		expect(late[0].words).toBe('2 planned runs are not marked done.');
		expect(late[0].actions).toEqual([{ label: 'Mark them', href: '/petition/sheets' }]);
		const [one] = petition('petition-deliver', 1);
		expect(groupPetition([one])).toEqual([one]);
	});

	test('the held row names the group setting, not a fixed 10 days', () => {
		expect(groupPetition(petition('petition-held', 3), 7)[0].words).toBe('3 people have held sheets over 7 days with no pickup planned. Avery E., Blake R. and Casey T.');
		expect(groupPetition(petition('petition-held', 3))[0].words).toContain('over 10 days');
	});

	test('a group that cannot plan points at who has sheets, and other kinds pass through', () => {
		const other: NeedItem = { id: 'opened:s1', kind: 'opened', words: 'w', actions: [], at: new Date() };
		const out = groupPetition([other, ...petition('petition-deliver', 2, false)]);
		expect(out.map((i) => i.id)).toEqual(['opened:s1', 'petition-deliver']);
		expect(out[1].actions[0].label).toBe('See who has sheets');
	});
});

describe('needs you', () => {
	test('a pencil-in under 24 hours away needs you; one further away does not', () => {
		const s = shift({ people: [person({ state: 'pencilled' })], open: 1 });
		expect(run([s], '2025-12-03T15:00:00Z', 'moved')[0].words).toBe(
			'Avery E. is tentative at Example Market tomorrow, 9 am to noon, and has not said yes.'
		);
		expect(run([s], '2025-12-02T12:00:00Z')).toEqual([]);
	});

	test('a pencil-in asked 24 hours ago needs you even when the shift is days away', () => {
		const s = shift({
			people: [person({ state: 'pencilled', askedAt: new Date('2025-12-01T12:00:00Z') })]
		});
		expect(run([s], '2025-12-02T13:00:00Z')).toHaveLength(1);
		expect(run([s], '2025-12-02T11:00:00Z')).toHaveLength(0);
	});

	test('a booked person needs you from 9 pm the day before', () => {
		const s = shift({ people: [person({ state: 'booked' })] });
		// 9 pm New York on the 3rd is 02:00 UTC on the 4th.
		expect(run([s], '2025-12-04T01:59:00Z')).toEqual([]);
		expect(run([s], '2025-12-04T02:01:00Z')[0].id).toBe('unanswered:b1');
		expect(run([shift({ people: [person({ state: 'confirmed' })] })], '2025-12-04T02:01:00Z')).toEqual([]);
	});

	test('a cancellation that opened a spot in the next 7 days needs you', () => {
		const s = shift({ gone: [person({ state: 'cancelled' })], open: 2 });
		const [item] = run([s], '2025-12-02T12:00:00Z');
		expect(item.words).toBe("Avery E. can't make it to Example Market on Thursday, 9 am to noon. That spot is open again.");
		expect(item.actions[0]).toEqual({ label: 'Find someone for this spot', href: '/refill?shift=s1' });
		const full = shift({ gone: [person({ state: 'cancelled' })], people: [person({ bookingKey: 'b2' }), person({ bookingKey: 'b3' })], open: 0 });
		expect(run([full], '2025-12-02T12:00:00Z')).toEqual([]);
	});

	test('a swapped booking is no can\'t-make-it, and a real cancel beside it still is', () => {
		const swapped = person({ bookingKey: 'b9', personKey: 'email:blake@example.org', short: 'Blake R.', state: 'cancelled', cancelReason: 'swapped' });
		expect(run([shift({ gone: [swapped], open: 2 })], '2025-12-02T12:00:00Z')).toEqual([]);
		const [item] = run([shift({ gone: [swapped, person({ state: 'cancelled' })], open: 2 })], '2025-12-02T12:00:00Z');
		expect(item.words).toBe("Avery E. can't make it to Example Market on Thursday, 9 am to noon. That spot is open again.");
	});

	test('a shift that ended with no record needs you only after the move', () => {
		const s = shift({ people: [person({ state: 'confirmed' })] });
		expect(run([s], '2025-12-05T12:00:00Z', 'mirror')).toEqual([]);
		expect(run([s], '2025-12-05T12:00:00Z', 'moved')[0].id).toBe('after:s1');
		const done = shift({ people: [person({ state: 'confirmed', afterDone: true })] });
		expect(run([done], '2025-12-05T12:00:00Z', 'moved')).toEqual([]);
	});

	const pencilled = shift({ people: [person({ state: 'pencilled' })] });
	const unanswered = shift({ people: [person({ state: 'booked' })] });
	const labels = (items: NeedItem[]) => items[0].actions.map((a) => a.label);

	test('a moved group gets answer buttons on a pencil item and Coming on an unanswered one', () => {
		expect(labels(run([pencilled], '2025-12-03T15:00:00Z', 'moved'))).toEqual(['Said yes', 'Said no']);
		expect(labels(run([unanswered], '2025-12-04T02:01:00Z', 'moved'))).toEqual(['Coming', "Can't make it"]);
	});

	test('a synced group gets the answers but no Coming', () => {
		expect(labels(run([pencilled], '2025-12-03T15:00:00Z', 'synced'))).toEqual(['Said yes', 'Said no']);
		expect(labels(run([unanswered], '2025-12-04T02:01:00Z', 'synced'))).toEqual(["Can't make it"]);
		const all = [...run([pencilled], '2025-12-03T15:00:00Z', 'synced'), ...run([unanswered], '2025-12-04T02:01:00Z', 'synced')];
		const posts = all.flatMap((i) => i.actions.flatMap((a) => ('post' in a ? [a.post] : [])));
		expect(posts).not.toContain('/book?/confirm');
	});

	test('a mirror group gets no buttons, and the words end with the workbook line', () => {
		for (const [s, now] of [[pencilled, '2025-12-03T15:00:00Z'], [unanswered, '2025-12-04T02:01:00Z']] as const) {
			const [item] = run([s], now, 'mirror');
			expect(item.actions).toEqual([]);
			expect(item.words.endsWith(' Change it in the workbook.')).toBe(true);
			expect(item.details).toEqual({ label: "See Avery's details", href: '/people/email%3Aavery%40example.org' });
		}
		expect(run([pencilled], '2025-12-03T15:00:00Z', 'moved')[0].words).not.toContain('workbook');
	});

	test('the kind comes from the id prefix', () => {
		expect(needKind('pencil:b1')).toBe('answers');
		expect(needKind('unanswered:b1')).toBe('answers');
		expect(needKind('opened:s1')).toBe('opened');
		expect(needKind('petition-held:k:2025-11-01')).toBe('petition');
		expect(needKind('after:s1')).toBe('after');
		expect(needKind('fallback:b1')).toBe('fallback');
		expect(needKind('sheets-none:b1')).toBe('sheets');
		expect(needKind('sheets-unlogged:email:avery@example.org')).toBe('sheets');
		expect(run([pencilled], '2025-12-03T15:00:00Z')[0].kind).toBe('answers');
	});

	test('getting signatures back has its own kinds: reports to chase, signatures to collect, sheets coming', () => {
		expect(needKind('report-missing:b1')).toBe('reports');
		for (const id of ['return-unsure:b1', 'pickup-unplanned:b1', 'blank-back:b1', 'blank-mismatch:email:finley@example.org']) expect(needKind(id)).toBe('collect');
		expect(needKind('coming:b1')).toBe('coming');
		// Collect items stay one per job: never folded like petition rows.
		const at = new Date('2025-12-04T14:00:00Z');
		const items: NeedItem[] = ['b1', 'b2'].map((b) => ({ id: `return-unsure:${b}`, kind: 'collect', words: 'x', actions: [], at }));
		expect(groupPetition(items)).toEqual(items);
	});

	test('sheets to distribute are never folded, and keep their red mark', () => {
		const at = new Date('2025-12-04T14:00:00Z');
		const items: NeedItem[] = ['b1', 'b2', 'b3'].map((b) => ({ id: `sheets-none:${b}`, kind: 'sheets', who: 'Robin', words: 'x', actions: [], at, late: b === 'b1' }));
		const out = groupPetition(items);
		expect(out.map((i) => [i.id, i.late])).toEqual([
			['sheets-none:b1', true],
			['sheets-none:b2', false],
			['sheets-none:b3', false]
		]);
	});

	test('the window is named one way', () => {
		expect(ARRANGE_HEADING).toBe('Sheets to distribute (next 7 days)');
	});

	test('nearest shift first, and Not now hides an item', () => {
		const later = shift({ key: 's2', date: '2025-12-05', gone: [person({ state: 'cancelled' })] });
		const sooner = shift({ key: 's1', gone: [person({ state: 'cancelled' })] });
		const items = run([later, sooner], '2025-12-02T12:00:00Z');
		expect(items.map((i) => i.id)).toEqual(['opened:s1', 'opened:s2']);
		expect(run([later, sooner], '2025-12-02T12:00:00Z', 'mirror', new Set(['opened:s1'])).map((i) => i.id)).toEqual(['opened:s2']);
	});

	test('Not now lasts until the next day starts in the group zone', () => {
		expect(notNowUntil(new Date('2025-12-03T23:00:00Z'), ZONE).toISOString()).toBe('2025-12-04T05:00:00.000Z');
	});
});
