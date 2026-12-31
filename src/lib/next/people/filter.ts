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

export function hasDropdownFilter(filters: PeopleFilters): boolean {
	return Boolean(filters.step || filters.ward || filters.missing);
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

export function formatHome(address: string | null, quadrant: string | null): string | null {
	const cleanAddress = (address ?? '').trim().replace(/,\s*$/, '');
	const cleanQuadrant = (quadrant ?? '').trim();
	if (cleanAddress && cleanQuadrant) {
		// The address may end in the quadrant, or in the quadrant and a ZIP code.
		const saysQuadrant = new RegExp(`\\b${cleanQuadrant}(,?\\s*\\d{5})?$`, 'i').test(cleanAddress);
		return saysQuadrant ? cleanAddress : `${cleanAddress} ${cleanQuadrant}`;
	}
	if (cleanAddress) return cleanAddress;
	if (cleanQuadrant) return `Lives in ${cleanQuadrant}`;
	return null;
}

export function telHref(phone: string): string {
	const cleaned = phone.replace(/[^+\d]/g, '');
	return `tel:${cleaned}`;
}
