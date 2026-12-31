import { RESTING, type Fact, type People, type PeopleFilters, type PersonRow } from '../types';
import { stepOf } from '../steps';

export const MISSING_OPTIONS = [
	{ value: 'phone', label: 'Missing a Phone Number' },
	{ value: 'email', label: 'Missing an Email Address' },
	{ value: 'either', label: 'Missing a Phone Number or Email Address' }
] as const;

export const SHOW_FIRST = 6;

export function groupHeading(group: People['groups'][number]): string {
	if (group.id === 'stars') {
		return group.heading.startsWith('★') ? group.heading : `★ ${group.heading}`;
	}
	const step = stepOf(group.id);
	if (step) {
		const prefix = `${step.n}. `;
		return group.heading.startsWith(prefix) ? group.heading : `${prefix}${group.heading}`;
	}
	return group.heading;
}

export function activeFilterLabels(filters: PeopleFilters): string[] {
	const labels: string[] = [];
	if (filters.stars) labels.push('Priority Volunteers');
	if (filters.step) {
		const step = stepOf(filters.step);
		labels.push(step ? `${step.n}. ${step.name}` : RESTING);
	}
	if (filters.ward) labels.push(`Ward ${filters.ward}`);
	if (filters.missing) {
		const opt = MISSING_OPTIONS.find((o) => o.value === filters.missing);
		if (opt) labels.push(opt.label);
	}
	return labels;
}

export function matchesQuery(row: PersonRow, rawQuery: string): boolean {
	const q = rawQuery.trim().toLowerCase();
	if (!q) return true;
	if (row.who.name.toLowerCase().includes(q)) return true;
	if ((row.who.email ?? '').toLowerCase().includes(q)) return true;
	const phone = row.who.phone ?? '';
	if (phone.toLowerCase().includes(q)) return true;
	const digits = q.replace(/\D/g, '');
	if (digits.length >= 3 && !/[a-z@]/.test(q) && phone.replace(/\D/g, '').includes(digits)) return true;
	return false;
}

export function sortFacts(facts: Fact[]): Fact[] {
	return [...facts].sort((a, b) => Number(Boolean(b.open)) - Number(Boolean(a.open)));
}

export function parseWards(wards: string | null): Set<number> {
	const found = new Set<number>();
	if (!wards) return found;
	for (const match of wards.match(/\b[1-8]\b/g) ?? []) {
		found.add(Number(match));
	}
	return found;
}

const QUAD_RE = /\b(NW|NE|SW|SE)\b/gi;

function collapseDuplicateQuadrants(text: string): string {
	return text.replace(/\b(NW|NE|SW|SE)(?:\s+\1)+\b/gi, '$1').replace(/\s{2,}/g, ' ').trim();
}

export function formatHome(address: string | null, quadrant: string | null): string | null {
	const cleanAddress = collapseDuplicateQuadrants((address ?? '').trim().replace(/,\s*$/, ''));
	const cleanQuadrant = (quadrant ?? '').trim().toUpperCase();
	if (cleanAddress && cleanQuadrant) {
		const saysQuadrant = new RegExp(`\\b${cleanQuadrant}\\b`, 'i').test(cleanAddress);
		return saysQuadrant ? cleanAddress : `${cleanAddress} ${cleanQuadrant}`;
	}
	if (cleanAddress) return cleanAddress;
	if (cleanQuadrant) return `Lives in ${cleanQuadrant}`;
	return null;
}

/** Formats street, unit, quadrant, and ZIP so the quadrant is never said twice. */
export function formatHomeParts(home: { street: string; unit: string; quadrant: string; zip: string }): string | null {
	const street = collapseDuplicateQuadrants(home.street.trim().replace(/,\s*$/, ''));
	const unit = home.unit.trim().replace(/^,\s*/, '').replace(/,\s*$/, '');
	const quadrant = home.quadrant.trim().toUpperCase();
	const zip = home.zip.trim();
	const hasQuadInStreet = Boolean(quadrant && street && new RegExp(`\\b${quadrant}\\b`, 'i').test(street));
	const hasAnyQuadInStreet = Boolean(street && QUAD_RE.test(street));
	QUAD_RE.lastIndex = 0;

	if (!street && !unit && !zip) {
		return quadrant ? `Lives in ${quadrant}` : null;
	}
	const streetLine = street
		? quadrant && !hasQuadInStreet && !hasAnyQuadInStreet
			? `${street} ${quadrant}`
			: street
		: quadrant;
	const parts = [streetLine, unit, zip].filter(Boolean);
	return collapseDuplicateQuadrants(parts.join(', ')) || null;
}

/** Prefixes a formatted home address with "Lives at" unless it already starts with "Lives in". */
export function formatLivesText(homeLine: string | null): string | null {
	if (!homeLine) return null;
	if (/^Lives (in|at)\b/i.test(homeLine)) return homeLine;
	return `Lives at ${homeLine}`;
}

/** True only when People's Email Status shows a Welcome email waiting for an email address. */
export function emailWaitingInStatus(status: string | null | undefined): boolean {
	return /email error:\s*no email address|not sent:\s*no email/i.test(status ?? '');
}

export function telHref(phone: string): string {
	const cleaned = phone.replace(/[^+\d]/g, '');
	return `tel:${cleaned}`;
}
