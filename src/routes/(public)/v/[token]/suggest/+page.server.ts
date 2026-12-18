import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem } from '../../../../../lib/server/app/volunteer';
import { canSuggestToWorkbook, suggestPlace, type SuggestErrors } from '../../../../../lib/server/app/suggestPlace';
import { ALL_DAYS, isIsoDate, readDays, SUGGEST_TIMES } from '../../../../../lib/schedule/suggestPlace';
import { USUAL_DAY_TOKENS } from '../../../../../lib/schedule/usualDays';
import { WARDS } from '../../../../../lib/schedule/wards';

const NO_WORKBOOK_NOTICE = 'This group has no workbook connected, so suggestions cannot be saved right now.';

export type SuggestTyped = {
	name: string;
	kind: string;
	address: string;
	ward: string;
	days: string[];
	eventDate: string;
	goDate: string;
	from: string;
	to: string;
	note: string;
};

function readForm(form: FormData): SuggestTyped {
	return {
		name: String(form.get('name') ?? '').trim().slice(0, 200),
		kind: String(form.get('kind') ?? '').trim(),
		address: String(form.get('address') ?? '').trim().slice(0, 300),
		ward: String(form.get('ward') ?? 'Not sure').trim(),
		days: readDays(form.getAll('days').map((v) => String(v))),
		eventDate: String(form.get('eventDate') ?? '').trim(),
		goDate: String(form.get('goDate') ?? '').trim(),
		from: String(form.get('from') ?? '').trim(),
		to: String(form.get('to') ?? '').trim(),
		note: String(form.get('note') ?? '').trim().slice(0, 1000)
	};
}

export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	const rawDate = event.url.searchParams.get('date')?.trim() ?? '';
	const datePrefill = isIsoDate(rawDate) ? rawDate : '';
	return {
		off: false as const,
		token: event.params.token,
		group: link.group.name,
		thanks: event.url.searchParams.get('thanks') === '1',
		noWorkbook: !canSuggestToWorkbook(link.group),
		noWorkbookNotice: NO_WORKBOOK_NOTICE,
		datePrefill,
		wards: WARDS,
		days: USUAL_DAY_TOKENS,
		allDays: ALL_DAYS,
		times: SUGGEST_TIMES
	};
};

export const actions: Actions = {
	default: async (event) => {
		const link = await fromPersonLink(getDb(), event.params.token);
		if (!link) error(404, 'We could not find this link. Check that it was copied whole, or ask the person who sent it.');

		const typed = readForm(await event.request.formData());
		if (!canSuggestToWorkbook(link.group)) {
			return fail(403, { noWorkbookNotice: NO_WORKBOOK_NOTICE, typed, errors: {} as SuggestErrors });
		}

		const result = await suggestPlace(getDb(), link.group, link.person, typed, new Date());
		if (!result.ok) {
			return fail(400, { errors: result.errors, typed });
		}
		if (!result.saved) {
			return fail(403, { noWorkbookNotice: NO_WORKBOOK_NOTICE, typed, errors: {} as SuggestErrors });
		}
		redirect(303, `/v/${event.params.token}/suggest?thanks=1`);
	}
};
