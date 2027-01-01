import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/emails/booked'),
		data: {},
		state: {}
	}
}));
import { eq } from 'drizzle-orm';
import * as schema from '../../src/lib/server/db/schema';
import { forOrg } from '../../src/lib/server/db/scope';
import { seedNewLook } from '../../src/lib/server/devNewLook';
import { emailDetailPage, emailHistoryPage, emailsPage } from '../../src/lib/server/next/emails';
import { applyRead } from '../../src/lib/server/mirror/store';
import { EMAIL_TEMPLATES_TAB } from '../../src/lib/server/sync/outbox';
import { readWorkbook } from '../../src/lib/workbook/read';
import {
	docToMarks,
	formatEmailBody,
	isHeldLine,
	marksToDoc,
	renderEmailPreview,
	runsToSubjectMarks,
	stripEmailMarks,
	subjectMarksToRuns,
	type EmailDoc
} from '../../src/lib/next/emails/model';
import EmailSteps from '../../src/lib/next/emails/EmailSteps.svelte';
import EmailEditor from '../../src/lib/next/emails/EmailEditor.svelte';
import EmailHistory from '../../src/lib/next/emails/EmailHistory.svelte';
import { defaultTemplates, EMAILS, type TemplateKey } from '../../src/lib/schedule/templates';
import { bodyOf, KEYS, subjectOf, templatesGrid } from '../fixtures/emailTemplates';
import { makeWorkbook } from '../fixtures/workbook';
import { testDb } from '../helpers/db';

const WELCOME_CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');

type CoreFormatter = {
	emailFormat(template: string, valueOf: (name: string) => string | undefined): { text: string; html: string };
	emailStripMarks(text: string): string;
};

function loadCore(): CoreFormatter {
	const ctx = vm.createContext({ console: { log: () => {} } });
	vm.runInContext(WELCOME_CORE, ctx, { filename: 'Core.js' });
	return ctx as unknown as CoreFormatter;
}

const core = loadCore();

const SAMPLE_VALUES: Record<string, string> = {
	'first name': 'Jordan',
	shift: 'Saturday, Jan 16\n1 to 3 pm\nElm Street Library\n100 Example St NW',
	place: 'Elm Street Library',
	date: 'Saturday, Jan 16',
	day: 'Saturday',
	time: '1 to 3 pm',
	'start time': '1 pm',
	when: 'on Saturday',
	'your link': 'https://volunteer.example.org/v/jordan',
	'yes or no link': 'https://volunteer.example.org/v/jordan',
	'form link': 'https://forms.example.org/onboarding',
	'sheets link': 'https://volunteer.example.org/v/jordan/sheets',
	'report link': 'https://volunteer.example.org/v/jordan/report',
	'sheets line': 'Pick up your sheets at the campaign office on Friday, Jan 15.',
	'with line': 'You will be with Robin.',
	'old shift': 'Elm Street Library, Saturday, Jan 16, 1 to 3 pm',
	'new shift': 'Now you are at:\n\nSaturday, Jan 16\n3 to 5 pm\nElm Street Library\n100 Example St NW',
	week: 'Jan 18 to Jan 24',
	schedule: 'Monday, Jan 18\n  Elm Street Library, 1 to 3 pm: Jordan'
};

describe('email document model and marks round-trip', () => {
	it('every default template survives marks -> model -> marks without one changed character', () => {
		const defaults = defaultTemplates('Made-up Campaign');
		for (const key of Object.keys(EMAILS) as TemplateKey[]) {
			const t = defaults[key];
			expect(runsToSubjectMarks(subjectMarksToRuns(t.subject)), `${key} subject`).toBe(t.subject);
			expect(docToMarks(marksToDoc(t.body)), `${key} body`).toBe(t.body);
		}
	});

	it('every fixture template survives marks -> model -> marks without one changed character', () => {
		for (const key of KEYS) {
			const subject = subjectOf(key);
			const body = bodyOf(key);
			expect(runsToSubjectMarks(subjectMarksToRuns(subject)), `${key} fixture subject`).toBe(subject);
			expect(docToMarks(marksToDoc(body)), `${key} fixture body`).toBe(body);
		}
	});

	it('keeps [bracketed] organizer note lines whole and omits them from volunteer preview', () => {
		const body = 'Hi {first name}.\n\n[Add the campaign phone number before turning this on.]\n\nSee you soon.';
		const doc = marksToDoc(body);
		expect(doc.blocks).toHaveLength(3);
		expect(doc.blocks[1]).toEqual({ kind: 'note', raw: '[Add the campaign phone number before turning this on.]' });
		expect(docToMarks(doc)).toBe(body);
		expect(isHeldLine('[Add note]')).toBe(true);
		expect(isHeldLine('Visit [our page](https://example.org) today.')).toBe(false);

		const preview = renderEmailPreview('Hello {first name}', body, SAMPLE_VALUES);
		expect(preview.heldCount).toBe(1);
		expect(preview.text).not.toContain('Add the campaign phone number');
		expect(preview.html).not.toContain('Add the campaign phone number');
	});

	it('survives model -> marks -> model for bold, italic, bold+italic, bullets, links, fill-ins, and literal marks', () => {
		const docs: EmailDoc[] = [
			{
				blocks: [
					{
						kind: 'p',
						lines: [
							[
								{ kind: 'text', text: 'Hi ' },
								{ kind: 'fill', name: 'first name', bold: true },
								{ kind: 'text', text: ', bring ' },
								{ kind: 'text', text: 'two pens', bold: true },
								{ kind: 'text', text: ' and ' },
								{ kind: 'text', text: 'water', italic: true },
								{ kind: 'text', text: '.' }
							]
						]
					},
					{
						kind: 'p',
						lines: [
							[
								{ kind: 'text', text: 'Very important', bold: true, italic: true },
								{ kind: 'text', text: ' note with snake_case and 5 * 3 and literal **stars** and _underscores_.' }
							]
						]
					},
					{
						kind: 'li',
						runs: [
							{ kind: 'text', text: 'Open ' },
							{ kind: 'link', runs: [{ kind: 'text', text: 'your volunteer page' }], address: '{your link}' }
						]
					},
					{
						kind: 'li',
						runs: [
							{ kind: 'text', text: 'Check ' },
							{ kind: 'link', runs: [{ kind: 'text', text: 'the schedule', bold: true }], address: 'https://example.org/shifts' },
							{ kind: 'text', text: ' before ' },
							{ kind: 'fill', name: 'date' },
							{ kind: 'text', text: '.' }
						]
					},
					{ kind: 'note', raw: '[Organizer reminder: update location hours.]' },
					{
						kind: 'p',
						lines: [
							[{ kind: 'text', text: 'Thanks,' }],
							[{ kind: 'text', text: 'Made-up Campaign' }]
						]
					}
				]
			}
		];

		for (const doc of docs) {
			const marks = docToMarks(doc);
			const roundTripped = marksToDoc(marks);
			expect(roundTripped).toEqual(doc);
		}
	});

	it('formatEmailBody and stripEmailMarks produce the exact same output as Core.js emailFormat and emailStripMarks', () => {
		const cases = [
			'Hi **{first name}**.\n\nSee _this_, now and (_that_).\n\nfirst_name and snake_case',
			'- Bring water\n- Wear comfortable shoes\n- Smile **often**',
			'5 \\* 3 and \\_x\\_',
			'Tap **https://forms.gle/abc_def** now and (_https://x.com/a_) and _**both**_.',
			'Open [your page]({your link}) or write [Maya](maya@example.org) or [**the map**](https://example.org/map).',
			'Your shift:\n{shift}\n\n- {shift}\n- Bring a pen',
			...Object.values(defaultTemplates('Made-up Campaign')).map((t) => t.body)
		];

		const valueOf = (n: string) => SAMPLE_VALUES[n];
		for (const body of cases) {
			const mine = formatEmailBody(body, valueOf);
			const theirs = core.emailFormat(body, valueOf);
			expect(mine).toEqual(theirs);
		}

		const subjects = [
			'**Important**: {place} on _Saturday_',
			'See [your page]({your link}) for {date}',
			'5 \\* 3 and \\_note\\_',
			...Object.values(defaultTemplates('Made-up Campaign')).map((t) => t.subject)
		];
		for (const s of subjects) {
			expect(stripEmailMarks(s)).toBe(core.emailStripMarks(s));
		}
	});
});

describe('Emails page, detail loader, and Email History', () => {
	it('loads the 5 spreadsheet step emails on the 8-step rail plus Email Blast', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const data = await emailsPage(db, org);

		expect(data.blast.key).toBe('generic-link');
		expect(data.blast.isBlast).toBe(true);
		const stepKeys = data.boxes.flatMap((b) => [...b.inside, ...b.after].map((e) => e.key));
		expect(stepKeys).toEqual(['welcome', 'booked-scheduled', 'booked', 'reminder', 'report']);
		expect(data.historyCount).toBeGreaterThan(0);
	});

	it('reads modes from email_template (not import_row) and renders plain mode tags and note', async () => {
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);

		// Seeded preview modes: welcome Send, booked (+ booked-scheduled) Send, reminder Draft, report Off.
		const seeded = await emailsPage(db, org);
		const seededByKey = new Map(seeded.boxes.flatMap((b) => [...b.inside, ...b.after]).map((e) => [e.key, e]));
		expect(seededByKey.get('welcome')?.mode).toBe('send');
		expect(seededByKey.get('welcome')?.modeLabel).toBe('Sends on Its Own');
		expect(seededByKey.get('welcome')?.modeNote).toBe('Changed on the Email templates tab of the spreadsheet.');
		expect(seededByKey.get('booked')?.mode).toBe('send');
		expect(seededByKey.get('booked')?.modeLabel).toBe('Sends on Its Own');
		expect(seededByKey.get('booked-scheduled')?.mode).toBe('send');
		expect(seededByKey.get('booked-scheduled')?.modeLabel).toBe('Sends on Its Own');
		expect(seededByKey.get('reminder')?.mode).toBe('draft');
		expect(seededByKey.get('reminder')?.modeLabel).toBe('Saves a Draft in Gmail');
		expect(seededByKey.get('report')?.mode).toBe('off');
		expect(seededByKey.get('report')?.modeLabel).toBe('Switched Off');
		expect(seededByKey.get('report')?.modeNote).toBe('Changed on the Email templates tab of the spreadsheet.');

		// Mirroring a workbook populates email_template.mode directly; missing/unknown mode says "Set in the spreadsheet".
		const grid = [
			...templatesGrid(),
			['welcome mode', '', 'Off'],
			['booked mode', '', 'Draft'],
			['reminder mode', '', 'Send']
		];
		const parsed = readWorkbook(makeWorkbook({ [EMAIL_TEMPLATES_TAB]: grid as never }));
		if (!parsed.ok) throw new Error('expected workbook parse');
		await applyRead(db, orgId, parsed, new Date('2027-01-14T09:00:00-05:00'));

		const fromWb = await emailsPage(db, org);
		const byKey = new Map(fromWb.boxes.flatMap((b) => [...b.inside, ...b.after]).map((e) => [e.key, e]));
		expect(byKey.get('welcome')?.mode).toBe('off');
		expect(byKey.get('welcome')?.modeLabel).toBe('Switched Off');
		expect(byKey.get('booked')?.mode).toBe('draft');
		expect(byKey.get('booked')?.modeLabel).toBe('Saves a Draft in Gmail');
		expect(byKey.get('booked-scheduled')?.mode).toBe('draft');
		expect(byKey.get('reminder')?.mode).toBe('send');
		expect(byKey.get('reminder')?.modeLabel).toBe('Sends on Its Own');
		expect(byKey.get('report')?.mode).toBe('unknown');
		expect(byKey.get('report')?.modeLabel).toBe('Set in the spreadsheet');
		expect(byKey.get('report')?.modeNote).toBe('Changed on the Email templates tab of the spreadsheet.');

		const detail = await emailDetailPage(db, org, 'report');
		expect(detail?.email.mode).toBe('unknown');
		expect(detail?.email.modeLabel).toBe('Set in the spreadsheet');
		expect(detail?.email.modeNote).toBe('Changed on the Email templates tab of the spreadsheet.');
	});

	it('emailDetailPage offers only allowed fill-ins for each email key and returns null for unknown keys', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		expect(await emailDetailPage(db, org, 'not-a-real-email')).toBeNull();

		for (const key of Object.keys(EMAILS) as TemplateKey[]) {
			const detail = await emailDetailPage(db, org, key);
			expect(detail, key).not.toBeNull();
			expect(detail!.fillIns.map((f) => f.key)).toEqual([...EMAILS[key].may, ...(key === 'generic-link' ? ['your link'] : [])]);
			expect(detail!.fillIns.filter((f) => f.required).map((f) => f.key)).toEqual(EMAILS[key].must);
		}
	});

	it('emailHistoryPage reads People Email Status and Shifts Emails sent and skips non-email No report chips', async () => {
		const db = await testDb();
		const { org, orgId } = await seedNewLook(db);
		// Add a `No report` chip to one booking to verify it is excluded from Email History
		const [firstBooking] = await forOrg(db, orgId).select(schema.booking);
		await forOrg(db, orgId).update(
			schema.booking,
			{ emails_sent: 'Confirmation, No report' },
			eq(schema.booking.id, firstBooking.id)
		);

		const history = await emailHistoryPage(db, org);
		expect(history.total).toBeGreaterThan(20);
		expect(history.rows.some((r) => r.source === 'People' && r.emailKey === 'welcome')).toBe(true);
		expect(history.rows.some((r) => r.source === 'Shifts' && r.emailKey === 'booked')).toBe(true);
		expect(history.rows.some((r) => r.record.toLowerCase() === 'no report')).toBe(false);
	});

	it('SSR renders EmailSteps, EmailEditor (no-JS fallback), and EmailHistory cleanly with no Send button', async () => {
		const db = await testDb();
		const { org } = await seedNewLook(db);
		const pageData = await emailsPage(db, org);
		const detail = (await emailDetailPage(db, org, 'booked'))!;
		const history = await emailHistoryPage(db, org);

		const stepsHtml = render(EmailSteps, { props: { boxes: pageData.boxes } }).body;
		expect(stepsHtml).toContain('Edit the Email');
		expect(stepsHtml).toContain('Welcome Email');
		expect(stepsHtml).toContain('You’re Booked (With Sheets)');
		expect(stepsHtml).not.toMatch(/<button[^>]*>\s*Send\b/i);

		const editorHtml = render(EmailEditor, {
			props: {
				email: detail.email,
				fillIns: detail.fillIns,
				exampleValues: detail.exampleValues,
				exampleVolunteer: detail.exampleVolunteer,
				fromLine: detail.fromLine
			}
		}).body;
		// Without JS: renders plain subject input and body textarea with mark instructions
		expect(editorHtml).toContain('name="subject"');
		expect(editorHtml).toContain('name="body"');
		expect(editorHtml).toContain('**bold**');
		expect(editorHtml).toContain('Every “You’re booked (with sheets)” email sent from now on uses these words.');
		expect(editorHtml).not.toMatch(/<button[^>]*>\s*Send\b/i);

		const historyHtml = render(EmailHistory, { props: { data: history } }).body;
		expect(historyHtml).toContain('The date, time, and words of a sent email are not saved.');
		expect(historyHtml).toContain('Every Email');
		expect(historyHtml).not.toMatch(/<button[^>]*>\s*Send\b/i);

		expect(stepsHtml).toContain('Sends on Its Own');
		expect(stepsHtml).toContain('Saves a Draft in Gmail');
		expect(stepsHtml).toContain('Switched Off');
		expect(stepsHtml).toContain('Changed on the Email templates tab of the spreadsheet.');
		expect(stepsHtml).toContain('Within five minutes after a volunteer is booked');
	});
});
