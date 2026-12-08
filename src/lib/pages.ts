export const ALWAYS_ON_PAGES = ['schedule', 'settings'] as const;
export const HIDEABLE_PAGES = ['pipeline', 'people', 'places', 'messages', 'petition', 'updates'] as const;
export const STORED_HIDEABLE_PAGES = ['pipeline', 'people', 'places', 'messages', 'updates'] as const;

export type AlwaysOnPage = (typeof ALWAYS_ON_PAGES)[number];
export type HideablePage = (typeof HIDEABLE_PAGES)[number];
export type StoredHiddenPage = (typeof STORED_HIDEABLE_PAGES)[number];
export type AppPage = AlwaysOnPage | HideablePage;

export const PAGE_LABELS: Record<AppPage, string> = {
	schedule: 'Schedule',
	pipeline: 'Pipeline',
	people: 'People',
	places: 'Places',
	messages: 'Messages',
	petition: 'Petition',
	updates: 'Updates',
	settings: 'Settings'
};

export const isHideablePage = (value: string): value is HideablePage =>
	(HIDEABLE_PAGES as readonly string[]).includes(value);

export const isStoredHiddenPage = (value: string): value is StoredHiddenPage =>
	(STORED_HIDEABLE_PAGES as readonly string[]).includes(value);

/**
 * The list of hidden pages for a group.
 * Petition uses `petition_on` as its single source of truth; the rest live in `hidden_pages`.
 */
export function hiddenPages(group: { petition_on: boolean; hidden_pages?: readonly string[] | null }): HideablePage[] {
	const raw = new Set(group.hidden_pages ?? []);
	const out: HideablePage[] = [];
	for (const p of HIDEABLE_PAGES) {
		if (p === 'petition') {
			if (!group.petition_on) out.push('petition');
		} else if (raw.has(p)) {
			out.push(p);
		}
	}
	return out;
}

/** True when a page is shown for the group (`hidden` defaults to nothing hidden when omitted). */
export function shown(page: string, hidden?: readonly string[] | null): boolean {
	return !(hidden ?? []).includes(page);
}

/** Which hideable page a request path belongs to (including its sub-pages), or null. */
export function pageOfPath(pathname: string): HideablePage | null {
	for (const p of HIDEABLE_PAGES) {
		if (pathname === `/${p}` || pathname.startsWith(`/${p}/`)) return p;
	}
	return null;
}

/** True when a link href does not point at a hidden page. */
export function hrefShown(href: string, hidden?: readonly string[] | null): boolean {
	if (!hidden?.length) return true;
	const pathname = href.split(/[?#]/)[0];
	const page = pageOfPath(pathname);
	return !page || shown(page, hidden);
}
