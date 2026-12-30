/* Pure spot-builder planning for Volunteer HQ (Places -> Shifts).
 * No SpreadsheetApp or UI calls; safe to test in Node via node:vm.
 * Never log cell values anywhere in this file.
 */

var SPOTS_CAMPAIGN_END = '2027-01-03';
var SPOTS_SKIP_DATES = ['2026-12-25', '2027-01-01'];
var SPOTS_LOOKAHEAD_DAYS = 14;
var SPOTS_MAX_PIECE_MINUTES = 150;
var SPOTS_SPLIT_STEP_MINUTES = 30;
var SPOTS_PROMPT_MAX_ROWS = 20;
var SPOTS_TZ = 'America/New_York';

/** Shifts column that says who added a row (2026-12-21). Optional: without it nothing is written. */
var SPOTS_SOURCE_HEADER = 'Automatic or Manual';
var SPOTS_SOURCE_AUTOMATIC = 'Automatic';
/** Shifts' checkbox (2026-12-22, renamed 2026-12-23, 2026-12-27 and 2026-12-30): a person ticks it. The builder only starts its new rows unticked. */
var SPOTS_PRIORITY_HEADER = 'Pinned Priority';
// TODO (2026-12-27): drop both old-heading lists after the Live and Sandbox Shifts renames (docs/decisions.md, 2026-12-30).
var SPOTS_PRIORITY_OLD_HEADERS = ['Priority shift', 'Prioritize just this shift', 'Priority'];
/** Shifts' formula column beside it (2026-12-23): ◆ when the place is ticked Priority on Places. */
var SPOTS_PLACE_PRIORITY_HEADER = 'Priority location';
var SPOTS_PLACE_PRIORITY_OLD_HEADERS = ['Place is a priority'];
/** Shifts' formula column (2026-12-30): whether volunteers can see the shift. Optional: without it nothing is written. */
var SPOTS_ON_SCHEDULER_HEADER = 'On Scheduler';

var SPOTS_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var SPOTS_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var SPOTS_DAY_MAP = {
	sun: 'Sun',
	sunday: 'Sun',
	mon: 'Mon',
	monday: 'Mon',
	tue: 'Tue',
	tues: 'Tue',
	tuesday: 'Tue',
	wed: 'Wed',
	weds: 'Wed',
	wednesday: 'Wed',
	thu: 'Thu',
	thur: 'Thu',
	thurs: 'Thu',
	thursday: 'Thu',
	fri: 'Fri',
	friday: 'Fri',
	sat: 'Sat',
	saturday: 'Sat'
};
var SPOTS_MONTH_MAP = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	sept: 9,
	oct: 10,
	nov: 11,
	dec: 12
};
var SPOTS_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Normalize text for header/name matching. */
function spotsNorm(value) {
	return String(value == null ? '' : value)
		.trim()
		.replace(/\s+/g, ' ');
}

/** Case-insensitive text normalization. */
function spotsNormLower(value) {
	return spotsNorm(value).toLowerCase();
}

/** Locate columns by exact header text (case-insensitive, trimmed). */
function spotsFindCols(headerRow, specs) {
	var byName = {};
	for (var c = 0; c < headerRow.length; c++) {
		var key = spotsNormLower(headerRow[c]);
		if (key && !(key in byName)) byName[key] = c;
	}
	var cols = {};
	var missing = [];
	for (var k in specs) {
		var spec = specs[k];
		var want = typeof spec === 'string' ? spec : spec.header;
		var required = typeof spec === 'string' ? true : spec.required !== false;
		var idx = byName[spotsNormLower(want)];
		// A renamed header is still found under its old names (spec.aliases).
		var aliases = typeof spec === 'string' ? [] : spec.aliases || [];
		for (var a = 0; typeof idx !== 'number' && a < aliases.length; a++) idx = byName[spotsNormLower(aliases[a])];
		cols[k] = typeof idx === 'number' ? idx : -1;
		if (required && cols[k] < 0) missing.push(want);
	}
	return { cols: cols, missing: missing };
}

/** True when a checkbox or boolean cell represents TRUE. */
function spotsIsChecked(value) {
	if (value === true) return true;
	return spotsNormLower(value) === 'true';
}

/** Parse a time cell into minutes since midnight, or -1 if blank/unparseable. */
function spotsClock(value) {
	if (value == null || value === '') return -1;
	if (value instanceof Date && !isNaN(value.getTime())) {
		return value.getHours() * 60 + value.getMinutes();
	}
	var s = spotsNormLower(value).replace(/\./g, '');
	if (!s) return -1;
	if (s === 'noon') return 12 * 60;
	if (s === 'midnight') return 0;
	var m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]m?)?$/);
	if (!m) return -1;
	var hour = Number(m[1]);
	var minute = m[2] ? Number(m[2]) : 0;
	var ap = m[3] ? m[3].charAt(0) : '';
	if (minute < 0 || minute > 59) return -1;
	if (ap) {
		if (hour < 1 || hour > 12) return -1;
		if (ap === 'a') {
			if (hour === 12) hour = 0;
		} else {
			if (hour !== 12) hour += 12;
		}
	} else {
		if (hour < 0 || hour > 23) return -1;
	}
	return hour * 60 + minute;
}

/** Format minutes since midnight as short workbook clock text: 9am, 12pm, 4:30pm. */
function spotsFormatClock(minutes) {
	var total = ((Math.round(minutes) % 1440) + 1440) % 1440;
	var h24 = Math.floor(total / 60);
	var m = total % 60;
	var ap = h24 >= 12 ? 'pm' : 'am';
	var h12 = h24 % 12;
	if (h12 === 0) h12 = 12;
	if (m === 0) return String(h12) + ap;
	return String(h12) + ':' + (m < 10 ? '0' : '') + String(m) + ap;
}

/** Format a time window as '9am–1pm' using an en dash. */
function spotsFormatWindow(startMin, endMin) {
	return spotsFormatClock(startMin) + '\u2013' + spotsFormatClock(endMin);
}

/** Pad integer to 2 digits. */
function spotsPad2(n) {
	return n < 10 ? '0' + String(n) : String(n);
}

/** Convert ISO YYYY-MM-DD to UTC-noon epoch day number (DST-safe calendar arithmetic). */
function spotsIsoToDayNum(iso) {
	var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
	if (!m) return NaN;
	var y = Number(m[1]);
	var mo = Number(m[2]);
	var d = Number(m[3]);
	var ms = Date.UTC(y, mo - 1, d, 12, 0, 0);
	var dt = new Date(ms);
	if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) return NaN;
	return Math.floor(ms / 86400000);
}

/** Convert day number back to ISO YYYY-MM-DD. */
function spotsDayNumToIso(dayNum) {
	var dt = new Date(dayNum * 86400000 + 43200000);
	return (
		String(dt.getUTCFullYear()) +
		'-' +
		spotsPad2(dt.getUTCMonth() + 1) +
		'-' +
		spotsPad2(dt.getUTCDate())
	);
}

/** Add deltaDays calendar days to an ISO date string. */
function spotsAddDays(iso, deltaDays) {
	var n = spotsIsoToDayNum(iso);
	if (isNaN(n)) return '';
	return spotsDayNumToIso(n + deltaDays);
}

/** Return 3-letter weekday ('Sun'..'Sat') for an ISO date string. */
function spotsWeekdayShort(iso) {
	var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
	if (!m) return '';
	var dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
	return SPOTS_WEEKDAYS[dt.getUTCDay()];
}

/** Format ISO date as short month/day ('Dec 21'). */
function spotsFormatShortDate(iso) {
	var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
	if (!m) return '';
	return SPOTS_MONTHS[Number(m[2]) - 1] + ' ' + String(Number(m[3]));
}

/** Format ISO date as plain text in Shifts tab style ('Sun, Jan 3'). */
function spotsFormatDisplayThrough(iso) {
	var wd = spotsWeekdayShort(iso);
	var md = spotsFormatShortDate(iso);
	if (!wd || !md) return '';
	return wd + ', ' + md;
}

/**
 * Text for Shifts displayed through after a tick that displayed nothing. `reason` is the
 * note's 'Not displayed: ...' line for a refusal, or '' when the run stopped on an error.
 * A date already in the cell stays in front: those shifts are still on Shifts.
 */
function spotsThroughFailureText(current, reason) {
	var cur = String(current == null ? '' : current);
	var m = /^([A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2})/.exec(cur);
	var why = String(reason || '').split('\n')[0].trim();
	if (!m) return why ? why : "Didn't work. Tick the box again.";
	if (!why) return m[1] + ". Last tick didn't work, tick again.";
	return m[1] + '. Last tick ' + why.charAt(0).toLowerCase() + why.slice(1);
}

/**
 * What Shifts displayed through should say now for a row displayed before, or null to leave
 * the cell alone. Worked out from the row, its last tick (the checkbox note) and Shifts, so
 * it follows an edit made after the tick and goes back to the plain date when undone. A
 * failed tick's message and a date that has passed are left as they are. A change of Days
 * is not seen: the note does not hold the days. The place list is not asked here or in
 * spotsPlanOffRow: it is a formula, and can still be empty right after an edit.
 */
function spotsThroughNow(input) {
	var row = input.placeRow;
	if (/^Taken off Shifts/.test(String(row.through == null ? '' : row.through))) {
		if (!spotsIsChecked(row.sendVolunteers)) return null;
		var back = spotsInspectPlaceRow(row, input.tzPartsFn, null, input.todayIso);
		return 'Taken off Shifts. ' + (back.ok ? 'Tick Display Shifts to put them back.' : back.reason);
	}
	if (!/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}/.test(String(row.through == null ? '' : row.through))) return null;
	var memory = spotsParseNote(row.note, input.todayIso);
	if (!memory || memory.throughIso < input.todayIso) return null;
	var base = spotsFormatDisplayThrough(memory.throughIso);
	var status = spotsNormLower(row.status);
	var inspected = spotsInspectPlaceRow(row, input.tzPartsFn, null, input.todayIso);
	if (!inspected.ok) {
		var off = status === 'done' || status === 'suggested' || !spotsIsChecked(row.sendVolunteers);
		return base + (off ? '. Hidden from volunteers: ' : '. Changed since: ') + inspected.reason;
	}
	if (
		inspected.startMin !== memory.startMin ||
		inspected.endMin !== memory.endMin ||
		inspected.spots !== memory.spots ||
		(inspected.mode === 'event' && inspected.eventIso !== memory.throughIso)
	) {
		return base + '. Changed since, tick again.';
	}
	var expected = 0;
	var shown = false;
	var otherBooked = 0;
	var otherOpen = 0;
	var locWindows = spotsBuildLocationWindows(input.allPlaceRows, input.tzPartsFn, null, null)[inspected.nameKey] || [];
	// From today, not tomorrow: a shift later today still counts.
	var range = spotsDateRange(spotsAddDays(input.todayIso, -1), memory.throughIso);
	for (var d = 0; d < range.dates.length; d++) {
		var iso = range.dates[d];
		if (inspected.mode === 'event' ? iso !== inspected.eventIso : !inspected.daySet[spotsWeekdayShort(iso)]) continue;
		expected += 1;
		for (var s = 0; s < input.shiftRows.length; s++) {
			var sh = input.shiftRows[s];
			if (sh.dateIso !== iso || spotsNormLower(sh.location) !== inspected.nameKey || !spotsIsShiftRowActive(sh)) continue;
			if (sh.startMin >= inspected.endMin || sh.endMin <= inspected.startMin) continue;
			shown = true;
			if (spotsPiecesOn(locWindows, iso)[sh.startMin + '-' + sh.endMin]) continue;
			if (spotsHasVolunteer(sh)) otherBooked += 1;
			else otherOpen += 1;
		}
	}
	var other = [];
	if (otherBooked) other.push(otherBooked + ' booked');
	if (otherOpen) other.push(otherOpen + ' open');
	if (other.length) return base + '. ' + other.join(' and ') + (otherBooked + otherOpen === 1 ? ' shift has' : ' shifts have') + ' other times.';
	return expected && !shown ? base + '. None on Shifts now.' : base;
}

/** The last display of a row whose note was replaced by a refused tick: its times as they are, through the date still in its cell. Null without one. */
function spotsMemoryFromThrough(row, todayIso) {
	var m = /^[A-Z][a-z]{2}, ([A-Z][a-z]{2}) (\d{1,2})/.exec(String(row.through == null ? '' : row.through));
	var month = m ? SPOTS_MONTH_MAP[m[1].toLowerCase()] : 0;
	var dates = month ? spotsResolveMonthDayPair(month, Number(m[2]), month, Number(m[2]), todayIso) : null;
	var startMin = spotsClock(row.startTime);
	var endMin = spotsClock(row.endTime);
	if (!dates || startMin < 0 || endMin <= startMin) return null;
	return { startMin: startMin, endMin: endMin, spots: 1, fromIso: todayIso, throughIso: dates.throughIso };
}

/**
 * For a row displayed before whose Info is in Order is now off: which of its open shifts to
 * take off Shifts, from today on. Null for any other row. Only rows Display Shifts added
 * (Automatic), with no Volunteer and no Status, inside this row's days and times (as they are
 * or as last displayed), and not inside another ticked row's. The new note is a Cleared one,
 * so a later tick of Display Shifts makes the shifts again.
 */
function spotsPlanOffRow(input) {
	var row = input.placeRow;
	var nameKey = spotsNormLower(row.name);
	var memory = spotsParseNote(row.note, input.todayIso) || spotsMemoryFromThrough(row, input.todayIso);
	if (!nameKey || spotsIsChecked(row.sendVolunteers) || !memory || memory.throughIso < input.todayIso) return null;
	var eventIso = spotsDateIso(row.eventDate, input.tzPartsFn);
	var days = spotsDaysList(row.days) || [];
	var isEvent = spotsNormLower(row.type) === 'event' || !days.length;
	var windows = [memory, { startMin: spotsClock(row.startTime), endMin: spotsClock(row.endTime) }];
	var others = spotsBuildLocationWindows(input.allPlaceRows, input.tzPartsFn, null, null)[nameKey] || [];
	var removed = [];
	var typed = 0;
	var booked = [];
	for (var i = 0; i < input.shiftRows.length; i++) {
		var sh = input.shiftRows[i];
		if (spotsNormLower(sh.location) !== nameKey || !spotsIsShiftRowActive(sh)) continue;
		if (!sh.dateIso || sh.dateIso < input.todayIso || sh.dateIso > (isEvent && eventIso > memory.throughIso ? eventIso : memory.throughIso)) continue;
		var onDay = isEvent ? sh.dateIso === eventIso || sh.dateIso === memory.throughIso : days.indexOf(spotsWeekdayShort(sh.dateIso)) >= 0;
		var inside = windows.some(function (w) {
			return w.startMin >= 0 && sh.startMin >= w.startMin && sh.endMin <= w.endMin && sh.endMin > sh.startMin;
		});
		if (!onDay || !inside || spotsFitsAnyWindow(others, sh.dateIso, sh.startMin, sh.endMin)) continue;
		if (spotsHasVolunteer(sh)) booked.push(spotsBookedRecord(sh));
		else if (spotsNorm(sh.status)) continue;
		else if (spotsNormLower(sh.source) === 'automatic') removed.push(sh.rowIndex);
		else typed += 1;
	}
	return {
		removedRowIndices: removed,
		note: spotsFormatNote({
			kind: 'cleared',
			startMin: memory.startMin,
			endMin: memory.endMin,
			fromIso: memory.fromIso > input.todayIso ? memory.fromIso : input.todayIso,
			throughIso: memory.throughIso,
			removed: removed.length,
			whenLabel: input.whenLabel,
			keptBooked: spotsSortAndDedupeBooked(booked)
		}),
		through: 'Taken off Shifts' + (typed ? ', except ' + typed + ' typed by hand' : '') + ': Info is in Order is off.'
	};
}

/** Extract YYYY-MM-DD from a Date, ISO string, M/D/YYYY string, or serial number. */
function spotsDateIso(value, tzPartsFn) {
	if (value == null || value === '') return '';
	if (value instanceof Date && !isNaN(value.getTime())) {
		if (typeof tzPartsFn === 'function') return tzPartsFn(value);
		return (
			String(value.getFullYear()) +
			'-' +
			spotsPad2(value.getMonth() + 1) +
			'-' +
			spotsPad2(value.getDate())
		);
	}
	if (typeof value === 'number' && isFinite(value) && value > 20000 && value < 100000) {
		var whole = Math.floor(value);
		var ms = Date.UTC(1899, 11, 30) + whole * 86400000 + 43200000;
		return spotsDayNumToIso(Math.floor(ms / 86400000));
	}
	var s = spotsNorm(value);
	if (!s) return '';
	var isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/);
	if (isoMatch) {
		var iso =
			isoMatch[1] +
			'-' +
			spotsPad2(Number(isoMatch[2])) +
			'-' +
			spotsPad2(Number(isoMatch[3]));
		return isNaN(spotsIsoToDayNum(iso)) ? '' : iso;
	}
	var usMatch = s.match(/^(?:[a-z]{3,9},?\s+)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/i);
	if (usMatch) {
		var yr = Number(usMatch[3]);
		if (yr < 100) yr += 2000;
		var usIso = String(yr) + '-' + spotsPad2(Number(usMatch[1])) + '-' + spotsPad2(Number(usMatch[2]));
		return isNaN(spotsIsoToDayNum(usIso)) ? '' : usIso;
	}
	return '';
}

/** Parse Places 'Days (locations)' comma/slash list into unique canonical weekday codes. */
function spotsDaysList(value) {
	var raw = spotsNorm(value);
	if (!raw) return [];
	var parts = raw.split(/[,/;&]+|\band\b/i);
	var seen = {};
	var out = [];
	for (var i = 0; i < parts.length; i++) {
		var token = spotsNormLower(parts[i]).replace(/\./g, '');
		if (!token) continue;
		var canon = SPOTS_DAY_MAP[token];
		if (!canon) return null;
		if (!seen[canon]) {
			seen[canon] = true;
			out.push(canon);
		}
	}
	return out;
}

/** Split [startMin, endMin) into the fewest pieces <= 150 min on half-hour boundaries; earlier pieces get extra half hours. */
function spotsSplitWindow(startMin, endMin) {
	var dur = endMin - startMin;
	if (!(dur > 0)) return [];
	if (dur <= SPOTS_MAX_PIECE_MINUTES) {
		return [{ startMin: startMin, endMin: endMin }];
	}
	var halfHours = Math.round(dur / SPOTS_SPLIT_STEP_MINUTES);
	var n = Math.ceil(dur / SPOTS_MAX_PIECE_MINUTES);
	var base = Math.floor(halfHours / n);
	var rem = halfHours % n;
	var pieces = [];
	var cursor = startMin;
	for (var i = 0; i < n; i++) {
		var lenMin = (base + (i < rem ? 1 : 0)) * SPOTS_SPLIT_STEP_MINUTES;
		var next = i === n - 1 ? endMin : cursor + lenMin;
		pieces.push({ startMin: cursor, endMin: next });
		cursor = next;
	}
	return pieces;
}

/** Parse Places 'Spots per shift' cell: '0' => 0, positive int => int, blank or anything else => null. */
function spotsParseSpotsPerShift(value) {
	if (value == null || spotsNorm(value) === '') return null;
	if (typeof value === 'number') {
		if (!isFinite(value) || value < 0 || Math.floor(value) !== value) return null;
		return value;
	}
	var s = spotsNorm(value);
	if (!/^\d+$/.test(s)) return null;
	return Number(s);
}

/** Compute active date range { startIso, endIso, dates, skipSet } from todayIso. */
function spotsDateRange(todayIso, campaignEndIso, skipDates) {
	var endCap = campaignEndIso || SPOTS_CAMPAIGN_END;
	var tomorrow = spotsAddDays(todayIso, 1);
	var maxAhead = spotsAddDays(todayIso, SPOTS_LOOKAHEAD_DAYS);
	var endIso = maxAhead <= endCap ? maxAhead : endCap;
	var skipSet = {};
	var list = skipDates || SPOTS_SKIP_DATES;
	for (var i = 0; i < list.length; i++) skipSet[list[i]] = true;
	var dates = [];
	if (tomorrow && endIso && tomorrow <= endIso) {
		var cur = spotsIsoToDayNum(tomorrow);
		var last = spotsIsoToDayNum(endIso);
		for (var d = cur; d <= last; d++) {
			var iso = spotsDayNumToIso(d);
			if (!skipSet[iso]) dates.push(iso);
		}
	}
	return { startIso: tomorrow, endIso: endIso, dates: dates, skipSet: skipSet };
}

var SPOTS_UNLISTED_REASON = "The place list isn't picking up this row. Tell Dom.";

/** Why a named, ready row is absent from 'Place list for Shifts (automatic)': its Type, a past event date, or a broken list formula. */
function spotsUnlistedReason(type, eventIso, todayIso) {
	if (type !== 'location' && type !== 'event') return 'Type must be Location or Event.';
	if (type === 'event' && eventIso && todayIso && eventIso < todayIso) {
		return 'Event date has passed (' + spotsFormatDisplayThrough(eventIso) + ').';
	}
	return SPOTS_UNLISTED_REASON;
}

/** Classify a Places row as eligible Location, eligible Event, Undo (spots=0), or refused with reason. */
function spotsInspectPlaceRow(rowObj, tzPartsFn, placeListSet, todayIso) {
	var name = spotsNorm(rowObj.name);
	var nameKey = spotsNormLower(name);
	var status = spotsNormLower(rowObj.status);
	var type = spotsNormLower(rowObj.type);
	var startMin = spotsClock(rowObj.startTime);
	var endMin = spotsClock(rowObj.endTime);
	var eventIso = spotsDateIso(rowObj.eventDate, tzPartsFn);
	var days = spotsDaysList(rowObj.days);
	var hasDays = Array.isArray(days) && days.length > 0;
	var hasEventRaw = spotsNorm(rowObj.eventDate) !== '';
	var hasDaysRaw = spotsNorm(rowObj.days) !== '';
	var spots = spotsParseSpotsPerShift(rowObj.spotsPerShift);

	if (status === 'done') {
		return { ok: false, reason: 'Status is Done.' };
	}
	if (!name) {
		return { ok: false, reason: 'Name is missing.' };
	}
	if (status === 'suggested') {
		return { ok: false, reason: 'Status is Suggested.' };
	}
	if (!spotsIsChecked(rowObj.sendVolunteers)) {
		return { ok: false, reason: 'Info is in Order is off.' };
	}
	if (placeListSet && !placeListSet[nameKey]) {
		return { ok: false, reason: spotsUnlistedReason(type, eventIso, todayIso) };
	}
	var spotsBlank = spotsNorm(rowObj.spotsPerShift) === '';
	if (spots === null && !spotsBlank) {
		return { ok: false, reason: 'Spots per shift must be a whole number.' };
	}

	var missing = [];
	var useEvent = type === 'event' ? Boolean(eventIso || hasEventRaw || !hasDays) : Boolean(!hasDays && (eventIso || hasEventRaw));
	if (useEvent) {
		if (!eventIso) missing.push(hasEventRaw ? 'valid event Date' : 'Days or event Date');
	} else {
		if (!hasDays) missing.push(hasDaysRaw ? 'valid Days' : 'Days or event Date');
	}
	if (startMin < 0) missing.push('Start time');
	if (endMin < 0) missing.push('End time');
	if (spotsBlank) missing.push('Spots per shift');

	if (missing.length) {
		return { ok: false, reason: missing.join(' and ') + ' missing.' };
	}
	if (endMin <= startMin) {
		return { ok: false, reason: 'End time must be after Start time.' };
	}
	if (startMin % SPOTS_SPLIT_STEP_MINUTES !== 0) {
		return { ok: false, reason: spotsFormatClock(startMin) + ' is not on a half hour.' };
	}
	if (endMin % SPOTS_SPLIT_STEP_MINUTES !== 0) {
		return { ok: false, reason: spotsFormatClock(endMin) + ' is not on a half hour.' };
	}

	var daySet = null;
	if (!useEvent) {
		daySet = {};
		for (var i = 0; i < days.length; i++) daySet[days[i]] = true;
	}

	return {
		ok: true,
		name: name,
		nameKey: nameKey,
		mode: useEvent ? 'event' : 'location',
		eventIso: useEvent ? eventIso : '',
		days: useEvent ? [] : days,
		daySet: daySet,
		startMin: startMin,
		endMin: endMin,
		spots: spots
	};
}

/** True when a Shifts row counts as an active spot (not Cancelled or Rescheduled). */
function spotsIsShiftRowActive(shiftRow) {
	var st = spotsNormLower(shiftRow.status);
	return st !== 'cancelled' && st !== 'rescheduled';
}

/** True when a Shifts row holds a booking (Volunteer cell non-blank). */
function spotsHasVolunteer(shiftRow) {
	return spotsNorm(shiftRow.volunteer) !== '';
}

/** Resolve 'Dec 21' + 'Jan 1' to ISO dates relative to refTodayIso (campaign spans at most a few weeks). */
function spotsResolveMonthDayPair(fromMonth, fromDay, toMonth, toDay, refTodayIso) {
	var refYear = Number(String(refTodayIso || '2026-12-18').slice(0, 4));
	var refNum = spotsIsoToDayNum(refTodayIso || '2026-12-18');
	var best = null;
	var bestScore = Infinity;
	for (var y = refYear - 1; y <= refYear + 1; y++) {
		var fromIso = String(y) + '-' + spotsPad2(fromMonth) + '-' + spotsPad2(fromDay);
		var toYear = toMonth < fromMonth ? y + 1 : y;
		var toIso = String(toYear) + '-' + spotsPad2(toMonth) + '-' + spotsPad2(toDay);
		var fNum = spotsIsoToDayNum(fromIso);
		var tNum = spotsIsoToDayNum(toIso);
		if (isNaN(fNum) || isNaN(tNum) || tNum < fNum) continue;
		var span = tNum - fNum;
		if (span > 45) continue;
		var dist = Math.abs(tNum - refNum) + Math.abs(fNum - refNum);
		if (dist < bestScore) {
			bestScore = dist;
			best = { fromIso: fromIso, throughIso: toIso };
		}
	}
	return best;
}

/** Format the Display Shifts (in Shifts tab) cell note after filling or clearing rows. */
function spotsFormatNote(opts) {
	var timeText = spotsFormatWindow(opts.startMin, opts.endMin);
	var rangeText =
		opts.fromIso === opts.throughIso
			? spotsFormatShortDate(opts.fromIso)
			: spotsFormatShortDate(opts.fromIso) + ' to ' + spotsFormatShortDate(opts.throughIso);
	var header;
	if (opts.kind === 'cleared') {
		header =
			'Cleared ' +
			timeText +
			', ' +
			rangeText +
			'. Removed ' +
			String(opts.removed || 0) +
			'. ' +
			opts.whenLabel;
	} else {
		var spotWord = opts.spots === 1 ? '1 spot each' : String(opts.spots) + ' spots each';
		header =
			'Displayed ' +
			timeText +
			', ' +
			spotWord +
			', ' +
			rangeText +
			'. Added ' +
			String(opts.added || 0) +
			', removed ' +
			String(opts.removed || 0) +
			'. ' +
			opts.whenLabel;
	}
	if (!opts.keptBooked || !opts.keptBooked.length) return header;
	var items = [];
	for (var i = 0; i < opts.keptBooked.length; i++) {
		var b = opts.keptBooked[i];
		items.push(
			spotsFormatShortDate(b.dateIso) +
				' ' +
				spotsFormatWindow(b.startMin, b.endMin) +
				' (' +
				spotsNorm(b.volunteer) +
				')'
		);
	}
	return header + '\nKept booked: ' + items.join('; ');
}

/** Parse a Display Shifts (in Shifts tab) cell note back into remembered state, or null if not an active memory. */
function spotsParseNote(noteText, refTodayIso) {
	var raw = String(noteText == null ? '' : noteText).trim();
	if (!raw) return null;
	var firstLine = raw.split(/\r?\n/)[0].trim();
	var m = firstLine.match(
		/^(?:Filled|Displayed)\s+([^,\u2013-]+)[\u2013-]([^,]+),\s*(\d+)\s+spots?\s+each,\s*([A-Za-z]{3,4})\s+(\d{1,2})(?:\s+to\s+([A-Za-z]{3,4})\s+(\d{1,2}))?\.\s*Added\s+(\d+),\s*removed\s+(\d+)\./i
	);
	if (!m) return null;
	var startMin = spotsClock(m[1]);
	var endMin = spotsClock(m[2]);
	if (startMin < 0 || endMin <= startMin) return null;
	var spots = Number(m[3]);
	if (!isFinite(spots) || spots < 1) return null;
	var fromMonth = SPOTS_MONTH_MAP[m[4].toLowerCase()];
	var fromDay = Number(m[5]);
	var toMonth = m[6] ? SPOTS_MONTH_MAP[m[6].toLowerCase()] : fromMonth;
	var toDay = m[7] ? Number(m[7]) : fromDay;
	if (!fromMonth || !toMonth) return null;
	var dates = spotsResolveMonthDayPair(fromMonth, fromDay, toMonth, toDay, refTodayIso);
	if (!dates) return null;
	return {
		startMin: startMin,
		endMin: endMin,
		spots: spots,
		fromIso: dates.fromIso,
		throughIso: dates.throughIso,
		added: Number(m[8]),
		removed: Number(m[9])
	};
}

/** A blank 'Spots per shift' still marks its days and times as in use, so its open Shifts rows survive a tick on another row for the same place. */
function spotsWindowRow(row) {
	if (spotsNorm(row.spotsPerShift) !== '') return row;
	return Object.assign({}, row, { spotsPerShift: 1 });
}

/** Build active Places windows per location key across all Places rows (excluding Done/Suggested/off and Spots=0). */
function spotsBuildLocationWindows(placeRows, tzPartsFn, overrideInspectByRowIndex, placeListSet) {
	var byLoc = {};
	for (var i = 0; i < placeRows.length; i++) {
		var row = placeRows[i];
		var inspected =
			overrideInspectByRowIndex && row.rowIndex in overrideInspectByRowIndex
				? overrideInspectByRowIndex[row.rowIndex]
				: spotsInspectPlaceRow(spotsWindowRow(row), tzPartsFn, placeListSet);
		if (!inspected.ok || inspected.spots === 0) continue;
		if (!byLoc[inspected.nameKey]) byLoc[inspected.nameKey] = [];
		byLoc[inspected.nameKey].push({
			rowIndex: row.rowIndex,
			mode: inspected.mode,
			eventIso: inspected.eventIso,
			daySet: inspected.daySet,
			startMin: inspected.startMin,
			endMin: inspected.endMin
		});
	}
	return byLoc;
}

/** True if a Shifts row's times fit at least one active Places window for that location on dateIso. */
function spotsFitsAnyWindow(locWindows, dateIso, startMin, endMin) {
	if (!locWindows || !locWindows.length || startMin < 0 || endMin <= startMin) return false;
	var weekday = spotsWeekdayShort(dateIso);
	for (var i = 0; i < locWindows.length; i++) {
		var w = locWindows[i];
		var dayMatches = w.mode === 'event' ? w.eventIso === dateIso : Boolean(w.daySet && w.daySet[weekday]);
		if (!dayMatches) continue;
		if (startMin >= w.startMin && endMin <= w.endMin) return true;
	}
	return false;
}

/** Format a human summary of one booked row kept despite needing change/removal. */
function spotsBookedRecord(shiftRow) {
	return {
		rowIndex: shiftRow.rowIndex,
		dateIso: shiftRow.dateIso,
		startMin: shiftRow.startMin,
		endMin: shiftRow.endMin,
		volunteer: spotsNorm(shiftRow.volunteer)
	};
}

/** Deduplicate kept booked records by Shifts rowIndex, sorted chronologically. */
function spotsSortAndDedupeBooked(records) {
	var seen = {};
	var out = [];
	for (var i = 0; i < records.length; i++) {
		var rec = records[i];
		if (seen[rec.rowIndex]) continue;
		seen[rec.rowIndex] = true;
		out.push(rec);
	}
	out.sort(function (a, b) {
		if (a.dateIso !== b.dateIso) return a.dateIso < b.dateIso ? -1 : 1;
		if (a.startMin !== b.startMin) return a.startMin - b.startMin;
		return a.rowIndex - b.rowIndex;
	});
	return out;
}

/** The start and end of every shift the place's active rows ask for on one date, as 'start-end' keys. */
function spotsPiecesOn(locWindows, dateIso) {
	var out = {};
	var weekday = spotsWeekdayShort(dateIso);
	for (var i = 0; i < locWindows.length; i++) {
		var w = locWindows[i];
		if (w.mode === 'event' ? w.eventIso !== dateIso : !(w.daySet && w.daySet[weekday])) continue;
		var pieces = spotsSplitWindow(w.startMin, w.endMin);
		for (var p = 0; p < pieces.length; p++) out[pieces[p].startMin + '-' + pieces[p].endMin] = true;
	}
	return out;
}

/** Plan adds, empty-row removals, kept booked rows, and new checkbox note for a single Places row. */
function spotsPlanRow(input) {
	var placeRow = input.placeRow;
	var allPlaceRows = input.allPlaceRows || [placeRow];
	var shiftRows = input.shiftRows || [];
	var todayIso = input.todayIso;
	var whenLabel = input.whenLabel || '';
	var campaignEndIso = input.campaignEndIso || SPOTS_CAMPAIGN_END;
	var skipDates = input.skipDates || SPOTS_SKIP_DATES;
	var tzPartsFn = input.tzPartsFn;
	var placeListSet = input.placeListSet || null;

	var inspected = spotsInspectPlaceRow(placeRow, tzPartsFn, placeListSet, todayIso);
	if (!inspected.ok) {
		return {
			ok: false,
			reason: inspected.reason,
			added: [],
			removedRowIndices: [],
			keptBooked: [],
			note: 'Not displayed: ' + inspected.reason,
			untick: true
		};
	}

	var range = spotsDateRange(todayIso, campaignEndIso, skipDates);
	if (!range.dates.length) {
		return {
			ok: true,
			kind: 'noop',
			added: [],
			removedRowIndices: [],
			keptBooked: [],
			note:
				'Not displayed: no dates remain through ' +
				spotsFormatShortDate(campaignEndIso) +
				'. ' +
				whenLabel,
			untick: true
		};
	}
	var rangeSet = {};
	for (var d = 0; d < range.dates.length; d++) rangeSet[range.dates[d]] = true;

	// Parse Shifts rows relevant to this location inside the active date range
	var locShifts = [];
	var removedSet = {};
	for (var s = 0; s < shiftRows.length; s++) {
		var sr = shiftRows[s];
		if (spotsNormLower(sr.location) !== inspected.nameKey) continue;
		var sDateIso = sr.dateIso != null ? sr.dateIso : spotsDateIso(sr.date, tzPartsFn);
		if (!sDateIso || sDateIso < range.startIso || sDateIso > range.endIso) continue;
		if (!spotsIsShiftRowActive(sr)) continue;
		var sStart = sr.startMin != null ? sr.startMin : spotsClock(sr.start);
		var sEnd = sr.endMin != null ? sr.endMin : spotsClock(sr.end);
		locShifts.push({
			rowIndex: sr.rowIndex,
			dateIso: sDateIso,
			startMin: sStart,
			endMin: sEnd,
			volunteer: spotsNorm(sr.volunteer),
			status: spotsNorm(sr.status),
			hasVolunteer: spotsHasVolunteer(sr),
			automatic: spotsNormLower(sr.source) === 'automatic',
			pinned: sr.pinned === true
		});
	}

	var keptBooked = [];
	var added = [];

	// Build active windows map; during Undo (spots === 0), ignore the current row as an active window
	var overrides = {};
	if (inspected.spots === 0) {
		overrides[placeRow.rowIndex] = { ok: false };
	}
	var locWindowsByPlace = spotsBuildLocationWindows(allPlaceRows, tzPartsFn, overrides, placeListSet);
	var locWindows = locWindowsByPlace[inspected.nameKey] || [];

	// Step A: If Spots === 0 (Undo), remove every empty row in range belonging to THIS Places row's windows,
	// list booked rows in this row's windows, and also clean out-of-date empty rows for this location.
	if (inspected.spots === 0) {
		for (var i = 0; i < locShifts.length; i++) {
			var sh = locShifts[i];
			if (range.skipSet[sh.dateIso]) continue;
			var wd = spotsWeekdayShort(sh.dateIso);
			var dayMatches =
				inspected.mode === 'event'
					? inspected.eventIso === sh.dateIso
					: Boolean(inspected.daySet[wd]);
			var inThisWindow =
				dayMatches &&
				sh.startMin >= inspected.startMin &&
				sh.endMin <= inspected.endMin &&
				sh.endMin > sh.startMin;
			var fitsOther = spotsFitsAnyWindow(locWindows, sh.dateIso, sh.startMin, sh.endMin);
			if ((inThisWindow && !fitsOther) || !fitsOther) {
				if (sh.hasVolunteer) {
					keptBooked.push(spotsBookedRecord(sh));
				} else if (!sh.status) {
					removedSet[sh.rowIndex] = true;
				}
			}
		}
		var undoRemoved = Object.keys(removedSet)
			.map(Number)
			.sort(function (a, b) {
				return b - a;
			});
		var undoBooked = spotsSortAndDedupeBooked(keptBooked);
		var undoRangeStart = range.startIso;
		var undoRangeEnd = range.endIso;
		if (inspected.mode === 'event' && inspected.eventIso) {
			undoRangeStart = inspected.eventIso;
			undoRangeEnd = inspected.eventIso;
		}
		return {
			ok: true,
			kind: 'cleared',
			added: [],
			removedRowIndices: undoRemoved,
			keptBooked: undoBooked,
			note: spotsFormatNote({
				kind: 'cleared',
				startMin: inspected.startMin,
				endMin: inspected.endMin,
				fromIso: undoRangeStart,
				throughIso: undoRangeEnd,
				removed: undoRemoved.length,
				whenLabel: whenLabel,
				keptBooked: undoBooked
			}),
			untick: true
		};
	}

	// Step B: Out-of-date rows at this location inside [startIso, endIso]
	for (var k = 0; k < locShifts.length; k++) {
		var rowK = locShifts[k];
		if (range.skipSet[rowK.dateIso]) continue;
		if (!spotsFitsAnyWindow(locWindows, rowK.dateIso, rowK.startMin, rowK.endMin)) {
			if (rowK.hasVolunteer) {
				keptBooked.push(spotsBookedRecord(rowK));
			} else if (!rowK.status) {
				removedSet[rowK.rowIndex] = true;
			}
		}
	}

	// Step C: Check previous memory (for deleted-days-stay-deleted vs times changed)
	var memory = spotsParseNote(placeRow.note, todayIso);
	var timesUnchanged =
		Boolean(memory) &&
		memory.startMin === inspected.startMin &&
		memory.endMin === inspected.endMin;

	// Step C2: open shifts the last tick made for times Places no longer has. They can still fit
	// inside longer times, so Step B keeps them. One whose times someone changed by hand stays.
	if (memory && !timesUnchanged) {
		var oldPieces = {};
		spotsSplitWindow(memory.startMin, memory.endMin).forEach(function (o) {
			oldPieces[o.startMin + '-' + o.endMin] = true;
		});
		for (var c2 = 0; c2 < locShifts.length; c2++) {
			var old = locShifts[c2];
			var oldKey = old.startMin + '-' + old.endMin;
			if (removedSet[old.rowIndex] || range.skipSet[old.dateIso] || !old.automatic || old.hasVolunteer || old.status || !oldPieces[oldKey]) continue;
			if (old.startMin < inspected.startMin || old.endMin > inspected.endMin) continue;
			if (inspected.mode === 'event' ? old.dateIso !== inspected.eventIso : !inspected.daySet[spotsWeekdayShort(old.dateIso)]) continue;
			if (!spotsPiecesOn(locWindows, old.dateIso)[oldKey]) removedSet[old.rowIndex] = true;
		}
	}

	var pieces = spotsSplitWindow(inspected.startMin, inspected.endMin);
	var targetDates = [];
	if (inspected.mode === 'event') {
		if (rangeSet[inspected.eventIso]) targetDates.push(inspected.eventIso);
	} else {
		for (var di = 0; di < range.dates.length; di++) {
			var dtIso = range.dates[di];
			if (inspected.daySet[spotsWeekdayShort(dtIso)]) targetDates.push(dtIso);
		}
	}

	// A new shift is pinned when one it replaces was, in this plan or an earlier one of the run.
	var goneRows = (input.goneRows || []).concat(
		locShifts.filter(function (g) {
			return removedSet[g.rowIndex];
		})
	);
	var pinnedPiece = function (iso, pc) {
		return goneRows.some(function (g) {
			return g.pinned && g.dateIso === iso && (g.nameKey || inspected.nameKey) === inspected.nameKey && g.startMin < pc.endMin && g.endMin > pc.startMin;
		});
	};

	// Step D: Reconcile each piece on each target date against non-removed rows
	for (var t = 0; t < targetDates.length; t++) {
		var dateIso = targetDates[t];
		var isRememberedDate = Boolean(timesUnchanged && dateIso <= memory.throughIso);
		for (var p = 0; p < pieces.length; p++) {
			var piece = pieces[p];
			var matching = [];
			for (var li = 0; li < locShifts.length; li++) {
				var cand = locShifts[li];
				if (removedSet[cand.rowIndex]) continue;
				if (cand.dateIso !== dateIso) continue;
				// A booked shift partly outside this row's times still fills a spot, unless it is another row's.
				if (
					(cand.startMin < inspected.startMin || cand.endMin > inspected.endMin) &&
					(!cand.hasVolunteer || spotsFitsAnyWindow(locWindows, dateIso, cand.startMin, cand.endMin))
				)
					continue;
				if (cand.startMin < piece.endMin && cand.endMin > piece.startMin) {
					matching.push(cand);
				}
			}

			// Deleted days (or deleted split shifts) stay deleted through remembered.throughIso
			if (matching.length === 0 && isRememberedDate) {
				continue;
			}

			if (matching.length < inspected.spots) {
				var need = inspected.spots - matching.length;
				var startLabel = spotsFormatClock(piece.startMin);
				var endLabel = spotsFormatClock(piece.endMin);
				for (var a = 0; a < need; a++) {
					added.push({
						dateIso: dateIso,
						startMin: piece.startMin,
						endMin: piece.endMin,
						start: startLabel,
						end: endLabel,
						location: inspected.name,
						pinned: pinnedPiece(dateIso, piece)
					});
				}
			} else if (matching.length > inspected.spots) {
				var excess = matching.length - inspected.spots;
				var removable = [];
				var booked = [];
				for (var mi = 0; mi < matching.length; mi++) {
					var mr = matching[mi];
					if (mr.hasVolunteer) {
						booked.push(mr);
					} else if (!mr.status) {
						removable.push(mr);
					}
				}
				// Prefer removing later rows first (preserving earlier/hand-typed rows)
				removable.sort(function (x, y) {
					return y.rowIndex - x.rowIndex;
				});
				var toRemove = Math.min(excess, removable.length);
				for (var r = 0; r < toRemove; r++) {
					removedSet[removable[r].rowIndex] = true;
				}
				var remaining = matching.length - toRemove;
				if (remaining > inspected.spots) {
					for (var bi = 0; bi < booked.length; bi++) {
						keptBooked.push(spotsBookedRecord(booked[bi]));
					}
				}
			}
		}
	}

	var removedRowIndices = Object.keys(removedSet)
		.map(Number)
		.sort(function (a, b) {
			return b - a;
		});
	var finalBooked = spotsSortAndDedupeBooked(keptBooked);
	var noteFrom = range.startIso;
	var noteThrough = range.endIso;
	if (inspected.mode === 'event' && inspected.eventIso) {
		noteFrom = inspected.eventIso;
		noteThrough = inspected.eventIso;
	}

	var noteText;
	var displayedThrough = '';
	if (inspected.mode === 'event' && !rangeSet[inspected.eventIso]) {
		noteText =
			'Not displayed: event date ' +
			spotsFormatShortDate(inspected.eventIso) +
			' is outside ' +
			spotsFormatShortDate(range.startIso) +
			' to ' +
			spotsFormatShortDate(range.endIso) +
			'. Removed ' +
			String(removedRowIndices.length) +
			'. ' +
			whenLabel;
		if (finalBooked.length) {
			var skippedBooked = [];
			for (var sbi = 0; sbi < finalBooked.length; sbi++) {
				var sb = finalBooked[sbi];
				skippedBooked.push(
					spotsFormatShortDate(sb.dateIso) +
						' ' +
						spotsFormatWindow(sb.startMin, sb.endMin) +
						' (' +
						spotsNorm(sb.volunteer) +
						')'
				);
			}
			noteText += '\nKept booked: ' + skippedBooked.join('; ');
		}
	} else {
		displayedThrough = spotsFormatDisplayThrough(noteThrough);
		noteText = spotsFormatNote({
			kind: 'filled',
			startMin: inspected.startMin,
			endMin: inspected.endMin,
			spots: inspected.spots,
			fromIso: noteFrom,
			throughIso: noteThrough,
			added: added.length,
			removed: removedRowIndices.length,
			whenLabel: whenLabel,
			keptBooked: finalBooked
		});
	}

	return {
		ok: true,
		kind: 'filled',
		added: added,
		removedRowIndices: removedRowIndices,
		keptBooked: finalBooked,
		note: noteText,
		displayedThrough: displayedThrough,
		untick: true
	};
}

/**
 * Select Places rows for 'Refresh all places', leaving out Status Done: every named row with Info is in
 * Order ticked (not Suggested), plus rows displayed before, so one that was switched off says why.
 */
function spotsSelectRefreshRows(placesValues, fillNotesCol, todayIso) {
	if (!placesValues || placesValues.length < 2) return { rows: [], missing: ['Places headers'] };
	var found = spotsFindCols(placesValues[0], {
		name: 'Name',
		status: 'Status',
		startTime: 'Start time',
		endTime: 'End time',
		sendVolunteers: { header: 'Info is in Order', aliases: ['Ready for Shifts', 'Send volunteers'] },
		fillShifts: { header: 'Display Shifts (in Shifts tab)', aliases: ['Create Shifts'] }
	});
	if (found.missing.length) return { rows: [], missing: found.missing };
	var c = found.cols;
	var out = [];
	for (var r = 1; r < placesValues.length; r++) {
		var row = placesValues[r];
		var note = fillNotesCol && fillNotesCol[r] ? fillNotesCol[r] : '';
		var mem = spotsParseNote(note, todayIso);
		var status = spotsNormLower(row[c.status]);
		if (status === 'done') continue;
		var ready = spotsNorm(row[c.name]) !== '' && status !== 'suggested' && spotsIsChecked(row[c.sendVolunteers]);
		if (!mem && !ready) continue;
		var name = spotsNorm(row[c.name]) || '(blank name)';
		var curStart = spotsClock(row[c.startTime]);
		var curEnd = spotsClock(row[c.endTime]);
		var windowLabel =
			curStart >= 0 && curEnd > curStart
				? spotsFormatWindow(curStart, curEnd)
				: mem
					? spotsFormatWindow(mem.startMin, mem.endMin)
					: 'no times yet';
		out.push({
			rowIndex: r + 1,
			name: name,
			windowLabel: windowLabel
		});
	}
	return { rows: out, missing: [] };
}

/** Format the confirmation prompt for Refresh all places using the active end date. */
function spotsFormatRefreshPrompt(rows, todayIso) {
	var range = spotsDateRange(todayIso);
	var endIso = range.dates.length ? range.endIso : SPOTS_CAMPAIGN_END;
	var throughLabel = spotsFormatShortDate(endIso);
	var noun = rows.length === 1 ? 'row' : 'rows';
	var lines = [];
	for (var i = 0; i < rows.length && i < SPOTS_PROMPT_MAX_ROWS; i++) {
		lines.push('- ' + rows[i].name + ' (' + rows[i].windowLabel + ')');
	}
	if (rows.length > SPOTS_PROMPT_MAX_ROWS) {
		lines.push('- and ' + String(rows.length - SPOTS_PROMPT_MAX_ROWS) + ' more');
	}
	return 'Refresh ' + String(rows.length) + ' Places ' + noun + ' through ' + throughLabel + '?\n\n' + lines.join('\n');
}

/**
 * Upcoming active Shifts rows whose Location matches no Places name, counted per name. Shifts match a
 * place by exact name, so a place renamed on Places leaves these behind and a refresh would double them.
 */
function spotsOrphanShiftNames(shiftRows, placeNames, todayIso) {
	var known = {};
	for (var p = 0; p < placeNames.length; p++) known[spotsNormLower(placeNames[p])] = true;
	var byKey = {};
	var out = [];
	for (var i = 0; i < shiftRows.length; i++) {
		var row = shiftRows[i];
		var key = spotsNormLower(row.location);
		if (!key || known[key] || !row.dateIso || row.dateIso <= todayIso || !spotsIsShiftRowActive(row)) continue;
		if (!byKey[key]) {
			byKey[key] = { name: spotsNorm(row.location), count: 0 };
			out.push(byKey[key]);
		}
		byKey[key].count += 1;
	}
	return out;
}

/** Warning lines for the refresh prompt, or '' when every upcoming shift matches a place. */
function spotsFormatOrphanWarning(orphans) {
	if (!orphans.length) return '';
	var lines = [];
	for (var i = 0; i < orphans.length; i++) {
		lines.push('- ' + orphans[i].name + ' (' + orphans[i].count + (orphans[i].count === 1 ? ' shift)' : ' shifts)'));
	}
	return (
		'These upcoming shifts use a name that is no longer on Places:\n' +
		lines.join('\n') +
		'\nIf you renamed a place, press Cancel and change Location on those shifts first. Otherwise the place can get each shift twice.\n\n'
	);
}

/** Generate a unique 12-char base64url ID matching the web app's randomBytes(9).toString('base64url'). */
function spotsNewId(existingSet, randByteFn) {
	var getByte =
		typeof randByteFn === 'function'
			? randByteFn
			: function () {
					return Math.floor(Math.random() * 64);
				};
	for (var attempt = 0; attempt < 1000; attempt++) {
		var id = '';
		for (var i = 0; i < 12; i++) {
			id += SPOTS_ID_ALPHABET.charAt(getByte() & 63);
		}
		if (!existingSet || !existingSet[id]) {
			if (existingSet) existingSet[id] = true;
			return id;
		}
	}
	throw new Error('Could not generate unique shift ID');
}

/** Validate planned Shifts additions against Shifts strict DataValidation rules before writing. */
function spotsValidateNewRows(added, rules) {
	if (!added || !added.length || !rules) return { ok: true, reason: '' };
	var startSet = null;
	if (rules.startList && rules.startList.length) {
		startSet = {};
		for (var si = 0; si < rules.startList.length; si++) startSet[spotsNorm(rules.startList[si])] = true;
	}
	var endSet = null;
	if (rules.endList && rules.endList.length) {
		endSet = {};
		for (var ei = 0; ei < rules.endList.length; ei++) endSet[spotsNorm(rules.endList[ei])] = true;
	}
	var locSet = null;
	if (rules.locationSet) locSet = rules.locationSet;

	for (var i = 0; i < added.length; i++) {
		var item = added[i];
		if (startSet && !startSet[spotsNorm(item.start)]) {
			return { ok: false, reason: 'Shifts Start time dropdown rejects one of the split times.' };
		}
		if (endSet && !endSet[spotsNorm(item.end)]) {
			return { ok: false, reason: 'Shifts End time dropdown rejects one of the split times.' };
		}
		if (locSet && !locSet[spotsNormLower(item.location)]) {
			return { ok: false, reason: SPOTS_UNLISTED_REASON };
		}
		if (rules.minDateIso && item.dateIso < rules.minDateIso) {
			return { ok: false, reason: 'Shifts Date validation rejects a date before ' + rules.minDateIso + '.' };
		}
		if (rules.maxDateIso && item.dateIso > rules.maxDateIso) {
			return { ok: false, reason: 'Shifts Date validation rejects a date after ' + rules.maxDateIso + '.' };
		}
	}
	return { ok: true, reason: '' };
}

/** True for Date objects across vm contexts (instanceof Date fails across realms in tests). */
function spotsIsDateObj_(v) {
	return Object.prototype.toString.call(v) === '[object Date]';
}

/** Compare two sheet cell values: Dates by timestamp, everything else as trimmed text. */
function spotsCellMatches_(a, b) {
	var aDate = spotsIsDateObj_(a);
	var bDate = spotsIsDateObj_(b);
	if (aDate && bDate) {
		var at = a.getTime();
		var bt = b.getTime();
		return !isNaN(at) && !isNaN(bt) && at === bt;
	}
	if (aDate || bDate) return false;
	return String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim();
}

/**
 * Re-check planned Shifts removals against a fresh read right before deleting.
 * Returns 1-based row numbers in freshValues that are still open and unchanged, highest first.
 * Unique IDs follow moved rows; blank or repeated IDs only match at the same row number.
 */
function spotsRowsStillOpen(plannedRows, firstValues, freshValues, cols) {
	if (
		!plannedRows ||
		!plannedRows.length ||
		!firstValues ||
		firstValues.length < 2 ||
		!freshValues ||
		freshValues.length < 2 ||
		!cols
	) {
		return [];
	}
	if (
		!(cols.date >= 0) ||
		!(cols.start >= 0) ||
		!(cols.end >= 0) ||
		!(cols.location >= 0) ||
		!(cols.volunteer >= 0) ||
		!(cols.status >= 0)
	) {
		return [];
	}

	var hasIdCol = cols.id >= 0;
	var firstIdCount = Object.create(null);
	var freshIdCount = Object.create(null);
	var freshIdRow = Object.create(null);
	if (hasIdCol) {
		for (var r = 1; r < firstValues.length; r++) {
			var fId = String(firstValues[r][cols.id] == null ? '' : firstValues[r][cols.id]).trim();
			if (fId) firstIdCount[fId] = (firstIdCount[fId] || 0) + 1;
		}
		for (var fr = 1; fr < freshValues.length; fr++) {
			var nId = String(freshValues[fr][cols.id] == null ? '' : freshValues[fr][cols.id]).trim();
			if (nId) {
				freshIdCount[nId] = (freshIdCount[nId] || 0) + 1;
				freshIdRow[nId] = fr + 1;
			}
		}
	}

	var seen = Object.create(null);
	var out = [];
	for (var i = 0; i < plannedRows.length; i++) {
		var rowNum = plannedRows[i];
		if (
			typeof rowNum !== 'number' ||
			!isFinite(rowNum) ||
			Math.floor(rowNum) !== rowNum ||
			rowNum < 2 ||
			rowNum > firstValues.length
		) {
			continue;
		}
		var firstRow = firstValues[rowNum - 1];
		if (!firstRow) continue;

		var firstId = hasIdCol ? String(firstRow[cols.id] == null ? '' : firstRow[cols.id]).trim() : '';
		var targetRowNum;
		if (firstId && firstIdCount[firstId] === 1) {
			if (freshIdCount[firstId] !== 1) continue;
			targetRowNum = freshIdRow[firstId];
		} else {
			// Blank or repeated ID: only the same row number may be deleted, and only if its ID stayed unchanged.
			targetRowNum = rowNum;
			if (targetRowNum > freshValues.length) continue;
			var freshCheckRow = freshValues[targetRowNum - 1];
			if (!freshCheckRow) continue;
			var freshId = hasIdCol ? String(freshCheckRow[cols.id] == null ? '' : freshCheckRow[cols.id]).trim() : '';
			if (freshId !== firstId) continue;
		}

		if (targetRowNum < 2 || targetRowNum > freshValues.length || seen[targetRowNum]) continue;
		var freshRow = freshValues[targetRowNum - 1];
		if (!freshRow) continue;

		if (String(freshRow[cols.volunteer] == null ? '' : freshRow[cols.volunteer]).trim() !== '') continue;
		if (String(freshRow[cols.status] == null ? '' : freshRow[cols.status]).trim() !== '') continue;
		if (!spotsCellMatches_(firstRow[cols.date], freshRow[cols.date])) continue;
		if (!spotsCellMatches_(firstRow[cols.start], freshRow[cols.start])) continue;
		if (!spotsCellMatches_(firstRow[cols.end], freshRow[cols.end])) continue;
		if (!spotsCellMatches_(firstRow[cols.location], freshRow[cols.location])) continue;

		seen[targetRowNum] = true;
		out.push(targetRowNum);
	}

	out.sort(function (a, b) {
		return b - a;
	});
	return out;
}

/** True when a Places row is ready to run as a sibling: named, Info is in Order ticked, Status neither Done nor Suggested. */
function spotsIsPlaceRowReady_(row) {
	if (!row) return false;
	var status = spotsNormLower(row.status);
	return (
		spotsNormLower(row.name) !== '' &&
		status !== 'done' &&
		status !== 'suggested' &&
		spotsIsChecked(row.sendVolunteers)
	);
}

/**
 * Expand ticked Places row numbers to include every ready sibling row with the same name
 * (trimmed, case-insensitive). Returns unique { rowIndex, ticked } entries in sheet order.
 */
function spotsExpandTickedRows(tickedRowNumbers, allPlaceRows) {
	var tickedSet = {};
	for (var i = 0; i < tickedRowNumbers.length; i++) {
		tickedSet[tickedRowNumbers[i]] = true;
	}
	var targetNames = {};
	for (var j = 0; j < allPlaceRows.length; j++) {
		var row = allPlaceRows[j];
		if (!tickedSet[row.rowIndex]) continue;
		var key = spotsNormLower(row.name);
		if (key) targetNames[key] = true;
	}
	var out = [];
	for (var k = 0; k < allPlaceRows.length; k++) {
		var p = allPlaceRows[k];
		if (tickedSet[p.rowIndex]) {
			out.push({ rowIndex: p.rowIndex, ticked: true });
		} else {
			var pKey = spotsNormLower(p.name);
			if (pKey && targetNames[pKey] && spotsIsPlaceRowReady_(p)) {
				out.push({ rowIndex: p.rowIndex, ticked: false });
			}
		}
	}
	return out;
}

/** Plain-language toast message after spotsFillShiftsEdit_ finishes a run. */
function spotsFormatEditToast(result) {
	var updated =
		result.updatedCount != null ? result.updatedCount : result.processedCount - result.notDisplayedCount;
	var notDisplayed = result.notDisplayedCount || 0;
	if (result.processedCount > 0 && updated === 0 && notDisplayed === result.processedCount) {
		return 'Not displayed. Hover over the box to see why.';
	}
	var added = result.totalAdded || 0;
	var removed = result.totalRemoved || 0;
	var counts = 'Added ' + String(added) + ', removed ' + String(removed) + '.';
	var siblings = result.siblingUpdatedCount || 0;
	if (siblings <= 0) {
		return 'Done. ' + counts + ' Hover over the box to see what changed.';
	}
	var places = result.updatedPlaceCount || 0;
	if (notDisplayed > 0) {
		var rowWord = updated === 1 ? 'row' : 'rows';
		var verb = updated === 1 ? 'was' : 'were';
		if (siblings === updated && places === 1) {
			return (
				counts +
				' ' +
				String(updated) +
				' other ' +
				rowWord +
				' of this place ' +
				verb +
				' updated. Hover over the ticked box to see why it was not displayed.'
			);
		}
		return (
			'Done. ' +
			counts +
			' ' +
			String(updated) +
			' ' +
			rowWord +
			' ' +
			verb +
			' updated; ' +
			String(notDisplayed) +
			' not displayed (hover over the box to see why).'
		);
	}
	if (places === 1) {
		var scope = result.singlePlaceAllRowsUpdated
			? 'All ' + String(updated) + ' rows of this place were updated.'
			: String(updated) + ' rows of this place were updated.';
		return 'Done. ' + counts + ' ' + scope;
	}
	return (
		'Done. ' +
		counts +
		' ' +
		String(updated) +
		' rows were updated across ' +
		String(places) +
		' places.'
	);
}
