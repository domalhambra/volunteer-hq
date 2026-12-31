import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { member } from '../../../../lib/server/app/guard';
import { getDb } from '../../../../lib/server/db/client';
import { nextOpen } from '../../../../lib/server/next/gate';
import { shiftsForPerson, volunteersForShift } from '../../../../lib/server/next/openShifts';

export const GET: RequestHandler = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = member(event);
	const person = event.url.searchParams.get('person')?.trim() ?? '';
	const shift = event.url.searchParams.get('shift')?.trim() ?? '';

	if (person) {
		const data = await shiftsForPerson(getDb(), org, person);
		if (!data) error(404, 'Volunteer not found.');
		return json(data);
	}
	if (shift) {
		const data = await volunteersForShift(getDb(), org, shift);
		if (!data) error(404, 'Shift not found.');
		return json(data);
	}
	error(400, 'Ask for a person or a shift.');
};
