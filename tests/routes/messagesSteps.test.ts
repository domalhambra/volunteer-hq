import { beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import * as schema from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { seededGroup, WED_EVENING } from '../helpers/seed';
import { eventFor, outcome } from '../helpers/event';

const held = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/server/db/client', () => ({ getDb: () => held.db }));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/messages'), state: {} } }));

import * as home from '../../src/routes/(app)/messages/+page.server';
import HomePage from '../../src/routes/(app)/messages/+page.svelte';
import * as step from '../../src/routes/(app)/messages/[step=step]/+page.server';
import StepPage from '../../src/routes/(app)/messages/[step=step]/+page.svelte';
import * as tomorrow from '../../src/routes/(app)/messages/tomorrow/+page.server';
import TomorrowPage from '../../src/routes/(app)/messages/tomorrow/+page.svelte';
import * as link from '../../src/routes/(app)/messages/link/+page.server';
import * as layout from '../../src/routes/(app)/+layout.server';
import Layout from '../../src/routes/(app)/+layout.svelte';
import { params } from '../../src/params';
import { togetherNames } from '../../src/lib/schedule/steps';
import { personToken } from '../../src/lib/server/app/tokens';
import { controls } from '../helpers/html';

// The made-up workbook only. On Wednesday evening, Dec 3, two reminders wait for
// Thursday: Avery at Example Market (9 am) and Casey at Sample Library (7:30 pm).
type Db = Awaited<ReturnType<typeof testDb>>;
let db: Db;
let orgId: string;
const AVERY = 'reminder:booking:email:avery@example.org|shift:place:example market:2025-12-04:09:00-12:00';
const CASEY = 'reminder:booking:email:casey@example.org|shift:place:sample library:2025-12-04:19:30-20:30';

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(WED_EVENING);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	db = await testDb();
	held.db = db;
	orgId = await seededGroup(db);
});

const text = (html: string) =>
	html
		.replace(/<!--[^>]*-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#39;|&rsquo;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();
const unescape = (s: string) => s.replace(/&amp;/g, '&');
const primaries = (html: string) =>
	[...html.matchAll(/<(a|button)[^>]*class="key key-primary"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => ({
		tag: m[0],
		words: text(m[2])
	}));
const drawHome = async (path = '/messages') => {
	const data = (await home.load((await eventFor(db, orgId, { path })) as never)) as Record<string, unknown>;
	return render(HomePage as never, { props: { data: { frame: {}, ...data }, form: null } as never }).body;
};
const stepData = async (slug: string, query = '') =>
	(await step.load((await eventFor(db, orgId, { path: `/messages/${slug}${query}`, params: { step: slug } })) as never)) as Record<string, unknown>;
const drawStep = async (slug: string, query = '') =>
	render(StepPage as never, { props: { data: { frame: {}, ...(await stepData(slug, query)) }, form: null } as never }).body;
const at = (about: string) => `?at=${encodeURIComponent(about)}`;

describe('the step matcher', () => {
	test('takes the four slugs and nothing else', () => {
		const ok = (s: string) => !(params.step['~standard'].validate(s) as { issues?: unknown }).issues;
		for (const s of ['before', 'confirm', 'remind', 'after']) expect(ok(s)).toBe(true);
		for (const s of ['link', 'tomorrow', 'Remind', '']) expect(ok(s)).toBe(false);
	});
});

describe('the step home', () => {
	test('lists the four steps in order, with the count and who is next', async () => {
		const t = text(await drawHome());
		const names = [
			'Before Booking: Send Onboarding Form, Ask About Sheets',
			'Confirmation: After Booking',
			'Reminder: The Day Before',
			'After-Shift: How Did It Go?'
		];
		const where = names.map((n) => t.indexOf(n));
		for (const w of where) expect(w).toBeGreaterThan(-1);
		expect([...where].sort((a, b) => a - b)).toEqual(where);
		expect(t).toContain('Messages to send');
		expect(t).toContain('Pick a step. You send one email at a time.');
		expect(t).toContain('Reminder: The Day Before 2 to send Next: Avery. Send before 8 pm today.');
	});

	test('an empty step says All sent and is not a link; a step with emails is', async () => {
		const html = await drawHome();
		expect(text(html)).toContain('Confirmation: After Booking All sent');
		expect(html).toContain('href="/messages/remind"');
		for (const s of ['before', 'confirm', 'after']) expect(html).not.toContain(`href="/messages/${s}"`);
	});

	test('the next one due soon is amber', async () => {
		const data = (await home.load((await eventFor(db, orgId, { path: '/messages' })) as never)) as { steps: { slug: string; next: { name: string; soon: boolean } | null }[] };
		expect(data.steps.find((s) => s.slug === 'remind')?.next).toMatchObject({ name: 'Avery', soon: true });
		expect(text(await drawHome())).toMatch(/Next: Avery\./);
	});

	test('one quiet line holds the other emails, and the top has no keys', async () => {
		const html = await drawHome();
		const t = text(html);
		expect(t).toContain("Other emails: Write the week's email · Tomorrow as a text");
		expect(html).toContain('href="/week/email"');
		expect(unescape(html)).not.toContain('/people/ask-free');
		expect(html).toContain('href="/messages/tomorrow"');
		expect(t).not.toContain('Write an ask-who-is-free email');
		expect(primaries(html)).toEqual([]);
	});

	test('Sent today lists my mark with Undo, and Undo puts it back', async () => {
		const sent = await outcome(async () =>
			home.actions.sent(await eventFor(db, orgId, { form: { about: AVERY, kind: 'reminder', person: 'email:avery@example.org', back: '/messages/remind' } }))
		);
		expect(sent.thrown).toMatchObject({ status: 303 });
		const html = await drawHome();
		const t = text(html);
		expect(t).toMatch(/Sent today Reminder, to Avery, \d{1,2}(:\d\d)? (am|pm) Undo/);
		expect(t).toContain('Reminder: The Day Before 1 to send Next: Casey.');
		const undo = await outcome(async () => home.actions.undosent(await eventFor(db, orgId, { form: { about: AVERY, back: '/messages' } })));
		expect(undo.thrown).toMatchObject({ status: 303, location: '/messages' });
		expect(text(await drawHome())).toContain('Reminder: The Day Before 2 to send');
	});

	test('Not sending shows only when it holds something, and Bring it back returns the email', async () => {
		expect(text(await drawHome())).not.toContain('Not sending');
		await outcome(async () =>
			home.actions.dismiss(await eventFor(db, orgId, { form: { about: AVERY, kind: 'reminder', person: 'email:avery@example.org', back: '/messages/remind' } }))
		);
		const t = text(await drawHome());
		expect(t).toContain('Not sending · 1');
		expect(t).toContain('Emails you chose not to send in the last 7 days. Bring one back and it goes back in its step.');
		expect(t).toMatch(/Reminder, to Avery, Dec 3 Bring it back/);
		const back = await outcome(async () => home.actions.bringback(await eventFor(db, orgId, { form: { about: AVERY, back: '/messages' } })));
		expect(back.thrown).toMatchObject({ status: 303, location: '/messages' });
		expect(text(await drawHome())).not.toContain('Not sending');
	});
});

describe('one step', () => {
	test('shows the soonest email first, one of n, to the first name', async () => {
		const html = await drawStep('remind');
		const t = text(html);
		expect(t).toContain('All steps');
		expect(t).toContain('Reminder: The Day Before Email 1 of 2');
		expect(t).toContain('To Avery');
		expect(t).toContain('Thu Dec 4, Example Market, 9 am to noon');
		expect(t).toContain('Send before 8 pm today · Confirmed');
		const [p, ...more] = primaries(html);
		expect(more).toEqual([]);
		expect(p.words).toBe('Open in Gmail');
		expect(p.tag).toContain('href="https://mail.google.com/');
		expect(p.tag).toContain('target="_blank"');
		expect(html).toContain('action="/messages?/sent"');
		expect(t).toContain('Sent, next one');
		expect(t).toContain('Subject:');
		expect(t).toContain("Don't send this one");
		expect(t).toContain('Show all 2');
	});

	test('Show all lists every email in the step as a row: due, kind, name, shift, and the keys (checklist S12)', async () => {
		const html = await drawStep('remind');
		const all = text(html.slice(html.indexOf('Show all 2')));
		expect(all).toMatch(/Send before 8 pm today Reminder Avery Thu Dec 4, Example Market, 9 am to noon · Confirmed .*Open in Gmail Sent Dismiss/);
		expect(all).toMatch(/Send before 8 pm today Reminder Casey Thu Dec 4, Sample Library, 7:30 to 8:30 pm · Not confirmed yet/);
		expect(all).toContain('Show the message');
	});

	test('the reminder carries no contact line by default, so nothing waits for Dennis on it', async () => {
		const html = await drawStep('remind');
		const card = html.slice(0, html.indexOf('Show all'));
		expect(text(card)).not.toContain('waits for Dennis');
		expect(text(card)).not.toContain('Questions on the day');
	});

	test('?at= of the second shows email 2 of 2', async () => {
		const t = text(await drawStep('remind', at(CASEY)));
		expect(t).toContain('Email 2 of 2');
		expect(t).toContain('To Casey');
	});

	test('Skip for now links to the next email, and the last wraps to the first', async () => {
		const first = unescape(await drawStep('remind'));
		expect(first).toContain(`href="/messages/remind${at(CASEY)}&skipped=1"`);
		const last = unescape(await drawStep('remind', at(CASEY)));
		expect(last).toContain(`href="/messages/remind${at(AVERY)}&skipped=1"`);
	});

	test('after Skip for now the page says it stays on the list, and nothing is saved', async () => {
		expect(text(await drawStep('remind', at(CASEY)))).not.toContain('Skipped for now');
		const t = text(await drawStep('remind', `${at(CASEY)}&skipped=1`));
		expect(t).toContain('Skipped for now. It stays on the list.');
		expect(t).toContain('Email 2 of 2');
		expect(await db.select().from(schema.message_sent)).toEqual([]);
	});

	test('a stale ?at= shows the first email still waiting (Review Focus 2)', async () => {
		const t = text(await drawStep('remind', at('reminder:booking:gone')));
		expect(t).toContain('Email 1 of 2');
		expect(t).toContain('To Avery');
	});

	test('no email and no phone: says so, and Copy the message is the primary key (Review Focus 1)', async () => {
		await db.update(schema.person).set({ email: null, phone: null }).where(eq(schema.person.source_key, 'email:casey@example.org'));
		const page = await drawStep('remind', at(CASEY));
		const html = page.slice(0, page.indexOf('Show all'));
		const t = text(html);
		expect(t).toContain('To Casey');
		expect(t).toContain('No email or phone on file.');
		expect(primaries(html).map((p) => p.words)).toEqual(['Copy the message']);
		expect(html).not.toContain('sms:');
		expect(t).not.toContain('Open in Gmail');
	});

	test('no email but a phone: an amber line and Text <first> as the primary key', async () => {
		await db.update(schema.person).set({ email: null }).where(eq(schema.person.source_key, 'email:casey@example.org'));
		const html = await drawStep('remind', at(CASEY));
		expect(text(html)).toContain('No email on file. Text Casey at 202 555 0103 instead.');
		const [p, ...more] = primaries(html);
		expect(more).toEqual([]);
		expect(p.words).toBe('Text Casey');
		expect(p.tag).toContain('href="sms:2025550103');
	});

	test('Sent, next one lands back on the step with the next email, and says where Undo is', async () => {
		const html = unescape(await drawStep('remind'));
		const form = html.slice(html.indexOf('action="/messages?/sent"'), html.indexOf('Sent, next one'));
		const back = form.match(/name="back" value="([^"]*)"/)?.[1] ?? '';
		expect(new URL(back, 'http://x').pathname).toBe('/messages/remind');
		const ev = await eventFor(db, orgId, { form: { about: AVERY, kind: 'reminder', person: 'email:avery@example.org', back } });
		const r = await outcome(async () => home.actions.sent(ev));
		expect(r.thrown?.status).toBe(303);
		expect(new URL(r.thrown!.location!, 'http://x').pathname).toBe('/messages/remind');
		const flash = JSON.parse((ev as { cookies: { store: Map<string, string> } }).cookies.store.values().next().value!);
		expect(flash.words).toBe("Marked sent. It is on the person's history. Undo is under Sent today.");
		const t = text(await drawStep('remind', new URL(r.thrown!.location!, 'http://x').search));
		expect(t).toContain('Email 1 of 1');
		expect(t).toContain('To Casey');
		expect(t).not.toContain('Skip for now');
	});

	test('from the last email, Sent, next one lands on the one before it', async () => {
		expect((await stepData('remind', at(CASEY))).back).toBe(`/messages/remind${at(AVERY)}`);
		expect((await stepData('remind')).back).toBe(`/messages/remind${at(CASEY)}`);
	});

	test("Don't send this one posts dismiss with the person and the way back", async () => {
		const html = unescape(await drawStep('remind'));
		const form = html.slice(html.indexOf('action="/messages?/dismiss"'), html.indexOf("Don't send this one") + 30);
		expect(form).toContain('name="person" value="email:avery@example.org"');
		expect(form).toMatch(/name="back" value="\/messages\/remind/);
	});

	test('an empty step says all are sent and offers the next step with emails', async () => {
		const html = await drawStep('confirm');
		const t = text(html);
		expect(t).toContain('Confirmation: After Booking');
		expect(t).toContain('All confirmations are sent.');
		const [p, ...more] = primaries(html);
		expect(more).toEqual([]);
		expect(p.words).toBe('Next: Reminder: The Day Before');
		expect(p.tag).toContain('href="/messages/remind"');
	});

	test('when nothing is left anywhere: You are done for now', async () => {
		for (const [about, person] of [[AVERY, 'email:avery@example.org'], [CASEY, 'email:casey@example.org']])
			await outcome(async () => home.actions.sent(await eventFor(db, orgId, { form: { about, kind: 'reminder', person, back: '/messages/remind' } })));
		const html = await drawStep('remind');
		const t = text(html);
		expect(t).toContain('All reminders are sent.');
		expect(t).toContain('Nothing left to send. You are done for now.');
		expect(primaries(html)).toEqual([]);
		expect(t).toMatch(/Sent today Reminder, to Avery/);
	});

	// Blake joins Avery at Example Market on Thursday, confirmed, booked well before the reminder window.
	const MARKET = 'shift:place:example market:2025-12-04:09:00-12:00';
	const addBlake = () =>
		db.insert(schema.booking).values({ org_id: orgId, source_key: 'booking:blake-market', source_row: 0, person_key: 'email:blake@example.org', shift_key: MARKET, state: 'confirmed' });

	test('two people with email on one shift: the card offers one email together, and Show all has the Bcc fold', async () => {
		await addBlake();
		const html = unescape(await drawStep('remind'));
		const t = text(html);
		expect(t).toMatch(/To (Avery|Blake)/);
		const a = html.match(/<a[^>]*>Or one email to (Avery and Blake|Blake and Avery) together<\/a>/)?.[0] ?? '';
		expect(a).toContain('href="https://mail.google.com/');
		expect(a).toMatch(/bcc=(avery%40example.org%2Cblake%40example.org|blake%40example.org%2Cavery%40example.org)/);
		expect(a).toContain('target="_blank"');
		const all = html.slice(html.indexOf('Show all'));
		const fold = all.slice(all.indexOf('Or one email to'), all.indexOf('Sent marks both') + 120);
		expect(text(fold)).toMatch(/^Or one email to (Avery and Blake|Blake and Avery), in Bcc Bcc: \S+@example.org, \S+@example.org · Subject: .+ Open in Gmail, in Bcc Sent Sent marks both\. It carries no personal links, so nobody gets a yes or no button\./);
		expect(fold).toContain(`name="about" value="reminder-place:${MARKET}"`);
		expect(fold).toContain('name="kind" value="reminder-place"');
		expect(fold).toContain('name="back" value="/messages/remind"');
		// Casey, alone at the library, gets neither.
		const casey = unescape(await drawStep('remind', at(CASEY)));
		expect(casey.slice(0, casey.indexOf('Show all'))).not.toContain('together');
	});

	test('Sent on the place email marks both reminders for that shift', async () => {
		await addBlake();
		const r = await outcome(async () =>
			home.actions.sent(await eventFor(db, orgId, { form: { about: `reminder-place:${MARKET}`, kind: 'reminder-place', person: '', back: '/messages/remind' } }))
		);
		expect(r.thrown).toMatchObject({ status: 303, location: '/messages/remind' });
		const t = text(await drawStep('remind'));
		expect(t).toContain('Email 1 of 1');
		expect(t).toContain('To Casey');
	});

	test('the together names count only people with an email (spec 5.2)', async () => {
		await addBlake();
		await db.insert(schema.booking).values({ org_id: orgId, source_key: 'booking:devon-market', source_row: 0, person_key: 'email:devon@example.org', shift_key: MARKET, state: 'confirmed' });
		await db.update(schema.person).set({ email: null }).where(eq(schema.person.source_key, 'email:devon@example.org'));
		const data = await stepData('remind');
		const names = Object.values(data.togetherNamesOf as Record<string, string>);
		expect(names).toHaveLength(1);
		expect(names[0]).toMatch(/^(Avery and Blake|Blake and Avery)$/);
		expect(text(await drawStep('remind'))).not.toMatch(/Or one email to [^.]*Devon/);
	});

	test('with only one person with an email on the shift, no together link', async () => {
		await addBlake();
		await db.update(schema.person).set({ email: null }).where(eq(schema.person.source_key, 'email:blake@example.org'));
		const html = await drawStep('remind');
		expect(html).not.toContain('together');
		expect(html).not.toContain('in Bcc');
	});

	test('Or one email together names the people on the shift', () => {
		expect(togetherNames(['Rowan', 'Finley'])).toBe('Rowan and Finley');
		expect(togetherNames(['Rowan', 'Finley', 'Sky'])).toBe('Rowan, Finley and Sky');
	});
});

describe('tomorrow as a text', () => {
	test('has the copy block for tomorrow', async () => {
		const data = (await tomorrow.load((await eventFor(db, orgId, { path: '/messages/tomorrow' })) as never)) as Record<string, unknown>;
		const t = text(render(TomorrowPage as never, { props: { data: { frame: {}, ...data }, form: null } as never }).body);
		expect(t).toContain('Tomorrow as a text message');
		expect(t).toContain('Example Market, 9 am to noon');
		expect(t).toContain('All steps');
	});
});

describe('what stays', () => {
	test('/messages?only= still shows the one message', async () => {
		await db.update(schema.org).set({ setup_form_url: 'https://forms.example.org/setup' }).where(eq(schema.org.id, orgId));
		const html = await drawHome(`/messages?only=${encodeURIComponent('setup:email:avery@example.org')}`);
		const t = text(html);
		expect(t).toContain('To Avery');
		expect(t).toContain('I sent it');
		expect(t).not.toContain('Pick a step');
	});

	test('/messages/link still loads', async () => {
		await db.update(schema.org).set({ mode: 'moved' }).where(eq(schema.org.id, orgId));
		const data = (await link.load((await eventFor(db, orgId, { path: `/messages/link?person=${encodeURIComponent('email:avery@example.org')}` })) as never)) as {
			message: { subject: string; body: string; to: string[] };
		};
		const token = await personToken(db, orgId, 'email:avery@example.org');
		expect(data.message.to).toEqual(['avery@example.org']);
		expect(data.message.subject).toBe('Your shifts, in one place');
		expect(data.message.body).toMatch(/^Hi Avery\. This is your scheduling link/);
		expect(data.message.body).toContain(`\n\nhttp://localhost/v/${token}\n\n`);
	});
});

describe('the menu pill', () => {
	// The organizer's count is tests/routes/offersOnce.test.ts.
	test('the layout carries no waiting count for a viewer', async () => {
		const viewer = (await layout.load((await eventFor(db, orgId, { path: '/schedule', role: 'viewer' })) as never)) as { frame: { waiting: number | null } };
		expect(viewer.frame.waiting).toBeNull();
	});

	test('Messages carries a pill with the number waiting, and none at 0', () => {
		const frame = { orgName: 'Made-up Group', who: 'a@example.test', role: 'organizer', mode: 'mirror', petitionOn: true, lastMatched: '', readError: null, toFix: null, workbook: null, flash: null };
		const draw = (waiting: number | null) =>
			render(Layout, { props: { data: { frame: { ...frame, waiting } }, children: createRawSnippet(() => ({ render: () => '<main>page</main>' })) } as never }).body;
		const messagesLink = (waiting: number | null) => controls(draw(waiting)).find((c) => c.attrs.href === '/messages');
		expect(messagesLink(2)?.text).toBe('Messages 2 waiting');
		expect(messagesLink(0)?.text).toBe('Messages');
		expect(messagesLink(null)?.text).toBe('Messages');
	});
});
