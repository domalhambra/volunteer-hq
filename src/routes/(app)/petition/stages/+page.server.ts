import type { PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { readGroup } from '../../../../lib/server/mirror/screens';
import { groupSettings } from '../../../../lib/server/app/homeNumbers';
import { runsAhead, stackCards, STAGES } from '../../../../lib/server/app/stages';
import { todayIn } from '../../../../lib/schedule/dates';
import { appEdits } from '../../../../lib/server/app/mode';

/** Every stack of petition sheets by stage, read-only: a card opens the forms that change it. */
export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const group = (await readGroup(getDb(), org.id)) ?? org;
	const today = todayIn(group.time_zone);
	const { overdueDays } = await groupSettings(getDb(), group);
	const cards = await stackCards(getDb(), group.id, today, overdueDays);
	return {
		today,
		overdueDays,
		// The board runs from the request to verified: the stage list read backward (it is furthest first, as B1).
		columns: [...STAGES].reverse().map((stage) => ({ stage, cards: cards.filter((c) => c.stage === stage) })),
		runs: runsAhead(cards, today),
		notAssigned: cards.filter((c) => c.notAssigned).length,
		moved: appEdits(group.mode)
	};
};
