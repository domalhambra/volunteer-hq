import { beforeEach, describe, expect, test } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { answer, placePerson } from '../../src/lib/server/app/book';
import { inGroup, undo } from '../../src/lib/server/app/history';
import { importList } from '../../src/lib/server/app/importList';
import { matchOrAdd } from '../../src/lib/server/app/volunteer';
import { addPerson } from '../../src/lib/server/app/personEdit';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';

type Db = Awaited<ReturnType<typeof testDb>>;
const ZONE = 'America/New_York';
const NOW = new Date('2025-12-02T12:00:00Z');
const CASEY = 'email:casey@example.org';
const DEVON = 'email:devon@example.org';
const LIBRARY_THU = 'shift:place:sample library:2025-12-04:19:30-20:30';
const PLAZA_FRI = 'shift:place:test plaza:2025-12-05:11:00-14:00';
const WHO = { by: 'organizer@example.org', as: 'organizer' as const };

let db: Db;
let orgId: string;

beforeEach(async () => {
	db = await testDb();
	orgId = await seededGroup(db);
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
});

const place = (personKey: string, shiftKey: string, pencil = false) =>
	placePerson(db, orgId, ZONE, { personKey, shiftKey, pencil, source: 'organizer', by: WHO.by, now: NOW });

const bookingOf = async (key: string) =>
	(await db.select().from(schema.booking).where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.source_key, key))))[0];

const keyOf = (r: Awaited<ReturnType<typeof place>>) => {
	if (!r.ok) throw new Error(r.why);
	return r.bookingKey;
};

describe('the app stamps first seen', () => {
	test('booking a person stamps the booking', async () => {
		const key = keyOf(await place(DEVON, PLAZA_FRI));
		const b = await bookingOf(key);
		expect(b.state).toBe('booked');
		expect(b.booked_seen_at).toBeInstanceOf(Date);
	});

	test('a pencil-in is not stamped, and answering yes stamps it', async () => {
		const key = keyOf(await place(DEVON, PLAZA_FRI, true));
		expect((await bookingOf(key)).booked_seen_at).toBeNull();

		const yes = await answer(db, orgId, ZONE, key, 'yes', WHO, NOW);
		expect(yes.ok).toBe(true);
		const b = await bookingOf(key);
		expect(b.state).toBe('booked');
		expect(b.booked_seen_at).toBeInstanceOf(Date);
	});

	test('confirming a booking first read before ship leaves its stamp null', async () => {
		const [casey] = await db
			.select()
			.from(schema.booking)
			.where(and(eq(schema.booking.org_id, orgId), eq(schema.booking.person_key, CASEY), eq(schema.booking.shift_key, LIBRARY_THU)));
		expect(casey.state).toBe('booked');
		expect(casey.booked_seen_at).toBeNull();

		const done = await answer(db, orgId, ZONE, casey.source_key, 'confirm', WHO, NOW);
		expect(done.ok).toBe(true);
		const b = await bookingOf(casey.source_key);
		expect(b.state).toBe('confirmed');
		expect(b.booked_seen_at).toBeNull();
	});

	test('a stamped booking keeps its stamp when confirmed, and Undo of a cancel puts it back', async () => {
		const key = keyOf(await place(DEVON, PLAZA_FRI));
		const stamp = (await bookingOf(key)).booked_seen_at;
		expect(stamp).toBeInstanceOf(Date);

		await answer(db, orgId, ZONE, key, 'confirm', WHO, NOW);
		expect((await bookingOf(key)).booked_seen_at).toEqual(stamp);

		const cancel = await answer(db, orgId, ZONE, key, 'cancel', WHO, NOW);
		if (!cancel.ok) throw new Error(cancel.why);
		expect(await undo(db, orgId, cancel.change, WHO.by)).toMatchObject({ ok: true });
		const b = await bookingOf(key);
		expect(b.state).toBe('confirmed');
		expect(b.booked_seen_at).toEqual(stamp);
	});

	test('adding a person by hand stamps first seen', async () => {
		const { key } = await addPerson(db, orgId, WHO.by, { name: 'Emery Madeup', email: 'emery@example.org' });
		const [p] = await db.select().from(schema.person).where(and(eq(schema.person.org_id, orgId), eq(schema.person.source_key, key)));
		expect(p.first_seen_at).toBeInstanceOf(Date);
	});

	test('a person added by their own sign-up is stamped first seen', async () => {
		const at = new Date('2025-12-02T15:00:00Z');
		const { person, isNew } = await inGroup(db, orgId, (t) =>
			matchOrAdd(t, orgId, { name: 'Emery Madeup', email: 'emery@example.org', phone: null }, 'Sign-up page', at)
		);
		expect(isNew).toBe(true);
		expect(person.first_seen_at).toEqual(at);
	});

	test('a person added by a list import is not stamped', async () => {
		const [group] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
		const done = await importList(db, group, WHO.by, ['Name', 'Email'], ['name', 'email'], [['Finley Madeup', 'finley@example.org']]);
		expect(done.added).toBe(1);
		const [p] = await db
			.select()
			.from(schema.person)
			.where(and(eq(schema.person.org_id, orgId), eq(schema.person.email, 'finley@example.org')));
		expect(p.first_seen_at).toBeNull();
	});
});
