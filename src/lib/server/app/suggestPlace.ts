import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { todayIn } from '../../schedule/dates';
import {
	buildPlacesSuggestCells,
	isIsoDate,
	resolveSuggestedName,
	suggestArea,
	timeMinutes,
	type SuggestKind,
	type SuggestPlaceInput
} from '../../schedule/suggestPlace';
import { eventKey, placeKey } from '../../workbook/keys';
import { TABS } from '../../workbook/shape';
import { queueWrite, type Writer } from '../sync/outbox';
import { newSheetId } from '../sync/sheets';
import { flush } from './book';
import { inGroup } from './history';
import { writesWorkbook } from './mode';
import { firstOf } from './signupNote';

export type SuggestGroup = Pick<typeof schema.org.$inferSelect, 'id' | 'mode' | 'workbook_id' | 'time_zone' | 'last_matched_at'>;
export type SuggestPerson = Pick<typeof schema.person.$inferSelect, 'source_key' | 'name'>;

export type SuggestField = 'name' | 'kind' | 'goDate' | 'eventDate' | 'ward' | 'times';
export type SuggestErrors = Partial<Record<SuggestField, string>>;

export type SuggestPlaceResult =
	| { ok: true; saved: true; duplicate: boolean; writtenName: string; cells: Record<string, string> }
	| { ok: true; saved: false; reason: 'no-workbook' }
	| { ok: false; errors: SuggestErrors };

export const canSuggestToWorkbook = (group: Pick<SuggestGroup, 'mode' | 'workbook_id'>): boolean =>
	writesWorkbook(group.mode) && Boolean(group.workbook_id);

export function validateSuggestInput(input: {
	name: string;
	kind: string;
	address?: string;
	ward?: string;
	days?: readonly string[];
	eventDate?: string;
	goDate: string;
	from?: string;
	to?: string;
	note?: string;
}): { ok: true; input: SuggestPlaceInput } | { ok: false; errors: SuggestErrors } {
	const errors: SuggestErrors = {};
	const name = input.name.trim();
	if (!name) errors.name = 'Type a place name.';

	const kind = input.kind === 'location' || input.kind === 'event' ? (input.kind as SuggestKind) : null;
	if (!kind) errors.kind = 'Pick whether this is a regular spot or a one-time event.';

	const goDate = input.goDate.trim();
	if (!isIsoDate(goDate)) errors.goDate = "Pick the day you'd go.";

	const eventDate = (input.eventDate ?? '').trim();
	if (kind === 'event' && eventDate !== '' && !isIsoDate(eventDate)) errors.eventDate = 'Pick a valid date.';

	const ward = (input.ward ?? '').trim();
	if (ward !== '' && ward !== 'Not sure' && suggestArea(ward) === '') errors.ward = 'Pick a ward or Not sure.';

	const from = (input.from ?? '').trim();
	const to = (input.to ?? '').trim();
	const fromMin = from ? timeMinutes(from) : null;
	const toMin = to ? timeMinutes(to) : null;
	if ((from && fromMin === null) || (to && toMin === null)) {
		errors.times = 'Pick times from the list.';
	} else if (fromMin !== null && toMin !== null && toMin <= fromMin) {
		errors.times = 'Pick an end time after the start time.';
	}

	if (Object.keys(errors).length > 0 || !kind) return { ok: false, errors };
	return {
		ok: true,
		input: {
			name,
			kind,
			address: (input.address ?? '').trim(),
			ward: ward || 'Not sure',
			days: input.days ?? [],
			eventDate: kind === 'event' ? eventDate : '',
			goDate,
			from,
			to,
			note: (input.note ?? '').trim()
		}
	};
}

function sameCellsExceptName(a: Record<string, string>, b: Record<string, string>): boolean {
	const keysA = Object.keys(a).filter((k) => k !== 'Name');
	const keysB = Object.keys(b).filter((k) => k !== 'Name');
	if (keysA.length !== keysB.length) return false;
	return keysA.every((k) => a[k] === b[k]);
}

/**
 * Queues a new Suggested row on the workbook's Places tab for a synced group
 * and drains the outbox. Returns `{ saved: false, reason: 'no-workbook' }`
 * without writing when the group has no workbook.
 */
export async function suggestPlace(
	db: Db,
	group: SuggestGroup,
	person: SuggestPerson,
	rawInput: {
		name: string;
		kind: string;
		address?: string;
		ward?: string;
		days?: readonly string[];
		eventDate?: string;
		goDate: string;
		from?: string;
		to?: string;
		note?: string;
	},
	now: Date = new Date(),
	writer?: Writer
): Promise<SuggestPlaceResult> {
	if (!canSuggestToWorkbook(group)) return { ok: true, saved: false, reason: 'no-workbook' };

	const validated = validateSuggestInput(rawInput);
	if (!validated.ok) return validated;
	const { input } = validated;

	const txResult = await inGroup(db, group.id, async (t): Promise<SuggestPlaceResult> => {
		const [orgRow] = await t
			.select({
				id: schema.org.id,
				mode: schema.org.mode,
				workbook_id: schema.org.workbook_id,
				time_zone: schema.org.time_zone,
				last_matched_at: schema.org.last_matched_at
			})
			.from(schema.org)
			.where(eq(schema.org.id, group.id));
		if (!orgRow || !canSuggestToWorkbook(orgRow)) {
			return { ok: true, saved: false, reason: 'no-workbook' };
		}

		const scoped = forOrg(t, orgRow.id);
		const todayIso = todayIn(orgRow.time_zone, now);
		const firstName = firstOf(person.name) || 'Volunteer';
		const typedName = input.name.trim();
		const baseCells = buildPlacesSuggestCells({ input, writtenName: typedName, firstName, todayIso });

		const sw = schema.sheet_write;
		const liveWrites = await scoped.select(
			sw,
			and(eq(sw.tab, TABS.places.name), isNull(sw.held_at), isNull(sw.given_up_at))
		);

		const dup = liveWrites.find((w) => {
			const rec = w.record as Record<string, unknown> | null;
			if (!rec || rec.person_key !== person.source_key) return false;
			const wCells = w.cells as Record<string, string>;
			const sameName = wCells.Name === typedName || wCells.Name === `${typedName} (suggested)`;
			return sameName && sameCellsExceptName(wCells, baseCells);
		});
		if (dup) {
			const wCells = dup.cells as Record<string, string>;
			return { ok: true, saved: true, duplicate: true, writtenName: wCells.Name, cells: wCells };
		}

		const [places, events] = await Promise.all([
			scoped.select(schema.place, eq(schema.place.archived, false)),
			scoped.select(schema.event, eq(schema.event.archived, false))
		]);
		const unreadSuggestedNames = liveWrites
			.filter((w) => !w.written_at || !orgRow.last_matched_at || w.written_at >= orgRow.last_matched_at)
			.map((w) => String((w.cells as Record<string, string>).Name ?? ''))
			.filter(Boolean);
		const existingNames = [
			...places.map((p) => p.name),
			...events.map((e) => e.event).filter((n): n is string => Boolean(n)),
			...unreadSuggestedNames
		];

		const writtenName = resolveSuggestedName(typedName, existingNames);
		const cells = writtenName === typedName ? baseCells : buildPlacesSuggestCells({ input, writtenName, firstName, todayIso });
		const recordKey = input.kind === 'location' ? placeKey(writtenName) : eventKey(cells['Date (events)'], writtenName);
		const who = person.name?.trim() || firstName;
		await queueWrite(t, orgRow.id, {
			tab: TABS.places.name,
			sheetId: newSheetId(),
			kind: 'append',
			cells,
			recordKey,
			about: `${who}: ${writtenName}`,
			record: { person_key: person.source_key }
		});
		return { ok: true, saved: true, duplicate: false, writtenName, cells };
	});

	if (txResult.ok && txResult.saved && !txResult.duplicate) {
		await flush(db, group.id, now, writer);
	}
	return txResult;
}
