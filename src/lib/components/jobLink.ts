/**
 * Which links open their job over the page (G23, PF23): only a link marked
 * `data-job`, on this site, that opens in the same tab. A phone, text or email
 * link is never a job. The label never decides. Pure: no DOM needed.
 */
export function isJobLink(a: { href: string; target: string; dataset: { job?: string } }, origin: string): boolean {
	if (a.dataset.job === undefined) return false;
	if (a.target) return false;
	if (/^(tel|sms|mailto):/i.test(a.href.trim())) return false;
	try {
		return new URL(a.href, origin).origin === origin;
	} catch {
		return false;
	}
}

/**
 * The page file a job's path opens, from the app's page files: `(group)`
 * folders drop out, a `[param]` matches one segment, and the fewest params win.
 */
export function pageFileFor(path: string, files: string[]): string | null {
	const found = files
		.map((file) => {
			const route = file.replace(/^.*\/src\/routes/, '').replace(/\/\([^)]+\)/g, '').replace(/\/\+page\.svelte$/, '') || '/';
			const pattern = new RegExp(`^${route.replace(/[.*+?^${}()|\\]/g, '\\$&').replace(/\\?\[[^\]]+\\?\]/g, '[^/]+')}/?$`);
			return { file, params: (route.match(/\[/g) ?? []).length, pattern };
		})
		.filter((c) => c.pattern.test(path))
		.sort((x, y) => x.params - y.params);
	return found[0]?.file ?? null;
}

/**
 * The job pages (G23): a link to one of these opens over the page. Decided by
 * the path, never the label, so an Updates or Needs-you action is a job when
 * its href is. Phone, text and email links never match.
 */
const JOB_PATHS = [
	/^\/book(\?|$)/,
	/^\/import(\?|$)/,
	/^\/people\/new(\?|$)/,
	/^\/people\/ask-free(\?|$)/,
	/^\/people\/[^/?#]+\/call(\?|#|$)/,
	/^\/messages\/link(\?|$)/,
	// G15, G23: write the check-in or the report ask; the one message returns to `from`.
	/^\/messages\?(.*&)?only=/,
	/^\/petition\/plan(\?|$)/,
	/^\/petition\/handoff(\?|$)/,
	/^\/petition\/count(\?|$)/,
	/^\/petition\/collector(\?|$)/,
	/^\/people\/[^/?#]+\/report(\?|$)/,
	/^\/refill(\?|$)/,
	/^\/places\/[^/?#]+\?(.*&)?edit=1(&|#|$)/
];
export function isJobPath(href: string): boolean {
	return JOB_PATHS.some((p) => p.test(href));
}

/** The job's address with the way back on it: `from` is the screen and row it opened from. */
export function withFrom(href: string, from: string): string {
	const [raw, hash] = href.split('#');
	// A key built elsewhere may carry its own from; this screen's wins.
	const path = raw.replace(/([?&])from=[^&]*(&|$)/, (_m, a: string, b: string) => (b ? a : '')).replace(/[?&]$/, '');
	const sep = path.includes('?') ? '&' : '?';
	return `${path}${sep}from=${encodeURIComponent(from)}${hash === undefined ? '' : `#${hash}`}`;
}

/** A Needs-you or Updates action href: a job path gets its way back, anything else stays. */
export function jobAction(href: string, from: string): { href: string; job: boolean } {
	return isJobPath(href) ? { href: withFrom(href, from), job: true } : { href, job: false };
}

/** What a save inside the dialog does next (C1). */
export type AfterSave = { kind: 'form'; data: unknown } | { kind: 'error' } | { kind: 'load'; href: string } | { kind: 'leave'; href: string };

/**
 * A form result (a review, a refusal, a file read) shows in place. A redirect
 * to another job page, not the job's own `from`, loads in the dialog (the
 * plan's words for the runner). Any other redirect leaves the job for where it
 * went; with no location, for the page under the dialog.
 */
export function afterSave(
	result: { type: 'success' | 'failure'; data?: unknown } | { type: 'redirect'; location: string } | { type: 'error' },
	jobHref: string,
	under: string,
	origin: string
): AfterSave {
	if (result.type === 'error') return { kind: 'error' };
	if (result.type === 'success' || result.type === 'failure') return { kind: 'form', data: result.data ?? null };
	const to = (result as { location: string }).location;
	const from = new URL(jobHref, origin).searchParams.get('from');
	const key = (h: string) => {
		const u = new URL(h, origin);
		return `${u.pathname}${u.search}`;
	};
	const local = new URL(to, origin).origin === origin;
	if (local && isJobPath(key(to)) && !(from && key(to) === key(from))) return { kind: 'load', href: to };
	return { kind: 'leave', href: to || under };
}

/** A named action that keeps the job's `from` in its address, so a refusal without script still returns there (I8). */
export const actionFrom = (action: string, from: string | null | undefined) => (from ? `${action}&from=${encodeURIComponent(from)}` : action);

/** A GET form's address inside a job (the book page's finders): its action with the fields as the query. */
export function getFormUrl(action: string, fields: [string, FormDataEntryValue][], origin: string): string {
	const u = new URL(action || '/', origin);
	u.search = '';
	for (const [k, v] of fields) if (typeof v === 'string') u.searchParams.append(k, v);
	return `${u.pathname}${u.search}`;
}

/**
 * Where focus goes after a job closes: the row it opened from, by id; else the
 * line that says where that row went (`#saved`, W7); else the page heading.
 */
export function focusTarget(doc: Pick<Document, 'getElementById' | 'querySelector'>, rowId: string | null): HTMLElement | null {
	return ((rowId ? doc.getElementById(rowId) : null) ?? doc.getElementById('saved') ?? doc.querySelector('main h1')) as HTMLElement | null;
}

/** What the dialog does with a submit (G23): a page's own enhance or no open job skips it; GET loads; POST saves. */
export function submitKind(e: { defaultPrevented: boolean }, method: string, open: boolean): 'skip' | 'get' | 'post' {
	if (e.defaultPrevented || !open) return 'skip';
	return method.toLowerCase() === 'post' ? 'post' : 'get';
}

/**
 * Inside an open job, whether a link or a finder's address loads in the dialog
 * (a job page on this site) or is left to the browser as a normal navigation.
 */
export function staysInDialog(href: string, origin: string): boolean {
	try {
		const u = new URL(href, origin);
		return u.origin === origin && isJobPath(`${u.pathname}${u.search}`);
	} catch {
		return false;
	}
}

/**
 * What a link click does (G23, B7): outside a job, a marked job link opens one
 * (`open`). Inside the open job, a link to a job page loads in the dialog
 * whether marked or not (`load`): picking a spot on "Find Ivo a spot" is a plain
 * link to `/book`, and must not move the page under the dialog. A new tab, a
 * phone link or any other page is left to the browser (`pass`).
 */
export function jobClick(a: { href: string; target: string; dataset: { job?: string } }, origin: string, inJob: boolean): 'open' | 'load' | 'pass' {
	if (!inJob) return isJobLink(a, origin) ? 'open' : 'pass';
	if (a.target || /^(tel|sms|mailto):/i.test(a.href.trim())) return 'pass';
	return staysInDialog(a.href, origin) ? 'load' : 'pass';
}

/** Holds the tab title when a job opens; the returned function puts it back when the job closes (B11). */
export function holdTitle(doc: { title: string }): () => void {
	const title = doc.title;
	return () => {
		doc.title = title;
	};
}

/** What to do when a job page did not load into the dialog: go there as a normal page, never swallow the press. */
export const loadOrGo = async (load: () => Promise<boolean>, go: () => void) => {
	if (!(await load())) go();
};

/**
 * Listens for job clicks before SvelteKit's router does (D7). The router
 * handles a link click on the app's root element and navigates, which a
 * listener on the document in the bubble phase only hears after the page has
 * gone. Listening in the capture phase lets a job key open over the page; any
 * other click goes on to the router unchanged. Returns the cleanup.
 */
export function listenForJobs(doc: Pick<Document, 'addEventListener' | 'removeEventListener'>, onclick: (e: MouseEvent) => void): () => void {
	doc.addEventListener('click', onclick, true);
	return () => doc.removeEventListener('click', onclick, true);
}
