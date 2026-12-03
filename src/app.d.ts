// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { member, org } from './lib/server/db/schema';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			member: typeof member.$inferSelect | null;
			org: typeof org.$inferSelect | null;
			/** The operator's email when the operator cookie is valid. */
			operator: string | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
