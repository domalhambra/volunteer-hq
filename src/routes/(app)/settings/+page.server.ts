import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { SESSION_COOKIE } from '../../../lib/server/auth/session';
import { getDb } from '../../../lib/server/db/client';
import { groupSettings } from '../../../lib/server/app/homeNumbers';
import { flash, organizer } from '../../../lib/server/app/guard';
import { readGroup } from '../../../lib/server/mirror/screens';
import {
	addMember,
	approveWords,
	getGoal,
	isTimeZone,
	members,
	moveBack,
	removeMember,
	saveSheetSettings,
	saveWords,
	wordsForPage,
	type WordsBlock,
	setGoal,
	setMemberName,
	setSeesPrivate,
	spotKeeper,
	turnOffSync,
	turnOnSync,
	updateGroup
} from '../../../lib/server/app/settings';
import { appEdits } from '../../../lib/server/app/mode';
import { lastMatchedWords } from '../../../lib/words';
import { forOrg } from '../../../lib/server/db/scope';
import * as schema from '../../../lib/server/db/schema';
import { partOfTown } from '../../../lib/server/app/volunteer';
import { initialsOf } from '../../../lib/server/app/runners';


const ZONES = [
	'America/New_York',
	'America/Chicago',
	'America/Denver',
	'America/Phoenix',
	'America/Los_Angeles',
	'America/Anchorage',
	'Pacific/Honolulu'
];

export const load: PageServerLoad = async (event) => {
	const { member, org } = organizer(event);
	const db = getDb();
	const group = (await readGroup(db, org.id)) ?? org;
	const team = await members(db, org.id);
	// Settings shows both roles that move sheets (Dom, 2026-12-06): Petition Keepers are members,
	// runners are people on People marked "Can deliver and pick up petition sheets" (no login).
	const runners = group.petition_on
		? (await forOrg(db, org.id).select(schema.person))
				.filter((p) => p.can_run_sheets && !p.archived)
				.map((p) => ({ key: p.source_key, name: p.name?.trim() || 'Someone', initials: initialsOf(p.name), part: partOfTown(p.home_quadrant) }))
				.sort((a, b) => a.name.localeCompare(b.name))
		: [];
	return {
		runners,
		me: member.id,
		members: team.map((m, _i, all) => ({
			...m,
			isYou: m.id === member.id,
			// The only organizer cannot be removed; removeMember refuses it too.
			canRemove: !(m.role === 'organizer' && all.filter((x) => x.role === 'organizer').length === 1)
		})),
		group: {
			name: group.name,
			zone: group.time_zone,
			mode: group.mode,
			petitionOn: group.petition_on,
			printOwn: group.print_own,
			// Five rows: the saved spots, then blanks. A keeper who left the team shows as orphaned.
			spotRows: Array.from({ length: 5 }, (_, i) => {
				const s = group.drop_spots[i];
				return { name: s?.name ?? '', taker: s?.taker ?? null, orphaned: !!s?.taker && !spotKeeper(s, team) };
			}),
			connected: !!group.workbook_id,
			lastMatched: lastMatchedWords(group.last_matched_at, group.time_zone),
			publicPages: appEdits(group.mode),
			canMoveBack: group.mode === 'moved' && !group.first_change_at,
			slug: group.slug,
			setupFormUrl: group.setup_form_url,
			contact: { name: group.contact_name ?? '', phone: group.contact_phone ?? '', email: group.contact_email ?? '' }
		},
		zones: ZONES.includes(group.time_zone) ? ZONES : [group.time_zone, ...ZONES],
		emailWords: wordsForPage(group),
		goal: await getGoal(db, org.id),
		// While the workbook is read, Home's Settings set these; shown so nobody types them twice.
		settings: await groupSettings(db, group),
		isOperator: !!event.locals.operator,
		origin: event.url.origin
	};
};

const back = '/settings';

const blockOf = (v: FormDataEntryValue | null): WordsBlock | null => (v === 'before_shift' || v === 'day_contact' ? v : null);

const NOT_ON_TEAM = 'That member is not on the team.';
// Member ids are UUIDs; a malformed one would make Postgres throw, so it is refused here.
const isId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export const actions: Actions = {
	add: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const role = form.get('role') === 'viewer' ? 'viewer' : 'organizer';
		const problem = await addMember(getDb(), org.id, String(form.get('email') ?? ''), role, form.get('private') === '1', String(form.get('name') ?? '') || null);
		if (problem) return fail(400, { error: problem });
		flash(event.cookies, `Saved. That address can sign in now, as ${role === 'viewer' ? 'a viewer' : 'an organizer'}.`);
		redirect(303, back);
	},
	remove: async (event) => {
		const { org, member } = organizer(event);
		const id = String((await event.request.formData()).get('id') ?? '');
		const problem = await removeMember(getDb(), org.id, id);
		if (problem) return fail(400, { error: problem });
		// Removing yourself ends your session: straight to sign-in, with no Saved message to flash first.
		if (id === member.id) {
			event.cookies.delete(SESSION_COOKIE, { path: '/' });
			redirect(303, '/sign-in');
		}
		flash(event.cookies, 'Saved. That address can no longer sign in.');
		redirect(303, back);
	},
	// A name on the team: the call script and the history show it. Open to any member's row, in every mode (it is the team, not the schedule).
	rename: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		if (!isId(id)) return fail(400, { error: NOT_ON_TEAM });
		if (!(await setMemberName(getDb(), org.id, id, String(form.get('name') ?? '')))) return fail(400, { error: NOT_ON_TEAM });
		flash(event.cookies, 'Saved. The name is changed.');
		redirect(303, back);
	},
	private: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		if (!isId(id)) return fail(400, { error: NOT_ON_TEAM });
		await setSeesPrivate(getDb(), org.id, id, form.get('on') === '1');
		redirect(303, back);
	},
	zone: async (event) => {
		const { org } = organizer(event);
		const zone = String((await event.request.formData()).get('zone') ?? '');
		if (!isTimeZone(zone)) return fail(400, { error: 'Pick a time zone.' });
		await updateGroup(getDb(), org.id, { time_zone: zone });
		flash(event.cookies, 'Saved. The time zone is changed.');
		redirect(303, back);
	},
	petition: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		await updateGroup(getDb(), org.id, { petition_on: form.get('on') === '1' });
		redirect(303, back);
	},
	// Where signed sheets can be dropped, and printing your own: the app's own, in every mode.
	sheets: async (event) => {
		const { org, member } = organizer(event);
		const form = await event.request.formData();
		const names = form.getAll('spot_name').map(String);
		const takers = form.getAll('spot_taker').map(String);
		const done = await saveSheetSettings(getDb(), org.id, member.email, {
			spots: names.map((name, i) => ({ name, taker: takers[i]?.trim() || null })),
			printOwn: form.get('print_own') === '1'
		});
		if (!done.ok) return fail(400, { error: done.why });
		flash(event.cookies, 'Saved. The drop spots are changed.');
		redirect(303, back);
	},
	goal: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const n = Number(form.get('signatures'));
		const by = String(form.get('by') ?? '');
		if (!Number.isInteger(n) || n < 1) return fail(400, { error: 'Write how many signatures, as a number.' });
		const whole = (v: FormDataEntryValue | null) => (String(v ?? '').trim() && Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
		await setGoal(getDb(), org.id, n, /^\d{4}-\d{2}-\d{2}$/.test(by) ? by : null, { weekly: whole(form.get('weekly')), overdueDays: whole(form.get('overdue')) });
		flash(event.cookies, 'Saved. The petition goal is set.');
		redirect(303, back);
	},
	setupform: async (event) => {
		const { org } = organizer(event);
		const url = String((await event.request.formData()).get('url') ?? '').trim();
		if (url && !/^https:\/\/\S+$/.test(url)) return fail(400, { error: 'Paste the whole address, starting with https://' });
		await updateGroup(getDb(), org.id, { setup_form_url: url || null });
		flash(event.cookies, url ? 'Saved. Someone not found goes to the Onboarding form.' : 'Saved. The Onboarding form address is removed.');
		redirect(303, back);
	},
	reach: async (event) => {
		const { org } = organizer(event);
		const form = await event.request.formData();
		const get = (k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max);
		const [name, phone, email] = [get('name', 120), get('phone', 40), get('email', 200)];
		if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) return fail(400, { error: 'That email does not look right.' });
		await updateGroup(getDb(), org.id, { contact_name: name || null, contact_phone: phone || null, contact_email: email || null });
		flash(event.cookies, 'Saved. Volunteers see this when their link is turned off.');
		redirect(303, back);
	},
	// Dennis's words in the emails: any edit takes the approval back; approval is its own press.
	words: async (event) => {
		const { org, member } = organizer(event);
		const form = await event.request.formData();
		const block = blockOf(form.get('block'));
		if (!block) return fail(400, { error: 'Choose which words to save.' });
		const { changed } = await saveWords(getDb(), org.id, member.email, block, String(form.get('words') ?? ''));
		flash(event.cookies, changed ? "Saved. These words need Dennis's approval again." : 'Saved. Nothing changed.');
		redirect(303, back);
	},
	approve: async (event) => {
		const { org, member } = organizer(event);
		const form = await event.request.formData();
		const block = blockOf(form.get('block'));
		if (!block) return fail(400, { error: 'Choose which words to approve.' });
		const ready = form.get('ready') === '1';
		const shown = form.get('shown');
		const { ok } = await approveWords(getDb(), org.id, member.email, block, ready, typeof shown === 'string' ? shown : null);
		flash(
			event.cookies,
			!ok
				? 'Not marked approved. The words changed since this page opened. Read them again, then mark them approved.'
				: ready
					? 'Saved. Marked approved by Dennis.'
					: "Saved. Dennis's approval is taken back."
		);
		redirect(303, back);
	},
	sync: async (event) => {
		const { org, member } = organizer(event);
		if (!event.locals.operator) error(403, 'Only the operator can turn this on.');
		const problem = await turnOnSync(getDb(), org.id, member.email);
		if (problem) return fail(400, { error: problem });
		flash(event.cookies, 'Changes made here also go into the workbook. The workbook is still read.');
		redirect(303, back);
	},
	syncoff: async (event) => {
		const { org, member } = organizer(event);
		if (!event.locals.operator) error(403, 'Only the operator can turn this off.');
		const problem = await turnOffSync(getDb(), org.id, member.email);
		if (problem) return fail(400, { error: problem });
		flash(event.cookies, 'The app only reads the workbook now.');
		redirect(303, back);
	},
	moveback: async (event) => {
		const { org } = organizer(event);
		const ok = await moveBack(getDb(), org.id);
		if (!ok) return fail(400, { error: 'The app has been changed since the move, so it cannot go back. Take a copy of everything instead.' });
		flash(event.cookies, 'Moved back. The app reads the workbook again; the next read brings it up to date.');
		redirect(303, back);
	}
};
