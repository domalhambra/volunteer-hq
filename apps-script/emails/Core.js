/**
 * The workbook email sender's plain rules: no Google calls, so Node tests can
 * run this file. It is installed in the same Apps Script project as the Welcome
 * script (apps-script/welcome/) and the workbook's own script, which share one
 * global scope, so every name here starts with `emails` or `EMAILS_`. It uses
 * the Welcome script's addEmailChip and addEmailNote, and changes neither.
 *
 * Spec: docs/superpowers/specs/2026-12-09-workbook-email-sender-design.md
 * The fill-in, check and [bracketed] line rules match the app's
 * (src/lib/schedule/templates.ts and src/lib/schedule/messages.ts).
 */

/** Every fill-in the app knows, as in src/lib/schedule/templates.ts. */
var EMAILS_FILL_INS = [
	'first name', 'shift', 'place', 'date', 'day', 'time', 'start time', 'when',
	'your link', 'yes or no link', 'form link', 'sheets link', 'report link',
	'sheets line', 'with line', 'old shift', 'new shift', 'week',
	'volunteer', 'runner', 'runs link', 'schedule', 'sheets'
];

/** Several lines, so not for a subject. */
var EMAILS_MANY_LINE = ['shift', 'new shift', 'schedule'];

/** A link the volunteer taps: with no value, the email is held back. */
var EMAILS_LINK_FILL_INS = ['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'runs link'];

/**
 * The emails this script handles, by their Email templates key. `may` and
 * `must` are the app's (EMAILS in templates.ts). `shiftChip` is the chip on the
 * Shifts row's Emails sent cell, the no-repeat record; null for an email that
 * goes only when an organizer asks from the menu. People's Email Status records
 * the Welcome email only (2026-12-10), so no email here writes to it.
 * `lost-link` is never sent or drafted: the People menu shows it to copy, and
 * its mode row is not read.
 */
var EMAILS_KINDS = {
	booked: {
		name: "You're booked (with sheets)",
		may: ['first name', 'shift', 'place', 'date', 'time', 'your link'],
		must: [],
		shiftChip: 'Confirmation'
	},
	'booked-scheduled': {
		name: "You're booked (sheets scheduled)",
		may: ['first name', 'shift', 'place', 'date', 'time', 'sheets line', 'your link'],
		must: [],
		shiftChip: 'Confirmation'
	},
	reminder: {
		name: 'Day-before reminder',
		may: ['first name', 'shift', 'place', 'start time', 'time', 'sheets line', 'with line', 'yes or no link', 'your link'],
		must: [],
		shiftChip: 'Day-before'
	},
	report: {
		name: 'How did it go?',
		may: ['first name', 'place', 'date', 'when', 'report link'],
		must: ['report link'],
		shiftChip: 'After-shift'
	},
	'lost-link': {
		name: 'Lost link',
		may: ['first name', 'your link'],
		must: ['your link'],
		shiftChip: null
	}
};

/** The emails a run sends by itself, in the order a run handles them. */
var EMAILS_AUTO = ['booked', 'booked-scheduled', 'reminder', 'report'];

/** How long after a shift How did it go? may still go, in days. */
var EMAILS_REPORT_DAYS = 5;

/** The reminder time when the `reminder time` row is blank or missing: 5 pm. */
var EMAILS_DEFAULT_REMINDER_MINUTES = 17 * 60;

/**
 * The report time when the `report time` row is blank or missing: 9 am.
 * How did it go? first goes once the shift ends on the shift's own day; on
 * later days (through day 5), catch-up sends start at this time.
 */
var EMAILS_DEFAULT_REPORT_MINUTES = 9 * 60;

/**
 * The Shifts Status words, as read (trimmed, case ignored, inner spaces made
 * one). Held: the spot is someone's and its day is not marked Went or No-show.
 * Confirmed: held and confirmed, which You're booked needs.
 */
var EMAILS_TENTATIVE = 'tentative';
var EMAILS_CONFIRMED_WORDS = [
	'confirmed, sheets scheduled',
	'confirmed with sheets'
];

/** The Status the confirmation move writes. */
var EMAILS_CONFIRMED_SCHEDULED = 'Confirmed, sheets scheduled';

/**
 * Headers, found trimmed and case ignored. A list holds the new name first and
 * the old names after it.
 */
var EMAILS_HEADERS = {
	people: { name: 'Name', email: 'Email', link: 'Web app link' },
	shifts: { date: 'Date', start: 'Start', end: 'End', time: 'Time', location: 'Location', volunteer: 'Volunteer', status: 'Status', stackId: 'Stack ID', sent: 'Emails sent' },
	places: { name: 'Name', address: 'Address' },
	sheetLog: {
		id: 'ID',
		sheets: 'Sheets',
		plan: 'Drop-off/pickup scheduled',
		who: 'Who delivers',
		to: 'Handoff location',
		delivered: 'Delivered on'
	}
};

var EMAILS_FILL = /\{([^{}]*)\}/g;
var EMAILS_BRACKETED = /\[[^\]]*\]/;

function emailsNorm_(c) {
	return String(c == null ? '' : c).trim().toLowerCase();
}

/** Trimmed, case ignored, inner spaces made one: how names and places are matched. */
function emailsKey_(c) {
	return emailsNorm_(c).replace(/\s+/g, ' ');
}

function emailsBlank_(c) {
	return String(c == null ? '' : c).trim() === '';
}

function emailsTrim_(c) {
	return String(c == null ? '' : c).trim();
}

/** A template cell as the app reads it: carriage returns out, each line's end trimmed. */
function emailsText_(c) {
	return String(c == null ? '' : c)
		.replace(/\r/g, '')
		.split('\n')
		.map(function (l) { return l.replace(/\s+$/, ''); })
		.join('\n');
}

function emailsFillNames_(text) {
	var out = [];
	var re = new RegExp(EMAILS_FILL.source, 'g');
	var m;
	while ((m = re.exec(text)) !== null) out.push(emailsNorm_(m[1]));
	return out;
}

/** 'off', 'draft' or 'send'. Case and spaces ignored; anything else, or nothing, is off. */
function emailsMode(text) {
	var t = emailsNorm_(text);
	return t === 'draft' || t === 'send' ? t : 'off';
}

/* ---------- Dates and times, as the app words them (src/lib/schedule/dates.ts) ---------- */

var EMAILS_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var EMAILS_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var EMAILS_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function emailsUtc_(iso) {
	var m = EMAILS_ISO.exec(iso);
	return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function emailsIsIso_(s) {
	return typeof s === 'string' && EMAILS_ISO.test(s);
}

function emailsAddDays(iso, n) {
	return new Date(emailsUtc_(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
}

function emailsDaysBetween(a, b) {
	return Math.round((emailsUtc_(b).getTime() - emailsUtc_(a).getTime()) / 86400000);
}

/** "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st". */
function emailsOrdinalDay_(n) {
	var mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) return n + 'th';
	var mod10 = n % 10;
	if (mod10 === 1) return n + 'st';
	if (mod10 === 2) return n + 'nd';
	if (mod10 === 3) return n + 'rd';
	return n + 'th';
}

/** "December 10th". */
function emailsMonthOrdinalWords(iso) {
	var d = emailsUtc_(iso);
	return EMAILS_MONTHS[d.getUTCMonth()] + ' ' + emailsOrdinalDay_(d.getUTCDate());
}

/** "Thursday". */
function emailsWeekdayWords(iso) {
	return EMAILS_WEEKDAYS[emailsUtc_(iso).getUTCDay()];
}

/** "Thursday, December 4th". */
function emailsDateWords(iso) {
	var d = emailsUtc_(iso);
	return EMAILS_WEEKDAYS[d.getUTCDay()] + ', ' + EMAILS_MONTHS[d.getUTCMonth()] + ' ' + emailsOrdinalDay_(d.getUTCDate());
}

/** "Dec 4". */
function emailsShortDateWords(iso) {
	var d = emailsUtc_(iso);
	return EMAILS_MONTHS[d.getUTCMonth()].slice(0, 3) + ' ' + d.getUTCDate();
}

function emailsClockWords_(time) {
	var parts = time.split(':').map(Number);
	var h = parts[0];
	var m = parts[1];
	if (m === 0 && h === 12) return { words: 'noon', half: null };
	if (m === 0 && h === 0) return { words: 'midnight', half: null };
	var hour = h % 12 || 12;
	return { words: m ? hour + ':' + (m < 10 ? '0' : '') + m : String(hour), half: h < 12 ? 'am' : 'pm' };
}

/** "10 am to noon", "4 to 6 pm", "9 am to 1 pm"; a start alone is "9:45 am". */
function emailsTimeWords(start, end) {
	if (!end) {
		var only = emailsClockWords_(start);
		return only.half ? only.words + ' ' + only.half : only.words;
	}
	var a = emailsClockWords_(start);
	var b = emailsClockWords_(end);
	var tail = b.half ? b.words + ' ' + b.half : b.words;
	if (!a.half || a.half === b.half) return a.words + ' to ' + tail;
	return a.words + ' ' + a.half + ' to ' + tail;
}

/** "today" for today's shift; "on Thursday" within the week past; else "on Dec 4". As the app's report email. */
function emailsWhenWords(date, today) {
	var ago = emailsDaysBetween(date, today);
	if (ago === 0) return 'today';
	if (ago > 0 && ago < 7) return 'on ' + emailsWeekdayWords(date);
	return 'on ' + emailsShortDateWords(date);
}

function emailsHhmm_(minutes) {
	var h = Math.floor(minutes / 60);
	var m = minutes % 60;
	return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function emailsMinutes_(hhmm) {
	var p = hhmm.split(':').map(Number);
	return p[0] * 60 + p[1];
}

/**
 * A clock time as a cell shows it, as "HH:MM", or null: "9am", "9:30 pm",
 * "noon", "14:00", "2:00:00 PM". A bare hour with no am or pm ("9") is read as
 * daytime, as the app reads "9-5": 7 to 11 morning, 12 and 1 to 6 afternoon.
 */
function emailsClock(text) {
	var t = emailsNorm_(text).replace(/\./g, '');
	if (!t) return null;
	if (t === 'noon') return '12:00';
	if (t === 'midnight') return '00:00';
	var m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a|p)?$/.exec(t);
	if (!m) return null;
	var h = Number(m[1]);
	var min = Number(m[2] || '0');
	if (min > 59) return null;
	var half = m[3] ? m[3].charAt(0) : '';
	if (half) {
		if (h < 1 || h > 12) return null;
		return emailsHhmm_(((h % 12) + (half === 'p' ? 12 : 0)) * 60 + min);
	}
	if (h > 23) return null;
	if (m[2] !== undefined) return emailsHhmm_(h * 60 + min);
	if (h < 1 || h > 12) return null;
	var pm = h === 12 || h < 7;
	return emailsHhmm_(((h % 12) + (pm ? 12 : 0)) * 60 + min);
}

/**
 * A Time cell as the Shifts Time formula shows it ("10am–12pm", "4-6pm", or a
 * start alone, "2pm"): { start, end } or null. End is '' for a start alone.
 */
function emailsTimeRange(text) {
	var t = emailsTrim_(text);
	if (!t) return null;
	var parts = t.split(/\s*[-\u2013\u2014]\s*/);
	if (parts.length === 1) {
		var only = emailsClock(parts[0]);
		return only ? { start: only, end: '' } : null;
	}
	if (parts.length !== 2) return null;
	var endHalf = /(am|pm)\s*$/i.exec(parts[1]);
	var startHasHalf = /(am|pm)\s*$/i.test(parts[0]);
	var end = emailsClock(parts[1]);
	var start = emailsClock(startHasHalf || !endHalf ? parts[0] : parts[0] + endHalf[1]);
	if (!start || !end) return null;
	if (!startHasHalf && endHalf && emailsMinutes_(start) >= emailsMinutes_(end)) {
		start = emailsClock(parts[0] + (endHalf[1].toLowerCase() === 'pm' ? 'am' : 'pm'));
	}
	if (!start || emailsMinutes_(start) >= emailsMinutes_(end)) return null;
	return { start: start, end: end };
}

/* ---------- The Email templates tab ---------- */

/**
 * The rows this script reads from Email templates' values: a row is found by
 * its key in column A, its value is in column C, and the first row with a key
 * wins, as in the app. Returns { sendAs, fromAddress, reminderMinutes,
 * reminderTimeBad, reportMinutes, reportTimeBad,
 * emails: { <key>: { subject, body, mode, found } } }.
 */
function emailsReadTemplates(grid) {
	var rows = grid || [];
	function value(key) {
		for (var i = 0; i < rows.length; i++) {
			var cells = rows[i] || [];
			if (emailsNorm_(cells[0]) === key) return cells[2];
		}
		return undefined;
	}
	var emails = {};
	Object.keys(EMAILS_KINDS).forEach(function (k) {
		var s = value(k + ' subject');
		var b = value(k + ' email');
		var modeCell = value(k + ' mode');
		if (k === 'booked-scheduled' && modeCell === undefined) modeCell = value('booked mode');
		emails[k] = {
			subject: emailsText_(s),
			body: emailsText_(b),
			mode: emailsMode(modeCell),
			found: s !== undefined && b !== undefined
		};
	});
	function time(key, fallback) {
		var cell = value(key);
		if (emailsBlank_(cell)) return { minutes: fallback, bad: false };
		var clock = emailsClock(cell);
		return clock ? { minutes: emailsMinutes_(clock), bad: false } : { minutes: fallback, bad: true };
	}
	var reminder = time('reminder time', EMAILS_DEFAULT_REMINDER_MINUTES);
	var report = time('report time', EMAILS_DEFAULT_REPORT_MINUTES);
	return {
		sendAs: emailsTrim_(value('send as')),
		fromAddress: emailsTrim_(value('from address')),
		reminderMinutes: reminder.minutes,
		reminderTimeBad: reminder.bad,
		reportMinutes: report.minutes,
		reportTimeBad: report.bad,
		emails: emails
	};
}

/** True when `fromAddress` is blank, equals `me`, or is in `GmailApp.getAliases()`. */
function emailsFromOk(fromAddress, me, aliases) {
	var target = emailsNorm_(fromAddress);
	if (!target) return true;
	if (me && target === emailsNorm_(me)) return true;
	return (aliases || []).some(function (a) { return emailsNorm_(a) === target; });
}

/**
 * What is wrong with one email's rows, in the app's order (checkTemplate in
 * templates.ts): the first problem, or null when the app would use it.
 * Returns { kind, fillIn?, words }. The words name the email and the fill-in,
 * never a line of the text.
 */
function emailsCheckTemplate(key, t) {
	var email = EMAILS_KINDS[key];
	var name = email.name;
	if (!t || !t.found) return { kind: 'missing', words: name + ': its subject or email row is missing on Email templates.' };
	if (!t.subject.trim() || !t.body.trim()) return { kind: 'blank', words: name + ': the subject or the email is blank.' };
	var inSubject = emailsFillNames_(t.subject);
	var used = inSubject.concat(emailsFillNames_(t.body));
	var i;
	for (i = 0; i < used.length; i++) {
		if (EMAILS_FILL_INS.indexOf(used[i]) < 0) {
			return { kind: 'unknown', fillIn: used[i], words: name + ' uses a fill-in nobody knows: {' + used[i] + '}.' };
		}
	}
	var left = (t.subject + '\n' + t.body).replace(new RegExp(EMAILS_FILL.source, 'g'), '');
	if (/[{}]/.test(left)) return { kind: 'unknown', fillIn: '{', words: name + ' has a stray curly bracket.' };
	for (i = 0; i < used.length; i++) {
		if (email.may.indexOf(used[i]) < 0) {
			return { kind: 'unfit', fillIn: used[i], words: name + ' uses {' + used[i] + '}, which does not fit this email.' };
		}
	}
	for (i = 0; i < inSubject.length; i++) {
		if (EMAILS_MANY_LINE.indexOf(inSubject[i]) >= 0) {
			return { kind: 'subject-lines', fillIn: inSubject[i], words: name + ' has {' + inSubject[i] + '} in the subject, and it is several lines.' };
		}
	}
	for (i = 0; i < email.must.length; i++) {
		if (used.indexOf(email.must[i]) < 0) {
			return { kind: 'needs', fillIn: email.must[i], words: name + ' is missing {' + email.must[i] + '}.' };
		}
	}
	return null;
}

/**
 * The email with its fill-ins put in, in one pass, as the app's renderTemplate:
 * null when a link fill-in it uses has no value, so the email is held back. A
 * line in [square brackets] is left out, and so is a line whose fill-in has no
 * value; then no two blank lines in a row and none at either end.
 */
function emailsRender(subject, body, values) {
	function value(n) {
		return Object.prototype.hasOwnProperty.call(values, n) ? values[n] : undefined;
	}
	function has(n) {
		var v = value(n);
		return v !== undefined && v !== null && v !== '';
	}
	var used = emailsFillNames_(subject).concat(emailsFillNames_(body));
	for (var i = 0; i < used.length; i++) {
		if (EMAILS_LINK_FILL_INS.indexOf(used[i]) >= 0 && !has(used[i])) return null;
	}
	function fill(text) {
		return text.replace(new RegExp(EMAILS_FILL.source, 'g'), function (_all, n) {
			var v = value(emailsNorm_(n));
			return v === undefined || v === null ? '' : String(v);
		});
	}
	var kept = [];
	emailsText_(body).split('\n').forEach(function (raw) {
		if (EMAILS_BRACKETED.test(raw)) return;
		if (emailsFillNames_(raw).some(function (n) { return !has(n); })) return;
		fill(raw).split('\n').forEach(function (line) {
			if (line === '' && (kept.length === 0 || kept[kept.length - 1] === '')) return;
			kept.push(line);
		});
	});
	while (kept.length && kept[kept.length - 1] === '') kept.pop();
	return { subject: fill(emailsText_(subject)).replace(/\s+/g, ' ').trim(), body: kept.join('\n') };
}

/* ---------- Reading the tabs ---------- */

/**
 * 0-based indexes by header text (trimmed, case ignored), -1 when absent. A
 * wanted list of names takes the first one found, in the list's order.
 */
function emailsColumns_(headerRow, wanted) {
	var heads = (headerRow || []).map(emailsNorm_);
	var out = {};
	Object.keys(wanted).forEach(function (k) {
		var names = [].concat(wanted[k]);
		out[k] = -1;
		for (var i = 0; i < names.length && out[k] < 0; i++) out[k] = heads.indexOf(emailsNorm_(names[i]));
	});
	return out;
}

/** People's columns. `missing` lists the headers not found. */
function emailsPeopleColumns(headerRow) {
	var c = emailsColumns_(headerRow, EMAILS_HEADERS.people);
	c.missing = Object.keys(EMAILS_HEADERS.people)
		.filter(function (k) { return c[k] < 0; })
		.map(function (k) { return EMAILS_HEADERS.people[k]; });
	return c;
}

/**
 * Shifts' columns. Start, End and Time are optional each, but Start or Time must
 * be there. Stack ID and Emails sent are optional; without Emails sent no Shifts
 * email goes (emailsPlan holds them).
 */
function emailsShiftColumns(headerRow) {
	var c = emailsColumns_(headerRow, EMAILS_HEADERS.shifts);
	c.missing = ['date', 'location', 'volunteer', 'status']
		.filter(function (k) { return c[k] < 0; })
		.map(function (k) { return EMAILS_HEADERS.shifts[k]; });
	if (c.start < 0 && c.time < 0) c.missing.push('Start');
	return c;
}

/**
 * Each Shifts data row as facts. `tab` is { values, display, notes? }: values
 * hold each date cell as "yyyy-MM-dd" (Main.js turns dates into that), display
 * holds what each cell shows, and notes (optional) holds cell notes; all
 * include the header row. A row with no date or no readable start is null. Row
 * numbers are 1-based sheet rows. `sent` lists the chips in Emails sent, read
 * as emailsKey_ reads them, or is null when Shifts has no Emails sent column.
 * `confirmedOn` is the ISO date of the Confirmation line in Emails sent's note,
 * or '' when absent.
 */
function emailsReadShifts(tab) {
	var values = tab.values || [];
	var display = tab.display || values;
	var notes = tab.notes || null;
	var c = emailsShiftColumns(values[0]);
	var out = [];
	for (var i = 1; i < values.length; i++) {
		var v = values[i] || [];
		var d = display[i] || [];
		var n = notes && notes[i] ? notes[i] : null;
		var date = v[c.date];
		var start = c.start >= 0 ? emailsClock(d[c.start]) : null;
		var end = c.end >= 0 ? emailsClock(d[c.end]) : null;
		if (!start && c.time >= 0) {
			var range = emailsTimeRange(d[c.time]);
			if (range) {
				start = range.start;
				end = end || range.end || null;
			}
		}
		if (start && end && emailsMinutes_(end) <= emailsMinutes_(start)) end = null;
		if (!emailsIsIso_(date) || !start) {
			out.push(null);
			continue;
		}
		out.push({
			row: i + 1,
			date: date,
			start: start,
			end: end || '',
			location: emailsTrim_(d[c.location]),
			volunteer: emailsTrim_(d[c.volunteer]),
			status: emailsKey_(d[c.status]),
			stackId: c.stackId >= 0 ? emailsTrim_(d[c.stackId]) : '',
			sent: c.sent >= 0 ? emailsChips_(d[c.sent]) : null,
			confirmedOn: c.sent >= 0 && n ? emailsConfirmationDate_(n[c.sent]) : ''
		});
	}
	return out;
}

/** The ISO date on the last Confirmation line in Emails sent's cell note, or ''. */
function emailsConfirmationDate_(noteText) {
	var lines = emailsText_(noteText).split('\n');
	var found = '';
	for (var i = 0; i < lines.length; i++) {
		var m = /^\s*confirmation\b.*?(\d{4}-\d{2}-\d{2})\s*$/i.exec(lines[i]);
		if (m && emailsIsIso_(m[1])) found = m[1];
	}
	return found;
}

/** The chips in a chip cell ("Confirmation, Day-before"), each read as emailsKey_ reads it. */
function emailsChips_(cell) {
	return String(cell == null ? '' : cell)
		.split(',')
		.map(emailsKey_)
		.filter(function (c) { return c !== ''; });
}

/** True when the shift's Emails sent cell holds this email's chip. */
function emailsChipOn_(shift, key) {
	return !!shift.sent && shift.sent.indexOf(emailsKey_(EMAILS_KINDS[key].shiftChip)) >= 0;
}

/**
 * Held: a name, and Status Tentative or a confirmed value. A held spot's day has
 * not been marked Went or No-show.
 */
function emailsHeld_(shift) {
	return !!shift && shift.volunteer !== '' && (shift.status === EMAILS_TENTATIVE || EMAILS_CONFIRMED_WORDS.indexOf(shift.status) >= 0);
}

/** Confirmed: held, with Status "Confirmed, sheets scheduled", or "Confirmed with sheets". */
function emailsConfirmed_(shift) {
	return emailsHeld_(shift) && EMAILS_CONFIRMED_WORDS.indexOf(shift.status) >= 0;
}

/** True when the shift starts after now. */
function emailsNotStarted_(shift, now) {
	if (shift.date > now.date) return true;
	return shift.date === now.date && emailsMinutes_(shift.start) > now.minutes;
}

/**
 * The confirmation move: the Shifts rows (1-based sheet row numbers) to set to
 * "Confirmed, sheets scheduled". A row moves when its Stack ID names a Sheet log
 * row with a date in Drop-off/pickup scheduled, its Status is Tentative, and its
 * shift has not started. A row with no Stack ID never moves. Once moved, a row
 * is no longer Tentative, so a second call returns nothing for it.
 * `shifts` is emailsReadShifts, `stacks` emailsReadStacks, `now` { date, minutes }.
 */
function emailsConfirmMoves(shifts, stacks, now) {
	var out = [];
	(shifts || []).forEach(function (shift) {
		if (!shift || !shift.stackId || shift.status !== EMAILS_TENTATIVE) return;
		var stack = (stacks || {})[shift.stackId];
		if (!stack || !stack.plan) return;
		if (emailsNotStarted_(shift, now)) out.push(shift.row);
	});
	return out;
}

/**
 * People by name: { byName: { <name key>: [row indexes] }, rows, columns }.
 * Names are matched trimmed, case ignored, inner spaces made one.
 */
function emailsReadPeople(grid) {
	var values = grid || [];
	var columns = emailsPeopleColumns(values[0]);
	var byName = {};
	for (var i = 1; i < values.length; i++) {
		var name = emailsKey_((values[i] || [])[columns.name]);
		if (!name) continue;
		(byName[name] = byName[name] || []).push(i);
	}
	return { values: values, columns: columns, byName: byName };
}

/**
 * The People row for a name: { ok: true, index, row, name, email, link }
 * or { ok: false, why: 'no-person' | 'two-people' }. `row` is the 1-based sheet row.
 */
function emailsFindPerson(people, name) {
	var hits = people.byName[emailsKey_(name)] || [];
	if (!hits.length) return { ok: false, why: 'no-person' };
	if (hits.length > 1) return { ok: false, why: 'two-people' };
	var i = hits[0];
	var cells = people.values[i] || [];
	var c = people.columns;
	return {
		ok: true,
		index: i,
		row: i + 1,
		name: emailsTrim_(cells[c.name]),
		email: emailsTrim_(cells[c.email]),
		link: emailsTrim_(cells[c.link])
	};
}

/** Places' Address by place name; an empty map when the tab or a column is missing. */
function emailsReadAddresses(grid) {
	var values = grid || [];
	var c = emailsColumns_(values[0], EMAILS_HEADERS.places);
	var out = {};
	if (c.name < 0 || c.address < 0) return out;
	for (var i = 1; i < values.length; i++) {
		var key = emailsKey_((values[i] || [])[c.name]);
		if (key && !(key in out)) out[key] = emailsTrim_(values[i][c.address]);
	}
	return out;
}

/**
 * Sheet log rows by ID, for the reminder's sheets line and the confirmation
 * move. `tab` is { values, display } like Shifts: Drop-off/pickup scheduled
 * is read as a date into `plan`; Handoff location is `to`.
 */
function emailsReadStacks(tab) {
	var values = (tab && tab.values) || [];
	var display = (tab && tab.display) || values;
	var c = emailsColumns_(values[0], EMAILS_HEADERS.sheetLog);
	var out = {};
	if (c.id < 0) return out;
	for (var i = 1; i < values.length; i++) {
		var v = values[i] || [];
		var d = display[i] || [];
		var id = emailsTrim_(d[c.id]);
		if (!id || id in out) continue;
		out[id] = {
			sheets: c.sheets >= 0 ? emailsTrim_(d[c.sheets]) : '',
			plan: c.plan >= 0 && emailsIsIso_(v[c.plan]) ? v[c.plan] : '',
			who: c.who >= 0 ? emailsTrim_(d[c.who]) : '',
			to: c.to >= 0 ? emailsTrim_(d[c.to]) : '',
			delivered: c.delivered >= 0 ? emailsTrim_(d[c.delivered]) : ''
		};
	}
	return out;
}

/* ---------- Fill-in values ---------- */

function emailsFirst_(name) {
	return emailsTrim_(name).split(/\s+/)[0] || 'there';
}

function emailsList_(names) {
	if (names.length <= 1) return names[0] || '';
	return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/** The shift on up to four lines: date, time, place, address. As the app's `block`. */
function emailsBlock_(shift, address) {
	return [emailsDateWords(shift.date), emailsTimeWords(shift.start, shift.end), shift.location, address]
		.filter(function (x) { return !!x; })
		.join('\n');
}

/**
 * The sheets line for booked-scheduled and the day-before reminder, from the
 * Sheet log row the shift's Stack ID names. Null once delivered or when neither
 * a deliverer nor a scheduled date is set, which leaves the line out.
 */
function emailsSheetsLine(shift, stacks) {
	var s = shift.stackId ? stacks[shift.stackId] : null;
	if (!s || s.delivered) return null;
	var count = /^\d+$/.test(s.sheets) ? s.sheets + ' ' : '';
	var at = s.to ? ' at ' + s.to : '';
	var day = s.plan ? ' on ' + emailsWeekdayWords(s.plan) : '';
	if (s.who && emailsKey_(s.who) === 'volunteer picks up') {
		return 'Your sheet pickup is scheduled' + (s.plan ? ' for ' + emailsWeekdayWords(s.plan) : '') + at + '.';
	}
	if (s.who) return emailsFirst_(s.who) + ' drops off ' + count + 'sheets' + at + day + '.';
	if (s.plan) return 'Your sheet handoff is scheduled' + day + at + '.';
	return null;
}

/** The first names of the others held on the same shift (same date, place, start and end). */
function emailsPartners_(shift, shifts) {
	var out = [];
	shifts.forEach(function (o) {
		if (!emailsHeld_(o) || o.row === shift.row) return;
		if (o.date !== shift.date || o.start !== shift.start || o.end !== shift.end) return;
		if (emailsKey_(o.location) !== emailsKey_(shift.location)) return;
		if (emailsKey_(o.volunteer) === emailsKey_(shift.volunteer)) return;
		out.push(emailsFirst_(o.volunteer));
	});
	return out;
}

/** The fill-in values one email can use, for one person and shift. `ctx` holds today, shifts, addresses and stacks. */
function emailsValues(key, person, shift, ctx) {
	var link = person.link || null;
	var v = { 'first name': emailsFirst_(person.name) };
	if (key === 'lost-link') {
		v['your link'] = link;
		return v;
	}
	var address = ctx.addresses ? ctx.addresses[emailsKey_(shift.location)] || null : null;
	v.place = shift.location;
	v.time = emailsTimeWords(shift.start, shift.end);
	if (key === 'booked') {
		v.shift = emailsBlock_(shift, address);
		v.date = emailsMonthOrdinalWords(shift.date);
		v['your link'] = link;
	} else if (key === 'booked-scheduled') {
		v.shift = emailsBlock_(shift, address);
		v.date = emailsMonthOrdinalWords(shift.date);
		v['sheets line'] = emailsSheetsLine(shift, ctx.stacks || {});
		v['your link'] = link;
	} else if (key === 'reminder') {
		var partners = emailsPartners_(shift, ctx.shifts || []);
		v.shift = emailsBlock_(shift, address);
		v['start time'] = emailsTimeWords(shift.start, '');
		v['sheets line'] = emailsSheetsLine(shift, ctx.stacks || {});
		v['with line'] = partners.length ? "You'll be with " + emailsList_(partners) + '.' : null;
		v['yes or no link'] = link;
		v['your link'] = link;
	} else if (key === 'report') {
		v.date = emailsMonthOrdinalWords(shift.date);
		v.when = emailsWhenWords(shift.date, ctx.today);
		v['report link'] = link;
	}
	return v;
}

/* ---------- When each email is due ---------- */

/** Which confirmation template a confirmed shift uses: sheets scheduled vs with sheets. */
function emailsBookedKey_(shift) {
	return shift && shift.status === emailsKey_(EMAILS_CONFIRMED_SCHEDULED) ? 'booked-scheduled' : 'booked';
}

/** You're booked: a confirmed spot whose shift has not started. Tentative gets none. */
function emailsBookedDue(shift, now) {
	return emailsConfirmed_(shift) && emailsNotStarted_(shift, now);
}

/**
 * The day-before reminder: confirmed spots only (Tentative gets none, 2026-12-10),
 * on the day before the shift, from the reminder time to midnight.
 */
function emailsReminderDue(shift, now, reminderMinutes) {
	if (!emailsConfirmed_(shift)) return false;
	return emailsAddDays(shift.date, -1) === now.date && now.minutes >= reminderMinutes;
}

/**
 * True when a booking was made too late for a day-before reminder (within 24
 * hours of the shift's start). When Confirmation already has a dated note line
 * (only a date is known), a date on the day before the shift or later counts
 * as late; when Confirmation has no dated note line yet and the chip is on,
 * the date is unknown so it is not treated as late. When the chip is not on yet
 * (first confirmed in this run), checks exact 24 hours against shift start.
 */
function emailsReminderLate_(shift, now) {
	if (emailsChipOn_(shift, 'booked')) {
		return !!shift.confirmedOn && emailsDaysBetween(shift.confirmedOn, shift.date) <= 1;
	}
	var untilStart = emailsDaysBetween(now.date, shift.date) * 1440 + emailsMinutes_(shift.start) - now.minutes;
	return untilStart <= 24 * 60;
}

/** End time of a shift in minutes: End when set, else Start + 3 hours. */
function emailsReportEndMinutes_(shift) {
	return shift.end ? emailsMinutes_(shift.end) : emailsMinutes_(shift.start) + 3 * 60;
}

/**
 * How did it go?: a held spot (not yet Went or No-show), once the shift's end
 * time has passed on the shift's own day (Start + 3h with no End), and from
 * the report time on the day after through the 5th day after it.
 */
function emailsReportDue(shift, now, reportMinutes) {
	if (!emailsHeld_(shift)) return false;
	var ago = emailsDaysBetween(shift.date, now.date);
	if (ago < 0 || ago > EMAILS_REPORT_DAYS) return false;
	if (ago === 0) return now.minutes >= emailsReportEndMinutes_(shift);
	return ago > 1 || now.minutes >= reportMinutes;
}

/* ---------- One run ---------- */

/**
 * What a run does, as a list of steps; Main.js carries them out in order.
 *
 * `input`: { templates (emailsReadTemplates), shifts (emailsReadShifts),
 * people (emailsReadPeople), addresses, stacks, now: { date, minutes },
 * sendAsOk, fromAddressOk?, baseline }.
 *
 * The record is the Shifts row's Emails sent cell: an email whose chip is
 * there is not due. Each step is { key, chip, shiftRow, act, why?, outcome?,
 * person?, mail? }:
 * - act 'mark': add the chip with the note line "<chip> <outcome> <date>" and
 *   email nobody. `outcome` is 'not sent, baseline' for the install baseline,
 *   'not sent, Off' for a mode that is Off, and 'not sent, booked' for a
 *   reminder of a booking whose You're booked goes in the same run, inside the
 *   reminder window (You're booked already says it).
 * - act 'email': draft or send `mail` ({ to, subject, body }) to `person`, then
 *   add the chip with "sent" or "drafted".
 * - act 'hold': leave it for a later run. `why` is 'no-record' (Shifts has no
 *   Emails sent column), 'template', 'send-as', 'from-address', 'no-person',
 *   'two-people', 'no-email' or 'no-link'.
 *
 * Also returns `problems`: one per email whose mode is not Off and whose rows
 * the app would not use, and one when Shifts has no Emails sent column, so the
 * run can report them.
 */
function emailsPlan(input) {
	var t = input.templates;
	var now = input.now;
	var steps = [];
	var problems = {};
	EMAILS_AUTO.forEach(function (k) {
		if (input.baseline || t.emails[k].mode === 'off') return;
		var p = emailsCheckTemplate(k, t.emails[k]);
		if (p) problems[k] = p;
	});
	var timeProblems = [];
	if (t.reminderTimeBad && !input.baseline && t.emails.reminder.mode !== 'off') {
		timeProblems.push({ kind: 'reminder-time', words: 'The reminder time on Email templates is not a time, such as 5 pm. No reminder goes until it is.' });
	}
	if (t.reportTimeBad && !input.baseline && t.emails.report.mode !== 'off') {
		timeProblems.push({ kind: 'report-time', words: 'The report time on Email templates is not a time, such as 9 am. No How did it go? goes until it is.' });
	}
	if (input.fromAddressOk === false && !input.baseline) {
		timeProblems.push({ kind: 'from-address', words: 'The from address on Email templates is not a Gmail Send mail as alias for this account, so nothing was drafted or sent.' });
	}
	var ctx = { today: now.date, shifts: input.shifts.filter(Boolean), addresses: input.addresses || {}, stacks: input.stacks || {} };

	var noRecord = false;
	function step(key, shift, forceMark) {
		var s = { key: key, chip: EMAILS_KINDS[key].shiftChip, shiftRow: shift.row };
		if (shift.sent === null) {
			noRecord = true;
			return hold(s, 'no-record');
		}
		if (input.baseline || forceMark || t.emails[key].mode === 'off') {
			s.act = 'mark';
			s.outcome = input.baseline ? 'not sent, baseline' : forceMark ? 'not sent, booked' : 'not sent, Off';
			return s;
		}
		if (problems[key]) return hold(s, 'template');
		if (!input.sendAsOk) return hold(s, 'send-as');
		if (input.fromAddressOk === false) return hold(s, 'from-address');
		var person = emailsFindPerson(input.people, shift.volunteer);
		if (!person.ok) return hold(s, person.why);
		s.person = person;
		if (!person.email) return hold(s, 'no-email');
		var mail = emailsRender(t.emails[key].subject, t.emails[key].body, emailsValues(key, person, shift, ctx));
		if (!mail) return hold(s, 'no-link');
		s.act = 'email';
		s.mail = { to: person.email, subject: mail.subject, body: mail.body };
		return s;
	}
	function hold(s, why) {
		s.act = 'hold';
		s.why = why;
		return s;
	}

	ctx.shifts.forEach(function (shift) {
		if (!emailsHeld_(shift)) return;
		var bookedNow = false;
		if (emailsBookedDue(shift, now) && !emailsChipOn_(shift, 'booked')) {
			var b = step(emailsBookedKey_(shift), shift, false);
			steps.push(b);
			bookedNow = b.act === 'email';
		}
		if (emailsReminderDue(shift, now, t.reminderMinutes) && !t.reminderTimeBad && !emailsChipOn_(shift, 'reminder') && !emailsReminderLate_(shift, now)) {
			steps.push(step('reminder', shift, bookedNow));
		}
		if (emailsReportDue(shift, now, t.reportMinutes) && !t.reportTimeBad && !emailsChipOn_(shift, 'report')) {
			steps.push(step('report', shift, false));
		}
	});
	var recordProblems = noRecord
		? [{ kind: 'no-record', words: 'Shifts has no Emails sent column, so no Shifts email goes and none is recorded until it has one.' }]
		: [];
	return {
		steps: steps,
		problems: Object.keys(problems)
			.map(function (k) { return problems[k]; })
			.concat(timeProblems)
			.concat(recordProblems)
	};
}

/* ---------- The menu emails ---------- */

/**
 * The lost-link email for one selected People row (`row`: the 1-based sheet
 * row), filled in to copy. It is never sent or drafted, so its mode and the
 * send as address do not matter. Returns { error } with words for the
 * organizer, or { mail: { to, subject, body } }; `to` is blank when People has
 * no email address for the person.
 */
function emailsLostLinkPlan(input) {
	var t = input.templates.emails['lost-link'];
	var problem = emailsCheckTemplate('lost-link', t);
	if (problem) return { error: problem.words };
	if (!input.row || input.row < 2) return { error: 'Select one People row with a name.' };
	var cells = input.people.values[input.row - 1] || [];
	var c = input.people.columns;
	if (emailsBlank_(cells[c.name])) return { error: 'Select one People row with a name.' };
	var person = {
		name: emailsTrim_(cells[c.name]),
		email: emailsTrim_(cells[c.email]),
		link: emailsTrim_(cells[c.link])
	};
	var mail = emailsRender(t.subject, t.body, emailsValues('lost-link', person, null, { today: input.now ? input.now.date : '' }));
	if (!mail) return { error: 'This person has no Web app link on People yet, so there is no link to give.' };
	return { mail: { to: person.email, subject: mail.subject, body: mail.body } };
}

/** Text made safe to put inside HTML. */
function emailsHtml_(text) {
	return String(text === undefined || text === null ? '' : text)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * The lost-link dialog's HTML: the address, the subject and the email, each in
 * a read-only box to copy, and a line saying nothing was sent. Every value is
 * escaped.
 */
function emailsLostLinkHtml(mail) {
	var to = mail.to
		? '<label>To<input readonly value="' + emailsHtml_(mail.to) + '"></label>'
		: '<p>People has no email address for this person.</p>';
	return (
		'<!DOCTYPE html><html><head><base target="_top"><style>' +
		'body{font-family:Arial,sans-serif;font-size:14px;margin:12px}' +
		'label{display:block;margin:0 0 12px;font-weight:bold}' +
		'input,textarea{display:block;width:100%;box-sizing:border-box;margin-top:4px;font:inherit;font-weight:normal}' +
		'</style></head><body>' +
		'<p>Nothing was sent. Copy these into an email to the volunteer.</p>' +
		to +
		'<label>Subject<input readonly value="' + emailsHtml_(mail.subject) + '"></label>' +
		'<label>Email<textarea readonly rows="12">' + emailsHtml_(mail.body) + '</textarea></label>' +
		'<script>document.querySelectorAll("input,textarea").forEach(function(e){e.addEventListener("focus",function(){e.select();});});</script>' +
		'</body></html>'
	);
}

/** The words for a hold or skip reason, for logs and dialogs. */
var EMAILS_WHY_WORDS = {
	'no-record': 'Shifts has no Emails sent column to record it in, or the cell holds a formula',
	'booked-failed': "You're booked did not go, so the reminder waits for a later run",
	template: 'its rows on Email templates need a look',
	'send-as': 'the script is not running as send as',
	'from-address': 'the from address is not a Gmail Send mail as alias',
	'no-person': 'no People row has that name',
	'two-people': 'two People rows have that name',
	'no-email': 'no email address on People',
	'no-link': 'no Web app link on People yet',
	'not-allowed': 'recipient not allowed on this copy'
};

/**
 * The Shifts Emails sent note line for one email: "Confirmation sent 2026-12-10",
 * "Day-before drafted 2026-12-11", "After-shift not sent, Off 2026-12-12".
 */
function emailsShiftNoteFor(key, outcome, isoDate) {
	return EMAILS_KINDS[key].shiftChip + ' ' + outcome + ' ' + isoDate;
}

/* ---------- The address check: read and flag only ---------- */

/*
 * Each run can check People's Home address with the Maps geocoder, held to
 * Washington, DC, and list each People row whose address is not found in DC
 * or is outside it, on a hidden tab named Address check. It never changes an
 * address or any People cell. These rules see row numbers, hashes and
 * verdicts; only Main.js holds an address, to hand it to the geocoder.
 */

/** The hidden helper tab the script owns, and its header row. */
var EMAILS_ADDRESS_TAB = 'Address check';
var EMAILS_ADDRESS_HEADERS = ['Row', 'Problem'];

/** People's column, found by header like every other column. */
var EMAILS_ADDRESS_HEADER = 'Home address';

/** The Script Property that switches the check on: its value must be `yes`. */
var EMAILS_ADDRESS_SWITCH = 'addressCheckOn';

/** The Script Properties prefix of the cache, one property per address hash. */
var EMAILS_ADDRESS_PREFIX = 'emailsAddress:';

/** New geocodes per run at most, so one run stays well inside the daily quota. */
var EMAILS_ADDRESS_CAP = 40;

/** The box the geocoder is held to: Washington, DC. */
var EMAILS_ADDRESS_BOUNDS = { south: 38.79, west: -77.12, north: 39.0, east: -76.9 };

/** The sentence for each flagged verdict, written on Address check. */
var EMAILS_ADDRESS_WORDS = {
	none: 'Home address not found in Washington, DC',
	outside: 'Home address is outside Washington, DC'
};

/** An address as it is hashed: trimmed, lowercased, inner spaces made one. */
function emailsAddressNorm(text) {
	return emailsKey_(text);
}

/** Digest bytes (signed, as Utilities.computeDigest gives them) as lowercase hex. */
function emailsHex(bytes) {
	return Array.prototype.map
		.call(bytes || [], function (b) {
			var v = (Number(b) + 256) % 256;
			return (v < 16 ? '0' : '') + v.toString(16);
		})
		.join('');
}

/** The 0-based Home address column on People, or -1 when it is not there. */
function emailsAddressColumn(headerRow) {
	return (headerRow || []).map(emailsNorm_).indexOf(emailsNorm_(EMAILS_ADDRESS_HEADER));
}

/**
 * The People rows to check, from People's values: { column, rows: [{ row,
 * index }] }, one for each row with a Home address. `row` is the 1-based sheet
 * row, `index` the row's place in `grid`. Blank addresses are skipped. `column`
 * is -1 and `rows` empty when People has no Home address column.
 */
function emailsAddressRows(grid) {
	var values = grid || [];
	var column = emailsAddressColumn(values[0]);
	var rows = [];
	if (column < 0) return { column: column, rows: rows };
	for (var i = 1; i < values.length; i++) {
		if (emailsBlank_((values[i] || [])[column])) continue;
		rows.push({ row: i + 1, index: i });
	}
	return { column: column, rows: rows };
}

/**
 * The verdict on one geocoder response ({ status, results }, as Maps gives
 * it): 'ok' when the first result is in Washington, DC (a state component
 * `DC`, or a formatted address saying Washington, DC), 'outside' when it is
 * somewhere else, 'none' when nothing was found, and null when the geocoder
 * gave no answer (a quota or a refusal), so the address waits for a later run.
 */
function emailsAddressVerdict(response) {
	var status = String((response && response.status) || '');
	var results = (response && response.results) || [];
	if (status === 'ZERO_RESULTS') return 'none';
	if (status !== 'OK') return null;
	if (!results.length) return 'none';
	var first = results[0] || {};
	var inDc = (first.address_components || []).some(function (c) {
		var types = c.types || [];
		return types.indexOf('administrative_area_level_1') >= 0 && emailsTrim_(c.short_name).toUpperCase() === 'DC';
	});
	if (!inDc) inDc = /washington,\s*dc\b/i.test(String(first.formatted_address || ''));
	return inDc ? 'ok' : 'outside';
}

/** A cache value: the verdict and the date checked, "outside|2026-12-09". */
function emailsAddressCacheValue(verdict, isoDate) {
	return verdict + '|' + isoDate;
}

/** The verdict in a cache value, or null when it is not one this script wrote. */
function emailsAddressCached_(value) {
	var v = String(value == null ? '' : value).split('|')[0];
	return v === 'ok' || v === 'none' || v === 'outside' ? v : null;
}

/**
 * One check, in two steps, because the geocoder answers between them.
 * Step one, with no `found`: which addresses to geocode now.
 * Step two, with `found` (the verdicts Main.js got): what to write.
 *
 * `input`: { rows: [{ row, key }] (key is the address hash, never the
 * address), cache: Script Properties (only keys with the cache prefix are
 * read), cap, today, found?: { <key>: verdict or null } }.
 *
 * Returns { geocode: [key] (unique, not cached, at most `cap`; empty in step
 * two), waiting (rows with no verdict yet, left for a later run), flags: [{
 * row, problem }], updates: { <property>: value } (new verdicts for the
 * cache), stale: [property] (cache keys for addresses no longer on People) }.
 * A row with no verdict yet is not flagged.
 */
function emailsAddressPlan(input) {
	var cache = input.cache || {};
	var found = input.found || null;
	var cap = input.cap == null ? EMAILS_ADDRESS_CAP : input.cap;
	var geocode = [];
	var asked = {};
	var updates = {};
	var live = {};
	var flags = [];
	var waiting = 0;
	(input.rows || []).forEach(function (r) {
		var prop = EMAILS_ADDRESS_PREFIX + r.key;
		live[prop] = true;
		var verdict = emailsAddressCached_(cache[prop]);
		if (!verdict && found && found[r.key]) {
			verdict = found[r.key];
			updates[prop] = emailsAddressCacheValue(verdict, input.today);
		}
		if (verdict) {
			if (EMAILS_ADDRESS_WORDS[verdict]) flags.push({ row: r.row, problem: EMAILS_ADDRESS_WORDS[verdict] });
			return;
		}
		if (!found && (asked[r.key] || geocode.length < cap)) {
			if (!asked[r.key]) geocode.push(r.key);
			asked[r.key] = true;
			return;
		}
		waiting++;
	});
	var stale = Object.keys(cache).filter(function (k) {
		return k.indexOf(EMAILS_ADDRESS_PREFIX) === 0 && !live[k];
	});
	return { geocode: geocode, waiting: waiting, flags: flags, updates: updates, stale: stale };
}

/** The Address check tab's rows: the header, then [People row, sentence] for each flag. */
function emailsAddressSheetRows(flags) {
	return [EMAILS_ADDRESS_HEADERS.slice()].concat(
		(flags || []).map(function (f) {
			return [f.row, f.problem];
		})
	);
}
