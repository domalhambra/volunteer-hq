// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { member, org } from './lib/server/db/schema';
import type { Offer } from './lib/server/app/outbox';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			member: typeof member.$inferSelect | null;
			org: typeof org.$inferSelect | null;
			/** The operator's email when the operator cookie is valid. */
			operator: string | null;
			/** The emails waiting in Messages by step, worked out once per request (`offersFor`). */
			offers?: { orgId: string; promise: Promise<Offer[]> };
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
