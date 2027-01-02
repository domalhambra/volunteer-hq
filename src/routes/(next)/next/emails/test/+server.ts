import { error, json, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { flash, organizer } from '../../../../../lib/server/app/guard';
import { nextOpen } from '../../../../../lib/server/next/gate';
import {
	loadTestEmailStatus,
	submitTestEmailRequest
} from '../../../../../lib/server/next/testEmails';

const backTo = (raw: unknown, emailKey: string) => {
	const s = typeof raw === 'string' ? raw : '';
	if (/^\/next(?:[/?#]|$)/.test(s) && !s.includes('\\')) return s;
	return emailKey ? `/next/emails/${encodeURIComponent(emailKey)}` : '/next/emails';
};

/**
 * GET /next/emails/test — organizers only, 404 unless `nextOpen()`, NOT tied to `mayEmail()`.
 * Returns the allowed test addresses and, when `?id=` is given, that request's current status.
 */
export const GET: RequestHandler = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { org } = organizer(event);
	const requestId = event.url.searchParams.get('id')?.trim() || undefined;
	const status = await loadTestEmailStatus(org, { requestId });
	return json(status);
};

/**
 * POST /next/emails/test — organizers only, 404 unless `nextOpen()`, NOT tied to `mayEmail()`.
 * Accepts JSON (with JS) or FormData (without JS, redirecting back with a flash message).
 */
export const POST: RequestHandler = async (event) => {
	if (!nextOpen()) error(404, 'Not found');
	const { member: current, org } = organizer(event);

	const contentType = event.request.headers.get('content-type') ?? '';
	const wantsJson =
		contentType.includes('application/json') ||
		(event.request.headers.get('accept') ?? '').includes('application/json');

	let email = '';
	let subject = '';
	let body = '';
	let how = 'Send';
	let to: string[] = [];
	let back = '';

	if (contentType.includes('application/json')) {
		let parsed: Record<string, unknown>;
		try {
			parsed = (await event.request.json()) as Record<string, unknown>;
		} catch {
			return json({ ok: false, why: 'Could not read the test email request.' }, { status: 400 });
		}
		email = String(parsed.email ?? '');
		subject = String(parsed.subject ?? '');
		body = String(parsed.body ?? parsed.content ?? '');
		how = String(parsed.how ?? 'Send');
		to = Array.isArray(parsed.to) ? parsed.to.map((v) => String(v ?? '')) : [];
	} else {
		const form = await event.request.formData();
		email = String(form.get('email') ?? '');
		subject = String(form.get('subject') ?? '');
		body = String(form.get('body') ?? form.get('content') ?? '');
		how = String(form.get('how') ?? 'Send');
		to = form.getAll('to').map((v) => String(v));
		back = String(form.get('back') ?? '');
	}

	const res = await submitTestEmailRequest(org, current.email, { email, subject, body, how, to });

	if (wantsJson) {
		return json(res, { status: res.ok ? 200 : 400 });
	}
	flash(event.cookies, res.ok ? res.message : res.why);
	redirect(303, backTo(back, email));
};
