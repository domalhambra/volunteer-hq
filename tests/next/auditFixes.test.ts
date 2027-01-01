import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { checkEmail, fillInsOf } from '../../src/lib/next/emails/check';
import { checkTemplate } from '../../src/lib/schedule/templates';

describe('the new pages’ look stays on the new pages', () => {
	test('no shared or new-look style names a class today’s pages use', () => {
		const files = execFileSync('git', ['ls-files', 'src/lib/next', 'src/lib/styles/tokens.css', 'src/routes/(next)'], { encoding: 'utf8' })
			.split('\n')
			.filter((f) => /\.(css|svelte)$/.test(f));
		const old = files.filter((f) => /(?<![\w\])?!.])\.next(?![\w-])/.test(readFileSync(f, 'utf8')));
		expect(old).toEqual([]);
		const today = execFileSync('git', ['ls-files', 'src/lib/components', 'src/lib/styles', 'src/routes/(app)', 'src/routes/(public)', 'src/routes/home'], { encoding: 'utf8' })
			.split('\n')
			.filter((f) => /\.(css|svelte)$/.test(f) && !f.endsWith('tokens.css'));
		// Today's Next day and Next week keys draw their arrow through `.stepper .next`.
		expect(readFileSync('src/lib/styles/materials.css', 'utf8')).toContain('.stepper .next::after');
		for (const f of today) expect(readFileSync(f, 'utf8'), f).not.toContain('new-look');
	});
});

describe('the Email Blast’s own link', () => {
	const words = { subject: 'Hi {first name}', body: 'Pick a shift: {your link}' };
	test('can be used on the new pages, where the spreadsheet’s script fills the link', () => {
		expect(checkEmail('generic-link', words).tone).toBe('green');
		expect(fillInsOf('generic-link')).toContain('your link');
		expect(checkEmail('generic-link', { ...words, body: 'On {date}' }).kind).toBe('unfit');
	});
	test('changes nothing for today’s Messages', () => {
		expect(checkTemplate('generic-link', words).kind).toBe('unfit');
		expect(checkEmail('booked', words)).toEqual(checkTemplate('booked', words));
	});
});
