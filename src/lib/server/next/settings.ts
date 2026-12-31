/**
 * Server loader and tracked save helpers for `/next/settings`.
 *
 * Only real VHQ 1.0 settings are exposed here (read from `org`, `goal`,
 * `home_setting`, and `member`). Goal and deadline saves use `saves/campaign.ts`
 * (`goal`), while `org`-level settings save through tracked `logChange` rows on
 * table `'org'` so every edit gets its own Undo via `/next/save?/undo`.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import type { Saved } from '../../next/saves';
import { daysBetween, todayIn } from '../../schedule/dates';
import { inGroup, logChange } from '../app/history';
import { groupSettings, homeNumbers } from '../app/homeNumbers';
import { canChange, keepsReading } from '../app/mode';
import { isTimeZone, memberName, members, spotKeeper } from '../app/settings';
import { readGroup } from '../mirror/screens';
import { now as clockNow } from './clock';
import { fullDayHeading } from './words';

export const TIME_ZONES = [
	'America/New_York',
	'America/Chicago',
	'America/Denver',
	'America/Phoenix',
	'America/Los_Angeles',
	'America/Anchorage',
	'Pacific/Honolulu'
] as const;

export const ZONE_NAMES: Record<string, string> = {
	'America/New_York': 'Eastern',
	'America/Chicago': 'Central',
	'America/Denver': 'Mountain',
	'America/Phoenix': 'Arizona, no daylight saving',
	'America/Los_Angeles': 'Pacific',
	'America/Anchorage': 'Alaska',
	'Pacific/Honolulu': 'Hawaii'
};

export function zoneLabel(zone: string): string {
	const readable = zone.replace(/_/g, ' ');
	return ZONE_NAMES[zone] ? `${readable} (${ZONE_NAMES[zone]})` : readable;
}

export type SettingsTeamMember = {
	id: string;
	name: string;
	email: string;
	role: 'organizer' | 'viewer';
	isYou: boolean;
	seesPrivate: boolean;
};

export type SettingsDropSpot = {
	name: string;
	taker: string | null;
	keeperName: string | null;
	orphaned: boolean;
};

export type SettingsPageData = {
	canEdit: boolean;
	canEditGoal: boolean;
	readsWorkbook: boolean;
	mode: 'mirror' | 'synced' | 'moved';
	today: string;
	todayWords: string;
	campaignName: string;
	goal: {
		signatures: number | null;
		deadline: string | null;
		deadlineWords: string | null;
		daysLeft: number | null;
		source: 'app' | 'workbook' | 'none';
		workbookNote: string | null;
		verified: number | null;
	};
	timeZone: {
		value: string;
		label: string;
		options: { value: string; label: string }[];
	};
	contact: {
		name: string;
		phone: string;
		email: string;
	};
	setupFormUrl: string;
	dropSpots: SettingsDropSpot[];
	spotRows: { name: string; taker: string; orphaned: boolean }[];
	printOwn: boolean;
	petitionOn: boolean;
	team: SettingsTeamMember[];
};

const numText = (n: number) => Math.round(n).toLocaleString('en-US');

/** Loads all real VHQ 1.0 settings and team members for `/next/settings`. */
export async function settingsPage(
	db: Db,
	org: typeof schema.org.$inferSelect,
	currentMember: Pick<typeof schema.member.$inferSelect, 'id' | 'role'>
): Promise<SettingsPageData> {
	const currentNow = clockNow();
	const group = (await readGroup(db, org.id)) ?? org;
	const today = todayIn(group.time_zone, currentNow);
	const scoped = forOrg(db, group.id);

	const [teamRows, homeRows, goalRows, batches, numbers] = await Promise.all([
		members(db, group.id),
		scoped.select(schema.home_setting),
		scoped.select(schema.goal),
		scoped.select(schema.signature_batch),
		homeNumbers(db, group, currentNow)
	]);

	// Keep `groupSettings` aligned with `overview.ts`: app goal row wins once saved,
	// with a quiet note if the connected workbook's Home tab holds a different value.
	const home = homeRows[0] ?? null;
	const appGoal = goalRows[0] ?? null;
	const readsWorkbook = keepsReading(group.mode);
	const fallback = await groupSettings(db, group);

	let goalSignatures: number | null = null;
	let goalDeadline: string | null = null;
	let goalSource: 'app' | 'workbook' | 'none' = 'none';
	let workbookNote: string | null = null;

	if (appGoal && appGoal.signatures > 0) {
		goalSignatures = appGoal.signatures;
		goalDeadline = appGoal.by_date ?? (readsWorkbook ? (home?.deadline ?? null) : null);
		goalSource = 'app';
		if (readsWorkbook && home && (home.goal != null || home.deadline != null)) {
			const wbGoal = home.goal != null ? Math.round(home.goal) : null;
			const wbDeadline = home.deadline ?? null;
			const differs =
				(wbGoal !== null && wbGoal !== goalSignatures) ||
				(wbDeadline !== null && wbDeadline !== goalDeadline);
			if (differs) {
				const parts = [
					wbGoal !== null ? `${numText(wbGoal)} signatures` : null,
					wbDeadline ? `by ${fullDayHeading(wbDeadline)}` : null
				].filter(Boolean);
				workbookNote = `Saved in the app only. The spreadsheet’s Home page still shows ${parts.join(' ')}.`;
			} else {
				workbookNote = 'Saved in the app only. The spreadsheet’s Home page is not edited by the app.';
			}
		}
	} else if (readsWorkbook && (fallback.goal !== null || fallback.deadline !== null)) {
		goalSignatures = fallback.goal !== null && fallback.goal > 0 ? Math.round(fallback.goal) : null;
		goalDeadline = fallback.deadline ?? null;
		goalSource = goalSignatures !== null || goalDeadline !== null ? 'workbook' : 'none';
	}

	const batchVerified = batches.reduce((sum, b) => sum + b.good, 0);
	const verifiedTotal = numbers.stages.validated + batchVerified;
	const verified = batches.length > 0 || numbers.stages.validated > 0 ? Math.round(verifiedTotal) : null;

	const daysLeft = goalDeadline ? Math.max(0, daysBetween(today, goalDeadline)) : null;

	const zoneValues: string[] = (TIME_ZONES as readonly string[]).includes(group.time_zone)
		? [...TIME_ZONES]
		: [group.time_zone, ...TIME_ZONES];

	const team: SettingsTeamMember[] = teamRows.map((m) => ({
		id: m.id,
		name: memberName(m),
		email: m.email,
		role: m.role,
		isYou: m.id === currentMember.id,
		seesPrivate: m.sees_private
	}));

	const dropSpots: SettingsDropSpot[] = (group.drop_spots ?? []).map((spot) => {
		const keeper = spotKeeper(spot, teamRows);
		return {
			name: spot.name,
			taker: spot.taker ?? null,
			keeperName: keeper?.name ?? null,
			orphaned: Boolean(spot.taker && !keeper)
		};
	});

	const spotRows = Array.from({ length: 5 }, (_, i) => {
		const s = group.drop_spots[i];
		const orphaned = Boolean(s?.taker && !spotKeeper(s, teamRows));
		return {
			name: s?.name ?? '',
			taker: orphaned ? '' : (s?.taker ?? ''),
			orphaned
		};
	});

	const canEdit = currentMember.role === 'organizer';

	return {
		canEdit,
		canEditGoal: canEdit && canChange(group.mode),
		readsWorkbook,
		mode: group.mode,
		today,
		todayWords: fullDayHeading(today),
		campaignName: group.name,
		goal: {
			signatures: goalSignatures,
			deadline: goalDeadline,
			deadlineWords: goalDeadline ? fullDayHeading(goalDeadline) : null,
			daysLeft,
			source: goalSource,
			workbookNote,
			verified
		},
		timeZone: {
			value: group.time_zone,
			label: zoneLabel(group.time_zone),
			options: zoneValues.map((value) => ({ value, label: zoneLabel(value) }))
		},
		contact: {
			name: group.contact_name ?? '',
			phone: group.contact_phone ?? '',
			email: group.contact_email ?? ''
		},
		setupFormUrl: group.setup_form_url ?? '',
		dropSpots,
		spotRows,
		printOwn: group.print_own,
		petitionOn: group.petition_on,
		team
	};
}

// ============================================================================
// Tracked org setting saves (each writes one column and logs a change for Undo)
// ============================================================================

async function saveOrgField<K extends keyof typeof schema.org.$inferSelect>(
	db: Db,
	orgId: string,
	by: string,
	field: K,
	nextValue: (typeof schema.org.$inferSelect)[K],
	wordsWhenChanged: string,
	wordsWhenSame: string
): Promise<Saved> {
	return inGroup(db, orgId, async (t): Promise<Saved> => {
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group) return { ok: false, why: 'Not saved. The group could not be found.' };
		const prevValue = group[field];
		if (JSON.stringify(prevValue ?? null) === JSON.stringify(nextValue ?? null)) {
			return { ok: true, words: wordsWhenSame };
		}
		await t
			.update(schema.org)
			.set({ [field]: nextValue } as Partial<typeof schema.org.$inferInsert>)
			.where(eq(schema.org.id, orgId));
		const change = await logChange(t, orgId, {
			by,
			words: wordsWhenChanged,
			table: 'org',
			key: orgId,
			before: { [field]: prevValue },
			after: { [field]: nextValue }
		});
		return { ok: true, words: `Saved. ${wordsWhenChanged}`, change };
	});
}

export async function saveCampaignName(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const clean = raw.trim().slice(0, 120);
	if (!clean) {
		return { ok: false, why: 'Not saved. Type a campaign name.' };
	}
	return saveOrgField(
		db,
		orgId,
		by,
		'name',
		clean,
		`Campaign name is ${clean}.`,
		`Campaign name is already ${clean}.`
	);
}

export async function saveTimeZone(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const zone = raw.trim();
	if (!zone || !isTimeZone(zone)) {
		return { ok: false, why: 'Not saved. Pick a time zone from the list.' };
	}
	const label = zoneLabel(zone);
	return saveOrgField(
		db,
		orgId,
		by,
		'time_zone',
		zone,
		`Time zone is ${label}.`,
		`Time zone is already ${label}.`
	);
}

export async function saveContactName(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const clean = raw.trim().slice(0, 120) || null;
	return saveOrgField(
		db,
		orgId,
		by,
		'contact_name',
		clean,
		clean ? `Volunteer contact name is ${clean}.` : 'Cleared the volunteer contact name.',
		clean ? `Volunteer contact name is already ${clean}.` : 'Volunteer contact name is already blank.'
	);
}

export async function saveContactPhone(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const clean = raw.trim().slice(0, 40) || null;
	return saveOrgField(
		db,
		orgId,
		by,
		'contact_phone',
		clean,
		clean ? `Volunteer contact phone is ${clean}.` : 'Cleared the volunteer contact phone.',
		clean ? `Volunteer contact phone is already ${clean}.` : 'Volunteer contact phone is already blank.'
	);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

export async function saveContactEmail(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const clean = raw.trim().slice(0, 200) || null;
	if (clean && !EMAIL_RE.test(clean)) {
		return { ok: false, why: 'Not saved. Type a valid email address, or leave the email blank.' };
	}
	return saveOrgField(
		db,
		orgId,
		by,
		'contact_email',
		clean,
		clean ? `Volunteer contact email is ${clean}.` : 'Cleared the volunteer contact email.',
		clean ? `Volunteer contact email is already ${clean}.` : 'Volunteer contact email is already blank.'
	);
}

export async function saveSetupFormUrl(db: Db, orgId: string, by: string, raw: string): Promise<Saved> {
	const clean = raw.trim();
	if (clean && !/^https:\/\/\S+$/.test(clean)) {
		return { ok: false, why: 'Not saved. Paste the whole address, starting with https://.' };
	}
	if (/^https:\/\/docs\.google\.com\/spreadsheets\//.test(clean)) {
		return {
			ok: false,
			why: 'Not saved. That address is the form’s answers sheet, which volunteers cannot open. In Google Forms, press Send and copy the form’s link.'
		};
	}
	const next = clean || null;
	return saveOrgField(
		db,
		orgId,
		by,
		'setup_form_url',
		next,
		next ? 'Updated the Onboarding form link.' : 'Cleared the Onboarding form link.',
		next ? 'Onboarding form link is unchanged.' : 'Onboarding form link is already blank.'
	);
}

const MAX_DROP_SPOTS = 5;
const MAX_SPOT_NAME = 120;

export async function saveDropSpots(
	db: Db,
	orgId: string,
	by: string,
	rawSpots: { name: string; taker: string | null }[]
): Promise<Saved> {
	const spots = rawSpots
		.map((s) => ({ name: s.name.trim(), taker: s.taker?.trim().toLowerCase() || null }))
		.filter((s) => s.name);

	if (spots.length > MAX_DROP_SPOTS) {
		return { ok: false, why: 'Not saved. List up to 5 drop spots.' };
	}
	if (spots.some((s) => s.name.length > MAX_SPOT_NAME)) {
		return { ok: false, why: 'Not saved. Keep each drop spot name to 120 characters.' };
	}
	const twice = spots.find((x, i) => spots.findIndex((y) => y.name.toLowerCase() === x.name.toLowerCase()) !== i);
	if (twice) {
		const first = spots.find((y) => y.name.toLowerCase() === twice.name.toLowerCase())!;
		return { ok: false, why: `Not saved. Two drop spots are both called ${first.name}. Give each drop spot its own name.` };
	}

	return inGroup(db, orgId, async (t): Promise<Saved> => {
		const [group] = await t.select().from(schema.org).where(eq(schema.org.id, orgId));
		if (!group) return { ok: false, why: 'Not saved. The group could not be found.' };
		const team = await members(t, orgId);
		if (spots.some((s) => s.taker && !team.some((m) => m.email === s.taker))) {
			return { ok: false, why: 'Not saved. Choose a teammate from the list, or Nobody Set.' };
		}
		const prev = group.drop_spots ?? [];
		if (JSON.stringify(prev) === JSON.stringify(spots)) {
			return { ok: true, words: 'Drop spots are unchanged.' };
		}
		await t.update(schema.org).set({ drop_spots: spots }).where(eq(schema.org.id, orgId));
		const words =
			spots.length === 0
				? 'Cleared all drop spots.'
				: spots.length === 1
					? `Saved 1 drop spot: ${spots[0].name}.`
					: `Saved ${spots.length} drop spots.`;
		const change = await logChange(t, orgId, {
			by,
			words,
			table: 'org',
			key: orgId,
			before: { drop_spots: prev },
			after: { drop_spots: spots }
		});
		return { ok: true, words: `Saved. ${words}`, change };
	});
}

export async function savePrintOwn(db: Db, orgId: string, by: string, on: boolean): Promise<Saved> {
	return saveOrgField(
		db,
		orgId,
		by,
		'print_own',
		on,
		on ? 'Volunteers may print their own blank sheets.' : 'Printing blank sheets is not offered to volunteers.',
		on ? 'Printing blank sheets is already allowed.' : 'Printing blank sheets is already not offered.'
	);
}
