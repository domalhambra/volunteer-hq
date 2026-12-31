/**
 * `checkTemplate` for the new Emails pages. The Email Blast is sent by the
 * spreadsheet's own script, which fills each volunteer's scheduling link as well as the first
 * name (`BLAST_ALLOWED_FILL_INS`). Today's Messages page sends the same words by copy
 * and paste with no link to fill, so its rule in `templates.ts` stays as it is.
 */
import { checkTemplate, EMAILS, type Check, type FillIn, type Template, type TemplateKey } from '../../schedule/templates';

/** The fill-ins an email can use on the new pages. */
export const fillInsOf = (key: TemplateKey): readonly FillIn[] =>
	key === 'generic-link' ? [...EMAILS[key].may, 'your link'] : EMAILS[key].may;

export function checkEmail(key: TemplateKey, t: Template | null): Check {
	if (key !== 'generic-link' || !t) return checkTemplate(key, t);
	const plain = (words: string) => words.replaceAll('{your link}', 'the link');
	return checkTemplate(key, { subject: plain(t.subject), body: plain(t.body) });
}
