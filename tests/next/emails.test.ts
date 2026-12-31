import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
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
import { defaultTemplates, EMAILS, type TemplateKey } from '../../src/lib/schedule/templates';
import { bodyOf, KEYS, subjectOf } from '../fixtures/emailTemplates';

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
