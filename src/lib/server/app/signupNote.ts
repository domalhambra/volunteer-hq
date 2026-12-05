import type { Cookies } from '@sveltejs/kit';

/**
 * What a public sign-up page says back to the person who just used it: the first name they typed, and what could not
 * be booked. Typed personal details never go in the address, so it rides in a one-shot cookie, read once by the next page.
 */
export type SignupNote = { first: string; notes: string[] };

const KEY = 'vhq_signup';

export const firstOf = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0]?.slice(0, 40) ?? '';

export function rememberSignup(cookies: Cookies, note: SignupNote) {
	cookies.set(KEY, JSON.stringify(note), { path: '/', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 60 });
}

export function takeSignup(cookies: Cookies): SignupNote {
	const raw = cookies.get(KEY);
	const none = { first: '', notes: [] };
	if (!raw) return none;
	cookies.delete(KEY, { path: '/' });
	try {
		const parsed = JSON.parse(raw) as Partial<SignupNote>;
		return {
			first: typeof parsed.first === 'string' ? firstOf(parsed.first) : '',
			notes: Array.isArray(parsed.notes) ? parsed.notes.filter((n): n is string => typeof n === 'string').slice(0, 12) : []
		};
	} catch {
		return none;
	}
}
