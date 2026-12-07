import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { changer, flash, organizer } from '../../../../lib/server/app/guard';
import { personDetail } from '../../../../lib/server/app/people';
import { describeShiftByKey } from '../../../../lib/server/app/schedule';
import { placePerson } from '../../../../lib/server/app/book';
import { answerToken, askTokenFor } from '../../../../lib/server/app/tokens';
import { facts, sentMarks } from '../../../../lib/server/app/outbox';
import { ask } from '../../../../lib/schedule/messages';
import { smsLink, smsText } from '../../../../lib/schedule/messages';
import { groupTemplates } from '../../../../lib/server/app/templates';
import { dateWords, phoneWords, timeWords } from '../../../../lib/schedule/dates';
import { appEdits } from '../../../../lib/server/app/mode';

export const load: PageServerLoad = async (event) => {
	const { org } = organizer(event);
	const db = getDb();
	const shiftKey = event.url.searchParams.get('shift') ?? '';
	const personKey = event.url.searchParams.get('person') ?? '';
	const [shift, found] = await Promise.all([describeShiftByKey(db, org.id, shiftKey, org.time_zone), personDetail(db, org.id, personKey, org.time_zone)]);
	if (!shift || !found) error(404, 'That shift or person is not on your list.');
	const moved = appEdits(org.mode);
	const held = shift.people.find((p) => p.personKey === personKey && p.state === 'pencilled') ?? null;
	const token = moved && held ? await askTokenFor(db, org.id, held.bookingKey) : null;
	const name = found.person.name ?? 'there';
	const { ask: template } = await groupTemplates(db, org.id);
	const message = ask({
		about: `ask:${held?.bookingKey ?? `${personKey}|${shiftKey}`}`,
		personKey,
		name,
		email: found.person.email,
		shift: facts(shift),
		partners: shift.people.filter((p) => p.personKey !== personKey).map((p) => p.short.split(' ')[0]),
		group: org.name,
		link: token ? `${event.url.origin}/a/${token}` : null,
		template
	});
	const sent = await sentMarks(db, org.id, org.time_zone);
	return {
		shiftKey,
		personKey,
		name,
		first: name.split(' ')[0],
		phone: found.person.phone ? phoneWords(found.person.phone) : null,
		sms: found.person.phone ? smsLink(found.person.phone, smsText(message)) : null,
		when: `${shift.where.name}, ${dateWords(shift.date)}, ${timeWords(shift.start, shift.end)}.`,
		message,
		held: !!held,
		moved,
		sent: sent.get(message.about) ?? null
	};
};

export const actions: Actions = {
	pencil: async (event) => {
		const { member, org } = changer(event);
		const shiftKey = event.url.searchParams.get('shift') ?? '';
		const personKey = event.url.searchParams.get('person') ?? '';
		const done = await placePerson(getDb(), org.id, org.time_zone, { personKey, shiftKey, pencil: true, source: 'organizer', by: member.email });
		if (!done.ok) return fail(400, { error: done.why });
		await answerToken(getDb(), org.id, 'ask', { personKey, bookingKey: done.bookingKey });
		flash(event.cookies, done.words, done.change);
		redirect(303, `/refill/ask?shift=${encodeURIComponent(shiftKey)}&person=${encodeURIComponent(personKey)}`);
	}
};

