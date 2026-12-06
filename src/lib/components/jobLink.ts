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
	/^\/week\/email(\?|$)/,
	/^\/petition\/plan(\?|$)/,
	/^\/petition\/handoff(\?|$)/,
	/^\/refill(\/ask)?(\?|$)/,
	/^\/places\/[^/?#]+\?(.*&)?edit=1(&|#|$)/
];
export function isJobPath(href: string): boolean {
	return JOB_PATHS.some((p) => p.test(href));
}

/** The job's address with the way back on it: `from` is the screen and row it opened from. */
export function withFrom(href: string, from: string): string {
	const [path, hash] = href.split('#');
	const sep = path.includes('?') ? '&' : '?';
	return `${path}${sep}from=${encodeURIComponent(from)}${hash === undefined ? '' : `#${hash}`}`;
}

/** A Needs-you or Updates action href: a job path gets its way back, anything else stays. */
export function jobAction(href: string, from: string): { href: string; job: boolean } {
	return isJobPath(href) ? { href: withFrom(href, from), job: true } : { href, job: false };
}
