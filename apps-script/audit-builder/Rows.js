/**
 * Deterministic made-up rows for Volunteer HQ (audit). No Google calls, so
 * Node tests can run this file after Core.js.
 *
 * Every name, email, phone, and address is made up:
 * - emails use @example.com (except the single recipient row);
 * - phones use 202-555-01xx;
 * - addresses use public DC buildings (never a home), plus one MD and one non-existent address.
 */

var AUDIT_BLANK_HEADERS = {
	People: ['ID', 'Web app link', 'Email Status'],
	Shifts: ['ID', 'Time', 'Spots', 'Emails sent', 'Stack ID'],
	Places: ['ID', 'Shifts placed'],
	Availability: ['ID', 'Placed that week'],
	'Sheet log': ['ID', 'Status', 'Reported on shifts']
};

var AUDIT_FIRST_NAMES_ = [
	'Sam', 'Avery', 'Blake', 'Casey', 'Devon', 'Emerson', 'Finley', 'Gray', 'Harper', 'Indigo',
	'Jamie', 'Kai', 'Lane', 'Noel', 'Oakley', 'Parker', 'Quinn', 'Reese', 'Sage', 'Taylor',
	'Uma', 'Val', 'Wren', 'Xan', 'Yael', 'Zion', 'Rowan', 'Skyler', 'Tatum', 'Arden',
	'Jules', 'Kendall', 'Logan', 'Marlowe', 'Nico', 'Peyton', 'River', 'Sloane', 'Morgan', 'Morgan'
];

var AUDIT_LAST_NAMES_ = [
	'Placeholder', 'Fieldstone', 'Mockridge', 'Sampleton', 'Testa', 'Dummond', 'Placewell', 'Exemplar',
	'Notreal', 'Draftly', 'Stubbs', 'Proxy', 'Fixture', 'Specimen', 'Rehearsal', 'Trialson',
	'Mockett', 'Pretendo', 'Seedwell', 'Byname', 'Lorem', 'Ipsum', 'Dolorsit', 'Ametson',
	'Mockwell', 'Testwell', 'Samplefield', 'Draftwood', 'Stubbrook', 'Proxyman', 'Fixton', 'Specwell',
	'Trialton', 'Mockford', 'Testridge', 'Samplestone', 'Fieldmock', 'Wrenwood', 'Placeholder', 'Placeholder'
];

var AUDIT_ACTIVE_STATUS = 'Onboard Call Done, Send Welcome';
var AUDIT_RECIPIENT_START_STATUS = '';
var AUDIT_QUADS_ = ['NW', 'NE', 'SE', 'SW'];
// Public buildings in Washington, DC (libraries, museums, offices), never a
// home: the address check's geocoder must find a real DC address to pass it.
// Invented street names fail the check, so they cannot prove a pass.
var AUDIT_DC_ADDRESSES_ = {
	NW: [['901 G St NW', '20001'], ['1350 Pennsylvania Ave NW', '20004'], ['441 4th St NW', '20001'],
		['401 F St NW', '20001'], ['3001 Connecticut Ave NW', '20008'], ['2700 F St NW', '20566']],
	NE: [['2 Massachusetts Ave NE', '20002'], ['50 Massachusetts Ave NE', '20002'], ['1 First St NE', '20543'],
		['800 Florida Ave NE', '20002']],
	SE: [['10 First St SE', '20540'], ['1901 D St SE', '20003'], ['1500 S Capitol St SE', '20003']],
	SW: [['1100 4th St SW', '20024'], ['600 Independence Ave SW', '20560'], ['1000 Jefferson Dr SW', '20560'],
		['1101 6th St SW', '20024']]
};

function auditPad2_(n) {
	return (n < 10 ? '0' : '') + n;
}

function auditBlankSet_(tabName) {
	var list = AUDIT_BLANK_HEADERS[tabName] || [];
	var set = {};
	for (var i = 0; i < list.length; i++) {
		set[String(list[i]).trim().toLowerCase()] = true;
	}
	return set;
}

function auditRowForHeaders_(tabName, headers, record) {
	var blanks = auditBlankSet_(tabName);
	var normRec = {};
	Object.keys(record).forEach(function (k) {
		normRec[String(k).trim().toLowerCase()] = record[k];
	});
	return (headers || []).map(function (h) {
		var key = String(h == null ? '' : h).trim().toLowerCase();
		if (!key || blanks[key]) return null;
		if (Object.prototype.hasOwnProperty.call(normRec, key)) {
			var v = normRec[key];
			return v === undefined ? null : v;
		}
		return null;
	});
}

function auditMondayOf_(serial) {
	var offset = (((serial - 45992) % 7) + 7) % 7;
	return serial - offset;
}

/**
 * Generates deterministic made-up rows for People, Shifts, Places, Availability,
 * and Sheet log, mapped to each tab's header order.
 */
function madeUpRows(headers, opts) {
	var today = opts.today;
	var recipient = String(opts.recipient || '').trim();
	var thisMonday = auditMondayOf_(today);

	var peopleRecords = [];
	for (var i = 0; i < 40; i++) {
		var name = AUDIT_FIRST_NAMES_[i] + ' ' + AUDIT_LAST_NAMES_[i];
		var slug = 'audit' + auditPad2_(i + 1);
		var quad = AUDIT_QUADS_[i % AUDIT_QUADS_.length];
		var dcList = AUDIT_DC_ADDRESSES_[quad];
		var dc = dcList[Math.floor(i / AUDIT_QUADS_.length) % dcList.length];
		var address = dc[0];
		var zip = dc[1];
		var dcResident = true;
		var email = slug + '@example.com';
		var phone = '202-555-01' + auditPad2_(i);
		var formOnFile = i === 35 || i === 36 ? null : 'Yes';
		// Live's People Status list (four choices plus blank).
		// Onboard Call Done, Send Welcome is the active status.
		// The recipient starts blank (not called yet), so the guard proof can
		// move it to Onboard Call Done, Send Welcome (runbook Part 3).
		var status = i === 0 ? AUDIT_RECIPIENT_START_STATUS
			: i % 5 === 0 ? ''
			: i % 4 === 1 ? AUDIT_ACTIVE_STATUS
			: i % 4 === 2 ? 'Filled Out Onboard Form'
			: i % 4 === 3 ? "Onboard Call Done, Don't Welcome"
			: 'Currently Uninterested';

		if (i === 0) {
			email = recipient;
		} else if (i === 36) {
			address = '8100 Sample Blvd, Silver Spring, MD 20910';
			quad = null;
			zip = '20910';
			dcResident = false;
		} else if (i === 37) {
			email = null;
			phone = null;
			address = '99999 Nowhere Pl NW';
			zip = '20001';
		} else if (i === 38) {
			email = 'morgan.a@example.com';
		} else if (i === 39) {
			email = 'morgan.b@example.com';
		}

		peopleRecords.push({
			Name: name,
			Phone: phone,
			Email: email,
			Status: status,
			'Last contact': today - ((i % 14) + 1),
			'Interaction notes': i % 4 === 0 ? 'Called about weekend availability' : null,
			'Next step': i % 3 === 0 ? 'Confirm upcoming shift' : null,
			'Follow up on': i === 1 ? today - 1 : i === 2 ? today + 2 : null,
			'Away until': i === 3 ? today + 7 : i === 4 ? today - 2 : i === 5 ? today + 5 : null,
			"Ankit's category": ['Signature collection', 'Signature verification', 'Field team interest'][i % 3],
			'Volunteer prospect': i % 2 === 0 ? 'Y' : 'N',
			'Online promotion': i === 4 || i === 6 ? 'Yes' : i === 5 ? 'No' : null,
			'Preferred areas to volunteer': 'Ward ' + ((i % 8) + 1),
			'Home quadrant': quad,
			'Home address': address,
			ZIP: zip,
			'DC resident': dcResident ? 'Y' : 'N',
			Notes: i % 6 === 0 ? 'Made up audit row' : null,
			Ward: (i % 8) + 1,
			'List year': '2026',
			'VAN ID': 'X-' + (1001 + i),
			Unit: i % 5 === 0 ? ((i % 4) + 1) + 'B' : null,
			'Drop-off instructions': i % 7 === 0 ? 'Leave with front desk' : null,
			'Usual days': ['Thu, Fri', 'Sat, Sun', 'Tue, Thu', 'Mon, Wed'][i % 4],
			'Usual times': ['Morning', 'Afternoon', 'Evening'][i % 3],
			'Onboarding form on file': formOnFile,
			Buddy: i % 3 === 0 ? 'Wants Buddy' : i % 3 === 1 ? 'No Buddy Wanted' : null
		});
	}

	var placesRecords = [
		{ Name: 'Example Market', Type: 'Location', Status: 'Active', Area: 'Ward 2', Quadrant: 'NW', Address: '120 Example St NW', 'Days (locations)': 'Tue, Thu, Sat', Hours: '10am–2pm', Notes: 'Made up location', 'Send volunteers': true, Priority: true, 'Signatures collected': 42, 'Worth going back?': 'Yes' },
		{ Name: 'Sample Library', Type: 'Location', Status: 'Active', Area: 'Ward 6', Quadrant: 'SE', Address: '240 Sample Ave SE', 'Days (locations)': 'Wed, Fri, Sun', Hours: '12–4pm', Notes: 'Made up location', 'Send volunteers': true, Priority: false, 'Signatures collected': 19, 'Worth going back?': 'Yes' },
		{ Name: 'Test Plaza', Type: 'Location', Status: 'Active', Area: 'Ward 5', Quadrant: 'NE', Address: '310 Fixture Pl NE', 'Days (locations)': 'Mon, Thu, Sat', Hours: '9am–1pm', Notes: 'Made up location', 'Send volunteers': true, Priority: false, 'Signatures collected': 25, 'Worth going back?': 'Maybe' },
		{ Name: 'Fixture Park', Type: 'Location', Status: 'Active', Area: 'Ward 6', Quadrant: 'SW', Address: '405 Specimen Ct SW', 'Days (locations)': 'Tue, Fri, Sun', Hours: '2–6pm', Notes: 'Made up location', 'Send volunteers': true, Priority: false, 'Signatures collected': 12, 'Worth going back?': 'Yes' },
		{ Name: 'Specimen Square', Type: 'Location', Status: 'Active', Area: 'Ward 1', Quadrant: 'NW', Address: '515 Mockingbird Way NW', 'Days (locations)': 'Mon, Wed, Sat', Hours: '10am–2pm', Notes: 'Made up location', 'Send volunteers': true, Priority: false, 'Signatures collected': 31, 'Worth going back?': 'Yes' },
		{ Name: 'Mock Community Center', Type: 'Location', Status: 'Active', Area: 'Ward 4', Quadrant: 'NW', Address: '620 Rehearsal Rd NW', 'Days (locations)': 'Thu, Sat', Hours: '11am–3pm', Notes: 'Made up unticked location', 'Send volunteers': false, Priority: false, 'Signatures collected': 8, 'Worth going back?': 'Maybe' },
		{ Name: 'Draftly Plaza', Type: 'Location', Status: 'Suggested', Area: 'Ward 7', Quadrant: 'SE', Address: '710 Example St SE', 'Days (locations)': 'Sat', Hours: '10am–1pm', Notes: 'Suggested place', 'Send volunteers': false, Priority: false },
		{ Name: 'Old Post Office', Type: 'Location', Status: 'Done', Area: 'Ward 3', Quadrant: 'NW', Address: '815 Sample Ave NW', 'Days (locations)': 'Fri', Hours: '1–4pm', Notes: 'Finished location', 'Send volunteers': false, Priority: false, 'Signatures collected': 15, 'Worth going back?': 'No' },
		{ Name: 'Example Street Fair', Type: 'Event', Status: 'Active', Area: 'Ward 2', Quadrant: 'NW', Address: '900 Example Ave NW', 'Date (events)': today + 2, 'Start time': '10:00 AM', 'End time': '4:00 PM', Hours: '10am–4pm', Notes: 'Made up priority event', 'Send volunteers': true, Priority: true },
		{ Name: 'Sample Farmers Market', Type: 'Event', Status: 'Active', Area: 'Ward 6', Quadrant: 'SE', Address: '950 Sample St SE', 'Date (events)': today + 9, 'Start time': '9:00 AM', 'End time': '1:00 PM', Hours: '9am–1pm', Notes: 'Made up event', 'Send volunteers': true, Priority: false },
		{ Name: 'Test Neighborhood Rally', Type: 'Event', Status: 'Suggested', Area: 'Ward 5', Quadrant: 'NE', Address: '980 Fixture Ave NE', 'Date (events)': today + 14, 'Start time': '12:00 PM', 'End time': '3:00 PM', Hours: '12–3pm', Notes: 'Suggested event', 'Send volunteers': false, Priority: false },
		{ Name: 'Past Block Party', Type: 'Event', Status: 'Done', Area: 'Ward 8', Quadrant: 'SE', Address: '990 Specimen St SE', 'Date (events)': today - 4, 'Start time': '11:00 AM', 'End time': '2:00 PM', Hours: '11am–2pm', Notes: 'Completed event', 'Send volunteers': false, Priority: false }
	].map(function (p) {
		p['Name last saved (automatic)'] = p.Name;
		return p;
	});

	var sheetLogRecords = [];
	for (var s = 0; s < 10; s++) {
		var circ = peopleRecords[s + 1];
		var delivered = s < 7;
		var collected = s < 2;
		sheetLogRecords.push({
			Circulator: circ.Name,
			'Blank sheets needed': 4 + (s % 4) * 2,
			'Blank sheets handoff date': !delivered ? today + 1 + (s - 7) : null,
			'Delivered on': delivered ? today - 5 - (s % 3) : null,
			'Who delivers': delivered ? (s % 2 === 0 ? 'Volunteer picks up' : peopleRecords[s + 11].Name) : null,
			'Handoff location': circ['Home address'],
			'Collection scheduled': delivered && !collected ? today + 2 + s : null,
			'Collected on': collected ? today - 1 : null,
			'Who collects': collected ? 'Volunteer drops off' : null,
			'Collect at': collected ? 'Example Market' : null,
			'Signatures counted': collected ? 24 + s * 4 : null,
			'Signatures verified': collected ? 22 + s * 4 : null,
			Notes: s % 3 === 0 ? 'Made up stack' : null
		});
	}

	var availRecords = [];
	for (var a = 0; a < 20; a++) {
		var person = peopleRecords[(a % 10) + 1];
		var week = a < 10 ? thisMonday : thisMonday + 7;
		availRecords.push({
			Name: person.Name,
			'Week of (Monday)': week,
			Mon: a % 2 === 0,
			Tue: a % 3 === 0,
			Wed: a % 4 === 0,
			Thu: a % 2 === 1,
			Fri: a % 3 === 1,
			Sat: true,
			Sun: a % 5 === 0,
			'Times they can do': ['Morning', 'Afternoon', 'Evening'][a % 3],
			"Areas they'd go to": ['NW, NE', 'SE, SW', 'NW'][a % 3],
			'Asked on': week - 2,
			Notes: a % 5 === 0 ? 'Made up availability' : null
		});
	}

	var shiftRecords = [];
	var usedVolDate = {};
	function addShiftRecord(rec) {
		if (rec.Volunteer && rec.Status !== 'Cancelled' && rec.Status !== 'Rescheduled') {
			usedVolDate[rec.Volunteer + '|' + rec.Date] = true;
		}
		shiftRecords.push(rec);
	}

	// Recipient volunteer: 4 shifts across past, tomorrow, and upcoming weeks
	var recipientName = peopleRecords[0].Name;
	addShiftRecord({ Date: today - 2, Start: '10:00 AM', End: '12:00 PM', Location: 'Example Market', Volunteer: recipientName, Status: 'Confirmed with sheets', 'Signatures reported': 18, 'Worth going back': 'Yes', 'Report note': 'Steady foot traffic', Buddy: 'Wants Buddy', 'Going with a friend': 'No' });
	addShiftRecord({ Date: today + 1, Start: '10:00 AM', End: '12:00 PM', Location: 'Sample Library', Volunteer: recipientName, Status: 'Confirmed, sheets scheduled', Buddy: 'Wants Buddy', 'Going with a friend': 'Yes' });
	addShiftRecord({ Date: today + 4, Start: '12:00 PM', End: '2:00 PM', Location: 'Test Plaza', Volunteer: recipientName, Status: 'Tentative', Buddy: 'No Buddy Wanted', 'Going with a friend': 'No' });
	addShiftRecord({ Date: today + 7, Start: '2:00 PM', End: '4:00 PM', Location: 'Fixture Park', Volunteer: recipientName, Status: 'Confirmed with sheets' });

	// One shift that is full (2 of 2 spots)
	addShiftRecord({ Date: today + 3, Start: '10:00 AM', End: '12:00 PM', Location: 'Example Market', Volunteer: peopleRecords[1].Name, Status: 'Confirmed with sheets' });
	addShiftRecord({ Date: today + 3, Start: '10:00 AM', End: '12:00 PM', Location: 'Example Market', Volunteer: peopleRecords[2].Name, Status: 'Tentative' });

	// One shift that is over-full (3 active bookings for 2 spots -> over-spots)
	addShiftRecord({ Date: today + 5, Start: '12:00 PM', End: '2:00 PM', Location: 'Sample Library', Volunteer: peopleRecords[3].Name, Status: 'Confirmed with sheets' });
	addShiftRecord({ Date: today + 5, Start: '12:00 PM', End: '2:00 PM', Location: 'Sample Library', Volunteer: peopleRecords[4].Name, Status: 'Tentative' });
	addShiftRecord({ Date: today + 5, Start: '12:00 PM', End: '2:00 PM', Location: 'Sample Library', Volunteer: peopleRecords[5].Name, Status: 'Confirmed with sheets' });

	// One person double-booked at overlapping times on one date (-> double-booked on both)
	addShiftRecord({ Date: today + 6, Start: '2:00 PM', End: '4:00 PM', Location: 'Test Plaza', Volunteer: peopleRecords[6].Name, Status: 'Confirmed with sheets' });
	addShiftRecord({ Date: today + 6, Start: '3:00 PM', End: '5:00 PM', Location: 'Fixture Park', Volunteer: peopleRecords[6].Name, Status: 'Tentative' });

	// One shift naming the shared-name volunteer (-> same-name-twice)
	addShiftRecord({ Date: today + 8, Start: '10:00 AM', End: '12:00 PM', Location: 'Specimen Square', Volunteer: peopleRecords[38].Name, Status: 'Tentative' });

	// Remaining 48 shifts from today - 7 to today + 21 (mix of booked, past, events, and open spots)
	var activeLocs = ['Example Market', 'Sample Library', 'Test Plaza', 'Fixture Park', 'Specimen Square'];
	var slots = [
		['9:00 AM', '11:00 AM'],
		['10:00 AM', '12:00 PM'],
		['12:00 PM', '2:00 PM'],
		['2:00 PM', '4:00 PM'],
		['4:00 PM', '6:00 PM']
	];
	var dayOffsets = [
		-7, -6, -5, -4, -3, -1, 0,
		1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
		-7, -5, -3, -1, 0, 1, 3, 4, 7, 8, 10, 11, 12, 13, 15, 17, 19, 21
	];
	var pool = peopleRecords.slice(7, 35); // unique names, none of the special edge-case rows
	var poolIdx = 0;

	for (var k = 0; k < dayOffsets.length; k++) {
		var offset = dayOffsets[k];
		var date = today + offset;
		var isSecondPass = k >= 30;
		var loc = activeLocs[(k + (isSecondPass ? 2 : 0)) % activeLocs.length];
		var slot = slots[(k + (isSecondPass ? 3 : 0)) % slots.length];

		// Anchor two event shifts on their exact Event dates
		if (offset === 2 && !isSecondPass) {
			loc = 'Example Street Fair';
			slot = ['10:00 AM', '4:00 PM'];
		} else if (offset === 9 && !isSecondPass) {
			loc = 'Sample Farmers Market';
			slot = ['9:00 AM', '1:00 PM'];
		} else if (offset === -4) {
			loc = 'Past Block Party';
			slot = ['11:00 AM', '2:00 PM'];
		}

		// Keep some shifts open (no volunteer, no status) and book the rest safely
		var makeOpen = k >= 28;
		if (makeOpen) {
			addShiftRecord({
				Date: date,
				Start: slot[0],
				End: slot[1],
				Location: loc
			});
			continue;
		}

		var chosen = null;
		for (var tries = 0; tries < pool.length; tries++) {
			var cand = pool[(poolIdx + tries) % pool.length];
			if (!usedVolDate[cand.Name + '|' + date]) {
				chosen = cand;
				poolIdx = (poolIdx + tries + 1) % pool.length;
				break;
			}
		}

		if (!chosen) {
			addShiftRecord({ Date: date, Start: slot[0], End: slot[1], Location: loc });
			continue;
		}

		var shiftStatus;
		var sigs = null;
		var worth = null;
		var rNote = null;
		if (offset < 0) {
			shiftStatus = k % 5 === 0 ? 'No-show' : k % 4 === 0 ? 'Cancelled' : 'Went';
			if (shiftStatus === 'Went') {
				sigs = 12 + (k % 15);
				worth = k % 2 === 0 ? 'Yes' : 'Maybe';
				rNote = 'Made up shift report';
			}
		} else {
			shiftStatus = k % 6 === 0 ? 'Cancelled' : k % 5 === 0 ? 'Rescheduled' : k % 3 === 0 ? 'Confirmed with sheets' : k % 3 === 1 ? 'Confirmed, sheets scheduled' : 'Tentative';
		}

		addShiftRecord({
			Date: date,
			Start: slot[0],
			End: slot[1],
			Location: loc,
			Volunteer: chosen.Name,
			Status: shiftStatus,
			'Signatures reported': sigs,
			'Worth going back': worth,
			'Report note': rNote,
			'Going with a friend': k % 4 === 0 ? 'Yes' : k % 4 === 2 ? 'No' : null
		});
	}

	return {
		People: peopleRecords.map(function (r) { return auditRowForHeaders_('People', headers.People, r); }),
		Shifts: shiftRecords.map(function (r) { return auditRowForHeaders_('Shifts', headers.Shifts, r); }),
		Places: placesRecords.map(function (r) { return auditRowForHeaders_('Places', headers.Places, r); }),
		Availability: availRecords.map(function (r) { return auditRowForHeaders_('Availability', headers.Availability, r); }),
		'Sheet log': sheetLogRecords.map(function (r) { return auditRowForHeaders_('Sheet log', headers['Sheet log'], r); })
	};
}
