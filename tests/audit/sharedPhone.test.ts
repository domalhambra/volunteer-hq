import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { matchOrAdd } from '../../src/lib/server/app/volunteer';
import { importList } from '../../src/lib/server/app/importList';
import { isHeld } from '../../src/lib/server/app/personEdit';
import { inGroup } from '../../src/lib/server/app/history';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { makeWorkbook } from '../fixtures/workbook';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as signup from '../../src/routes/(public)/join/[slug]/new/+page.server';

type Db = Awaited<ReturnType<typeof testDb>>;
const SLUG = 'made-up-group';
const AVERY = 'email:avery@example.org';
const DEVON = 'email:devon@example.org';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';

let db: Db;
let orgId: string;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-02T15:00:00Z'));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db, makeWorkbook());
	await db.update(schema.org).set({ mode: 'moved', slug: SLUG }).where(eq(schema.org.id, orgId));
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const postNew = async (form: Record<string, string | string[]>) =>
	outcome(async () =>
		signup.actions.default(await eventFor(db, orgId, { params: { slug: SLUG }, path: `/join/${SLUG}/new`, form, signedOut: true }))
	);

const allPeople = () => forOrg(db, orgId).select(schema.person);

describe('row 16: shared phone and archived matching in matchOrAdd and /join/[slug]/new', () => {
	test('shared phone with two active people matches the one whose first name matches', async () => {
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, AVERY));
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, DEVON));
		const before = (await allPeople()).length;

		const res = await postNew({ name: 'Devon Example', phone: '(202) 555-0102', shift: PLAZA_FRI });
		expect(res.thrown).toMatchObject({ status: 303 });
		expect((await allPeople()).length).toBe(before);

		const bookings = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source, 'signup'));
		expect(bookings).toHaveLength(1);
		expect(bookings[0].person_key).toBe(DEVON);
	});

	test('shared phone with a different first name creates a new person held for review', async () => {
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, AVERY));
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, DEVON));
		const before = (await allPeople()).length;

		const res = await postNew({ name: 'Morgan Example', email: 'morgan@example.org', phone: '202-555-0102', shift: PLAZA_FRI });
		expect(res.thrown).toMatchObject({ status: 303 });
		expect((await allPeople()).length).toBe(before + 1);

		const [morgan] = await forOrg(db, orgId).select(schema.person, eq(schema.person.email, 'morgan@example.org'));
		expect(morgan).toBeDefined();
		expect(morgan.is_new).toBe(true);
		expect(isHeld(morgan)).toBe(true);

		const bookings = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source, 'signup'));
		expect(bookings).toHaveLength(1);
		expect(bookings[0].person_key).toBe(morgan.source_key);
	});

	test('single active person on a phone: a different first name creates a new person held for review', async () => {
		const before = (await allPeople()).length;

		const res = await postNew({ name: 'Jordan Example', email: 'jordan@example.org', phone: '202-555-0101', shift: PLAZA_FRI });
		expect(res.thrown).toMatchObject({ status: 303 });
		expect((await allPeople()).length).toBe(before + 1);

		const [jordan] = await forOrg(db, orgId).select(schema.person, eq(schema.person.email, 'jordan@example.org'));
		expect(jordan).toBeDefined();
		expect(jordan.source_key).not.toBe(AVERY);
		expect(jordan.is_new).toBe(true);
		expect(isHeld(jordan)).toBe(true);
	});

	test('two active people sharing phone and first name: ambiguous match creates a new person', async () => {
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'app:alex-north',
			source_row: 0,
			name: 'Alex North',
			email: 'alex.north@example.org',
			phone: '2025550177',
			source_tab: 'People'
		});
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'app:alex-south',
			source_row: 0,
			name: 'Alex South',
			email: 'alex.south@example.org',
			phone: '2025550177',
			source_tab: 'People'
		});

		const result = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Alex West', email: null, phone: '202-555-0177' }, 'Sign-up page', new Date())
		);

		expect(result.isNew).toBe(true);
		expect(result.person.source_key).not.toBe('app:alex-north');
		expect(result.person.source_key).not.toBe('app:alex-south');
		expect(isHeld(result.person)).toBe(true);
	});

	test('phone-only match does not silently unarchive an archived person', async () => {
		await forOrg(db, orgId).update(schema.person, { archived: true }, eq(schema.person.source_key, AVERY));

		const result = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Avery Example', email: null, phone: '202-555-0101' }, 'Sign-up page', new Date())
		);

		expect(result.isNew).toBe(true);
		expect(result.person.source_key).not.toBe(AVERY);
		expect(isHeld(result.person)).toBe(true);

		const [avery] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, AVERY));
		expect(avery.archived).toBe(true);
	});

	test('same email matches the existing person even when phone or name differs', async () => {
		const result = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Different Name', email: 'AVERY@example.org', phone: '202-555-0188' }, 'Sign-up page', new Date())
		);

		expect(result.isNew).toBe(false);
		expect(result.person.source_key).toBe(AVERY);
	});

	test('same phone and matching first name (ignoring case and accents) matches the single active person', async () => {
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'app:jose',
			source_row: 0,
			name: 'José Example',
			email: 'jose@example.org',
			phone: '2025550166',
			source_tab: 'People'
		});

		const result = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'jose example', email: null, phone: '+1 (202) 555-0166' }, 'Sign-up page', new Date())
		);

		expect(result.isNew).toBe(false);
		expect(result.person.source_key).toBe('app:jose');
	});

	test('archived person matched by email is found and unarchived', async () => {
		await forOrg(db, orgId).update(schema.person, { archived: true }, eq(schema.person.source_key, AVERY));

		const result = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Avery Example', email: 'AVERY@example.org', phone: null }, 'Sign-up page', new Date())
		);

		expect(result.isNew).toBe(false);
		expect(result.person.source_key).toBe(AVERY);
		expect(result.person.archived).toBe(false);

		const [avery] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, AVERY));
		expect(avery.archived).toBe(false);
	});

	test('import row with only a phone matches the one active person with that phone', async () => {
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const before = (await allPeople()).length;

		const done = await importList(db, group, 'organizer@example.org', ['Phone'], ['phone'], [['(202) 555-0101']]);

		expect(done).toEqual({ added: 0, matched: 1, skipped: 0 });
		expect((await allPeople()).length).toBe(before);
	});

	test('"Smith, Jane" and "Dr. Jane Smith" match Jane on that phone', async () => {
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'app:jane-smith',
			source_row: 0,
			name: 'Jane Smith',
			email: 'jane@example.org',
			phone: '2025550181',
			source_tab: 'People'
		});
		await forOrg(db, orgId).insert(schema.person, {
			source_key: 'app:alex-smith',
			source_row: 0,
			name: 'Alex Smith',
			email: 'alex.smith@example.org',
			phone: '2025550181',
			source_tab: 'People'
		});

		const lastFirst = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Smith, Jane', email: null, phone: '202-555-0181' }, 'Imported list', null)
		);
		expect(lastFirst.isNew).toBe(false);
		expect(lastFirst.person.source_key).toBe('app:jane-smith');

		const titled = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Dr. Jane Smith', email: null, phone: '202-555-0181' }, 'Imported list', null)
		);
		expect(titled.isNew).toBe(false);
		expect(titled.person.source_key).toBe('app:jane-smith');
	});

	test('row with no name and a phone shared by two people creates a new person', async () => {
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, AVERY));
		await forOrg(db, orgId).update(schema.person, { phone: '2025550102' }, eq(schema.person.source_key, DEVON));
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const before = (await allPeople()).length;

		const done = await importList(db, group, 'organizer@example.org', ['Name', 'Phone'], ['name', 'phone'], [['', '202-555-0102']]);

		expect(done).toEqual({ added: 1, matched: 0, skipped: 0 });
		expect((await allPeople()).length).toBe(before + 1);
	});
});

describe('one email on several people: /join/[slug]/new and list import never guess (TSK-170, 2026-12-28)', () => {
	const EMAIL = 'house@example.org';
	const add = (key: string, name: string, more: Partial<typeof schema.person.$inferInsert> = {}) =>
		forOrg(db, orgId).insert(schema.person, { source_key: key, source_row: 0, name, email: EMAIL, phone: null, source_tab: 'People', ...more });
	const match = (name: string, phone: string | null = null) =>
		inGroup(db, orgId, (t) => matchOrAdd(t, orgId, { name, email: 'House@Example.org ', phone }, 'Sign-up page', new Date()));

	test('different first names: the shifts go to the one whose name was typed, not the first row', async () => {
		await add('app:first', 'Rowan Madeup');
		await add('app:second', 'Finley Madeup');
		const before = (await allPeople()).length;

		const res = await postNew({ name: 'Finley Madeup', email: EMAIL, shift: PLAZA_FRI });
		expect(res.thrown).toMatchObject({ status: 303 });
		expect((await allPeople()).length).toBe(before);
		const bookings = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source, 'signup'));
		expect(bookings.map((b) => b.person_key)).toEqual(['app:second']);
	});

	test('the same first name: the last name tells them apart', async () => {
		await add('app:first', 'Alex North');
		await add('app:second', 'Alex South');
		expect((await match('Alex B. South')).person.source_key).toBe('app:second');
		expect((await match('North, Alex')).person.source_key).toBe('app:first');
	});

	test('the same first name and a last name nobody has: a new person, held for review', async () => {
		await add('app:first', 'Alex North');
		await add('app:second', 'Alex South');
		const { person, isNew } = await match('Alex West');
		expect(isNew).toBe(true);
		expect(isHeld(person)).toBe(true);
	});

	test('the same whole name: neither row is touched, and a second press reuses the person the first one made', async () => {
		await add('app:first', 'Alex North');
		await add('app:second', 'Alex North');
		const before = (await allPeople()).length;

		for (let press = 0; press < 2; press++) {
			const res = await postNew({ name: 'Alex North', email: EMAIL, note: 'Made-up note', shift: PLAZA_FRI });
			expect(res.thrown).toMatchObject({ status: 303 });
		}
		const people = await allPeople();
		expect(people.length).toBe(before + 1);
		const made = people.find((p) => p.email === EMAIL && p.is_new)!;
		expect(isHeld(made)).toBe(true);
		const bookings = await forOrg(db, orgId).select(schema.booking, eq(schema.booking.source, 'signup'));
		expect(bookings.map((b) => b.person_key)).toEqual([made.source_key]);
		const answers = await forOrg(db, orgId).select(schema.signup_answer, eq(schema.signup_answer.tab, 'Sign-up page'));
		expect(new Set(answers.filter((a) => a.email === EMAIL).map((a) => a.person_key))).toEqual(new Set([made.source_key]));
	});

	test('the same whole name on one phone: a second press makes no second person either', async () => {
		await add('app:first', 'Alex North', { email: null, phone: '2025550177' });
		await add('app:second', 'Alex North', { email: null, phone: '2025550177' });
		const press = () => inGroup(db, orgId, (t) => matchOrAdd(t, orgId, { name: 'Alex North', email: null, phone: '202-555-0177' }, 'Sign-up page', new Date()));
		const first = await press();
		expect(first.isNew).toBe(true);
		const again = await press();
		expect(again.isNew).toBe(false);
		expect(again.person.source_key).toBe(first.person.source_key);
	});

	test('a name nobody on the email has: a new person, held for review', async () => {
		await add('app:first', 'Rowan Madeup');
		await add('app:second', 'Finley Madeup');
		const { person, isNew } = await match('Emery Madeup');
		expect(isNew).toBe(true);
		expect(isHeld(person)).toBe(true);
	});

	test('two archived people on one email: only the one named comes back', async () => {
		await add('app:first', 'Rowan Madeup', { archived: true });
		await add('app:second', 'Finley Madeup', { archived: true });
		expect((await match('Finley Madeup')).person).toMatchObject({ source_key: 'app:second', archived: false });
		const [rowan] = await forOrg(db, orgId).select(schema.person, eq(schema.person.source_key, 'app:first'));
		expect(rowan.archived).toBe(true);
	});

	test('a list row with only the shared email makes a new person', async () => {
		await add('app:first', 'Rowan Madeup');
		await add('app:second', 'Finley Madeup');
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		expect(await importList(db, group, 'organizer@example.org', ['Email'], ['email'], [[EMAIL]])).toEqual({ added: 1, matched: 0, skipped: 0 });
	});
});
