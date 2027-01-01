import { checkEmail } from '../../../next/emails/check';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { SaveName, Saved } from '../../../next/saves';
import { EMAILS, usable, type Check, type TemplateKey } from '../../../schedule/templates';
import { inGroup } from '../../app/history';
import { canChange, writesWorkbook } from '../../app/mode';
import * as schema from '../../db/schema';
import { forOrg } from '../../db/scope';
import { EMAIL_TEMPLATES_TAB, queueWrite, replaceUntried, type Writer } from '../../sync/outbox';
import { isAllowedEmailTemplateKey, type Cells } from '../../sync/sheets';
import type { SaveContext, SaveRun } from './index';
import { flushIfSynced } from './personSync';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SENTENCE_NAMES: Record<TemplateKey, string> = {
	welcome: 'Welcome',
	booked: 'You’re booked (with sheets)',
	'booked-scheduled': 'You’re booked (sheets scheduled)',
	reminder: 'Day-before reminder',
	report: 'How did it go?',
	'generic-link': 'Email blast',
	setup: 'Onboarding form',
	sheets: 'Sheets question',
	changed: 'Shift changed',
	link: 'Your scheduling link',
	week: 'The week, for staff'
};

export function emailSentenceName(key: TemplateKey): string {
	return SENTENCE_NAMES[key] ?? EMAILS[key].name;
}

const cleanLines = (raw: string) =>
	String(raw ?? '')
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

const cleanSubject = (raw: string) => cleanLines(raw).replace(/\n+/g, ' ').trim();

export function isTemplateKey(raw: string): raw is TemplateKey {
	return Object.hasOwn(EMAILS, raw);
}

/** Plain-language explanation when `checkTemplate` refuses an email template. */
export function templateCheckWords(key: TemplateKey, check: Check): string {
	const name = emailSentenceName(key);
	switch (check.kind) {
		case 'missing':
			return `Not saved. “${name}” has no subject or email body.`;
		case 'blank':
			return `Not saved. Both the subject and the email body of “${name}” are required.`;
		case 'unknown':
			return check.fillIn === '{' || check.fillIn === '}'
				? `Not saved. “${name}” has an unmatched curly bracket.`
				: `Not saved. “${name}” uses a detail the spreadsheet cannot fill in: {${check.fillIn}}.`;
		case 'unfit':
			return `Not saved. “${name}” cannot use {${check.fillIn}}. Pick only from the details offered for “${name}”.`;
		case 'subject-lines':
			return `Not saved. {${check.fillIn}} takes several lines, so {${check.fillIn}} belongs in the email body instead of the subject.`;
		case 'needs':
			return `Not saved. “${name}” must include {${check.fillIn}} before saving.`;
		default:
			return `Not saved. Check “${name}” before saving.`;
	}
}

function heldReasonWords(lastError: string | null, undoing: boolean): string {
	const prefix = undoing ? 'Not undone.' : 'Not saved.';
	if (lastError === 'edited' || lastError === 'changed') {
		return `${prefix} The words changed in the spreadsheet since the app last read Email templates. Refresh from the spreadsheet first.`;
	}
	if (lastError === 'formula') {
		return `${prefix} The target cell on Email templates holds a formula, so nothing was written.`;
	}
	if (lastError === 'duplicate') {
		return `${prefix} Two rows on Email templates share the same key, so nothing was written.`;
	}
	if (lastError === 'no-row') {
		return `${prefix} The key was not found on Email templates, so nothing was written.`;
	}
	return `${prefix} The spreadsheet refused the write, so nothing was written.`;
}

function plainRow(row: typeof schema.email_template.$inferSelect): Record<string, unknown> {
	const { org_id: _orgId, ...rest } = row;
	return { ...rest };
}

/**
 * Core save function for `emailWords` (exported so tests can inject a fake `Writer`).
 */
export async function runEmailWordsSave(at: SaveContext, form: FormData, writer?: Writer): Promise<Saved> {
	if (!canChange(at.org.mode)) {
		return { ok: false, why: 'Not saved. Make changes directly in the spreadsheet while the group is read-only.' };
	}
	const keyRaw = String(form.get('email') ?? '').trim();
	if (!isTemplateKey(keyRaw)) {
		return { ok: false, why: 'Not saved. Choose a known email before saving.' };
	}
	const key: TemplateKey = keyRaw;
	const subject = cleanSubject(String(form.get('subject') ?? ''));
	const body = cleanLines(String(form.get('body') ?? ''));

	const check = checkEmail(key, { subject, body });
	if (!usable(check)) {
		return { ok: false, why: templateCheckWords(key, check) };
	}

	const subjectKey = `${key} subject`;
	const bodyKey = `${key} email`;
	if (!isAllowedEmailTemplateKey(subjectKey) || !isAllowedEmailTemplateKey(bodyKey)) {
		return { ok: false, why: 'Not saved. Only the subject and email body of a known email can be changed.' };
	}

	const label = emailSentenceName(key);
	const synced = writesWorkbook(at.org.mode);
	let queued = false;
	let beforeSnapshot: typeof schema.email_template.$inferSelect | null = null;
	let changeId: string | undefined;

	const committed = await inGroup(at.db, at.org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, at.org.id);
		const [existing] = await scoped.select(schema.email_template, eq(schema.email_template.source_key, key));
		if (!existing) {
			if (synced) {
				return {
					ok: false,
					why: `Not saved. “${label}” has no rows on the Email templates tab yet, so the app cannot update the spreadsheet.`
				};
			}
			const [inserted] = await scoped.insert(schema.email_template, {
				source_key: key,
				source_row: 0,
				sheet_id: null,
				subject,
				body,
				tone: check.tone,
				check: check.kind
			});
			const [ch] = await scoped.insert(schema.change, {
				at: at.now,
				by: at.by,
				words: `Updated the words of “${label}”.`,
				table_name: 'email_template',
				record_key: key,
				before: null,
				after: plainRow(inserted),
				batch: null
			});
			await t
				.update(schema.org)
				.set({ first_change_at: sql`coalesce(${schema.org.first_change_at}, now())` })
				.where(eq(schema.org.id, at.org.id));
			changeId = ch.id;
			return {
				ok: true,
				words: `Saved. Every “${label}” email sent from now on uses these words.`,
				change: ch.id
			};
		}

		if (existing.subject === subject && existing.body === body) {
			return { ok: true, words: `No changes to save for “${label}”.` };
		}

		beforeSnapshot = existing;
		await scoped.update(
			schema.email_template,
			{ subject, body, tone: check.tone, check: check.kind },
			eq(schema.email_template.source_key, key)
		);
		const [afterRow] = await scoped.select(schema.email_template, eq(schema.email_template.source_key, key));

		const [ch] = await scoped.insert(schema.change, {
			at: at.now,
			by: at.by,
			words: `Updated the words of “${label}”.`,
			table_name: 'email_template',
			record_key: key,
			before: plainRow(existing),
			after: plainRow(afterRow),
			batch: null
		});
		await t
			.update(schema.org)
			.set({ first_change_at: sql`coalesce(${schema.org.first_change_at}, now())` })
			.where(eq(schema.org.id, at.org.id));
		changeId = ch.id;

		if (synced) {
			const cells: Cells = { [subjectKey]: subject, [bodyKey]: body };
			const expect: Cells = { [subjectKey]: existing.subject, [bodyKey]: existing.body };
			if (!(await replaceUntried(t, at.org.id, { tab: EMAIL_TEMPLATES_TAB, sheetId: key, cells, expect }))) {
				await queueWrite(t, at.org.id, {
					tab: EMAIL_TEMPLATES_TAB,
					sheetId: key,
					kind: 'update',
					cells,
					expect,
					recordKey: key,
					about: EMAILS[key].name
				});
			}
			queued = true;
		}

		return {
			ok: true,
			words: `Saved. Every “${label}” email sent from now on uses these words.`,
			change: ch.id
		};
	});

	if (!committed.ok || !queued) return committed;

	await flushIfSynced(at.db, at.org, at.now, writer);

	// If the immediate drain held the write (e.g., words changed in the spreadsheet since last read),
	// restore the local row and tell the organizer plainly that nothing was written.
	const held = await checkImmediateHold(at.db, at.org.id, key, beforeSnapshot, changeId, at.now);
	if (held) {
		return { ok: false, why: heldReasonWords(held.lastError, false) };
	}

	return committed;
}

/**
 * Checks whether the newest write for `key` on `Email templates` was just held
 * during `flushIfSynced`; if so, restores `before` in `email_template` so the
 * app never shows un-saved words as saved.
 */
async function checkImmediateHold(
	db: SaveContext['db'],
	orgId: string,
	key: TemplateKey,
	restoreTo: typeof schema.email_template.$inferSelect | null,
	changeId: string | undefined,
	now: Date
): Promise<{ lastError: string | null } | null> {
	const sw = schema.sheet_write;
	const rows = await forOrg(db, orgId).select(
		sw,
		and(eq(sw.tab, EMAIL_TEMPLATES_TAB), eq(sw.sheet_id, key), isNotNull(sw.held_at))
	);
	const recent = rows
		.filter((w) => w.held_at && Math.abs(w.held_at.getTime() - now.getTime()) <= 5000)
		.sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
	if (!recent) return null;

	await inGroup(db, orgId, async (t) => {
		const scoped = forOrg(t, orgId);
		if (restoreTo) {
			await scoped.update(
				schema.email_template,
				{
					subject: restoreTo.subject,
					body: restoreTo.body,
					tone: restoreTo.tone,
					check: restoreTo.check
				},
				eq(schema.email_template.source_key, key)
			);
		}
		if (changeId) {
			await scoped.update(schema.change, { undone_at: now }, eq(schema.change.id, changeId));
		}
	});
	return { lastError: recent.last_error };
}

/**
 * Reverses an `email_template` history line under the same rules as `emailWords`:
 * refuses if already undone or changed since, restores `before` locally, and queues
 * the old subject and body back expecting the current ones.
 */
export async function runEmailUndo(at: SaveContext, changeId: string, writer?: Writer): Promise<Saved> {
	const id = changeId.trim();
	if (!UUID.test(id)) return { ok: false, why: 'Not undone. The change record could not be found.' };

	const synced = writesWorkbook(at.org.mode);
	let queued = false;
	let keyForFlush: TemplateKey | null = null;
	let afterRowBeforeUndo: typeof schema.email_template.$inferSelect | null = null;

	const res = await inGroup(at.db, at.org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, at.org.id);
		const [line] = await scoped.select(schema.change, eq(schema.change.id, id));
		if (!line || line.table_name !== 'email_template') {
			return { ok: false, why: 'Not undone. The change record could not be found.' };
		}
		if (line.undoes) return { ok: false, why: 'Not undone. An Undo cannot be undone. Make the change again.' };
		if (line.undone_at) return { ok: false, why: 'Not undone. The change was already undone.' };
		if (!isTemplateKey(line.record_key)) return { ok: false, why: 'Not undone. The email key is not recognized.' };

		const key: TemplateKey = line.record_key;
		const [current] = await scoped.select(schema.email_template, eq(schema.email_template.source_key, key));
		const before = line.before;
		const after = line.after;

		if (!before && after) {
			if (!current || current.subject !== after.subject || current.body !== after.body) {
				return { ok: false, why: 'Not undone. The words changed since, so the app cannot undo the edit.' };
			}
			await scoped.delete(schema.email_template, eq(schema.email_template.source_key, key));
			await scoped.update(schema.change, { undone_at: at.now }, eq(schema.change.id, line.id));
			await scoped.insert(schema.change, {
				at: at.now,
				by: at.by,
				words: `Undid: ${line.words}`,
				table_name: 'email_template',
				record_key: key,
				before: after,
				after: null,
				undoes: line.id,
				batch: null
			});
			return { ok: true, words: 'Undone. The previous words are back.' };
		}

		if (!before || !after || !current) {
			return { ok: false, why: 'Not undone. The email record is no longer on file.' };
		}
		if (current.subject !== String(after.subject ?? '') || current.body !== String(after.body ?? '')) {
			return { ok: false, why: 'Not undone. The words changed since, so the app cannot put the old words back.' };
		}

		const oldSubject = String(before.subject ?? '');
		const oldBody = String(before.body ?? '');
		const oldCheck = checkEmail(key, { subject: oldSubject, body: oldBody });

		afterRowBeforeUndo = current;
		keyForFlush = key;

		await scoped.update(
			schema.email_template,
			{ subject: oldSubject, body: oldBody, tone: oldCheck.tone, check: oldCheck.kind },
			eq(schema.email_template.source_key, key)
		);
		await scoped.update(schema.change, { undone_at: at.now }, eq(schema.change.id, line.id));
		await scoped.insert(schema.change, {
			at: at.now,
			by: at.by,
			words: `Undid: ${line.words}`,
			table_name: 'email_template',
			record_key: key,
			before: after,
			after: before,
			undoes: line.id,
			batch: null
		});

		if (synced) {
			const subjectKey = `${key} subject`;
			const bodyKey = `${key} email`;
			const cells: Cells = { [subjectKey]: oldSubject, [bodyKey]: oldBody };
			const expect: Cells = { [subjectKey]: current.subject, [bodyKey]: current.body };
			if (!(await replaceUntried(t, at.org.id, { tab: EMAIL_TEMPLATES_TAB, sheetId: key, cells, expect }))) {
				await queueWrite(t, at.org.id, {
					tab: EMAIL_TEMPLATES_TAB,
					sheetId: key,
					kind: 'update',
					cells,
					expect,
					recordKey: key,
					about: `Undo: ${EMAILS[key].name}`
				});
			}
			queued = true;
		}

		return { ok: true, words: 'Undone. The previous words are back.' };
	});

	if (!res.ok || !queued || !keyForFlush) return res;

	await flushIfSynced(at.db, at.org, at.now, writer);

	const held = await checkImmediateHold(at.db, at.org.id, keyForFlush, afterRowBeforeUndo, undefined, at.now);
	if (held) {
		// Unmark `undone_at` since the spreadsheet rejected the revert.
		await forOrg(at.db, at.org.id).update(schema.change, { undone_at: null }, eq(schema.change.id, id));
		return { ok: false, why: heldReasonWords(held.lastError, true) };
	}

	return res;
}

const emailWords: SaveRun = (at, form) => runEmailWordsSave(at, form);

async function runEmailOrFallbackUndo(at: SaveContext, form: FormData, fallback: SaveRun): Promise<Saved> {
	const changeId = String(form.get('change') ?? '').trim();
	if (UUID.test(changeId)) {
		const [line] = await forOrg(at.db, at.org.id).select(schema.change, eq(schema.change.id, changeId));
		if (line?.table_name === 'email_template') {
			return runEmailUndo(at, changeId);
		}
	}
	return fallback(at, form);
}

/** Saves for `/next/emails`, plus Undo handling for `email_template` changes. */
export function emailSaves(fallbackUndo?: SaveRun): Partial<Record<SaveName, SaveRun>> {
	return {
		emailWords,
		...(fallbackUndo ? { undo: (at, form) => runEmailOrFallbackUndo(at, form, fallbackUndo) } : {})
	};
}

/** Returns the newest undismissed held write notice for a template key, if any. */
export async function latestHeldTemplateNotice(db: SaveContext['db'], orgId: string, key: TemplateKey): Promise<string | null> {
	const sw = schema.sheet_write;
	const rows = await forOrg(db, orgId).select(
		sw,
		and(eq(sw.tab, EMAIL_TEMPLATES_TAB), eq(sw.sheet_id, key), isNotNull(sw.held_at))
	);
	const active = rows
		.filter((w) => w.dismissed_at === null)
		.sort((a, b) => b.created_at.getTime() - a.created_at.getTime())[0];
	if (!active) return null;
	if (active.last_error === 'edited' || active.last_error === 'changed') {
		return 'A previous edit was held because the words changed in the spreadsheet since the app last read Email templates.';
	}
	if (active.last_error === 'formula') {
		return 'A previous edit was held because the target cell on Email templates holds a formula.';
	}
	if (active.last_error === 'duplicate') {
		return 'A previous edit was held because two rows on Email templates share the same key.';
	}
	return 'A previous edit to the email was held before reaching the spreadsheet.';
}
