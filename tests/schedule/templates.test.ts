import { describe, expect, it } from 'vitest';
import { checkTemplate, defaultTemplates, renderTemplate, stripMarks, usable, EMAILS, FILL_INS, MANY_LINE, LINK_FILL_INS } from '../../src/lib/schedule/templates';

const t = (subject: string, body: string) => ({ subject, body });

describe('EMAILS', () => {
	it('every email has a name and its rules: each must fill-in is one it may use, each a known fill-in', () => {
		for (const [key, e] of Object.entries(EMAILS)) {
			expect(e.name.trim(), key).not.toBe('');
			expect(e.may.length, key).toBeGreaterThan(0);
			for (const f of e.may) expect(FILL_INS, `${key} may ${f}`).toContain(f);
			for (const f of e.must) expect(e.may, `${key} must ${f}`).toContain(f);
			expect(typeof e.bcc, key).toBe('boolean');
		}
		expect(new Set(Object.values(EMAILS).map((e) => e.name)).size).toBe(Object.keys(EMAILS).length);
		// A spot opened up and Lost link are gone.
		for (const key of ['ask', 'lost-link', 'reminder-confirmed', 'reminder-place', 'runner', 'free']) {
			expect(key in EMAILS).toBe(false);
		}
		expect(EMAILS.link.name).toBe('Your scheduling link');
		expect(MANY_LINE).toEqual(['shift', 'new shift', 'schedule', 'personal note']);
		for (const f of LINK_FILL_INS) expect(FILL_INS).toContain(f);
	});
});

describe('checkTemplate', () => {
	it('is missing and red for no template', () => {
		expect(checkTemplate('booked', null)).toMatchObject({ kind: 'missing', tone: 'red' });
	});
	it('is blank for an empty subject or body', () => {
		expect(checkTemplate('link', t('', 'Hi {your link}')).kind).toBe('blank');
		expect(checkTemplate('link', t('Hello', '  \n ')).kind).toBe('blank');
	});
	it('names an unknown fill-in', () => {
		expect(checkTemplate('link', t('Hi', 'Hi {frist name} {your link}'))).toMatchObject({ kind: 'unknown', fillIn: 'frist name', tone: 'red' });
		expect(checkTemplate('link', t('Hi', 'Hi {} {your link}')).kind).toBe('unknown');
		expect(checkTemplate('link', t('Hi', 'Hi { {your link}')).kind).toBe('unknown');
		expect(checkTemplate('link', t('Hi', 'Hi } {your link}')).kind).toBe('unknown');
	});
	it('finds a fill-in that does not fit', () => {
		expect(checkTemplate('week', t('Hi', '{schedule} {your link}'))).toMatchObject({ kind: 'unfit', fillIn: 'your link' });
		expect(checkTemplate('week', t('Hi {first name}', '{schedule}'))).toMatchObject({ kind: 'unfit', fillIn: 'first name' });
		expect(checkTemplate('welcome', t('Hi', '{shift} {your link}'))).toMatchObject({ kind: 'unfit', fillIn: 'shift' });
	});
	it('refuses a many-line fill-in in a subject', () => {
		expect(checkTemplate('booked', t('At {shift}', 'x'))).toMatchObject({ kind: 'subject-lines', fillIn: 'shift', tone: 'red' });
	});
	it('needs the link', () => {
		expect(checkTemplate('welcome', t('Hi', 'Hi {first name}'))).toMatchObject({ kind: 'needs', fillIn: 'your link', tone: 'red' });
	});
	it('the merged reminder may use either link, and needs neither (2026-12-09)', () => {
		expect(checkTemplate('reminder', t('Hi', 'Hi {first name}')).tone).toBe('green');
		expect(checkTemplate('reminder', t('See you tomorrow at {place}', 'Hi {first name}\n{shift}\nPlans changed? {your link}')).tone).toBe('green');
		expect(checkTemplate('reminder', t('Tomorrow at {start time}', 'Yes or no: {yes or no link}\n{your link}')).tone).toBe('green');
	});
	it('holds bracketed lines, amber', () => {
		const c = checkTemplate('booked', t('Hi', 'Hi {first name}\n[one]\n[two] more'));
		expect(c).toMatchObject({ kind: 'held', held: 2, tone: 'amber' });
		expect(usable(c)).toBe(true);
	});
	it('a personal note fits the Welcome email only, and never a subject (2026-12-27)', () => {
		expect(checkTemplate('welcome', t('s', '{personal note} {your link}')).kind).toBe('ok');
		expect(checkTemplate('welcome', t('{personal note}', '{your link}'))).toMatchObject({ kind: 'subject-lines', fillIn: 'personal note' });
		expect(checkTemplate('booked', t('s', '{personal note}'))).toMatchObject({ kind: 'unfit', fillIn: 'personal note' });
	});
	it('is ok otherwise, green', () => {
		const c = checkTemplate('booked', t("You're booked: {place}", 'Hi {first name}\n{shift}'));
		expect(c).toMatchObject({ kind: 'ok', tone: 'green' });
		expect(usable(c)).toBe(true);
		expect(usable(checkTemplate('booked', null))).toBe(false);
	});
	it('follows the order of precedence', () => {
		expect(checkTemplate('week', t('{shift}', '{frist}')).kind).toBe('unknown');
	});
	it('the Runner fill-ins and {long date}, which only A spot opened up used, are gone', () => {
		expect(checkTemplate('welcome', t('s', '{sheets} {your link}'))).toMatchObject({ kind: 'unknown', fillIn: 'sheets' });
		expect(checkTemplate('booked', t('s', '{long date}'))).toMatchObject({ kind: 'unknown', fillIn: 'long date' });
	});
	it("the reminder's default keeps Plans changed? and has no yes or no line (2026-12-10)", () => {
		const r = defaultTemplates('Made-up Group').reminder;
		expect(r.body).toContain('Plans changed? Tap here: {your link}');
		expect(r.body).not.toContain('{yes or no link}');
		expect(r.body).not.toContain('Can you still make it');
	});
	it('ignores case and end spaces', () => {
		expect(checkTemplate('booked', t('Hi', 'Hi { First Name }')).kind).toBe('ok');
	});
});

describe('renderTemplate', () => {
	it('puts values in once and never again', () => {
		const r = renderTemplate(t('At {place}', 'Hi {first name}, {place}'), { 'first name': '{place}', place: 'Fixture Park' });
		expect(r).toEqual({ subject: 'At Fixture Park', body: 'Hi {place}, Fixture Park' });
	});
	it('normalizes names', () => {
		expect(renderTemplate(t('s', 'Hi { First Name }'), { 'first name': 'Jordan' })?.body).toBe('Hi Jordan');
	});
	it('takes a line out when its value is null', () => {
		const r = renderTemplate(t('s', 'A\n\n{with line}\n\nB'), { 'with line': null });
		expect(r?.body).toBe('A\n\nB');
	});
	it('keeps [bracket] lines in lines as held, out of the body', () => {
		const r = renderTemplate(t('s', 'A\n[Dennis, add this]\nB'), {});
		expect(r?.body).toBe('A\nB');
		expect(r?.lines).toContainEqual({ text: '[Dennis, add this]', held: true });
	});
	it('has no double blank lines or blank ends', () => {
		const r = renderTemplate(t('s', '\n\nA\n\n\n\nB\n\n'), {});
		expect(r?.body).toBe('A\n\nB');
	});
	it('trims a subject to one line', () => {
		expect(renderTemplate(t('  A {place}\nmore ', 'x'), { place: 'Park' })?.subject).toBe('A Park more');
	});
	it('returns null when a used link has no value', () => {
		expect(renderTemplate(t('s', 'Go: {your link}'), { 'your link': null })).toBeNull();
		expect(renderTemplate(t('s', 'Go: {your link}'), {})).toBeNull();
		expect(renderTemplate(t('s', 'Go: {your link}'), { 'your link': 'x.example/v/1' })?.body).toBe('Go: x.example/v/1');
	});
	it('reads only values it was given, never inherited ones', () => {
		const r = renderTemplate(t('Hi {constructor}', 'A\n{toString}\n{__proto__}\nB'), {});
		expect(r).toEqual({ subject: 'Hi', body: 'A\nB' });
	});
	it('strips formatting marks while keeping snake_case, links, emails, bullets, and fill-in symbols', () => {
		expect(
			stripMarks('Hi **there**, _please_ read snake_case 5 \\* 3 \\_x\\_ https://forms.gle/a_b_c first_last@example.com')
		).toBe('Hi there, please read snake_case 5 * 3 _x_ https://forms.gle/a_b_c first_last@example.com');
		expect(stripMarks('Tap **https://forms.gle/abc_def** now and see _https://x.com/a_ ok')).toBe(
			'Tap https://forms.gle/abc_def now and see https://x.com/a ok'
		);
		expect(stripMarks('(_https://x.com/a_) and _**https://x.com/b**_')).toBe(
			'(https://x.com/a) and https://x.com/b'
		);
		const r = renderTemplate(
			t('**Update**: {place}', 'Hi **{first name}**.\n\n- Bring _water_\n- Visit https://example.com/x?y=**z**\n\nWrite first_last@example.com.'),
			{ 'first name': 'A*B <Co> & Sons', place: 'Fixture_Park' }
		);
		expect(r).toEqual({
			subject: 'Update: Fixture_Park',
			body: 'Hi A*B <Co> & Sons.\n\n- Bring water\n- Visit https://example.com/x?y=**z**\n\nWrite first_last@example.com.'
		});
	});
});
