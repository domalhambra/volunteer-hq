import { describe, expect, it } from 'vitest';
import { checkTemplate, renderTemplate, usable, EMAILS, MANY_LINE, LINK_FILL_INS } from '../../src/lib/schedule/templates';

const t = (subject: string, body: string) => ({ subject, body });

describe('EMAILS', () => {
	it('lists the 13 emails', () => {
		expect(Object.keys(EMAILS)).toHaveLength(13);
		expect(EMAILS.ask.may).not.toContain('with line');
		expect(EMAILS['reminder-place'].bcc).toBe(true);
		expect('free' in EMAILS).toBe(false);
		expect(EMAILS.link.name).toBe('Your scheduling link');
		expect(MANY_LINE).toEqual(['shift', 'new shift', 'schedule']);
		expect(LINK_FILL_INS).toHaveLength(6);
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
		expect(checkTemplate('reminder-place', t('Hi {first name}', 'x'))).toMatchObject({ kind: 'unfit', fillIn: 'first name' });
		expect(checkTemplate('ask', t('Hi', '{with line} {yes or no link}')).kind).toBe('unfit');
	});
	it('refuses a many-line fill-in in a subject', () => {
		expect(checkTemplate('booked', t('At {shift}', 'x'))).toMatchObject({ kind: 'subject-lines', fillIn: 'shift', tone: 'red' });
	});
	it('needs the link', () => {
		expect(checkTemplate('reminder', t('Hi', 'Hi {first name}'))).toMatchObject({ kind: 'needs', fillIn: 'yes or no link', tone: 'red' });
	});
	it('holds bracketed lines, amber', () => {
		const c = checkTemplate('booked', t('Hi', 'Hi {first name}\n[one]\n[two] more'));
		expect(c).toMatchObject({ kind: 'held', held: 2, tone: 'amber' });
		expect(usable(c)).toBe(true);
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
	it('lets ask and runner use {long date}, and runner alone {sheets}', () => {
		expect(checkTemplate('ask', t('s', '{long date} {yes or no link}')).tone).toBe('green');
		expect(checkTemplate('runner', t('s', '{long date} {sheets} {runs link}')).tone).toBe('green');
		expect(checkTemplate('ask', t('s', '{sheets} {yes or no link}'))).toMatchObject({ kind: 'unfit', fillIn: 'sheets' });
		expect(checkTemplate('booked', t('s', '{long date}'))).toMatchObject({ kind: 'unfit', fillIn: 'long date' });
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
	it('puts in {long date} and {sheets}', () => {
		expect(renderTemplate(t('s', 'On {Long Date}, {sheets} sheets'), { 'long date': 'Thursday, December 4', sheets: 'some' })?.body).toBe(
			'On Thursday, December 4, some sheets'
		);
	});
	it('reads only values it was given, never inherited ones', () => {
		const r = renderTemplate(t('Hi {constructor}', 'A\n{toString}\n{__proto__}\nB'), {});
		expect(r).toEqual({ subject: 'Hi', body: 'A\nB' });
	});
});
