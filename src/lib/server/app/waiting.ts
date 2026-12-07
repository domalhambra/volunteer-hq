import { getDb } from '../db/client';
import type * as schema from '../db/schema';
import { offers, type Offer } from './outbox';

type Group = typeof schema.org.$inferSelect;

/** What `offersFor` needs of a request: its locals and its URL. */
type Request = { locals: App.Locals; url: URL };

/**
 * The emails waiting in Messages by step, worked out once per request. The
 * layout (for the pill) and the Messages pages share one promise on
 * `event.locals`, so a page that shows both reads the group once. A memo for
 * another group is not used.
 */
export function offersFor(event: Request, group: Group, now: Date): Promise<Offer[]> {
	const memo = event.locals.offers;
	if (memo && memo.orgId === group.id) return memo.promise;
	const promise = offers(getDb(), group, now, event.url.origin);
	event.locals.offers = { orgId: group.id, promise };
	return promise;
}

/**
 * The count for the pill after Messages, or null when it cannot be worked out:
 * a failure here must not break every organizer page. The log carries the
 * error's kind only, never a value.
 */
export async function waitingFor(event: Request, group: Group, now: Date): Promise<number | null> {
	try {
		return (await offersFor(event, group, now)).length;
	} catch (error) {
		console.error(`waiting count failed: group ${group.id}, ${error instanceof Error ? error.name : typeof error}`);
		return null;
	}
}
