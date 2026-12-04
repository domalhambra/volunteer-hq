// A crowd for the local preview: 200 more made-up people and the rows around
// them, added to the made-up workbook. Every name, phone, email and address is
// fake: phones use the 555-01xx range kept for fiction, emails use example
// domains. The rows are built the same way on every run (a fixed seed), so a
// page looks the same each time the preview starts.
//
// The crowd covers the edge cases the screens must survive: long and unusual
// names, two people with one name, missing email or phone, a short phone, people
// known only from a signup tab, full, empty and over-full shifts, a double
// booking, every booking state, past shifts with signatures, private events,
// sheet holders who have held sheets for weeks, and a few rows the reader lists
// as problems.
import { TABS, type Cell, type Grid, type Workbook } from '../../src/lib/workbook/shape';

/** Today in the preview is serial 45995 (made-up Thursday, moved to 2026-12-03 by the seed). */
const TODAY = 45995;
const MON = TODAY - 3;

const FIRST = [
	'Alex', 'Bailey', 'Cameron', 'Dakota', 'Emerson', 'Finley', 'Gray', 'Harper', 'Indigo', 'Jamie',
	'Kai', 'Lane', 'Morgan', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Reese', 'Sage', 'Taylor',
	'Uma', 'Val', 'Wren', 'Xan', 'Yael', 'Zion', 'Rowan', 'Skyler', 'Tatum', 'Arden'
];
const LAST = [
	'Fieldstone', 'Mockridge', 'Sampleton', 'Testa', 'Dummond', 'Placewell', 'Fakhouri', 'Exemplar',
	'Notreal', 'Byname', 'Draftly', 'Stubbs', 'Proxy', 'Fixture', 'Specimen', 'Rehearsal', 'Trialson',
	'Mockett', 'Pretendo', 'Lorem', 'Ipsum', 'Dolorsit', 'Ametson', 'Seedwell'
];

/** Names chosen to stress the layout and the matching. */
const ODD_NAMES = [
	'Maximiliana Alexandrova-Featherstonehaugh Example',
	"Ciarán O'Sample-Doe",
	'José María de la Prueba',
	'Nguyễn Thị Mẫu',
	'Zoë Ångström',
	'Prince',
	'Mx. River Testcase Jr.',
	'Ana  Doublespace',
	'li lowercase',
	'SHOUTY CAPITALS',
	'Jean-Luc Placeholder-Example',
	"D'Angelo St. Sample",
	'A',
	'Jordan Lee',
	'Jordan Lee' // a second person with the same name, on purpose
];

const QUADS = ['NW', 'NE', 'SE', 'SW'];
const STATUSES = ['Active', 'Active', 'Active', 'New', 'Paused', 'Done', null];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIMES = ['Mornings', 'Afternoons', 'Evenings', 'Weekends', 'Any time', null];
const STEPS = [
	'Ask about Saturday',
	'Send the week',
	'Call back after 6',
	'Confirm sheets pickup',
	'Ask if they can bring a friend',
	'Follow up on the long note they left about parking, the bus, and which entrance is open on weekends'
];
const AREA_CODES = ['202', '301', '240', '571', '703'];

/** A small seeded random source, so the crowd is the same on every run. */
function random(seed: number) {
	let a = seed;
	const next = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return {
		next,
		int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
		pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
		chance: (p: number) => next() < p
	};
}

export type CrowdPerson = {
	name: string;
	email: string | null;
	phone: string | null;
	quadrant: string | null;
	/** On the People tab, or known only from a signup tab. */
	onPeople: boolean;
};

/** Builds a row by header text, the same way the base fixture does. */
const rowsOf = (headers: readonly Cell[], data: Record<string, Cell | undefined>[]): Grid =>
	data.map((record) => headers.map((h) => record[String(h ?? '')] ?? null));

const headerRow = (wb: Workbook, tab: string) => {
	const index = (Object.values(TABS).find((t) => t.name === tab)?.headerRow ?? 1) - 1;
	return wb[tab][index];
};

const append = (wb: Workbook, tab: string, data: Record<string, Cell | undefined>[]) => {
	wb[tab] = [...wb[tab], ...rowsOf(headerRow(wb, tab), data)];
};

/** The 200 made-up people, before any rows are written. */
export function crowdPeople(): CrowdPerson[] {
	const r = random(2026);
	const people: CrowdPerson[] = [];
	const usedNames = new Set<string>();
	for (let i = 0; i < 200; i++) {
		let name: string;
		if (i < ODD_NAMES.length) name = ODD_NAMES[i];
		else {
			do name = `${r.pick(FIRST)} ${r.pick(LAST)}`;
			while (usedNames.has(name));
		}
		usedNames.add(name);
		const slug = `crowd${String(i + 1).padStart(3, '0')}`;
		const domain = r.pick(['example.org', 'example.com', 'example.net']);
		// Most have both; some only an email, some only a phone, a few a short phone.
		const shape = i < ODD_NAMES.length ? i % 5 : r.int(0, 19);
		const email = shape === 1 ? null : i % 23 === 0 ? `${slug.toUpperCase()}@${domain}` : `${slug}@${domain}`;
		const code = AREA_CODES[Math.floor(i / 90)]; // 90 lines per area code: every phone is unique
		const line = String(110 + (i % 90)).padStart(4, '0'); // 0110 to 0199: the base fixture uses 0101 to 0105
		let phone: string | null =
			i % 3 === 0 ? `(${code}) 555-${line}` : i % 3 === 1 ? `${code}.555.${line}` : `+1 ${code} 555 ${line}`;
		if (shape === 2) phone = null;
		const onPeople = i % 7 !== 3; // about 28 are known only from a signup tab
		// Short: the reader lists it. Only on People, where the email keys the person.
		if (shape === 3 && i % 2 === 0 && onPeople && email) phone = `555-${line}`;
		// A person with neither would key by name; keep one, with a unique name.
		if (!email && !phone && name !== 'Prince') phone = `${code}-555-${line}`;
		people.push({
			name,
			email,
			phone,
			quadrant: r.chance(0.08) ? null : r.pick(QUADS),
			onPeople
		});
	}
	return people;
}

const NEW_PLACES = [
	{ Location: 'Example Metro Station North Entrance by the Bike Racks and the Coffee Cart', Area: 'Transit', Quadrant: 'NW', Days: 'Mon, Tue, Wed, Thu, Fri', 'People wanted per shift': 2 },
	{ Location: 'Sample Farmers Market', Area: 'Market district', Quadrant: 'SE', Days: 'Sat, Sun', 'People wanted per shift': 4 },
	{ Location: 'Mock Community Center', Area: 'Neighborhood', Quadrant: 'NE', Days: 'Tue, Thu, Sat', 'People wanted per shift': 3 },
	{ Location: 'Fixture Park', Quadrant: 'SW', Days: 'Sat, Sun', 'People wanted per shift': 6 },
	{ Location: 'Test Grocery', Area: 'Shops', Quadrant: 'NW', Days: 'Mon, Wed, Fri', 'People wanted per shift': 1 },
	{ Location: 'Placeholder Pool', Area: 'Recreation', Days: 'Sun', 'People wanted per shift': 2 },
	{ Location: 'Specimen Square', Area: 'Plaza', Quadrant: 'SE', Days: 'Wed, Fri, Sat', 'People wanted per shift': 2 },
	{ Location: 'Dummy Hardware', Area: 'Shops', Quadrant: 'NE' }, // no days: listed, rarely placed
	{ Location: 'Rehearsal Hall', Area: 'Arts', Quadrant: 'NW', Days: 'Thu', 'People wanted per shift': 5 }
];

const NEW_EVENTS = [
	{ day: -6, Event: 'Example Block Party (past)', Hours: '12–5pm', Status: 'Going', crowd: 900 },
	{ day: 1, Event: 'Sample Holiday Market', Hours: '10am–6pm', Status: 'Going', crowd: 3000 },
	{ day: 2, Event: 'Mock Neighborhood Meeting', Hours: '6:30–8:30pm', Status: 'Going', crowd: 80, Confidential: true },
	{ day: 4, Event: 'Test Tree Lighting', Hours: '4–7pm', Status: 'Maybe', crowd: 1500 },
	{ day: 9, Event: 'Fixture 5K Fun Run', Hours: '7–11am', Status: 'Going', crowd: 1200 },
	{ day: 16, Event: 'Placeholder Winter Concert', Hours: '6–9pm', Status: 'Going', crowd: 600, Confidential: true },
	{ day: 23, Event: 'Specimen Craft Fair', Hours: '9am–3pm', Status: 'Tentative', crowd: 400 }
];

/** Time slots by place size. Each pair is a Time cell and its minutes. */
const SLOTS: [string, number, number][] = [
	['8–10am', 480, 600],
	['10am–12pm', 600, 720],
	['12–2pm', 720, 840],
	['2–4pm', 840, 960],
	['4:30–6:30pm', 990, 1110]
];

const dayName = (serial: number) => DAYS[(((serial - 45992) % 7) + 7) % 7]; // 45992 is a Monday

/** The made-up workbook with the crowd added to every tab. */
export function withCrowd(base: Workbook): Workbook {
	const wb: Workbook = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.slice()]));
	const r = random(1203);
	const people = crowdPeople();
	const onPeople = people.filter((p) => p.onPeople);
	// The two Jordan Lees and Prince stay off the Shifts tab except where noted.
	const bookable = onPeople.filter((p) => p.name !== 'Jordan Lee');

	// People
	append(
		wb,
		'People',
		onPeople.map((p, i) => ({
			Name: p.name,
			'Best phone': p.phone,
			Email: p.email,
			Status: r.pick(STATUSES),
			'Last contact': r.chance(0.25) ? null : TODAY - r.int(0, 90),
			'Next step': r.chance(0.35) ? r.pick(STEPS) : null,
			"Ankit's category": r.pick(['A', 'B', 'C', null]),
			'Volunteer prospect': r.chance(0.6),
			'Wants to petition near': r.chance(0.5) ? r.pick(NEW_PLACES).Location : null,
			'Home quadrant': p.quadrant,
			'Home address': r.chance(0.7) ? `${r.int(100, 4999)} Example ${r.pick(['St', 'Ave', 'Pl', 'Ct'])} ${p.quadrant ?? 'NW'}` : null,
			ZIP: r.pick(['20001', '20002', '20003', '20009', '20010', '20019', '20024', '20032', null]),
			'DC resident': r.chance(0.85),
			Notes:
				i % 17 === 0
					? 'Made up. A long note to test wrapping: prefers the side entrance, cannot do stairs, asked twice about parking validation, and will bring their own clipboard and water.'
					: r.chance(0.2)
						? 'Made up'
						: null,
			Ward: r.chance(0.9) ? r.int(1, 8) : null,
			'List year': r.pick([2024, 2025, null]),
			'VAN ID': `X-${String(1000 + i)}`,
			Unit: r.chance(0.2) ? `${r.int(1, 9)}${r.pick(['A', 'B', 'C'])}` : null,
			'Drop-off instructions': r.chance(0.15) ? 'Leave with front desk' : null,
			'Usual days': r.chance(0.8) ? DAYS.filter(() => r.chance(0.3)).join(', ') || 'Sat' : null,
			'Usual times': r.pick(TIMES)
		}))
	);

	// Locations, inserted above the form-settings cells the base rows leave to the right.
	append(wb, 'Locations', NEW_PLACES);
	append(wb, 'Locations', [{ Area: 'A place with no name', Quadrant: 'NE' }]); // listed, never placed

	// Events
	append(
		wb,
		'Events',
		NEW_EVENTS.map((e) => ({
			Date: TODAY + e.day,
			Event: e.Event,
			Address: `${r.int(100, 999)} Example Ave ${r.pick(QUADS)}`,
			Hours: e.Hours,
			'Est. crowd': e.crowd,
			'Est. DC residents': Math.round(e.crowd * 0.6),
			"Who's going (lead)": r.pick(bookable).name,
			Status: e.Status,
			Notes: 'Made up',
			Confidential: e.Confidential ?? false
		}))
	);

	// Shifts: every place on its days, from two weeks back to four weeks ahead.
	const busy = new Map<string, [number, number][]>(); // name|serial -> minute ranges
	const free = (name: string, serial: number, a: number, b: number) =>
		!(busy.get(`${name}|${serial}`) ?? []).some(([x, y]) => a < y && x < b);
	const hold = (name: string, serial: number, a: number, b: number) => {
		const k = `${name}|${serial}`;
		busy.set(k, [...(busy.get(k) ?? []), [a, b]]);
	};
	const shiftRows: Record<string, Cell | undefined>[] = [];
	const addShift = (serial: number, location: string, slot: [string, number, number], spots: number) => {
		const ahead = serial - TODAY;
		// Fill rate falls with distance: the past and the next few days are fuller.
		const rate = ahead < 0 ? 0.85 : ahead <= 2 ? 0.7 : ahead <= 7 ? 0.5 : ahead <= 14 ? 0.3 : 0.12;
		let filled = 0;
		for (let s = 0; s < spots; s++) if (r.chance(rate)) filled++;
		if (r.chance(0.04)) filled = spots + 1; // over its spots: the reader lists it
		const rows: Record<string, Cell | undefined>[] = [];
		for (let n = 0; n < filled; n++) {
			let person: CrowdPerson | undefined;
			for (let tries = 0; tries < 20 && !person; tries++) {
				const c = r.pick(bookable);
				if (free(c.name, serial, slot[1], slot[2])) person = c;
			}
			if (!person) break;
			hold(person.name, serial, slot[1], slot[2]);
			const past = ahead < 0;
			const status = past
				? r.pick(['Confirmed', 'Confirmed', 'Confirmed', 'Tentative', 'Cancelled'])
				: ahead <= 1
					? r.pick(['Confirmed', 'Tentative', 'Tentative', 'Asked'])
					: r.pick(['Tentative', 'Tentative', 'Asked', 'Confirmed', 'Cancelled', 'Moved']);
			rows.push({
				Date: serial,
				Time: slot[0],
				Location: location,
				Spots: `${n + 1} of ${spots}`,
				Volunteer: person.name,
				Status: status,
				Confirmed: status === 'Confirmed',
				Signatures: past && status === 'Confirmed' ? r.int(0, 45) : null,
				Validated: past && status === 'Confirmed' && r.chance(0.4) ? r.int(0, 30) : null,
				Notes: status === 'Moved' ? 'Moved from another day' : status === 'Cancelled' ? 'Made up: sick' : null
			});
		}
		// A shift nobody holds still needs one row to exist.
		if (rows.length === 0) rows.push({ Date: serial, Time: slot[0], Location: location, Spots: `0 of ${spots}` });
		shiftRows.push(...rows);
	};
	for (let serial = TODAY - 14; serial <= TODAY + 28; serial++) {
		for (const place of NEW_PLACES) {
			if (!place.Days?.split(', ').includes(dayName(serial))) continue;
			const wanted = place['People wanted per shift'] ?? 2;
			const slots = wanted >= 4 ? [SLOTS[1], SLOTS[2]] : r.chance(0.5) ? [SLOTS[0]] : [SLOTS[3]];
			for (const slot of slots) addShift(serial, place.Location, slot, wanted);
		}
	}
	for (const e of NEW_EVENTS) {
		if (e.Status !== 'Going') continue;
		addShift(TODAY + e.day, e.Event, ['10am–12pm', 600, 720], 4);
		addShift(TODAY + e.day, e.Event, ['2–4pm', 840, 960], 3);
	}
	// Today's evening shift is booked twice by one person: the reader lists it.
	const twice = bookable[5].name;
	shiftRows.push(
		{ Date: TODAY, Time: '6–8pm', Location: 'Rehearsal Hall', Spots: '1 of 5', Volunteer: twice, Status: 'Confirmed', Confirmed: true },
		{ Date: TODAY, Time: '7–9pm', Location: 'Specimen Square', Spots: '1 of 2', Volunteer: twice, Status: 'Tentative' },
		// Rows the reader lists as problems and does not place.
		{ Date: 'Dec 5', Time: '10am–12pm', Location: 'Test Grocery', Volunteer: bookable[8].name, Status: 'Tentative' },
		{ Date: TODAY + 2, Time: 'around noon', Location: 'Test Grocery', Volunteer: bookable[9].name, Status: 'Tentative' },
		{ Date: TODAY + 3, Time: '10am–12pm', Location: 'Mystery Corner', Volunteer: bookable[10].name, Status: 'Tentative' },
		{ Date: TODAY + 3, Time: '2–4pm', Location: 'Test Grocery', Volunteer: 'Somebody Not On People', Status: 'Asked' },
		{ Date: TODAY + 4, Time: '2–4pm', Location: 'Test Grocery', Volunteer: bookable[11].name, Status: 'Maybe?' },
		{ Date: TODAY + 5, Time: '2–4pm', Location: 'Specimen Square', Volunteer: 'Jordan Lee', Status: 'Asked' }
	);
	append(wb, 'Shifts', shiftRows);

	// Availability: this week and next for most of the crowd.
	const avail: Record<string, Cell | undefined>[] = [];
	for (const week of [MON, MON + 7]) {
		for (const p of bookable) {
			if (!r.chance(0.55)) continue;
			const row: Record<string, Cell | undefined> = {
				Name: p.name,
				'Week of (Monday)': week,
				'Times they can do': r.pick(TIMES),
				"Areas they'd go to": r.chance(0.8) ? QUADS.filter(() => r.chance(0.4)).join(', ') || p.quadrant : null,
				'Asked on': r.chance(0.7) ? week - r.int(1, 5) : null
			};
			for (const d of DAYS) row[d] = r.chance(0.35);
			avail.push(row);
		}
	}
	append(wb, 'Availability', avail);

	// Priorities: two more weeks, one with all four slots and one naming a place that does not exist.
	append(wb, 'Priorities', [
		{ 'Week of (Monday)': MON + 14, 'Place or event 1': NEW_PLACES[0].Location, 'Place or event 2': 'Fixture Park', 'Place or event 3': 'Sample Farmers Market', 'Place or event 4': 'Mock Community Center', Notes: 'Made up' },
		{ 'Week of (Monday)': MON + 21, 'Place or event 1': 'Rehearsal Hall', 'Place or event 2': 'A Place Nobody Added' }
	]);

	// Sheets: about 45 circulators, one row each, some holding sheets for weeks, some never delivered.
	const holders = bookable.filter(() => r.chance(0.25)).slice(0, 45);
	append(
		wb,
		'Sheets',
		holders.map((p, i) => {
			const delivered = r.chance(0.7);
			const needed = r.pick([2, 5, 5, 10, 10, 20, 50]);
			return {
				Stage: delivered ? 'Has sheets' : 'Ready for sheets',
				Circulator: p.name,
				Onboarded: TODAY - r.int(0, 40),
				'Delivery address': r.chance(0.3) ? `${r.int(100, 4999)} Example St ${p.quadrant ?? 'NW'}` : null,
				'Who delivers': delivered || r.chance(0.5) ? r.pick(bookable).name : null,
				'Date to deliver': !delivered && r.chance(0.5) ? TODAY + r.int(0, 7) : null,
				'Sheets needed': needed,
				'Sheets given': delivered ? needed : 0,
				Notes: i % 9 === 0 ? 'Made up' : null,
				'Who picks up': delivered && r.chance(0.6) ? r.pick(bookable).name : null,
				'Date to pick up': delivered && r.chance(0.5) ? TODAY + r.int(-5, 10) : null,
				'Signatures on hand (their estimate)': delivered && r.chance(0.6) ? r.int(0, 180) : null,
				'Estimate as of': delivered ? TODAY - r.int(0, 14) : null
			};
		})
	);

	// Sheet Handoffs: drop-offs and pickups over the past month.
	append(
		wb,
		'Sheet Handoffs',
		holders.flatMap((p) =>
			r.chance(0.7)
				? [
						{ Date: TODAY - r.int(10, 30), 'What happened': 'Blank sheets delivered', 'Volunteer (sheet holder)': p.name, 'Handed by or to': r.pick(bookable).name, Sheets: r.pick([5, 10, 20]), Where: r.pick(NEW_PLACES).Location },
						...(r.chance(0.5)
							? [{ Date: TODAY - r.int(0, 9), 'What happened': 'Filled sheets picked up', 'Volunteer (sheet holder)': p.name, 'Handed by or to': r.pick(bookable).name, Sheets: r.int(1, 8), Signatures: r.int(5, 160), Where: 'Home' }]
							: [])
					]
				: []
		)
	);

	// Signups: everyone not on People, and some who are, across all three signup tabs.
	const signedUp = [...people.filter((p) => !p.onPeople), ...bookable.filter(() => r.chance(0.1))];
	const tabs = ['Signups', 'Phone & text signups', 'Form responses (raw)'] as const;
	signedUp.forEach((p, i) => {
		const tab = tabs[i % 3];
		const headers = headerRow(wb, tab).map((h) => String(h ?? ''));
		const first = headers[0];
		const question = headers.find((h) => h.includes('[10am–12pm]'));
		const comments = headers.find((h) => h.startsWith('Any questions'));
		const phoneHeader = headers.find((h) => h.startsWith('Phone Number'));
		append(wb, tab, [
			{
				[first]: TODAY - r.int(0, 20),
				'Came in by': tab === 'Phone & text signups' ? r.pick(['Phone', 'Text']) : 'Web form',
				'Full Name': i % 11 === 0 ? null : p.name, // a signup with no name keys by email or phone
				Email: p.email,
				[phoneHeader ?? 'Phone']: p.phone,
				'Is this a cell number?': r.pick(['Yes', 'No', null]),
				'Can Ankit count on you to collect signatures?': r.pick(['Yes', 'Maybe', null]),
				...(question ? { [question]: r.pick(['Yes', null]) } : {}),
				...(comments ? { [comments]: i % 5 === 0 ? 'Made up: can I bring my kid along on Saturdays?' : null } : {})
			}
		]);
	});

	return wb;
}
