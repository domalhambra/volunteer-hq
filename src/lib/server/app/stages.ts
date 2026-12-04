import type { Db } from '../db/client';
import * as schema from '../db/schema';
import { forOrg } from '../db/scope';
import { addDays } from '../../schedule/dates';
import { contactFlags, type ContactFlags } from '../../schedule/fit';
import { sheetLogLines, type SheetLogLine } from './exportBook';

/**
 * A stack's stage, in the Sheet log's own words and order. The same rule as the
 * workbook's Status formula: Verified, With the Petition Keeper, Back, then
 * Pickup overdue, Pickup due today or Out by the day it is due back, then
 * Needs a sheet count or Waiting to go out.
 */
export const STAGES = ['Needs a sheet count', 'Waiting to go out', 'Out', 'Pickup due today', 'Pickup overdue', 'Back', 'With the Petition Keeper', 'Verified'] as const;
export type Stage = (typeof STAGES)[number];

export function stageOf(l: Pick<SheetLogLine, 'sheets' | 'deliveredOn' | 'dueBack' | 'pickedUpOn' | 'keeperReceivedOn' | 'signaturesVerified'>, today: string, overdueDays: number) {
	const due = l.dueBack ?? (l.deliveredOn ? addDays(l.deliveredOn, overdueDays) : null);
	let stage: Stage;
	if (l.signaturesVerified !== null) stage = 'Verified';
	else if (l.keeperReceivedOn) stage = 'With the Petition Keeper';
	else if (l.pickedUpOn) stage = 'Back';
	else if (l.deliveredOn) stage = due! < today ? 'Pickup overdue' : due === today ? 'Pickup due today' : 'Out';
	else stage = l.sheets === null ? 'Needs a sheet count' : 'Waiting to go out';
	return { stage, due };
}

export type StackCard = {
	key: string;
	personKey: string;
	name: string;
	sheets: number | null;
	stage: Stage;
	due: string | null;
	deliveredOn: string | null;
	/** Who takes it the next step: Who delivers before it goes out, Who picks up while it is out. */
	runner: string | null;
	/** The next step has nobody set to go. */
	notAssigned: boolean;
	signatures: number | null;
	phone: string | null;
	email: string | null;
	flags: ContactFlags;
	address: string | null;
};

const DELIVER: readonly Stage[] = ['Needs a sheet count', 'Waiting to go out'];
const PICKUP: readonly Stage[] = ['Out', 'Pickup due today', 'Pickup overdue'];

/** Every stack (Sheet log row) as a card on the stage board. */
export async function stackCards(db: Db, orgId: string, today: string, overdueDays: number): Promise<StackCard[]> {
	const scoped = forOrg(db, orgId);
	const [requests, handoffs, people] = await Promise.all([scoped.select(schema.sheet_request), scoped.select(schema.handoff), scoped.select(schema.person)]);
	const personOf = new Map(people.map((p) => [p.source_key, p]));
	return sheetLogLines(requests, handoffs).map((l, i) => {
		const { stage, due } = stageOf(l, today, overdueDays);
		const p = personOf.get(l.personKey);
		const runner = DELIVER.includes(stage) ? l.whoDelivers : PICKUP.includes(stage) ? l.whoPicksUp : null;
		return {
			key: l.id ?? `${l.personKey}#${i}`,
			personKey: l.personKey,
			name: p?.name ?? l.circulator ?? 'Someone',
			sheets: l.sheets,
			stage,
			due,
			deliveredOn: l.deliveredOn,
			runner: runner?.trim() || null,
			notAssigned: (DELIVER.includes(stage) || PICKUP.includes(stage)) && !runner?.trim(),
			signatures: l.signaturesVerified ?? l.signaturesCounted ?? l.signaturesReported,
			phone: p?.phone ?? null,
			email: p?.email ?? null,
			flags: contactFlags(p?.phone, p?.email),
			address: (DELIVER.includes(stage) ? l.deliverTo : l.pickUpAt) ?? ([p?.home_address, p?.unit].filter(Boolean).join(', ') || null)
		};
	});
}

/**
 * Deliveries and pickups in the next 7 days, as the Home tab's section 6a: a
 * delivery not yet out, a pickup due within 7 days or overdue. Overdue first.
 */
export function runsAhead(cards: StackCard[], today: string) {
	const week = addDays(today, 7);
	return cards
		.filter((c) => DELIVER.includes(c.stage) || (PICKUP.includes(c.stage) && c.due !== null && c.due <= week))
		.sort((a, b) => Number(b.stage === 'Pickup overdue') - Number(a.stage === 'Pickup overdue') || (a.due ?? '9').localeCompare(b.due ?? '9'));
}
