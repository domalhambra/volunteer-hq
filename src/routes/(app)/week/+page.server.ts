import type { PageServerLoad } from './$types';
import { getDb } from '../../../lib/server/db/client';
import { organizer } from '../../../lib/server/app/guard';
import { freeWords, weekPlan } from '../../../lib/server/app/week';
import { addDays, dateWords, mondayOf, todayIn } from '../../../lib/schedule/dates';
import { appEdits } from '../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const today = todayIn(org.time_zone);
	const asked = event.url.searchParams.get('week') ?? '';
	const monday = mondayOf(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today);
	const plan = await weekPlan(getDb(), org.id, monday, org.time_zone);
	const covered = plan.slots.filter((s) => s.shifts.length > 0 && s.open === 0).length;
	const sentence =
		plan.slots.length === 0
			? 'No priorities are set for this week.'
			: `${plan.slots.length} ${plan.slots.length === 1 ? 'priority' : 'priorities'} this week. ${covered} ${covered === 1 ? 'is' : 'are'} covered. ${plan.slots.length - covered} still ${plan.slots.length - covered === 1 ? 'needs' : 'need'} people.`;
	return {
		monday,
		range: `${dateWords(monday)} to ${dateWords(addDays(monday, 6))}`,
		earlier: addDays(monday, -7),
		later: addDays(monday, 7),
		sentence,
		note: plan.row?.notes ?? null,
		slots: plan.slots,
		free: plan.free.map((f) => ({ ...f, askedOn: f.askedOn ? dateWords(f.askedOn) : null, freeWords: freeWords(f.days) })),
		askedNoAnswer: plan.askedNoAnswer.map((a) => ({ ...a, askedOn: dateWords(a.askedOn) })),
		askedCount: plan.askedCount,
		moved: appEdits(org.mode)
	};
};
