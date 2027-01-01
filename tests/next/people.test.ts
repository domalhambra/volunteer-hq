import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/next/people'), state: {} } }));
import PeoplePage from '../../src/routes/(next)/next/people/+page.svelte';
import ProfilePage from '../../src/routes/(next)/next/people/[key]/+page.svelte';
import type { People, Profile } from '../../src/lib/next/types';
import { STEPS, RESTING } from '../../src/lib/next/types';
import { formatHome, matchesQuery, parseWards } from '../../src/lib/next/people/filter';
import { MILO_PROFILE, NELL_PROFILE, TOVA_PROFILE } from './profiles';

const samples = JSON.parse(readFileSync('tests/fixtures/newLook.samples.json', 'utf8')) as { people: People };
const flat = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const renderPeople = (people: People) =>
	render(PeoplePage as never, { props: { data: { people } } as never }).body;

const renderProfile = (profile: Profile) =>
	render(ProfilePage as never, { props: { data: { profile } } as never }).body;

describe('/next/people server rendering', () => {
	const html = renderPeople(samples.people);
	const text = flat(html);

	test('draws every group heading with its step number and count', () => {
		const expectedHeadings = [
			'1. New VHQ Signups (9)',
			'2. Contacted, But Not Booked Yet (12)',
			'3. Booked, But Needs Sheets (13)',
			'4. Ready For Their Shift With Sheets (37)',
			'5. Receiving the After-Shift Report (6)',
			'6. Returning Sheets and Signatures to the Campaign (6)',
			'7. Signatures Being Counted (4)',
			'8. Shift Completed, Rebook (6)',
			'Temporarily Unavailable (3)'
		];
		for (const heading of expectedHeadings) {
			expect(text).toContain(heading);
		}
	});

	test('links every volunteer name to the volunteer profile', () => {
		const allRows = samples.people.groups.flatMap((g) => g.people);
		expect(allRows.length).toBe(96);
		for (const row of allRows) {
			expect(html).toContain(`href="${row.who.href}"`);
			expect(html).toContain(`>${row.who.name}</a>`);
		}
	});

	test('starts each group at six people with Show N More in a native details disclosure', () => {
		expect(text).toContain('Show 3 More');
		expect(text).toContain('Show 6 More');
		expect(text).toContain('Show 7 More');
		expect(text).toContain('Show 31 More');
		expect(html).toMatch(/<details[^>]*class="[^"]*more-group[^"]*"/);
	});

	test('shows missing-details words for volunteers missing phone or email', () => {
		expect(text).toContain('Cora Lund');
		expect(text).toContain('No phone number');
		expect(text).toContain('Rory Yates');
		expect(text).toContain('No email address');
		// Follow-up dates are interactive triggers with an arrow pointing to the follow-up editor
		expect(html).toMatch(/class="fu-trigger\b[^"]*"[^>]*href="\/next\/people\/trial%3Ajune#part-follow_up"/);
	});

	test('renders search, filters, priority toggle, and Add a Person in one GET form that works without script', () => {
		expect(html).toMatch(/<form[^>]*method="GET"[^>]*action="\/next\/people"/);
		expect(html).toContain('placeholder="Name, email or phone"');
		expect(html).toContain('name="q"');
		expect(html).toContain('Filters');
		expect(html).toContain('Show Only Priority Volunteers');
		expect(html).toContain('name="stars"');
		expect(html).toContain('Add a Person');
		// Filters in the form: numbered steps with Every Step first, wards, missing details
		expect(html).toContain('name="step"');
		expect(html).toContain('Every Step');
		for (const s of STEPS) {
			expect(html).toContain(`${s.n}. ${s.name}`);
		}
		expect(html).toContain(RESTING);
		expect(html).toContain('name="ward"');
		expect(html).toContain('Every Ward');
		expect(html).toContain('Ward 8');
		expect(html).toContain('name="missing"');
		expect(html).toContain('value="phone"');
		expect(html).toContain('value="email"');
		expect(html).toContain('value="either"');
		expect(html).toContain('Apply Filters');
		// No filter active yet -> details not open and no Clear the Filters bar
		expect(html).not.toMatch(/<details[^>]*class="[^"]*filters-box[^"]*"[^>]*open/);
		expect(text).not.toContain('Clear the Filters');
	});

	test('says which filters are on beside Clear the Filters, and keeps the filters themselves closed', () => {
		const filtered: People = {
			...samples.people,
			filters: { q: '', step: 'new', ward: '4', missing: 'phone', stars: true },
			groups: samples.people.groups.slice(0, 1)
		};
		const filteredHtml = renderPeople(filtered);
		const filteredText = flat(filteredHtml);
		expect(filteredHtml).not.toMatch(/<details[^>]*class="[^"]*filters-box[^"]*"[^>]*open/);
		expect(filteredText).toContain('Showing: Priority Volunteers, 1. New VHQ Signup, Ward 4, Missing a Phone Number');
		expect(filteredHtml).toContain('href="/next/people"');
		expect(filteredText).toContain('Clear the Filters');
		expect(filteredHtml).toContain('aria-pressed="true"');
		expect(filteredHtml).toContain('<input type="hidden" name="stars" value="1"');
	});

	test('shows Nobody matches with Clear the Filters when no group has results', () => {
		const empty: People = {
			...samples.people,
			filters: { q: 'zzzz', step: null, ward: null, missing: null, stars: false },
			groups: []
		};
		const emptyHtml = renderPeople(empty);
		const emptyText = flat(emptyHtml);
		expect(emptyText).toContain('Nobody matches.');
		expect(emptyHtml).toContain('href="/next/people"');
		expect(emptyText).toContain('Clear the Filters');
	});
});

describe('/next/people/[key] server rendering', () => {
	test('renders Milo Oduya with waiting sentence, Ward 4 tick box, and open vs plain parts', () => {
		const html = renderProfile(MILO_PROFILE);
		const text = flat(html);

		expect(html).toContain('href="/next/people"');
		expect(text).toContain('Back to People');
		expect(html).toMatch(/<h1[^>]*>Milo Oduya<\/h1>/);
		expect(text).toContain('☆ Make a Priority');
		expect(text).toContain('Make a Runner');
		expect(html).toContain('href="tel:3035550140"');
		expect(html).toContain('href="mailto:milo@example.com"');
		expect(text).toContain('Edit the Phone Number');
		expect(text).toContain('Edit the Email Address');
		expect(text).toContain('No home area yet.');
		expect(text).toContain('Step 3 of 8: Booked, But Needs Sheets');
		expect(text).toContain('Wards Where Milo Oduya Collects Signatures');
		expect(text).toContain('Ward 4, chosen');
		expect(html).toMatch(/class="ward-box[^"]*\bchosen\b[^"]*"[^>]*>[\s\S]*?✓ 4/);
		expect(text).toContain('Monday and Wednesday afternoons and evenings');
		expect(text).toContain('Edit the Days and Times');
		expect(text).toContain('No notes yet.');
		expect(html).toMatch(/<label class="sr[^"]*" for="profile-note-text">Notes about Milo Oduya<\/label>/);
		expect(text).toContain('Add the Note');
		expect(text).toContain('What’s Next');
		expect(text).toContain(MILO_PROFILE.waiting!);

		// Parts with lines, Shift, Emails (when email present), or Follow-Up Date use <details> (5 parts on Milo); remaining 3 parts are plain text
		const detailsParts = html.match(/<details[^>]*class="[^"]*\bpart\b[^"]*"/g) ?? [];
		const plainParts = html.match(/class="[^"]*\bpart-plain\b[^"]*"/g) ?? [];
		expect(detailsParts).toHaveLength(5);
		expect(plainParts).toHaveLength(3);
		expect(text).toContain('Steps and Contacts');
		expect(text).toContain('2 shifts still need blank sheets');
		expect(text).toContain('Opens when the shift on Friday, Jan 15, 10 am to 12 pm ends');
		expect(text).toContain('No signatures reported yet');
	});

	test('renders Nell Avery with Lives at address, Wards 3 and 6 with space, TaskRow in What’s Next, signup quote in left card, and Shift/Emails openable', () => {
		const html = renderProfile(NELL_PROFILE);
		const text = flat(html);

		expect(html).toMatch(/<h1[^>]*>Nell Avery<\/h1>/);
		expect(text).toContain('Lives at 214 Example Street, 00012 NW');
		expect(text).toContain('Edit the Home Area');
		expect(text).not.toContain('00012, NW');
		expect(text).toContain('Step 1 of 8: New VHQ Signup');
		expect(text).toContain('Ward 3, chosen');
		expect(text).toContain('Ward 6, chosen');
		expect(html).toContain('✓ 3');
		expect(html).toContain('✓ 6');
		// What's Next uses TaskRow (<details class="task-row">)
		expect(html).toMatch(/<details[^>]*class="[^"]*\btask-row\b[^"]*"/);
		expect(text).toContain('New VHQ signup: Nell Avery');
		expect(text).toContain('Email or Book');
		expect(text).toContain('“I can do weekdays after 4 pm. Fridays are best.”');
		expect(text).toContain('Written on the signup form, Wednesday, Jan 13');
		// Shift and Emails both open on Nell even before any shift or email is sent
		expect(text).toContain('Book a Shift for Nell Avery');
		expect(text).toContain('No emails have been sent to nell@example.com yet.');
	});

	test('renders Tova Adler with hand-off words, finishing task tick box, and missing-contact fallback when phone is null', () => {
		const noPhoneTova: Profile = {
			...TOVA_PROFILE,
			who: { ...TOVA_PROFILE.who, phone: null }
		};
		const html = renderProfile(noPhoneTova);
		const text = flat(html);

		expect(html).toMatch(/<h1[^>]*>Tova Adler<\/h1>/);
		expect(text).toContain('No phone number');
		expect(text).toContain('406 Example Street, 00042 SE');
		expect(text).toContain('Step 6 of 8: Returning Sheets and Signatures to the Campaign');
		expect(text).toContain('Omar Haddad has Tova Adler’s completed sheets for you');
		expect(text).toContain('Omar Haddad picked up 4 completed sheets from Tova Adler on Wednesday, Jan 13.');
		expect(text).toContain('I Have the Sheets');
		// Finishing task renders the tick box inside Later
		expect(html).toContain('class="box');
		// 7 parts open (including Follow-Up Date), 1 plain text
		expect((html.match(/<details[^>]*class="[^"]*\bpart\b[^"]*"/g) ?? []).length).toBe(7);
		expect((html.match(/class="[^"]*\bpart-plain\b[^"]*"/g) ?? []).length).toBe(1);
	});

	test('rendered markup works with no script and holds no em dashes', () => {
		for (const html of [renderPeople(samples.people), renderProfile(MILO_PROFILE), renderProfile(NELL_PROFILE), renderProfile(TOVA_PROFILE)]) {
			expect(html).not.toContain('—');
			expect(html).not.toContain('javascript:');
		}
		// Profile disclosures and save forms work natively without JavaScript
		const miloHtml = renderProfile(MILO_PROFILE);
		expect(miloHtml).toMatch(/<form[^>]*action="\/next\/save\?\/star"/);
		expect(miloHtml).toMatch(/<summary[^>]*class="[^"]*\bpart-head\b[^"]*"/);
	});
});

describe('people helpers', () => {
	test('matchesQuery matches name, email, and phone digits', () => {
		const nell = samples.people.groups[0].people[0];
		expect(matchesQuery(nell, 'nell')).toBe(true);
		expect(matchesQuery(nell, 'NELL@EXAMPLE')).toBe(true);
		expect(matchesQuery(nell, '5550142')).toBe(true);
		expect(matchesQuery(nell, '0142')).toBe(true);
		expect(matchesQuery(nell, 'zzzz')).toBe(false);
	});

	test('parseWards extracts chosen ward numbers 1 to 8', () => {
		expect([...parseWards('Wards 3 and 6')]).toEqual([3, 6]);
		expect([...parseWards('Ward 4')]).toEqual([4]);
		expect([...parseWards('Any ward')]).toEqual([]);
		expect([...parseWards(null)]).toEqual([]);
	});

	test('formatHome joins address and quadrant with no comma before quadrant', () => {
		expect(formatHome('214 Example Street, 00012', 'NW')).toBe('214 Example Street, 00012 NW');
		expect(formatHome('214 Example Street,', 'NW')).toBe('214 Example Street NW');
		expect(formatHome(null, 'SE')).toBe('Lives in SE');
		expect(formatHome(null, null)).toBeNull();
	});
});
