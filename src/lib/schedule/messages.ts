/**
 * Every message the app writes for the organizer to send (spec section 8). The
 * app sends nothing. A message has who it goes to, a subject and the words. A
 * message to more than one volunteer puts the addresses in Bcc. In mirror mode
 * no message carries an answer link; `link` is passed only after the move.
 */
import { dateWords, daysBetween, shortDateWords, timeWords, weekdayWords } from './dates';
import type { DennisWords, Line } from './dennisWords';
import type { PlanLike } from './sheets';
import { renderTemplate, type FillIn, type Template } from './templates';

export type Message = {
	/** Identifies the message for "I sent it". */
	about: string;
	kind: 'reminder' | 'booked' | 'changed' | 'ask' | 'free' | 'week' | 'link' | 'runner' | 'report' | 'sheets' | 'setup';
	to: string[];
	bcc: boolean;
	subject: string;
	body: string;
	personKey?: string;
	/** The first name of the one person it goes to. */
	toName?: string;
	/**
	 * Every line of the email in order, held ones marked. Set only when one is
	 * held. `body` leaves the held lines out.
	 */
	lines?: Line[];
};

export type ShiftFacts = {
	where: string;
	address: string | null;
	date: string;
	start: string;
	end: string;
};

const first = (name: string) => name.trim().split(/\s+/)[0] || 'there';
const at = (s: ShiftFacts) => `${s.where}, ${dateWords(s.date)}, ${timeWords(s.start, s.end)}`;
const block = (s: ShiftFacts) =>
	[dateWords(s.date), timeWords(s.start, s.end), s.where, s.address].filter(Boolean).join('\n');
const sign = (group: string) => `Thanks,\n${group}`;
const list = (names: string[]) =>
	names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const plain = (text: string): Line => ({ text, held: false });

const startWords = (s: ShiftFacts) => timeWords(s.start, s.end).split(' to ')[0];

/**
 * The group's template with this email's fill-ins put in, or null when there is
 * no template or a link it uses has no value: the builder then writes its own words.
 * Called at build time only (templates.ts imports `compose` from here).
 */
function fromTemplate(t: Template | null | undefined, values: Partial<Record<FillIn, string | null>>) {
	return t ? renderTemplate(t, values) : null;
}

/**
 * The body without held lines and without two blank lines in a row (or a blank
 * at either end), plus the full line list when any line is held: one entry per
 * line, so a template's email and the app's own list their lines alike.
 */
export function compose(parts: (string | Line)[]): { body: string; lines?: Line[] } {
	const all = parts.flatMap((p) => {
		const l = typeof p === 'string' ? plain(p) : p;
		return l.text.split('\n').map((text) => ({ text, held: l.held }));
	});
	const kept: string[] = [];
	for (const l of all) {
		if (l.held) continue;
		if (l.text === '' && (kept.length === 0 || kept.at(-1) === '')) continue;
		kept.push(l.text);
	}
	while (kept.at(-1) === '') kept.pop();
	const lines: Line[] = [];
	for (const l of all) {
		if (l.text === '' && !l.held && (lines.length === 0 || (lines.at(-1)!.text === '' && !lines.at(-1)!.held))) continue;
		lines.push(l);
	}
	while (lines.length && lines.at(-1)!.text === '' && !lines.at(-1)!.held) lines.pop();
	return { body: kept.join('\n'), ...(all.some((l) => l.held) ? { lines } : {}) };
}

/** What a planned drop-off run says: who, how many, and the day. */
export type RunLike = { runner: string | null; date: string | null; sheets: number | null };

/**
 * The reminder's one line about petition sheets (spec 7). `link` is the whole
 * address of the volunteer's sheets question, or null in mirror mode. No record
 * holds a time of day, so the pickup line names a day, never an hour (PF18).
 */
export function reminderSheetsLine(plan: PlanLike | null, run: RunLike | null, link: string | null): string {
	switch (plan?.has) {
		case 'have':
			return 'Bring your petition sheets and a pen.';
		case 'print':
			return 'Bring the sheets you printed.';
		case 'pickup': {
			const spot = [plan.pickup_at?.trim(), plan.giver_day ? weekdayWords(plan.giver_day) : null].filter(Boolean).join(', ');
			return `Pick up your sheets: ${spot || 'your organizer will text you where'}.`;
		}
		case 'dropoff': {
			const at = plan.deliver_to?.trim() ? ` at ${plan.deliver_to.trim()}` : '';
			if (!run?.runner) return `We drop off sheets${at} before your shift.`;
			const count = run.sheets ?? plan.sheets;
			const day = run.date ? ` on ${weekdayWords(run.date)}` : '';
			return `${first(run.runner)} drops off ${count === null ? '' : `${count} `}sheets${at}${day}.`;
		}
		default:
			return link ? `Do you have petition sheets? Tell us here: ${link}` : 'Do you have petition sheets? Reply and tell us.';
	}
}

/** The day-before reminder to one person. Worded "See you tomorrow" when already confirmed. */
export function reminder(o: {
	bookingKey: string;
	personKey: string;
	name: string;
	email: string | null;
	shift: ShiftFacts;
	partners: string[];
	confirmed: boolean;
	group: string;
	link?: string | null;
	/** The sheets line (`reminderSheetsLine`), when the petition is on. */
	sheets?: string | null;
	/** Dennis's contact line; held out until Dennis approves it. */
	contact?: Line | null;
	/** The group's `reminder` template, or `reminder-confirmed` when confirmed. */
	template?: Template | null;
}): Message {
	const own = {
		about: `reminder:${o.bookingKey}`,
		kind: 'reminder' as const,
		to: o.email ? [o.email] : [],
		bcc: false,
		personKey: o.personKey,
		toName: first(o.name)
	};
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		shift: block(o.shift),
		place: o.shift.where,
		'start time': startWords(o.shift),
		time: timeWords(o.shift.start, o.shift.end),
		'sheets line': o.sheets ?? null,
		'with line': o.partners.length ? `You'll be with ${list(o.partners)}.` : null,
		...(o.confirmed ? { 'your link': o.link ?? null } : { 'yes or no link': o.link ?? null })
	});
	if (t) return { ...own, ...t };
	const lines: (string | Line)[] = o.confirmed
		? [`Hi ${first(o.name)}. See you tomorrow.`, '', block(o.shift)]
		: [`Hi ${first(o.name)}. You're signed up for tomorrow.`, '', block(o.shift)];
	if (o.sheets) lines.push('', o.sheets);
	if (o.partners.length) lines.push('', `You'll be with ${list(o.partners)}.`);
	if (!o.confirmed) {
		lines.push('', 'Can you still make it?');
		if (o.link) lines.push(`Tap here to say yes or no: ${o.link}`);
		else lines.push('Reply to this email to say yes or no.');
		lines.push('Either answer helps. If you cannot come, saying so now gives someone else time to take the spot.');
	} else if (o.link) {
		lines.push('', `Plans changed? Tap here: ${o.link}`);
	}
	if (o.contact) lines.push('', o.contact);
	lines.push('', 'Bringing a friend? Just bring them. No need to sign them up.', '', sign(o.group));
	const c = compose(lines);
	return {
		about: `reminder:${o.bookingKey}`,
		kind: 'reminder',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: o.confirmed
			? `See you tomorrow at ${o.shift.where}`
			: `Tomorrow at ${startWords(o.shift)}: ${o.shift.where}. Can you still make it?`,
		...c,
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** One reminder for everyone on a shift, in Bcc. It carries no personal links. */
export function placeReminder(o: {
	shiftKey: string;
	emails: string[];
	shift: ShiftFacts;
	group: string;
	contact?: Line | null;
	template?: Template | null;
}): Message {
	const own = { about: `reminder-place:${o.shiftKey}`, kind: 'reminder' as const, to: o.emails, bcc: true };
	const t = fromTemplate(o.template, { shift: block(o.shift), place: o.shift.where, time: timeWords(o.shift.start, o.shift.end) });
	if (t) return { ...own, ...t };
	const c = compose([
		"Hi all. You're signed up for tomorrow.",
		'',
		block(o.shift),
		'',
		'Can you still make it? Reply to this email to say yes or no.',
		...(o.contact ? ['', o.contact] : []),
		'',
		'Bringing a friend? Just bring them.',
		'',
		sign(o.group)
	]);
	return {
		about: `reminder-place:${o.shiftKey}`,
		kind: 'reminder',
		to: o.emails,
		bcc: true,
		subject: `Tomorrow: ${o.shift.where}, ${timeWords(o.shift.start, o.shift.end)}`,
		...c
	};
}

export function booked(o: {
	bookingKey: string;
	personKey: string;
	name: string;
	email: string | null;
	shift: ShiftFacts;
	group: string;
	link?: string | null;
	/** Dennis's Before your shift list and contact line, for the app's own words. */
	words?: DennisWords | null;
	template?: Template | null;
}): Message {
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		shift: block(o.shift),
		place: o.shift.where,
		date: shortDateWords(o.shift.date),
		time: timeWords(o.shift.start, o.shift.end),
		'your link': o.link ?? null
	});
	if (t) {
		return { about: `booked:${o.bookingKey}`, kind: 'booked', to: o.email ? [o.email] : [], bcc: false, ...t, personKey: o.personKey, toName: first(o.name) };
	}
	const lines: (string | Line)[] = [`Hi ${first(o.name)}. You're booked. Thank you.`, '', block(o.shift), ''];
	let shown = true;
	if (o.words) {
		const items: Line[] = o.words.before.map((l) => ({ ...l, text: `- ${l.text}` }));
		if (o.words.contact) items.push({ ...o.words.contact, text: `- ${o.words.contact.text}` });
		if (items.length) {
			// The heading shows in the email only when a line under it does.
			shown = items.some((l) => !l.held);
			lines.push('Before your shift:', ...items, '');
		}
	}
	if (o.link) lines.push(`Your shifts, any time: ${o.link}`, '');
	lines.push("You'll get a reminder the day before.", '');
	// Mirror mode carries no link: the volunteer answers by reply (spec 7).
	if (!o.link) lines.push('Questions? Reply to this email.', '');
	lines.push(sign(o.group));
	const c = compose(lines);
	if (!shown) c.body = compose(lines.filter((l) => l !== 'Before your shift:')).body;
	return {
		about: `booked:${o.bookingKey}`,
		kind: 'booked',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `You're booked: ${o.shift.where}, ${shortDateWords(o.shift.date)}`,
		...c,
		personKey: o.personKey,
		toName: first(o.name)
	};
}

export function changed(o: {
	bookingKey: string;
	personKey: string;
	name: string;
	email: string | null;
	from: ShiftFacts;
	to: ShiftFacts | null;
	group: string;
	link?: string | null;
	template?: Template | null;
}): Message {
	const own = {
		about: `changed:${o.bookingKey}`,
		kind: 'changed' as const,
		to: o.email ? [o.email] : [],
		bcc: false,
		personKey: o.personKey,
		toName: first(o.name)
	};
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		place: o.from.where,
		date: shortDateWords(o.from.date),
		'old shift': at(o.from),
		'new shift': o.to ? `Now you're at:\n\n${block(o.to)}` : 'That shift is off for you now. Thank you for being ready to help.',
		'your link': o.link ?? null
	});
	if (t) return { ...own, ...t };
	const lines = [`Hi ${first(o.name)}. Your shift changed.`, '', `You were down for ${at(o.from)}.`];
	lines.push(o.to ? `Now you're at:\n\n${block(o.to)}` : 'That shift is off for you now. Thank you for being ready to help.');
	if (o.link) lines.push('', `Your shifts, any time: ${o.link}`);
	lines.push('', 'Questions? Reply to this email.', '', sign(o.group));
	return {
		about: `changed:${o.bookingKey}`,
		kind: 'changed',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `Your shift changed: ${o.from.where}, ${shortDateWords(o.from.date)}`,
		body: lines.join('\n'),
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** "Can you take this spot". With a link after the move; a reply before it. */
export function ask(o: {
	about: string;
	personKey: string;
	name: string;
	email: string | null;
	shift: ShiftFacts;
	partners: string[];
	group: string;
	link?: string | null;
	/** Its words have no `{with line}`: the one-line email has no line to give it. */
	template?: Template | null;
}): Message {
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		place: o.shift.where,
		date: shortDateWords(o.shift.date),
		'long date': dateWords(o.shift.date),
		time: timeWords(o.shift.start, o.shift.end),
		'yes or no link': o.link ?? null
	});
	if (t) return { about: o.about, kind: 'ask', to: o.email ? [o.email] : [], bcc: false, ...t, personKey: o.personKey, toName: first(o.name) };
	const with_ = o.partners.length ? `, with ${list(o.partners)}` : '';
	const tail = o.link ? `Yes or no, tap here: ${o.link}` : 'Yes or no? Just reply.';
	return {
		about: o.about,
		kind: 'ask',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `Can you take a spot at ${o.shift.where}?`,
		body: `Hi ${first(o.name)}. A spot opened up at ${o.shift.where}, ${dateWords(o.shift.date)}, ${timeWords(o.shift.start, o.shift.end)}${with_}. Could you take it? ${tail}\n\n${sign(o.group)}`,
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** "Who is free next week": one message, addresses in Bcc, one shared link after the move. */
export function whoIsFree(o: {
	monday: string;
	sunday: string;
	emails: string[];
	group: string;
	link?: string | null;
	template?: Template | null;
}): Message {
	const range = `${shortDateWords(o.monday)} to ${shortDateWords(o.sunday)}`;
	const t = fromTemplate(o.template, { week: range, 'free link': o.link ?? null });
	if (t) return { about: `free:${o.monday}`, kind: 'free', to: o.emails, bcc: true, ...t };
	const how = o.link ? `Tap here and pick your days. It takes a minute: ${o.link}` : 'Reply with the days and times you could do, and the parts of town you would go to.';
	return {
		about: `free:${o.monday}`,
		kind: 'free',
		to: o.emails,
		bcc: true,
		subject: `Can you help the week of ${shortDateWords(o.monday)}?`,
		body: `Hi all,\n\nWe are out again next week, ${range}. Which days could you help?\n\n${how}\n\n${sign(o.group)}`
	};
}

/** "The week" for named staff: places, times and short names only. */
export function theWeek(o: {
	monday: string;
	from: string;
	to: string;
	emails: string[];
	sentence: string;
	extra: string;
	days: { date: string; lines: string[] }[];
	group: string;
	/** The organizer's `extra` still goes above the template's words. */
	template?: Template | null;
}): Message {
	const top = o.extra.trim() ? [o.extra.trim(), ''] : [];
	const days = o.days.flatMap((d) => [`${dateWords(d.date)}`, ...d.lines.map((l) => `  ${l}`), '']);
	const subject = `Volunteer schedule, ${shortDateWords(o.from)} to ${shortDateWords(o.to)}`;
	const own = { about: `week:${o.from}`, kind: 'week' as const, to: o.emails, bcc: false };
	const t = fromTemplate(o.template, {
		week: `${shortDateWords(o.from)} to ${shortDateWords(o.to)}`,
		schedule: [o.sentence, '', ...days].join('\n').replace(/\n+$/, '')
	});
	if (t) {
		const above = top.length ? [...top[0].split('\n'), ''] : [];
		return {
			...own,
			subject: t.subject,
			body: [...above, t.body].join('\n'),
			...(t.lines ? { lines: [...above.map(plain), ...t.lines] } : {})
		};
	}
	const body = [...top, o.sentence, '', ...days, `Sent from Volunteer HQ for ${o.group}.`].join('\n');
	return {
		about: `week:${o.from}`,
		kind: 'week',
		to: o.emails,
		bcc: false,
		subject,
		body
	};
}

export function yourLink(o: { personKey: string; name: string; email: string | null; link: string; group: string; template?: Template | null }): Message {
	const own = { about: `link:${o.personKey}:${o.link.slice(-8)}`, kind: 'link' as const, to: o.email ? [o.email] : [], bcc: false };
	const t = fromTemplate(o.template, { 'first name': first(o.name), 'your link': o.link });
	if (t) return { ...own, ...t, personKey: o.personKey, toName: first(o.name) };
	return {
		...own,
		subject: 'Your shifts, in one place',
		body: `Hi ${first(o.name)}. This is your own page for volunteering with ${o.group}. You can see your shifts, say if you can make it, and pick open spots:\n\n${o.link}\n\nKeep this link to yourself. No password needed.\n\n${sign(o.group)}`,
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** B16: "today" only for today's shift; "on Thursday" within the week past; else "on Dec 4". */
function shiftDayWords(date: string, today: string): string {
	const ago = daysBetween(date, today);
	if (ago === 0) return 'today';
	if (ago > 0 && ago < 7) return `on ${weekdayWords(date)}`;
	return `on ${shortDateWords(date)}`;
}

/**
 * "How did it go?" (spec 7): one per volunteer per shift, never in Bcc, since
 * each carries its own link. `link` is the volunteer's own address, or null in
 * mirror mode, where it asks for a reply instead.
 */
export function howDidItGo(o: {
	bookingKey: string;
	personKey: string;
	name: string;
	email: string | null;
	shift: ShiftFacts;
	group: string;
	link: string | null;
	/** The group's today; the shift's own day when left out. */
	today?: string;
	template?: Template | null;
}): Message {
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		place: o.shift.where,
		when: shiftDayWords(o.shift.date, o.today ?? o.shift.date),
		'report link': o.link ? `${o.link}/report?booking=${encodeURIComponent(o.bookingKey)}` : null
	});
	if (t) return { about: `report:${o.bookingKey}`, kind: 'report', to: o.email ? [o.email] : [], bcc: false, ...t, personKey: o.personKey, toName: first(o.name) };
	const ask = o.link
		? `How did it go? Your signature collection report takes a minute. Tell us here: ${o.link}/report?booking=${encodeURIComponent(o.bookingKey)}`
		: 'How did it go? Reply with about how many signatures you got, and where we can pick up the signed sheets.';
	const lines = [`Hi ${first(o.name)}. Thank you for going to ${o.shift.where} ${shiftDayWords(o.shift.date, o.today ?? o.shift.date)}.`, '', ask];
	if (o.link) lines.push('', "We'll ask about how many signatures you got and how the signed sheets get back to us.");
	lines.push('', sign(o.group));
	return {
		about: `report:${o.bookingKey}`,
		kind: 'report',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `How did it go at ${o.shift.where}?`,
		body: lines.join('\n'),
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** "Ask about sheets": asks one volunteer the sheets question for one booking (spec 7). */
export function askSheets(o: {
	bookingKey: string;
	personKey: string;
	name: string;
	email: string | null;
	shift: ShiftFacts;
	group: string;
	link: string | null;
	template?: Template | null;
}): Message {
	const t = fromTemplate(o.template, {
		'first name': first(o.name),
		day: weekdayWords(o.shift.date),
		place: o.shift.where,
		date: shortDateWords(o.shift.date),
		'sheets link': o.link ? `${o.link}/sheets?booking=${encodeURIComponent(o.bookingKey)}` : null
	});
	if (t) return { about: `sheets:${o.bookingKey}`, kind: 'sheets', to: o.email ? [o.email] : [], bcc: false, ...t, personKey: o.personKey, toName: first(o.name) };
	const how = o.link
		? `Do you have petition sheets for it? Tell us here, it is three taps: ${o.link}/sheets?booking=${encodeURIComponent(o.bookingKey)}`
		: 'Do you have petition sheets for it? Reply and tell us.';
	return {
		about: `sheets:${o.bookingKey}`,
		kind: 'sheets',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `Petition sheets for ${weekdayWords(o.shift.date)} at ${o.shift.where}`,
		body: [`Hi ${first(o.name)}. Thanks for taking ${weekdayWords(o.shift.date)} at ${o.shift.where}.`, how, sign(o.group)].join('\n'),
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** "Send <first> the Onboarding form": the group's Onboarding form address, for a person who has not filled it in. */
export function setupFormAsk(o: { personKey: string; name: string; email: string | null; link: string; group: string; template?: Template | null }): Message {
	const t = fromTemplate(o.template, { 'first name': first(o.name), 'form link': o.link });
	if (t) return { about: `setup:${o.personKey}`, kind: 'setup', to: o.email ? [o.email] : [], bcc: false, ...t, personKey: o.personKey, toName: first(o.name) };
	return {
		about: `setup:${o.personKey}`,
		kind: 'setup',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: `Please fill in the ${o.group} Onboarding form`,
		body: [
			`Hi ${first(o.name)}. Thank you for volunteering with ${o.group}.`,
			'',
			`Before you pick a shift, please fill in the Onboarding form. It takes a few minutes: ${o.link}`,
			'',
			sign(o.group)
		].join('\n'),
		personKey: o.personKey,
		toName: first(o.name)
	};
}

/** A new Gmail draft with the three parts filled in. */
export function gmailLink(m: Message): string {
	const params = new URLSearchParams({ view: 'cm', fs: '1', su: m.subject, body: m.body });
	if (m.to.length) params.set(m.bcc ? 'bcc' : 'to', m.to.join(','));
	return `https://mail.google.com/mail/?${params.toString()}`;
}

/** A text message: the words only, for a phone. */
export const smsLink = (phone: string, body: string) =>
	`sms:${phone.replace(/\D/g, '')}?&body=${encodeURIComponent(body)}`;

/** A delivery or pickup request to one runner: one volunteer's address, one errand (spec section 9). */
/**
 * The run's place and the volunteer's address, each said once (B5): when one
 * holds the other (a drop-off at home, or home with its unit), only the longer.
 */
function placeLines(where: string | null, address: string | null): string {
	const w = (where ?? '').trim();
	const a = (address ?? '').trim();
	const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');
	if (w && a && (key(w).startsWith(key(a)) || key(a).startsWith(key(w)))) return w.length >= a.length ? w : a;
	return [w, a].filter(Boolean).join('\n');
}

export function runnerRequest(o: {
	runId: string;
	kind: 'delivery' | 'pickup';
	runner: string;
	email: string | null;
	volunteer: string;
	address: string | null;
	where: string | null;
	date: string;
	sheets: number | null;
	group: string;
	link?: string | null;
	/** Used for a drop-off only; a pickup request keeps the app's own words. */
	template?: Template | null;
}): Message {
	const t =
		o.kind === 'delivery'
			? fromTemplate(o.template, {
					runner: first(o.runner),
					volunteer: first(o.volunteer),
					date: shortDateWords(o.date),
					'long date': dateWords(o.date),
					sheets: String(o.sheets ?? 'some'),
					place: placeLines(o.where, o.address) || 'Ask me for the address.',
					'runs link': o.link ?? null
				})
			: null;
	if (t) return { about: `runner:${o.runId}`, kind: 'runner', to: o.email ? [o.email] : [], bcc: false, ...t, toName: first(o.runner) };
	const what = o.kind === 'delivery' ? `drop off ${o.sheets ?? 'some'} petition sheets with` : 'pick up petition sheets from';
	const lines = [
		`Hi ${first(o.runner)}. Could you ${what} ${first(o.volunteer)} on ${dateWords(o.date)}?`,
		'',
		placeLines(o.where, o.address) || 'Ask me for the address.',
		''
	];
	// G22: the runner's own link holds this run, with Done for when it is done.
	if (o.link) lines.push(`Your runs are on your own page, with Done for when it is done: ${o.link}`, '');
	else lines.push('Reply to tell me when it is done.', '');
	lines.push(sign(o.group));
	return {
		about: `runner:${o.runId}`,
		kind: 'runner',
		to: o.email ? [o.email] : [],
		bcc: false,
		subject: o.kind === 'delivery' ? `Petition sheets to ${first(o.volunteer)}, ${shortDateWords(o.date)}` : `Pick up petition sheets from ${first(o.volunteer)}, ${shortDateWords(o.date)}`,
		body: lines.join('\n'),
		toName: first(o.runner)
	};
}
