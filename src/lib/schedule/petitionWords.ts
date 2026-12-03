/**
 * The petition pages' sentences. Pure: numbers in, words out.
 * Wording rule: state the numbers that keep the effort on pace, and never
 * describe the effort as behind, late or short.
 */

/** `booked` and `ifFill` are signature estimates; `people` is the head count booked. */
export type Next7Day = { date: string; booked: number; ifFill: number; open: number; people: number };

const num = (n: number) => Math.round(n).toLocaleString('en-US');
const utc = (iso: string, opts: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(`${iso}T00:00:00Z`));
const monthDay = (iso: string) => utc(iso, { month: 'long', day: 'numeric' });
const weekdayName = (iso: string) => utc(iso, { weekday: 'long' });
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const daysBetween = (a: string, b: string) =>
	Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);

/** "A", "A and B", "A, B and C". */
const joined = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** The pace sentences: where the last 14 days lead, and what keeps the effort on pace. */
export function paceSentence(o: {
	reachDate: string | null;
	byDate: string | null;
	held: number;
	needed: number | null;
	perWeek: number | null;
	/** The goal count, for the "you reach 5,000" clause. */
	goal?: number | null;
}): string[] {
	const lines: string[] = [];
	const goal = o.goal ?? null;
	const goalWords = goal === null ? 'the goal' : num(goal);
	if (o.reachDate) {
		let first = `At the pace of the last 14 days you reach ${goalWords} on ${monthDay(o.reachDate)}.`;
		if (o.byDate) {
			const gap = daysBetween(o.reachDate, o.byDate);
			if (gap > 0) first += ` That is ${plural(gap, 'day', 'days')} before ${monthDay(o.byDate)}.`;
			else if (gap === 0) first += ` That is the day you need it.`;
			else first += ` That is ${plural(-gap, 'day', 'days')} after ${monthDay(o.byDate)}.`;
		}
		lines.push(first);
	} else if (o.held <= 0) {
		lines.push('No signatures came in over the last 14 days, so there is no pace to carry forward yet.');
	}
	if (o.needed === null) {
		if (o.held > 0) lines.push(`The last 14 days brought ${num(o.held)} a day.`);
		return lines;
	}
	if (o.needed === 0) {
		lines.push(goal === null ? 'The goal is reached.' : `You have reached ${num(goal)}.`);
		return lines;
	}
	const reachesInTime = o.reachDate !== null && o.byDate !== null && o.reachDate <= o.byDate;
	if (reachesInTime) {
		lines.push(`You need ${num(o.needed)} a day. The last 14 days brought ${num(o.held)} a day.`);
	} else {
		const week = o.perWeek !== null ? `, about ${num(o.perWeek)} a week` : '';
		lines.push(`To finish by ${o.byDate ? monthDay(o.byDate) : 'the date'}: ${num(o.needed)} a day${week}.`);
	}
	return lines;
}

/** The next-7-days sentence: what booked shifts bring, and what the empty days could. */
export function next7Sentence(o: { next7: Next7Day[]; needed: number | null }): string {
	const total = o.next7.reduce((n, d) => n + d.booked, 0);
	const people = o.next7.reduce((n, d) => n + d.people, 0);
	// With no estimate to give, state the head count instead of "about 0".
	let out =
		total > 0
			? `In the next 7 days, booked shifts should bring about ${num(total)}.`
			: people > 0
				? `In the next 7 days, ${plural(people, 'person is', 'people are')} booked.`
				: 'No one is booked in the next 7 days yet.';
	const needed = o.needed;
	if (needed !== null && needed > 0) {
		// The longest run of consecutive days that each meet the daily need.
		let best: Next7Day[] = [];
		let run: Next7Day[] = [];
		for (const d of o.next7) {
			if (d.booked >= needed) {
				run.push(d);
				if (run.length > best.length) best = [...run];
			} else run = [];
		}
		if (best.length) {
			const span = best.length === 1 ? weekdayName(best[0].date) : `${weekdayName(best[0].date)} to ${weekdayName(best[best.length - 1].date)}`;
			out += ` ${span} ${best.length === 1 ? 'brings' : 'each bring'} at least the ${num(needed)} a day that keeps you on pace.`;
		}
	}
	const empty = o.next7.filter((d) => d.people === 0 && d.open > 0);
	const days = joined(empty.map((d) => weekdayName(d.date)));
	if (empty.length === 1) {
		const d = empty[0];
		out +=
			d.ifFill > 0
				? ` ${days} has no one booked yet: filling its ${plural(d.open, 'open spot', 'open spots')} would bring about ${num(d.ifFill)}.`
				: ` ${days} has no one booked yet: ${plural(d.open, 'open spot', 'open spots')}.`;
	} else if (empty.length > 1) {
		out += empty.every((d) => d.ifFill > 0)
			? ` ${days} have no one booked yet: filling their open spots would bring about ${joined(empty.map((d) => num(d.ifFill)))}.`
			: ` ${days} have no one booked yet: ${joined(empty.map((d) => num(d.open)))} open spots.`;
	}
	return out;
}

/** The line under the pace chart: where the pace of the last 14 days lands on the date. */
export function paceOutcome(o: { inHand: number; held: number; daysLeft: number | null; goal: number; byDate: string | null }): string | null {
	if (!o.byDate || o.daysLeft === null || !(o.goal > 0)) return null;
	if (o.daysLeft < 0) return `${monthDay(o.byDate)} has passed. ${num(o.inHand)} of ${num(o.goal)} are in hand.`;
	const at = Math.round(o.inHand + o.held * o.daysLeft);
	const over = at - o.goal;
	if (over > 0) return `${num(over)} over on ${monthDay(o.byDate)} if nothing changes.`;
	if (over === 0) return `Right at ${num(o.goal)} on ${monthDay(o.byDate)} if nothing changes.`;
	return `About ${num(at)} of ${num(o.goal)} on ${monthDay(o.byDate)} if nothing changes.`;
}
