import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));

import * as call from '../../src/routes/(app)/people/[key]/call/+page.server';
import callPage from '../../src/routes/(app)/people/[key]/call/+page.svelte';
import * as peopleRoute from '../../src/routes/(app)/people/+page.server';
import peoplePage from '../../src/routes/(app)/people/+page.svelte';

type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const AVERY = 'email:avery@example.org';
const BLAKE = 'email:blake@example.org';
const text = (body: string) => body.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2025-12-03T15:00:00Z'));
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
	await db.delete(schema.booking).where(eq(schema.booking.org_id, orgId));
	await db.update(schema.person).set({ is_new: true }).where(eq(schema.person.source_key, AVERY));
	await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
	return () => vi.useRealTimers();
});

const event = (key: string, form?: Record<string, string>) => eventFor(db, orgId, { path: `/people/${key}/call`, params: { key }, form });
const page = async (key = AVERY) => {
	const e = await event(key);
	return render(callPage as never, { props: { data: await call.load(e as never), form: null } as never }).body;
};

describe('the call page', () => {
	test('shows the number, the script and the outcomes', async () => {
		const body = await page();
		const t = text(body);
		expect(t).toContain('Calling a new volunteer');
		expect(t).toContain('Call Avery Example');
		expect(body).toContain('href="tel:2025550101"');
		expect(body).toContain('href="sms:2025550101"');
		expect(t).toContain('Hi Avery, this is the organizer with Made-up Group.');
		for (const label of ['We talked', 'Said yes', 'Left a message', 'No answer', "Can't help now"]) expect(t).toContain(label);
		expect(t).toContain('If you text instead');
		expect(t).toContain("One tap writes down today's date on Avery's history.");
		expect(t).toContain('Copy the text');
		expect(t).toContain('I texted');
		expect(t).toContain('What Avery told the group: Free Thu, Fri mornings');
		expect(t).not.toContain('Will go to');
		expect(t).not.toContain('Told you');
	});

	test('posting Said yes logs a talk and goes to the booking screen', async () => {
		const r = await outcome(async () => call.actions.outcome(await event(AVERY, { kind: 'said-yes' }) as never));
		expect(r.thrown).toMatchObject({ status: 303, location: `/book?person=${encodeURIComponent(AVERY)}&from=${encodeURIComponent(`/people/${encodeURIComponent(AVERY)}`)}` });
		const lines = await db.select().from(schema.contact).where(eq(schema.contact.person_key, AVERY));
		expect(lines).toHaveLength(1);
		expect(lines[0].kind).toBe('talked');
	});

	test('I texted logs a text and goes back to the person page', async () => {
		const r = await outcome(async () => call.actions.outcome(await event(AVERY, { kind: 'texted' }) as never));
		expect(r.thrown).toMatchObject({ status: 303, location: `/people/${encodeURIComponent(AVERY)}` });
		expect((await db.select().from(schema.contact))[0].kind).toBe('texted');
	});

	test('a kind that is not offered writes nothing', async () => {
		const r = await outcome(async () => call.actions.outcome(await event(AVERY, { kind: 'nonsense' }) as never));
		expect(r.returned).toMatchObject({ status: 400 });
		expect(await db.select().from(schema.contact)).toHaveLength(0);
	});

	test('a person who is not new goes to the person page', async () => {
		const r = await outcome(async () => call.load((await event(BLAKE)) as never));
		expect(r.thrown).toMatchObject({ status: 303, location: `/people/${encodeURIComponent(BLAKE)}` });
	});

	test('a member with a name signs the script with it', async () => {
		const e = (await event(AVERY)) as { locals: { member: { name?: string } } };
		e.locals.member.name = 'Dana';
		const data = (await call.load(e as never)) as unknown as { script: string };
		expect(data.script).toContain('this is Dana with Made-up Group');
	});

	test('before the move it only says where to log the call', async () => {
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		const t = text(await page());
		expect(t).not.toContain('Left a message');
		expect(t).toContain('type the Status, Last contact and Next step on the People tab');
	});
});

describe('the call outcome by mode', () => {
	const post = async () => outcome(async () => call.actions.outcome((await event(AVERY, { kind: 'no-answer' })) as never));
	test('synced logs the call', async () => {
		await db.update(schema.org).set({ mode: 'synced' }).where(eq(schema.org.id, orgId));
		expect(text(await page())).toContain('Left a message');
		expect((await post()).thrown).toMatchObject({ status: 303 });
		expect(await db.select().from(schema.contact)).toHaveLength(1);
	});
	test('mirror answers 403 and writes nothing', async () => {
		await db.update(schema.org).set({ mode: 'mirror' }).where(eq(schema.org.id, orgId));
		expect((await post()).thrown).toMatchObject({ status: 403 });
		expect(await db.select().from(schema.contact)).toHaveLength(0);
	});
});

describe('Call and Text on People', () => {
	const people = async () => {
		const e = await eventFor(db, orgId, { path: '/people?show=all' });
		return render(peoplePage as never, { props: { data: await peopleRoute.load(e as never), form: null } as never }).body;
	};
	test('a new person opens the call page; anyone else keeps tel: and sms:', async () => {
		const body = await people();
		expect(body).toContain(`href="/people/${encodeURIComponent(AVERY)}/call?from=%2Fpeople" data-job`);
		expect(body).toContain(`href="/people/${encodeURIComponent(AVERY)}/call?from=%2Fpeople#text" data-job`);
		expect(body).not.toMatch(/href="(tel|sms):[^"]*" data-job/);
		expect(body).toContain('href="tel:2025550102"');
		expect(body).toContain('href="sms:2025550102"');
	});
});
