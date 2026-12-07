import { eq } from 'drizzle-orm';
import type { Db } from '../../src/lib/server/db/client';
import * as schema from '../../src/lib/server/db/schema';

/** A cookie jar that behaves like SvelteKit's for set, get and delete. */
export function jar() {
	const store = new Map<string, string>();
	return {
		store,
		get: (k: string) => store.get(k),
		set: (k: string, v: string) => void store.set(k, v),
		delete: (k: string) => void store.delete(k),
		getAll: () => [...store].map(([name, value]) => ({ name, value })),
		serialize: () => ''
	};
}

/** A request event for a load or an action, signed in as a member of the group. */
export async function eventFor(
	db: Db,
	orgId: string,
	opts: {
		role?: 'organizer' | 'viewer';
		path?: string;
		form?: Record<string, string | string[]>;
		params?: Record<string, string>;
		seesPrivate?: boolean;
		signedOut?: boolean;
		memberId?: string;
		email?: string;
	} = {}
) {
	const [org] = await db.select().from(schema.org).where(eq(schema.org.id, orgId));
	const body = new FormData();
	for (const [k, v] of Object.entries(opts.form ?? {})) for (const x of [v].flat()) body.append(k, x);
	const url = new URL(`http://localhost${opts.path ?? '/'}`);
	// A member stored in the group signs in as that row, as the hook loads it (its saved Pipeline view, its name).
	const [stored] = opts.memberId && /^[0-9a-f-]{36}$/.test(opts.memberId) ? await db.select().from(schema.member).where(eq(schema.member.id, opts.memberId)) : [];
	return {
		locals: opts.signedOut
			? { member: null, org: null, operator: null }
			: {
					member: stored ?? { id: opts.memberId ?? 'm1', org_id: orgId, email: opts.email ?? 'someone@example.org', role: opts.role ?? 'organizer', sees_private: !!opts.seesPrivate, created_at: new Date() },
					org,
					operator: null
				},
		url,
		params: opts.params ?? {},
		cookies: jar(),
		request: new Request(url, { method: 'POST', body })
	} as never;
}

/** Runs a load or action and returns what it threw or returned. */
export async function outcome(fn: () => unknown) {
	try {
		return { returned: await fn() };
	} catch (thrown) {
		return { thrown: thrown as { status?: number; location?: string; body?: { message?: string } } };
	}
}
