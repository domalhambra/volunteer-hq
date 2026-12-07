import { EMAILS, type TemplateKey } from '../../src/lib/schedule/templates';

export const KEYS = Object.keys(EMAILS) as TemplateKey[];
/** Made-up words for one email: every must-have fill-in once. */
export const bodyOf = (key: TemplateKey) => `Made-up words for ${key}.\n` + EMAILS[key].must.map((n) => `{${n}}`).join('\n');
export const subjectOf = (key: TemplateKey) => `Made-up subject for ${key}`;

export const templatesGrid = (skip: TemplateKey[] = []) => [
	['What', 'Notes', 'Words'],
	...KEYS.filter((k) => !skip.includes(k)).flatMap((k) => [
		[`${k} subject`, 'note', subjectOf(k)],
		[`${k} email`, 'note', bodyOf(k)]
	])
];

