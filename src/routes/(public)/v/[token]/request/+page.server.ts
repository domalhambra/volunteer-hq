import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../../lib/server/db/client';
import { fromPersonLink, linkProblem } from '../../../../../lib/server/app/volunteer';
import { writesWorkbook } from '../../../../../lib/server/app/mode';
import { requestSheets, type RequestErrors } from '../../../../../lib/server/app/sheetRequest';
import { addressOnFileOf } from '../../../../../lib/schedule/address';
import { todayIn } from '../../../../../lib/schedule/dates';
import { ownTimeThanks } from '../../../../../lib/schedule/moreWords';

export type RequestTyped = {
	n: string;
	how: string;
	deliverTo?: string;
	instructions: string;
	planText: string;
	back: string;
	returnPlace: string;
	returnOther: string;
	backBy: string;
	anythingElse: string;
};

export const load: PageServerLoad = async (event) => {
	const link = await fromPersonLink(getDb(), event.params.token);
	if (!link) return await linkProblem(getDb(), event.params.token);
	if (!writesWorkbook(link.group.mode) || !link.group.petition_on) error(404, 'We could not find this page.');

	return {
		off: false as const,
		token: event.params.token,
		group: link.group.name,
		today: todayIn(link.group.time_zone, new Date()),
		addressOnFile: addressOnFileOf(link.person)
	};
};

export const actions: Actions = {
	default: async (event) => {
		const link = await fromPersonLink(getDb(), event.params.token);
		if (!link || !writesWorkbook(link.group.mode) || !link.group.petition_on) {
			error(404, 'We could not find this page.');
		}
		const addressOnFile = addressOnFileOf(link.person);
		const form = await event.request.formData();
		const typed: RequestTyped = {
			n: String(form.get('n') ?? '').trim(),
			how: String(form.get('how') ?? '').trim(),
			...(form.has('deliverTo') ? { deliverTo: String(form.get('deliverTo') ?? '').trim().slice(0, 300) } : {}),
			instructions: String(form.get('instructions') ?? '').trim().slice(0, 500),
			planText: String(form.get('planText') ?? '').trim().slice(0, 500),
			back: String(form.get('back') ?? '').trim(),
			returnPlace: String(form.get('returnPlace') ?? (addressOnFile ? 'address' : 'other')).trim(),
			returnOther: String(form.get('returnOther') ?? '').trim().slice(0, 300),
			backBy: String(form.get('backBy') ?? '').trim(),
			anythingElse: String(form.get('anythingElse') ?? '').trim().slice(0, 500)
		};

		const returnWhere =
			typed.back === 'pickup'
				? addressOnFile && typed.returnPlace !== 'other'
					? addressOnFile
					: typed.returnOther
				: null;

		const saved = await requestSheets(
			getDb(),
			link.group,
			link.person.source_key,
			{
				count: typed.n,
				how: typed.how,
				deliverTo: typed.deliverTo ?? null,
				deliveryInstructions: typed.instructions,
				planText: typed.planText,
				returnHow: typed.back,
				returnWhere,
				backBy: typed.backBy,
				anythingElse: typed.anythingElse
			},
			new Date()
		);

		if (!saved.ok) {
			return fail(400, { errors: saved.errors as RequestErrors, typed });
		}
		redirect(303, `/v/${event.params.token}?done=${encodeURIComponent(ownTimeThanks(saved.count, saved.how))}`);
	}
};
