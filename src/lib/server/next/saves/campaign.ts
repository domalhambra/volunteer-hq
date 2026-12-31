/**
 * Campaign-level saves for `/next`: currently `goal` (signature goal and
 * deadline).
 *
 * The spreadsheet's `Home data` tab mirrors Home's Settings by formula, and `Home`
 * itself has no hidden row ID column, so the app never writes to `Home data` or
 * `Home`. While a group reads its spreadsheet (`keepsReading`) and Home gives a
 * goal, Home is the single source of truth and `goal` refuses in plain words. A
 * group with no Home settings, or one that no longer reads a spreadsheet, edits
 * the app's `goal` table (tracked in `change` so Undo works).
 */
import type { SaveName, Saved } from '../../../next/saves';
import { dateWords, todayIn } from '../../../schedule/dates';
import { parseFullYearTextDate } from '../../../workbook/cells';
import { inGroup, insertTracked, newBatch, updateTracked } from '../../app/history';
import { canChange, keepsReading } from '../../app/mode';
import * as schema from '../../db/schema';
import { forOrg } from '../../db/scope';
import type { SaveRun } from './index';

const MAX_GOAL = 1_000_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const READ_ONLY_WHY = 'Not saved. Change the signature goal and deadline in the spreadsheet while the group is read-only.';
const SPREADSHEET_GOAL_WHY = 'Not saved. The goal and deadline come from the Home tab of the spreadsheet.';

function parseGoalNumber(raw: FormDataEntryValue | null): number | null {
	const cleaned = String(raw ?? '').replace(/[,\s]/g, '').trim();
	if (!/^\d+$/.test(cleaned)) return null;
	const n = Number(cleaned);
	if (!Number.isInteger(n) || n < 1 || n > MAX_GOAL) return null;
	return n;
}

function parseDeadline(raw: FormDataEntryValue | null): { ok: true; value: string | null } | { ok: false } {
	const s = String(raw ?? '').trim();
	if (!s) return { ok: true, value: null };
	if (!ISO_DATE_RE.test(s)) return { ok: false };
	const parsed = parseFullYearTextDate(s);
	if (!parsed) return { ok: false };
	return { ok: true, value: parsed };
}

function goalSentence(signatures: number, deadline: string | null): string {
	const sigWords = `${signatures.toLocaleString('en-US')} ${signatures === 1 ? 'signature' : 'signatures'}`;
	return deadline ? `The goal is ${sigWords} by ${dateWords(deadline)}.` : `The goal is ${sigWords}.`;
}

const goal: SaveRun = async ({ db, org, by, now }, form): Promise<Saved> => {
	const readsWb = keepsReading(org.mode);
	if (readsWb) {
		const [home] = await forOrg(db, org.id).select(schema.home_setting);
		if (home && home.goal !== null && home.goal > 0) {
			return { ok: false, why: SPREADSHEET_GOAL_WHY };
		}
	}
	if (!canChange(org.mode)) return { ok: false, why: READ_ONLY_WHY };

	const signatures = parseGoalNumber(form.get('goal'));
	if (signatures === null) {
		return {
			ok: false,
			why: `Not saved. Type a whole number from 1 to ${MAX_GOAL.toLocaleString('en-US')} for the signature goal.`
		};
	}

	const hasDeadlineField = form.has('deadline');
	const parsedDeadline = parseDeadline(form.get('deadline'));
	if (!parsedDeadline.ok) {
		return { ok: false, why: 'Not saved. Choose a valid date for the deadline, or leave the deadline blank.' };
	}

	const today = todayIn(org.time_zone, now);
	if (parsedDeadline.value && parsedDeadline.value < today) {
		return {
			ok: false,
			why: `Not saved. Pick a deadline on or after ${dateWords(today)}.`
		};
	}

	return inGroup(db, org.id, async (t): Promise<Saved> => {
		const scoped = forOrg(t, org.id);
		const [[existing], [home]] = await Promise.all([
			scoped.select(schema.goal),
			scoped.select(schema.home_setting)
		]);

		if (readsWb && home && home.goal !== null && home.goal > 0) {
			return { ok: false, why: SPREADSHEET_GOAL_WHY };
		}

		const nextDeadline = hasDeadlineField
			? parsedDeadline.value
			: (existing?.by_date ?? (readsWb ? (home?.deadline ?? null) : null));

		if (existing && existing.signatures === signatures && (existing.by_date ?? null) === nextDeadline) {
			return {
				ok: true,
				words: `${goalSentence(signatures, nextDeadline)} Nothing changed.`
			};
		}

		const sentence = goalSentence(signatures, nextDeadline);
		const responseWords = `Saved in the app. ${sentence}`;

		const batch = newBatch();
		if (existing) {
			const done = await updateTracked(t, org.id, { by, batch, words: sentence }, 'goal', existing.id, {
				signatures,
				by_date: nextDeadline
			});
			return { ok: true, words: responseWords, change: done?.change };
		}

		const created = await insertTracked(t, org.id, { by, batch, words: sentence }, 'goal', {
			signatures,
			by_date: nextDeadline,
			weekly_signatures: readsWb && home?.weekly_goal != null ? Math.round(home.weekly_goal) : null,
			overdue_days: readsWb && home?.overdue_days != null ? Math.round(home.overdue_days) : null
		});
		return { ok: true, words: responseWords, change: created.change };
	});
};

/** Campaign-wide saves. */
export const campaignSaves: Partial<Record<SaveName, SaveRun>> = {
	goal
};
