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

/** Example fill-in values matching Email templates' preview column, for Test draft. */
var EMAILS_EXAMPLE_VALUES = {
	'first name': 'Jordan',
	shift: 'Saturday, December 12\n1 to 3 pm\nFixture Park\n100 Example St NW',
	place: 'Fixture Park',
	date: 'Sat Dec 12',
	day: 'Saturday',
	time: '1 to 3 pm',
	'start time': '1 pm',
	when: 'on Saturday',
	'your link': 'https://volunteer.ankitdc.org/v/example',
	'yes or no link': 'https://volunteer.ankitdc.org/v/example',
	'form link': 'https://forms.gle/ExampleForm',
	'sheets link': 'https://volunteer.ankitdc.org/v/example/sheets',
	'report link': 'https://volunteer.ankitdc.org/v/example/report',
	'sheets line': 'Pick up your sheets: Example Library, Friday.',
	'with line': "You'll be with Sky and Robin.",
	'old shift': 'Fixture Park, Saturday, December 12, 1 to 3 pm',
	'new shift': "Now you're at:\n\nSaturday, December 12\n3 to 5 pm\nFixture Park\n100 Example St NW",
	week: 'Dec 14 to Dec 20',
	volunteer: 'Jordan',
	runner: 'Sam',
	'runs link': 'https://volunteer.ankitdc.org/v/r9Tp4w',
	schedule: 'Here is who is out this week.\n\nMonday, December 14\n  Fixture Park, 1 to 3 pm: Jordan, Sky\nTuesday, December 15\n  Example Market, 10 am to 12 pm: Robin',
	sheets: '40'
};

/**
 * The emails this script handles, by their Email templates key. `may` and
 * `must` are the app's (EMAILS in templates.ts). `shiftChip` is the chip on the
 * Shifts row's Emails sent cell, the no-repeat record. People's Email Status
 * records the Welcome email only (2026-12-10), so no email here writes to it.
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
	noReport: {
		name: 'No report',
		may: [],
		must: [],
		shiftChip: 'No report',
		noTemplate: true
	}
};

/** The emails a run sends by itself, in the order a run handles them. */
var EMAILS_AUTO = ['booked', 'booked-scheduled', 'reminder', 'report'];

/** How long after a shift How did it go? may still go, in days. */
var EMAILS_REPORT_DAYS = 5;

/** How long after a shift ended before an unreported shift starts a Follow up on. */
var EMAILS_NO_REPORT_DAYS = 2;

/** Workbook pink fill for automated Follow up on writes awaiting action (Developer Decoded). */
var EMAILS_FOLLOW_UP_PINK = '#f3d6ea';

var EMAILS_REPORTED_WORDS = ['went', 'no-show'];

/**
 * The fresh start for after-shift reports (B16, the call of 2026-12-12): once
 * it has begun, How did it go? never goes for a shift dated before it. The
 * app's `REPORTS_FROM` (src/lib/schedule/followUp.ts) holds the same day.
 */
var EMAILS_REPORTS_FROM = '2026-12-11';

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
	people: { name: 'Name', email: 'Email', phone: 'Phone', link: 'Web app link', status: 'Status', id: 'ID', followUp: 'Follow up on' },
	shifts: { date: 'Date', start: 'Start', end: 'End', time: 'Time', location: 'Location', volunteer: 'Volunteer', status: 'Status', stackId: 'Stack ID', sent: 'Emails sent' },
	places: { name: 'Name', address: 'Address' },
	sheetLog: {
		id: 'ID',
		circulator: 'Circulator',
		// New name first; the old one is read until the Live rename (2026-12-15).
		sheets: ['Blank sheets needed', 'Sheets'],
		plan: ['Blank sheets handoff date', 'Drop-off/pickup scheduled'],
		who: 'Who delivers',
		to: 'Handoff location',
		delivered: 'Delivered on'
	}
};

var EMAILS_FILL = /\{([^{}]*)\}/g;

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

/**
 * Parses an unambiguous full-year text date (`yyyy-MM-dd` or US `M/d/yyyy`)
 * into `yyyy-MM-dd`, or returns null for ambiguous or invalid strings.
 */
function emailsTextDate_(v) {
	if (typeof v !== 'string') return null;
	var text = v.trim();
	var y, mo, d;
	var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
	if (iso) {
		y = Number(iso[1]);
		mo = Number(iso[2]);
		d = Number(iso[3]);
	} else {
		var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
		if (!us) return null;
		y = Number(us[3]);
		mo = Number(us[1]);
		d = Number(us[2]);
	}
	if (y < 1000 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
	var probe = new Date(Date.UTC(y, mo - 1, d));
	if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
	return String(y) + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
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
 * emails: { <key>: { subject, body, mode, modeFound, found } } }.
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
		if (EMAILS_KINDS[k].noTemplate) return;
		var s = value(k + ' subject');
		var b = value(k + ' email');
		var modeCell = value(k + ' mode');
		if (k === 'booked-scheduled' && (modeCell === undefined || emailsBlank_(modeCell))) modeCell = value('booked mode');
		emails[k] = {
			subject: emailsText_(s),
			body: emailsText_(b),
			mode: emailsMode(modeCell),
			modeFound: modeCell !== undefined,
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
		fromName: emailsTrim_(value('from name')),
		reminderMinutes: reminder.minutes,
		reminderTimeBad: reminder.bad,
		reportMinutes: report.minutes,
		reportTimeBad: report.bad,
		emails: emails
	};
}

/** True when `fromAddress` is blank, equals `me`, or is one of the account's send-as aliases (Main.js reads them). */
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
 * line in [square brackets] is left out (a [words](link) is not one), and so is
 * a line whose fill-in has no value; then no two blank lines in a row and none at either end.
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
		if (emailHeldLine_(raw)) return;
		if (emailsFillNames_(raw).some(function (n) { return !has(n); })) return;
		if (raw === '' && (kept.length === 0 || kept[kept.length - 1] === '')) return;
		kept.push(raw);
	});
	while (kept.length && kept[kept.length - 1] === '') kept.pop();
	var formatted = emailFormat(kept.join('\n'), function (n) {
		var v = value(n);
		return v === undefined || v === null ? undefined : String(v);
	});
	return {
		subject: fill(emailStripMarks(emailsText_(subject))).replace(/\s+/g, ' ').trim(),
		body: formatted.text,
		html: formatted.html
	};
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

/** People's columns. `id` is optional; `missing` lists the required headers not found. */
function emailsPeopleColumns(headerRow) {
	var c = emailsColumns_(headerRow, EMAILS_HEADERS.people);
	c.missing = ['name', 'email', 'link']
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
 * Whether an edit on Shifts or Sheet log touches a column the emails pass or its
 * sort guard reads. An edit anywhere else (such as Notes) cannot change an email,
 * so its pass is skipped; the timed run still covers every row. True whenever
 * that is not certain: a header edit, a needed column that is missing (the pass
 * then reports it), or another tab. Rows and columns are 1-based. Pure.
 */
function emailsEditTouches(tabName, headerRow, firstRow, firstCol, lastCol) {
	if (firstRow < 2) return true;
	var wanted = tabName === 'Shifts' ? EMAILS_HEADERS.shifts : tabName === 'Sheet log' ? EMAILS_HEADERS.sheetLog : null;
	if (!wanted) return true;
	var c = emailsColumns_(headerRow, wanted);
	c.id = emailsColumns_(headerRow, { id: 'ID' }).id;
	if (c.id < 0) return true;
	if (tabName === 'Shifts' && emailsShiftColumns(headerRow).missing.length) return true;
	return Object.keys(c).some(function (k) {
		return c[k] >= 0 && c[k] + 1 >= firstCol && c[k] + 1 <= lastCol;
	});
}

/**
 * Each Shifts data row as facts. `tab` is { values, display, notes? }: values
 * hold each date cell as "yyyy-MM-dd" (Main.js turns dates into that), display
 * holds what each cell shows, and notes (optional) holds cell notes; all
 * include the header row. A row with no date or no readable start is null. Row
 * numbers are 1-based sheet rows. `sent` lists the chips in Emails sent, read
 * as emailsKey_ reads them, or is null when Shifts has no Emails sent column.
 * `confirmedAt` is when the last Confirmation line in Emails sent's note says
 * the booking was recorded: { date, minutes }, with minutes null when the line
 * carries a date only (lines written before the time was added), or null when
 * there is no such line.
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
		var date = typeof v[c.date] === 'string' ? emailsTextDate_(v[c.date]) : v[c.date];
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
			confirmedAt: c.sent >= 0 && n ? emailsConfirmedAt_(n[c.sent]) : null,
			noReportFlaggedDate: c.sent >= 0 && n ? emailsNoReportDate_(n[c.sent]) : null
		});
	}
	return out;
}

/** Date written when an unreported shift flagged Follow up on ("No report flagged yyyy-MM-dd"), else null. */
function emailsNoReportDate_(noteText) {
	var lines = emailsText_(noteText).split('\n');
	var found = null;
	for (var i = 0; i < lines.length; i++) {
		var m = /^\s*no\s+report\s+flagged\s+(\d{4}-\d{2}-\d{2})\b/i.exec(lines[i]);
		if (m && emailsIsIso_(m[1])) found = m[1];
	}
	return found;
}

var EMAILS_NOTE_LINE_RE = /^\s*(confirmation|day-before|after-shift|no\s+report)\b.*?\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?(?:\s+\[id:([^\]\r\n]+?)(?:\s+v:([0-9a-f]+))?\])?\s*$/i;

/**
 * When the last Confirmation line in Emails sent's cell note was written:
 * { date, minutes } for "Confirmation sent 2026-12-10 14:05 [id:p-1]",
 * { date, minutes: null } for a line with a date only, or null when none.
 */
function emailsConfirmedAt_(noteText) {
	var lines = emailsText_(noteText).split('\n');
	var found = null;
	for (var i = 0; i < lines.length; i++) {
		var m = /^\s*confirmation\b.*?(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2}))?(?:\s+\[id:[^\]\r\n]+\])?\s*$/i.exec(lines[i]);
		if (m && emailsIsIso_(m[1])) found = { date: m[1], minutes: m[2] === undefined ? null : Number(m[2]) * 60 + Number(m[3]) };
	}
	return found;
}

/**
 * Recorded People ID and Volunteer text hash per chip key (`confirmation`,
 * `day-before`, `after-shift`) from an Emails sent cell note. Lines without
 * `[id:...]` map to `{ id: null, volHash: null }`. Last line for a chip wins.
 */
function emailsChipRecipients(noteText) {
	var lines = emailsText_(noteText).split('\n');
	var out = {};
	for (var i = 0; i < lines.length; i++) {
		var m = EMAILS_NOTE_LINE_RE.exec(lines[i]);
		if (!m) continue;
		var chipKey = emailsKey_(m[1]);
		var id = m[2] ? emailsTrim_(m[2]) : '';
		var volHash = m[3] ? emailsNorm_(m[3]) : '';
		out[chipKey] = { id: id || null, volHash: volHash || null };
	}
	return out;
}

/**
 * Checks one Shifts row's Emails sent cell and note against the current
 * volunteer's People ID and Volunteer text. Any chip whose recorded ID and
 * recorded Volunteer hash both differ from the current row's volunteer is
 * cleared along with its script note lines; chips without both tags
 * (pre-change, missing v-hash, or hand-typed) and non-script note lines
 * stay as is. `settled` is true only on positive evidence that the row is clear:
 * the cell has no chips and either Volunteer is not blank or the note has no
 * script line with a People ID, or the volunteer matches a single People row
 * with an ID and no chip or script note line belongs to a different volunteer.
 */
function emailsStaleChipsForRow(cellText, noteText, volunteerName, people) {
	var rawCell = String(cellText == null ? '' : cellText);
	var rawNote = String(noteText == null ? '' : noteText);
	var parts = rawCell.split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
	if (emailsBlank_(rawCell) || !parts.length) {
		var blankVol = emailsBlank_(volunteerName);
		var blankSettled = !blankVol;
		if (blankVol) {
			var blankNoteRecipients = emailsChipRecipients(rawNote);
			blankSettled = !Object.keys(blankNoteRecipients).some(function (k) {
				return !!(blankNoteRecipients[k] && blankNoteRecipients[k].id);
			});
		}
		return { clear: false, settled: blankSettled, cell: rawCell, note: rawNote, cleared: [] };
	}
	var person = emailsFindPerson(people, volunteerName);
	if (!person.ok || !person.id) {
		return { clear: false, settled: false, cell: rawCell, note: rawNote, cleared: [] };
	}
	var currentVol = emailsKey_(volunteerName);
	var currentVolHash = currentVol ? emailsShortHash_(currentVol) : '';
	if (!currentVolHash) {
		return { clear: false, settled: false, cell: rawCell, note: rawNote, cleared: [] };
	}
	var byChip = emailsChipRecipients(rawNote);
	var keptChips = [];
	var clearedMap = {};
	var cleared = [];
	var hasOther = false;
	for (var i = 0; i < parts.length; i++) {
		var chipKey = emailsKey_(parts[i]);
		var rec = Object.prototype.hasOwnProperty.call(byChip, chipKey) ? byChip[chipKey] : null;
		if (rec && rec.id && rec.id !== person.id && rec.volHash && rec.volHash !== currentVolHash) {
			clearedMap[chipKey] = true;
			cleared.push(chipKey);
			hasOther = true;
		} else {
			if (rec && rec.id && rec.id !== person.id && (!rec.volHash || rec.volHash !== currentVolHash)) {
				hasOther = true;
			}
			keptChips.push(parts[i]);
		}
	}
	Object.keys(byChip).forEach(function (noteChipKey) {
		var rec = byChip[noteChipKey];
		if (rec && rec.id && rec.id !== person.id && (!rec.volHash || rec.volHash !== currentVolHash)) {
			hasOther = true;
		}
	});
	if (!cleared.length) {
		return { clear: false, settled: !hasOther, cell: rawCell, note: rawNote, cleared: [] };
	}
	var lines = emailsText_(rawNote).split('\n').filter(function (line) {
		var m = EMAILS_NOTE_LINE_RE.exec(line);
		return !(m && clearedMap[emailsKey_(m[1])]);
	});
	while (lines.length && lines[0].trim() === '') lines.shift();
	while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
	return {
		clear: true,
		settled: false,
		cell: keptChips.join(', '),
		note: lines.join('\n'),
		cleared: cleared
	};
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
 * shift has not started. A row with no Stack ID never moves, nor one whose
 * Sheet log row says Sheets 0 (the volunteer needs none). Once moved, a row
 * is no longer Tentative, so a second call returns nothing for it.
 * `shifts` is emailsReadShifts, `stacks` emailsReadStacks, `now` { date, minutes }.
 */
function emailsConfirmMoves(shifts, stacks, now) {
	var out = [];
	(shifts || []).forEach(function (shift) {
		if (!shift || !shift.stackId || shift.status !== EMAILS_TENTATIVE) return;
		var stack = (stacks || {})[shift.stackId];
		if (!stack || !stack.plan || stack.none) return;
		if (emailsNotStarted_(shift, now)) out.push(shift.row);
	});
	return out;
}

/**
 * People by name: { byName: { <name key>: [row indexes] }, rows, columns }.
 * Names are matched trimmed, case ignored, inner spaces made one.
 */
function emailsReadPeople(grid, backgrounds) {
	var values = grid || [];
	var columns = emailsPeopleColumns(values[0]);
	var byName = {};
	for (var i = 1; i < values.length; i++) {
		var name = emailsKey_((values[i] || [])[columns.name]);
		if (!name) continue;
		(byName[name] = byName[name] || []).push(i);
	}
	return { values: values, columns: columns, byName: byName, backgrounds: backgrounds || null };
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
		id: c.id >= 0 ? emailsTrim_(cells[c.id]) : '',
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
		var planDate = c.plan >= 0 ? (typeof v[c.plan] === 'string' ? emailsTextDate_(v[c.plan]) : v[c.plan]) : null;
		out[id] = {
			sheets: c.sheets >= 0 ? emailsTrim_(d[c.sheets]) : '',
			plan: emailsIsIso_(planDate) ? planDate : '',
			who: c.who >= 0 ? emailsTrim_(d[c.who]) : '',
			to: c.to >= 0 ? emailsTrim_(d[c.to]) : '',
			delivered: c.delivered >= 0 ? emailsTrim_(d[c.delivered]) : '',
			none: c.sheets >= 0 && /^0+$/.test(emailsTrim_(d[c.sheets]))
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
 * Sheet log row the shift's Stack ID names. Null once delivered, when the row
 * says Sheets 0 (Who delivers stays filled so the giver can be told), or when
 * neither a deliverer nor a scheduled date is set, which leaves the line out.
 */
function emailsSheetsLine(shift, stacks) {
	var s = shift.stackId ? stacks[shift.stackId] : null;
	if (!s || s.delivered || s.none) return null;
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
		v.date = emailsDateWords(shift.date);
		v.when = emailsWhenWords(shift.date, ctx.today);
		v['report link'] = link;
	}
	return v;
}

/* ---------- When each email is due ---------- */

/**
 * Which You're booked template a held shift uses: `booked` only for Confirmed with
 * sheets. Tentative and "Confirmed, sheets scheduled" still need sheets, so both
 * use `booked-scheduled` (2026-12-23).
 */
function emailsBookedKey_(shift) {
	if (!shift) return 'booked';
	return shift.status === EMAILS_TENTATIVE || shift.status === emailsKey_(EMAILS_CONFIRMED_SCHEDULED) ? 'booked-scheduled' : 'booked';
}

/**
 * You're booked: every held spot whose shift has not started, Tentative too
 * (2026-12-23). It goes once: a later move to "Confirmed, sheets scheduled" or
 * "Confirmed with sheets" finds the Confirmation chip and sends nothing.
 */
function emailsBookedDue(shift, now) {
	return emailsHeld_(shift) && emailsNotStarted_(shift, now);
}

/**
 * The day-before reminder: every held spot, Tentative or confirmed (2026-12-23),
 * on the day before the shift, from the reminder time to midnight.
 */
function emailsReminderDue(shift, now, reminderMinutes) {
	if (!emailsHeld_(shift)) return false;
	return emailsAddDays(shift.date, -1) === now.date && now.minutes >= reminderMinutes;
}

/**
 * True when a booking was made less than 24 hours before the shift's start, so
 * it gets no day-before reminder (Lea, 2026-12-11). The booking time is now
 * when You're booked has not gone yet (it is being confirmed in this run), or
 * the time on the Confirmation note line. A line with a date only, or no line,
 * means the time is unknown, and then the reminder still goes (Dom, 2026-12-11).
 */
function emailsReminderLate_(shift, now) {
	var at;
	if (!emailsChipOn_(shift, 'booked')) at = { date: now.date, minutes: now.minutes };
	else if (shift.confirmedAt && shift.confirmedAt.minutes !== null) at = shift.confirmedAt;
	else return false;
	var gap = emailsDaysBetween(at.date, shift.date) * 1440 + emailsMinutes_(shift.start) - at.minutes;
	return gap < 24 * 60;
}

/** End time of a shift in minutes: End when set, else Start + 3 hours. */
function emailsReportEndMinutes_(shift) {
	return shift.end ? emailsMinutes_(shift.end) : emailsMinutes_(shift.start) + 3 * 60;
}

/**
 * How did it go?: every held spot, Tentative or confirmed (2026-12-23; Went and
 * No-show are done), once the shift's end time has passed on the shift's own
 * day (Start + 3h with no End), and from the report time on the day after
 * through the 5th day after it. Never for a shift dated before the fresh start
 * (`EMAILS_REPORTS_FROM`), once it has begun.
 */
function emailsReportDue(shift, now, reportMinutes) {
	if (!emailsHeld_(shift)) return false;
	if (now.date >= EMAILS_REPORTS_FROM && shift.date < EMAILS_REPORTS_FROM) return false;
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
 * sendAsOk, fromAddressOk?, baseline, staleRows? }.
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
 *   Emails sent column), 'stale-chips' (reassigned chips held by the cap),
 *   'missing-mode', 'template', 'send-as', 'from-address', 'no-person',
 *   'two-people', 'no-email', 'no-link', or 'booked-failed' (a reminder whose
 *   You're booked was held in the same run). A bad send as or from address holds
 *   drafts and sends only; marks still go in.
 *
 * Also returns `problems`: one per email whose mode row is missing, one per
 * email whose mode is not Off and whose rows the app would not use, and one
 * when Shifts has no Emails sent column, so the run can report them.
 */
function emailsPlan(input) {
	var t = input.templates;
	var now = input.now;
	var steps = [];
	var problems = {};
	EMAILS_AUTO.forEach(function (k) {
		if (input.baseline) return;
		if (t.emails[k].modeFound === false) {
			problems[k] = { kind: 'missing-mode', words: EMAILS_KINDS[k].name + ': its mode row is missing on Email templates.' };
			return;
		}
		if (t.emails[k].mode === 'off') return;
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

	var staleRows = input.staleRows || {};
	var noRecord = false;
	function step(key, shift, forceMark, markAs) {
		var s = { key: key, chip: EMAILS_KINDS[key].shiftChip, shiftRow: shift.row };
		if (shift.sent === null) {
			noRecord = true;
			return hold(s, 'no-record');
		}
		if (staleRows[shift.row]) return hold(s, 'stale-chips');
		if (input.baseline) {
			var basePerson = emailsFindPerson(input.people, shift.volunteer);
			if (basePerson.ok) s.person = basePerson;
			s.volunteer = shift.volunteer;
			s.act = 'mark';
			s.outcome = 'not sent, baseline';
			return s;
		}
		if (t.emails[key].modeFound === false) return hold(s, 'missing-mode');
		// Marks go in even while send as or from address is bad, so rows that came
		// due meanwhile do not all go late once a kind is switched on (audit row 6).
		if (forceMark || markAs || t.emails[key].mode === 'off') {
			var markPerson = emailsFindPerson(input.people, shift.volunteer);
			if (markPerson.ok) s.person = markPerson;
			s.volunteer = shift.volunteer;
			s.act = 'mark';
			s.outcome = markAs && t.emails[key].mode !== 'off' ? markAs : forceMark ? 'not sent, booked' : 'not sent, Off';
			return s;
		}
		if (problems[key]) return hold(s, 'template');
		if (!input.sendAsOk) return hold(s, 'send-as');
		if (input.fromAddressOk === false) return hold(s, 'from-address');
		var person = emailsFindPerson(input.people, shift.volunteer);
		if (!person.ok) return hold(s, person.why);
		s.person = person;
		s.volunteer = shift.volunteer;
		if (!person.email) return hold(s, 'no-email');
		// Whatever the words use: nobody without a real Web app link gets an email (2026-12-22).
		if (!/^https?:\/\/\S+$/i.test(person.link)) return hold(s, 'no-link');
		var mail = emailsRender(t.emails[key].subject, t.emails[key].body, emailsValues(key, person, shift, ctx));
		if (!mail) return hold(s, 'no-link');
		s.act = 'email';
		s.mail = { to: person.email, subject: mail.subject, body: mail.body, html: mail.html };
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
		var bookedHeld = false;
		if (emailsBookedDue(shift, now) && !emailsChipOn_(shift, 'booked')) {
			var b = step(emailsBookedKey_(shift), shift, false);
			steps.push(b);
			bookedNow = b.act === 'email';
			bookedHeld = b.act === 'hold' && b.why !== 'no-record';
		}
		if (emailsReminderDue(shift, now, t.reminderMinutes) && !t.reminderTimeBad && !emailsChipOn_(shift, 'reminder')) {
			if (staleRows[shift.row]) {
				steps.push(hold({ key: 'reminder', chip: EMAILS_KINDS.reminder.shiftChip, shiftRow: shift.row }, 'stale-chips'));
			} else if (bookedHeld) {
				// You're booked was held, so the booking time is not known yet: no late mark for good.
				steps.push(hold({ key: 'reminder', chip: EMAILS_KINDS.reminder.shiftChip, shiftRow: shift.row }, 'booked-failed'));
			} else {
				// A late booking is recorded as "Day-before not sent, booked late", so Lea can see why.
				steps.push(emailsReminderLate_(shift, now) ? step('reminder', shift, false, 'not sent, booked late') : step('reminder', shift, bookedNow));
			}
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

function emailsNoReportEnded_(shift, now) {
	if (!shift || !now) return false;
	var ago = emailsDaysBetween(shift.date, now.date);
	return ago > EMAILS_NO_REPORT_DAYS || (ago === EMAILS_NO_REPORT_DAYS && now.minutes >= emailsReportEndMinutes_(shift));
}

function emailsFollowUpCell_(people, person) {
	var fuCol = people.columns.followUp;
	var raw = (people.values[person.index] || [])[fuCol];
	var val;
	if (emailsBlank_(raw)) {
		val = '';
	} else if (emailsIsIso_(raw)) {
		val = raw;
	} else if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
		val = raw.toISOString().slice(0, 10);
	} else {
		val = emailsTextDate_(raw) || emailsTrim_(raw);
	}
	var bg = people.backgrounds && people.backgrounds[person.index] ? people.backgrounds[person.index][fuCol] : '';
	return { value: val, isPink: emailsNorm_(bg) === emailsNorm_(EMAILS_FOLLOW_UP_PINK) };
}

/**
 * Pure planner for unreported-shift follow-ups: flags blank Follow up on cells
 * for confirmed shifts that ended 2+ days ago (on or after EMAILS_REPORTS_FROM),
 * adds chip-only when a date already exists, and unflags when Status becomes
 * Went or No-show while Follow up on is still pink and still holds the script's date.
 */
function emailsNoReportSteps(ctx, people, now) {
	if (!people || !people.columns || people.columns.followUp < 0) return [];
	var shifts = ((ctx && ctx.shifts) || []).filter(Boolean);
	var staleRows = (ctx && ctx.staleRows) || {};
	var steps = [];
	var planned = {};
	var confirmedUnreported = {};

	for (var i = 0; i < shifts.length; i++) {
		var shift = shifts[i];
		if (shift.sent === null || staleRows[shift.row] || !shift.volunteer) continue;
		if (!emailsConfirmed_(shift)) continue;
		if (shift.date < EMAILS_REPORTS_FROM) continue;
		if (!emailsNoReportEnded_(shift, now)) continue;
		var person = emailsFindPerson(people, shift.volunteer);
		if (!person.ok) continue;
		confirmedUnreported[person.row] = true;
		if (emailsChipOn_(shift, 'noReport')) continue;
		var cell = Object.prototype.hasOwnProperty.call(planned, person.row)
			? planned[person.row]
			: emailsFollowUpCell_(people, person);
		if (cell.value) {
			steps.push({ act: 'chip', shiftRow: shift.row, personRow: person.row, date: now.date });
		} else {
			planned[person.row] = { value: now.date, isPink: true };
			steps.push({ act: 'flag', shiftRow: shift.row, personRow: person.row, date: now.date });
		}
	}

	var unflagged = {};
	for (var j = 0; j < shifts.length; j++) {
		var doneShift = shifts[j];
		if (doneShift.sent === null || staleRows[doneShift.row] || !doneShift.volunteer) continue;
		if (emailsHeld_(doneShift) || EMAILS_REPORTED_WORDS.indexOf(doneShift.status) < 0) continue;
		if (!emailsChipOn_(doneShift, 'noReport') || !doneShift.noReportFlaggedDate) continue;
		var p = emailsFindPerson(people, doneShift.volunteer);
		if (!p.ok || confirmedUnreported[p.row] || unflagged[p.row]) continue;
		var fu = emailsFollowUpCell_(people, p);
		if (fu.isPink && fu.value === doneShift.noReportFlaggedDate) {
			unflagged[p.row] = true;
			steps.push({ act: 'unflag', shiftRow: doneShift.row, personRow: p.row, date: fu.value });
		}
	}
	return steps;
}

/** The words for a hold or skip reason, for logs. */
var EMAILS_WHY_WORDS = {
	'no-record': 'Shifts has no Emails sent column to record it in, or the cell holds a formula',
	'stale-chips': 'Emails sent chips belong to a different volunteer',
	'missing-mode': 'its mode row is missing on Email templates',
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
 * The Shifts Emails sent note line for one email, carrying the recipient's
 * People ID and a short hash of the Volunteer cell text when known (never a
 * name, email, or phone):
 * "Confirmation sent 2026-12-10 14:05 [id:p-1 v:2d422b]".
 */
function emailsShiftNoteFor(key, outcome, isoDate, personId, volunteerName) {
	// isoDate may carry a time ("2026-12-10 14:05"): the Confirmation line keeps it for the late-booking rule.
	var line = EMAILS_KINDS[key].shiftChip + ' ' + outcome + ' ' + isoDate;
	var id = emailsTrim_(personId);
	if (!id) return line;
	var vol = emailsKey_(volunteerName);
	var volHash = vol ? emailsShortHash_(vol) : '';
	return line + ' [id:' + id + (volHash ? ' v:' + volHash : '') + ']';
}

/**
 * The date written on an Emails sent note line: the date, plus the time for the
 * Confirmation chip ("2026-12-10 14:05"), which the late-booking rule reads back.
 */
function emailsNoteStamp(key, now) {
	if (EMAILS_KINDS[key].shiftChip !== 'Confirmation') return now.date;
	var h = Math.floor(now.minutes / 60), m = now.minutes % 60;
	return now.date + ' ' + (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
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
	none: 'Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it.',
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
 * it): 'ok' when the first result is a building or street address in
 * Washington, DC (a state component `DC`, or a formatted address saying
 * Washington, DC), 'outside' when it is somewhere else, 'none' when nothing
 * was found or the geocoder only found the city, a street, a ZIP code or a
 * neighborhood (an address that does not exist comes back that way), and null
 * when the geocoder gave no answer (a quota or a refusal), so the address
 * waits for a later run. A result with no types is judged by place alone.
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
	if (!inDc) return 'outside';
	// A partial match placed only approximately is the geocoder's guess, not the address typed.
	if (first.partial_match && first.geometry && first.geometry.location_type === 'APPROXIMATE') return 'none';
	var types = first.types || [];
	if (!types.length) return 'ok';
	var street = types.some(function (t) {
		return EMAILS_ADDRESS_STREET_TYPES.indexOf(t) >= 0;
	});
	return street ? 'ok' : 'none';
}

/** Geocoder result types that name one building or street address. */
var EMAILS_ADDRESS_STREET_TYPES = ['street_address', 'premise', 'subpremise', 'establishment', 'point_of_interest'];

/**
 * The cache mark of an 'ok' judged by the street-level rule. An 'ok' cached
 * without it came from the older rule, which passed city-only matches, so it
 * is checked again. 'none' and 'outside' stay true under the newer rule.
 */
var EMAILS_ADDRESS_OK_MARK = 'street';

/** A cache value: the verdict and the date checked, "outside|2026-12-09"; an ok carries the street mark. */
function emailsAddressCacheValue(verdict, isoDate) {
	return verdict + '|' + isoDate + (verdict === 'ok' ? '|' + EMAILS_ADDRESS_OK_MARK : '');
}

/** The verdict in a cache value, or null when it is not one this script wrote or is an ok from the older rule. */
function emailsAddressCached_(value) {
	var parts = String(value == null ? '' : value).split('|');
	var v = parts[0];
	if (v === 'ok') return parts[2] === EMAILS_ADDRESS_OK_MARK ? v : null;
	return v === 'none' || v === 'outside' ? v : null;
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

/* ---------- People one-column sort guard ---------- */

/**
 * Suspected partial or one-column sort of a guarded tab: for each tracked
 * field, hold when the changed rows' multiset is reshuffled with at least
 * `minRows` (4) non-blank moved values across `minDistinct` (3+) distinct
 * values, or `twoValueMinRows` (8) non-blank moved values across 2 distinct
 * values.
 */
var EMAILS_SORT_GUARD = { minRows: 4, minDistinct: 3, twoValueMinRows: 8, orderMaxRows: 4 };

/** Shared alert wording when a tab sort guard holds a run. */
function emailsSortHoldWords_(tab) {
	return (
		'Volunteer emails held: on ' +
		tab +
		', this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
	);
}

/** Alert words used when the People sort guard holds a run. */
var EMAILS_SORT_HOLD_WORDS = emailsSortHoldWords_('People');

/** Alert words used when the Shifts sort guard holds a run. */
var EMAILS_SHIFTS_SORT_HOLD_WORDS = emailsSortHoldWords_('Shifts');

/** Alert words used when the Sheet log sort guard holds a run. */
var EMAILS_SHEET_LOG_SORT_HOLD_WORDS = emailsSortHoldWords_('Sheet log');

/** Script Properties prefix for chunked People fingerprints. */
var EMAILS_PEOPLE_FP_PREFIX = 'emailsPeopleFp:';

/** Script Properties prefix for chunked Shifts fingerprints. */
var EMAILS_SHIFTS_FP_PREFIX = 'emailsShiftsFp:';

/** Script Properties prefix for chunked Sheet log fingerprints. */
var EMAILS_SHEET_LOG_FP_PREFIX = 'emailsSheetLogFp:';

/** Max characters per Script Property chunk, well below Apps Script's 9 KB per-value limit. */
var EMAILS_PEOPLE_FP_CHUNK = 7500;
var EMAILS_SHIFTS_FP_CHUNK = 7500;
var EMAILS_SHEET_LOG_FP_CHUNK = 7500;

function emailsPhoneNorm_(c) {
	var digits = String(c == null ? '' : c).replace(/\D/g, '');
	return digits.length === 11 && digits.charAt(0) === '1' ? digits.slice(1) : digits;
}

/**
 * Short 6-char lowercase hex hash (FNV-1a 32-bit folded to 24 bits). Pure JS
 * so Core.js needs no Apps Script calls; used only for change detection.
 */
function emailsShortHash_(text) {
	var h = 2166136261;
	var s = String(text == null ? '' : text);
	for (var i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
	}
	var hex = ((h ^ (h >>> 24)) & 0xffffff).toString(16);
	while (hex.length < 6) hex = '0' + hex;
	return hex;
}

/**
 * Compact 5-field fingerprint of People per unique ID:
 * `"<name>.<email>.<phone>.<link>.<status>"`, where each slot is a 6-char hash,
 * `""` when the cell is blank, or `"-"` when the column is absent. Accepts
 * `emailsReadPeople(grid)` or a raw People grid. Rows without an ID or with a
 * duplicate ID are skipped; a blank Name is kept as an empty slot. Holds no cell values.
 */
function emailsRawOrderCell_(cell) {
	if (cell == null) return '';
	if (typeof cell === 'number') return isFinite(cell) ? cell : '';
	if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
	var s = String(cell);
	return s.trim() === '' ? '' : s;
}

function emailsRawValueOrDisplayCell_(raw, disp) {
	if (typeof raw === 'number' && isFinite(raw)) return raw;
	return emailsRawOrderCell_(disp != null && !emailsBlank_(disp) ? disp : raw);
}

function emailsRawDateOrderCell_(raw, disp, normIso) {
	if (emailsBlank_(raw) && emailsBlank_(disp)) return '';
	if (
		emailsIsIso_(raw) ||
		typeof raw === 'number' ||
		(Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime()))
	) {
		return normIso;
	}
	return emailsRawOrderCell_(disp != null && !emailsBlank_(disp) ? disp : raw);
}

var EMAILS_SHEET_COLLATOR_ =
	typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
		? new Intl.Collator('en', { sensitivity: 'base' })
		: null;

function emailsSortKey_(cell) {
	if (cell == null) return { kind: 2, num: 0, text: '' };
	if (typeof cell === 'number') {
		return isFinite(cell) ? { kind: 0, num: cell, text: '' } : { kind: 2, num: 0, text: '' };
	}
	var raw = String(cell);
	if (!raw.trim()) return { kind: 2, num: 0, text: '' };
	return { kind: 1, num: 0, text: raw };
}

function emailsCompareSortKeys_(a, b) {
	if (a.kind !== b.kind) return a.kind - b.kind;
	if (a.kind === 0) return a.num < b.num ? -1 : a.num > b.num ? 1 : 0;
	if (a.kind === 1) {
		if (EMAILS_SHEET_COLLATOR_) return EMAILS_SHEET_COLLATOR_.compare(a.text, b.text);
		var at = a.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		var bt = b.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return at < bt ? -1 : at > bt ? 1 : 0;
	}
	return 0;
}

function emailsSortKeyId_(k) {
	return k.kind === 0 ? 'n:' + k.num : k.kind === 1 ? 't:' + k.text : '';
}

function emailsPeopleFingerprint(peopleOrGrid) {
	var people = Array.isArray(peopleOrGrid) ? emailsReadPeople(peopleOrGrid) : peopleOrGrid;
	var out = {};
	if (!people || !people.columns || people.columns.id < 0 || people.columns.name < 0) return out;
	var values = people.values || [];
	var c = people.columns;
	var idCount = {};
	var rawById = {};
	var rawIdById = {};
	var order = [];
	var i;
	for (i = 1; i < values.length; i++) {
		var seenId = emailsTrim_((values[i] || [])[c.id]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(col, val) {
		if (col < 0) return '-';
		return val ? emailsShortHash_(val) : '';
	}
	for (i = 1; i < values.length; i++) {
		var row = values[i] || [];
		var id = emailsTrim_(row[c.id]);
		if (!id || idCount[id] !== 1) continue;
		var name = emailsKey_(row[c.name]);
		var email = c.email >= 0 ? emailsNorm_(row[c.email]) : '';
		var phone = c.phone >= 0 ? emailsPhoneNorm_(row[c.phone]) : '';
		var link = c.link >= 0 ? emailsTrim_(row[c.link]) : '';
		var status = c.status >= 0 ? emailsKey_(row[c.status]) : '';
		out[id] = [
			slot(c.name, name),
			slot(c.email, email),
			slot(c.phone, phone),
			slot(c.link, link),
			slot(c.status, status)
		].join('.');
		rawById[id] = [
			emailsRawOrderCell_(row[c.name]),
			c.email >= 0 ? emailsRawOrderCell_(row[c.email]) : '-',
			c.phone >= 0 ? emailsRawOrderCell_(row[c.phone]) : '-',
			c.link >= 0 ? emailsRawOrderCell_(row[c.link]) : '-',
			c.status >= 0 ? emailsRawOrderCell_(row[c.status]) : '-'
		];
		rawIdById[id] = emailsRawOrderCell_(row[c.id]);
		order.push(id);
	}
	emailsAttachOrderRanks_(out, rawById, 5, order, rawIdById);
	return out;
}

function emailsTextDate_(v) {
	if (typeof v !== 'string') return null;
	var text = v.trim();
	var y, mo, d;
	var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
	if (iso) {
		y = Number(iso[1]);
		mo = Number(iso[2]);
		d = Number(iso[3]);
	} else {
		var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
		if (!us) return null;
		y = Number(us[3]);
		mo = Number(us[1]);
		d = Number(us[2]);
	}
	if (y < 1000 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
	var probe = new Date(Date.UTC(y, mo - 1, d));
	if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
	return String(y) + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

function emailsNormDateCell_(raw, disp) {
	if (emailsIsIso_(raw)) return raw;
	if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
		return raw.toISOString().slice(0, 10);
	}
	var textIso = emailsTextDate_(raw);
	if (textIso) return textIso;
	return emailsKey_(disp);
}

/**
 * Compact 7-field fingerprint of Shifts per unique ID:
 * `"<volunteer>.<date>.<time>.<location>.<status>.<sent>.<stackId>"`, where
 * each slot is a 6-char hash, `""` when blank, or `"-"` when the column is
 * absent. Accepts `{ values, display }` or a raw Shifts grid. Rows without an
 * ID, with a duplicate ID, or completely empty across all 7 fields are skipped.
 */
function emailsShiftsFingerprint(shiftsOrGrid) {
	var values = Array.isArray(shiftsOrGrid) ? shiftsOrGrid : (shiftsOrGrid && shiftsOrGrid.values) || [];
	var display = Array.isArray(shiftsOrGrid) ? shiftsOrGrid : (shiftsOrGrid && shiftsOrGrid.display) || values;
	var out = {};
	if (values.length < 2) return out;
	var c = emailsColumns_(values[0], EMAILS_HEADERS.shifts);
	if (c.id === undefined) c = emailsColumns_(values[0], Object.assign({}, EMAILS_HEADERS.shifts, { id: 'ID' }));
	var idCol = (values[0] || []).map(emailsNorm_).indexOf('id');
	if (idCol < 0 || c.volunteer < 0 || c.date < 0) return out;
	var idCount = {};
	var i;
	for (i = 1; i < values.length; i++) {
		var seenId = emailsTrim_((values[i] || [])[idCol]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(present, val) {
		if (!present) return '-';
		return val ? emailsShortHash_(val) : '';
	}
	function normTimeCell(d) {
		if (c.start >= 0 && !emailsBlank_(d[c.start])) {
			return emailsClock(d[c.start]) || emailsKey_(d[c.start]);
		}
		if (c.time >= 0 && !emailsBlank_(d[c.time])) {
			var r = emailsTimeRange(d[c.time]);
			return r ? r.start : emailsKey_(d[c.time]);
		}
		return '';
	}
	var hasTimeCol = c.start >= 0 || c.time >= 0;
	var rawById = {};
	var rawIdById = {};
	var order = [];
	for (i = 1; i < values.length; i++) {
		var v = values[i] || [];
		var d = display[i] || v;
		var id = emailsTrim_(v[idCol]);
		if (!id || idCount[id] !== 1) continue;
		var volunteer = emailsKey_(d[c.volunteer]);
		var date = emailsNormDateCell_(v[c.date], d[c.date]);
		var time = hasTimeCol ? normTimeCell(d) : '';
		var location = c.location >= 0 ? emailsKey_(d[c.location]) : '';
		var status = c.status >= 0 ? emailsKey_(d[c.status]) : '';
		var sent = c.sent >= 0 ? emailsChips_(d[c.sent]).join(', ') : '';
		var stackId = c.stackId >= 0 ? emailsKey_(d[c.stackId]) : '';
		if (!volunteer && !date && !time && !location && !status && !sent && !stackId) continue;
		out[id] = [
			slot(true, volunteer),
			slot(true, date),
			slot(hasTimeCol, time),
			slot(c.location >= 0, location),
			slot(c.status >= 0, status),
			slot(c.sent >= 0, sent),
			slot(c.stackId >= 0, stackId)
		].join('.');
		rawById[id] = [
			emailsRawValueOrDisplayCell_(v[c.volunteer], d[c.volunteer]),
			emailsRawDateOrderCell_(v[c.date], d[c.date], date),
			hasTimeCol ? time : '-',
			c.location >= 0 ? emailsRawValueOrDisplayCell_(v[c.location], d[c.location]) : '-',
			c.status >= 0 ? emailsRawValueOrDisplayCell_(v[c.status], d[c.status]) : '-',
			c.sent >= 0 ? emailsRawValueOrDisplayCell_(v[c.sent], d[c.sent]) : '-',
			c.stackId >= 0 ? emailsRawValueOrDisplayCell_(v[c.stackId], d[c.stackId]) : '-'
		];
		rawIdById[id] = emailsRawValueOrDisplayCell_(v[idCol], d[idCol]);
		order.push(id);
	}
	emailsAttachOrderRanks_(out, rawById, 7, order, rawIdById);
	return out;
}

/**
 * Compact 6-field fingerprint of Sheet log per unique ID:
 * `"<circulator>.<sheets>.<plan>.<who>.<to>.<delivered>"`, where each slot is a
 * 6-char hash, `""` when blank, or `"-"` when the column is absent. Accepts
 * `{ values, display }` or a raw Sheet log grid. Rows without an ID or with a
 * duplicate ID are skipped. Holds no cell values.
 */
function emailsSheetLogFingerprint(sheetLogOrGrid) {
	var values = Array.isArray(sheetLogOrGrid) ? sheetLogOrGrid : (sheetLogOrGrid && sheetLogOrGrid.values) || [];
	var display = Array.isArray(sheetLogOrGrid) ? sheetLogOrGrid : (sheetLogOrGrid && sheetLogOrGrid.display) || values;
	var out = {};
	if (values.length < 2) return out;
	var c = emailsColumns_(values[0], EMAILS_HEADERS.sheetLog);
	if (c.id < 0) return out;
	var idCount = {};
	var i;
	for (i = 1; i < values.length; i++) {
		var r = values[i] || [];
		var dr = display[i] || r;
		var seenId = emailsTrim_(dr[c.id] != null ? dr[c.id] : r[c.id]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(present, val) {
		if (!present) return '-';
		return val ? emailsShortHash_(val) : '';
	}
	var rawById = {};
	var rawIdById = {};
	var order = [];
	for (i = 1; i < values.length; i++) {
		var v = values[i] || [];
		var d = display[i] || v;
		var id = emailsTrim_(d[c.id] != null ? d[c.id] : v[c.id]);
		if (!id || idCount[id] !== 1) continue;
		var circulator = c.circulator >= 0 ? emailsKey_(d[c.circulator] != null ? d[c.circulator] : v[c.circulator]) : '';
		var sheets = c.sheets >= 0 ? emailsKey_(d[c.sheets] != null ? d[c.sheets] : v[c.sheets]) : '';
		var plan = c.plan >= 0 ? emailsNormDateCell_(v[c.plan], d[c.plan]) : '';
		var who = c.who >= 0 ? emailsKey_(d[c.who]) : '';
		var to = c.to >= 0 ? emailsKey_(d[c.to]) : '';
		var delivered = c.delivered >= 0 ? emailsNormDateCell_(v[c.delivered], d[c.delivered]) : '';
		out[id] = [
			slot(c.circulator >= 0, circulator),
			slot(c.sheets >= 0, sheets),
			slot(c.plan >= 0, plan),
			slot(c.who >= 0, who),
			slot(c.to >= 0, to),
			slot(c.delivered >= 0, delivered)
		].join('.');
		rawById[id] = [
			c.circulator >= 0 ? emailsRawValueOrDisplayCell_(v[c.circulator], d[c.circulator]) : '-',
			c.sheets >= 0 ? emailsRawValueOrDisplayCell_(v[c.sheets], d[c.sheets]) : '-',
			c.plan >= 0 ? emailsRawDateOrderCell_(v[c.plan], d[c.plan], plan) : '-',
			c.who >= 0 ? emailsRawValueOrDisplayCell_(v[c.who], d[c.who]) : '-',
			c.to >= 0 ? emailsRawValueOrDisplayCell_(v[c.to], d[c.to]) : '-',
			c.delivered >= 0 ? emailsRawDateOrderCell_(v[c.delivered], d[c.delivered], delivered) : '-'
		];
		rawIdById[id] = emailsRawValueOrDisplayCell_(v[c.id], d[c.id]);
		order.push(id);
	}
	emailsAttachOrderRanks_(out, rawById, 6, order, rawIdById);
	return out;
}

/** Splits a fingerprint map into Script Property chunks each at most `maxBytes` characters. */
function emailsPackFingerprint(fp, maxBytes, prefix) {
	var propPrefix = prefix || EMAILS_PEOPLE_FP_PREFIX;
	var limit =
		maxBytes ||
		(propPrefix === EMAILS_SHIFTS_FP_PREFIX
			? EMAILS_SHIFTS_FP_CHUNK
			: propPrefix === EMAILS_SHEET_LOG_FP_PREFIX
				? EMAILS_SHEET_LOG_FP_CHUNK
				: EMAILS_PEOPLE_FP_CHUNK);
	var keys = Object.keys(fp || {}).sort();
	var out = {};
	if (!keys.length) return out;
	var order = fp && Array.isArray(fp._order) ? fp._order : null;
	var posOf = {};
	var hasOrder = false;
	if (order && order.length >= keys.length) {
		hasOrder = true;
		for (var o = 0; o < order.length; o++) posOf[order[o]] = o;
		for (var ok = 0; ok < keys.length; ok++) {
			if (posOf[keys[ok]] === undefined) {
				hasOrder = false;
				break;
			}
		}
	}
	function emitChunk(chunkMap, idx) {
		if (hasOrder) {
			var chunkIds = Object.keys(chunkMap).sort();
			chunkMap.__ord = chunkIds.map(function (cid) { return posOf[cid]; });
		}
		out[propPrefix + idx] = JSON.stringify(chunkMap);
	}
	var chunk = {};
	var chunkLen = 2;
	var chunkOrdLen = 0;
	var chunkCount = 0;
	var index = 0;
	for (var i = 0; i < keys.length; i++) {
		var k = keys[i];
		var entry = JSON.stringify(k) + ':' + JSON.stringify(fp[k]);
		var add = (chunkCount > 0 ? 1 : 0) + entry.length;
		var ordAdd = hasOrder ? (chunkOrdLen === 0 ? 11 : 1) + String(posOf[k]).length : 0;
		if (chunkCount > 0 && chunkLen + add + chunkOrdLen + ordAdd > limit) {
			emitChunk(chunk, index);
			index++;
			chunk = {};
			chunkLen = 2;
			chunkOrdLen = 0;
			chunkCount = 0;
			add = entry.length;
			ordAdd = hasOrder ? 11 + String(posOf[k]).length : 0;
		}
		chunk[k] = fp[k];
		chunkLen += add;
		chunkOrdLen += ordAdd;
		chunkCount++;
	}
	if (chunkCount > 0) emitChunk(chunk, index);
	return out;
}

/** Reads chunked fingerprint properties back into one map, or null when none are stored yet. */
function emailsUnpackFingerprint(props, prefix) {
	var propPrefix = prefix || EMAILS_PEOPLE_FP_PREFIX;
	var all = props || {};
	var chunkKeys = Object.keys(all)
		.filter(function (k) { return k.indexOf(propPrefix) === 0; })
		.sort();
	if (!chunkKeys.length) return null;
	var out = {};
	var parsedAny = false;
	var ordPairs = [];
	var missingOrd = false;
	for (var i = 0; i < chunkKeys.length; i++) {
		try {
			var parsed = JSON.parse(all[chunkKeys[i]]);
			if (parsed && typeof parsed === 'object') {
				parsedAny = true;
				var chunkIds = [];
				Object.keys(parsed).forEach(function (id) {
					if (id !== '__ord' && typeof parsed[id] === 'string') {
						out[id] = parsed[id];
						chunkIds.push(id);
					}
				});
				if (Array.isArray(parsed.__ord) && parsed.__ord.length === chunkIds.length) {
					chunkIds.sort();
					for (var j = 0; j < chunkIds.length; j++) {
						ordPairs.push({ pos: parsed.__ord[j], id: chunkIds[j] });
					}
				} else if (chunkIds.length > 0) {
					missingOrd = true;
				}
			}
		} catch (_err) {
			// Skip a corrupt chunk; if nothing parses, treat as first run.
		}
	}
	if (!parsedAny) return null;
	if (!missingOrd && ordPairs.length > 0) {
		ordPairs.sort(function (a, b) { return a.pos - b.pos; });
		Object.defineProperty(out, '_order', {
			value: ordPairs.map(function (p) { return p.id; }),
			enumerable: false
		});
	}
	return out;
}

function emailsAttachOrderRanks_(out, rawById, slotCount, order, rawIdById) {
	var ids = order && order.length ? order : Object.keys(rawById);
	if (!ids.length) return;
	var ranks = {};
	var i;
	for (var f = 0; f < slotCount; f++) {
		var seen = {};
		var items = [];
		for (i = 0; i < ids.length; i++) {
			var v = rawById[ids[i]][f];
			if (v === '-' || v === '') continue;
			var sk = emailsSortKey_(v);
			if (sk.kind === 2) continue;
			var kid = emailsSortKeyId_(sk);
			if (!seen[kid]) {
				seen[kid] = true;
				items.push({ key: sk, kid: kid });
			}
		}
		items.sort(function (a, b) {
			return emailsCompareSortKeys_(a.key, b.key);
		});
		var map = {};
		var rank = 0;
		for (var j = 0; j < items.length; j++) {
			if (j === 0 || emailsCompareSortKeys_(items[j - 1].key, items[j].key) !== 0) rank++;
			map[items[j].kid] = rank;
		}
		for (var m = 0; m < ids.length; m++) {
			var id = ids[m];
			if (!ranks[id]) ranks[id] = [];
			var cell = rawById[id][f];
			if (cell === '-') {
				ranks[id][f] = -1;
			} else {
				var ck = emailsSortKey_(cell);
				ranks[id][f] = ck.kind === 2 ? 0 : map[emailsSortKeyId_(ck)];
			}
		}
	}
	var idItems = [];
	var seenId = {};
	for (i = 0; i < ids.length; i++) {
		var rawId = rawIdById && Object.prototype.hasOwnProperty.call(rawIdById, ids[i]) ? rawIdById[ids[i]] : ids[i];
		var isk = emailsSortKey_(rawId);
		if (isk.kind === 2) continue;
		var ikid = emailsSortKeyId_(isk);
		if (!seenId[ikid]) {
			seenId[ikid] = true;
			idItems.push({ key: isk, kid: ikid });
		}
	}
	idItems.sort(function (a, b) {
		return emailsCompareSortKeys_(a.key, b.key);
	});
	var idRankMap = {};
	var idRank = 0;
	for (var r = 0; r < idItems.length; r++) {
		if (r === 0 || emailsCompareSortKeys_(idItems[r - 1].key, idItems[r].key) !== 0) idRank++;
		idRankMap[idItems[r].kid] = idRank;
	}
	var idRanks = {};
	for (i = 0; i < ids.length; i++) {
		var rid = ids[i];
		var rraw = rawIdById && Object.prototype.hasOwnProperty.call(rawIdById, rid) ? rawIdById[rid] : rid;
		var rsk = emailsSortKey_(rraw);
		idRanks[rid] = rsk.kind === 2 ? 0 : idRankMap[emailsSortKeyId_(rsk)];
	}
	Object.defineProperty(out, '_ranks', { value: ranks, enumerable: false });
	Object.defineProperty(out, '_idRanks', { value: idRanks, enumerable: false });
	Object.defineProperty(out, '_order', { value: ids.slice(), enumerable: false });
}

function emailsRanksSorted_(ranks) {
	if (ranks.length <= 1) return true;
	var blanks = 0;
	var i;
	for (i = 0; i < ranks.length; i++) {
		if (ranks[i] === 0) blanks++;
	}
	var nonBlanks = [];
	if (blanks > 0) {
		var blanksFirst = true;
		var blanksLast = true;
		for (i = 0; i < blanks; i++) {
			if (ranks[i] !== 0) {
				blanksFirst = false;
				break;
			}
		}
		for (i = ranks.length - blanks; i < ranks.length; i++) {
			if (ranks[i] !== 0) {
				blanksLast = false;
				break;
			}
		}
		if (!blanksFirst && !blanksLast) return false;
		for (i = 0; i < ranks.length; i++) {
			if (ranks[i] !== 0) nonBlanks.push(ranks[i]);
		}
	} else {
		nonBlanks = ranks;
	}
	if (nonBlanks.length <= 1) return true;
	var asc = true;
	var desc = true;
	for (i = 1; i < nonBlanks.length; i++) {
		if (nonBlanks[i - 1] > nonBlanks[i]) asc = false;
		if (nonBlanks[i - 1] < nonBlanks[i]) desc = false;
		if (!asc && !desc) return false;
	}
	return true;
}

function emailsMeetsMovedThreshold_(nonBlankMoved, distinctCount) {
	if (distinctCount >= EMAILS_SORT_GUARD.minDistinct) {
		return nonBlankMoved >= EMAILS_SORT_GUARD.minRows;
	}
	if (distinctCount === 2) {
		return nonBlankMoved >= EMAILS_SORT_GUARD.twoValueMinRows;
	}
	return false;
}

// 5+ moved or pasted values hold here; Dom releases holds after checking the sheet.
function emailsIsBulkMoveHold_(nonBlankMoved) {
	return nonBlankMoved > EMAILS_SORT_GUARD.orderMaxRows;
}

/** Shared multiset + sorted-order sort detector for any fixed-slot tab fingerprint. */
function emailsCheckTabSort_(storedFp, currentFp, slotCount) {
	if (!storedFp) return { hold: false, firstRun: true, changed: 0, anchored: 0 };
	var cur = currentFp || {};
	var curRanks = cur._ranks || null;
	var curIdRanks = cur._idRanks || null;
	var storedOrderRaw = Array.isArray(storedFp._order) ? storedFp._order : Object.keys(storedFp);
	var curOrderRaw = Array.isArray(cur._order) ? cur._order : Object.keys(cur);
	var partsByOldId = {};
	var partsByCurId = {};
	var existingOrder = [];
	var i;
	for (i = 0; i < curOrderRaw.length; i++) {
		var cid = curOrderRaw[i];
		if (!Object.prototype.hasOwnProperty.call(cur, cid) || !Object.prototype.hasOwnProperty.call(storedFp, cid)) continue;
		var cp = String(cur[cid] || '').split('.');
		var sp = String(storedFp[cid] || '').split('.');
		if (cp.length !== slotCount || sp.length !== slotCount) continue;
		partsByCurId[cid] = cp;
		partsByOldId[cid] = sp;
	}
	for (i = 0; i < storedOrderRaw.length; i++) {
		var oid = storedOrderRaw[i];
		if (partsByOldId[oid]) existingOrder.push(oid);
	}
	var pairs = [];
	var pos = 0;
	for (i = 0; i < curOrderRaw.length; i++) {
		var id = curOrderRaw[i];
		if (!partsByCurId[id]) continue;
		pairs.push({
			id: id,
			oldIdAtPos: existingOrder[pos++],
			oldParts: partsByOldId[id],
			newParts: partsByCurId[id]
		});
	}
	var anchored = pairs.length;
	var maxHeld = 0;
	var maxCandidate = 0;
	for (var f = 0; f < slotCount; f++) {
		var changedCount = 0;
		var oldCounts = {};
		var newVals = [];
		var newRanks = [];
		var changedIdx = [];
		for (i = 0; i < pairs.length; i++) {
			var oldVal = pairs[i].oldParts[f];
			var newVal = pairs[i].newParts[f];
			if (oldVal === '-' || newVal === '-' || oldVal === newVal) continue;
			changedCount++;
			var oldKey = 'h:' + oldVal;
			oldCounts[oldKey] = (oldCounts[oldKey] || 0) + 1;
			newVals.push(newVal);
			changedIdx.push(i);
			if (curRanks && curRanks[pairs[i].id]) newRanks.push(curRanks[pairs[i].id][f]);
		}
		if (!changedCount) continue;
		// Set test (blanks included): a sort reshuffles the changed rows' own
		// multiset (including blanks); Status chains and genuine edits change counts.
		var nonBlankMoved = 0;
		var distinctMoved = {};
		var distinctCount = 0;
		var sameMultiset = true;
		for (var j = 0; j < newVals.length; j++) {
			var v = newVals[j];
			var key = 'h:' + v;
			if (!oldCounts[key]) {
				sameMultiset = false;
				break;
			}
			oldCounts[key]--;
			if (v !== '') {
				nonBlankMoved++;
				if (!distinctMoved[key]) {
					distinctMoved[key] = true;
					distinctCount++;
				}
			}
		}
		if (!sameMultiset) continue;
		var changedAtPosField = 0;
		for (var fpIdx = 0; fpIdx < changedIdx.length; fpIdx++) {
			var chPos = changedIdx[fpIdx];
			var atPosF = partsByOldId[pairs[chPos].oldIdAtPos];
			if (atPosF && atPosF[f] !== pairs[chPos].newParts[f]) changedAtPosField++;
		}
		var fieldSorted = changedAtPosField >= 2 && (!curRanks || emailsRanksSorted_(newRanks));
		if (!emailsMeetsMovedThreshold_(nonBlankMoved, distinctCount)) {
			if (fieldSorted && nonBlankMoved > maxCandidate) maxCandidate = nonBlankMoved;
			continue;
		}
		var hasSortEvidence = emailsIsBulkMoveHold_(nonBlankMoved) || fieldSorted;
		if (!hasSortEvidence && curRanks) {
			var allMovedId = changedIdx.every(function (p) { return pairs[p].oldIdAtPos !== pairs[p].id; });
			if (allMovedId) {
				if (curIdRanks && changedIdx.length >= EMAILS_SORT_GUARD.minDistinct) {
					var idRanksList = changedIdx.map(function (p) { return curIdRanks[pairs[p].id]; });
					if (emailsRanksSorted_(idRanksList)) hasSortEvidence = true;
				}
				if (!hasSortEvidence) {
					for (var g = 0; g < slotCount; g++) {
						if (g === f) continue;
						var missingOther = false;
						var distinctOther = {};
						var distinctOtherCount = 0;
						var changedAtPos = 0;
						var otherRanks = [];
						for (var cIdx = 0; cIdx < changedIdx.length; cIdx++) {
							var pIdx = changedIdx[cIdx];
							var oldAtPosParts = partsByOldId[pairs[pIdx].oldIdAtPos];
							var gOld = oldAtPosParts ? oldAtPosParts[g] : '-';
							var gNew = pairs[pIdx].newParts[g];
							var gOldById = pairs[pIdx].oldParts[g];
							if (gOld === '-' || gNew === '-' || gOldById === '-') {
								missingOther = true;
								break;
							}
							if (gOld !== gNew) changedAtPos++;
							if (gNew !== '') {
								var gk = 'h:' + gNew;
								if (!distinctOther[gk]) {
									distinctOther[gk] = true;
									distinctOtherCount++;
								}
							}
							otherRanks.push(curRanks[pairs[pIdx].id] ? curRanks[pairs[pIdx].id][g] : 0);
						}
						if (
							!missingOther &&
							distinctOtherCount >= EMAILS_SORT_GUARD.minDistinct &&
							changedAtPos >= 2 &&
							emailsRanksSorted_(otherRanks)
						) {
							hasSortEvidence = true;
							break;
						}
					}
				}
			}
		}
		if (hasSortEvidence && nonBlankMoved > maxHeld) maxHeld = nonBlankMoved;
	}
	var hold = maxHeld >= EMAILS_SORT_GUARD.minRows;
	return { hold: hold, firstRun: false, changed: hold ? maxHeld : maxCandidate, anchored: anchored };
}

/**
 * Compares the stored People fingerprint against the current read's fingerprint.
 */
function emailsCheckPeopleSort(storedFp, currentFp) {
	return emailsCheckTabSort_(storedFp, currentFp, 5);
}

/**
 * Compares the stored Shifts fingerprint against the current read's fingerprint.
 */
function emailsCheckShiftsSort(storedFp, currentFp) {
	return emailsCheckTabSort_(storedFp, currentFp, 7);
}

/**
 * Compares the stored Sheet log fingerprint against the current read's fingerprint.
 */
function emailsCheckSheetLogSort(storedFp, currentFp) {
	return emailsCheckTabSort_(storedFp, currentFp, 6);
}

/* ---------- Never send twice ---------- */

var EMAILS_SENDING_PREFIX = 'emailsSending:';

/** The Shifts columns that decide an email, 0-based: a row whose shown text changed in any of them is planned again. */
function emailsShiftCompareCols(headerRow) {
	var c = emailsShiftColumns(headerRow);
	var id = (headerRow || []).map(emailsNorm_).indexOf('id');
	return [id, c.date, c.start, c.end, c.time, c.location, c.volunteer, c.status, c.sent].filter(function (i) { return i >= 0; });
}

/* ---------- Test email requests (hidden "Test emails" tab) ---------- */

var EMAILS_TEST_TAB = 'Test emails';
var EMAILS_TEST_MAX_ADDRESSES = 5;
var EMAILS_TEST_MAX_LIST = 20;
var EMAILS_TEST_DAILY_LIMIT = 30;
var EMAILS_TEST_MAX_AGE_MS = 60 * 60 * 1000;
/** The app's clock and the script's can differ a little, so a request just ahead of now still counts. */
var EMAILS_TEST_CLOCK_SLACK_MS = 2 * 60 * 1000;
var EMAILS_TEST_DAILY_PROP = 'emailsTestDailyCount';
var EMAILS_PLAIN_ADDR_RE = /^[^\s@,;<>"'()\\]+@(?:[^\s@,;<>"'()\\.]+\.)+[^\s@,;<>"'()\\.]{2,}$/;

var EMAILS_TEST_HEADERS = {
	id: 'ID',
	askedAt: 'Asked at',
	askedBy: 'Asked by',
	email: 'Email',
	how: 'How',
	to: 'To',
	subject: 'Subject',
	content: 'Content',
	result: 'Result',
	doneAt: 'Done at',
	testName: 'Test name',
	testAddress: 'Test address'
};

/**
 * Renders one test email using EMAILS_EXAMPLE_VALUES (welcome through fillWelcome,
 * all others through emailsRender). Shared by Test draft and Test emails requests.
 * Returns { subject, body, html } with subject prefixed by "Test: ", or null when
 * the wording is blank or cannot be filled in.
 */
function emailsRenderTestMail(kindKey, subject, body) {
	var k = emailsNorm_(kindKey);
	var subj = emailsText_(subject);
	var text = emailsText_(body);
	if (!subj.trim() || !text.trim()) return null;
	var mail = null;
	if (k === 'welcome') {
		if (typeof fillWelcome !== 'function') return null;
		mail = fillWelcome(subj, text, {
			name: EMAILS_EXAMPLE_VALUES['first name'],
			link: EMAILS_EXAMPLE_VALUES['your link']
		});
	} else {
		mail = emailsRender(subj, text, EMAILS_EXAMPLE_VALUES);
	}
	if (!mail || !emailsTrim_(mail.subject) || !emailsTrim_(mail.body)) return null;
	return {
		subject: 'Test: ' + mail.subject,
		body: mail.body,
		html: mail.html
	};
}

/** 0-based columns of the Test emails tab, found by heading. */
function emailsTestColumns(headerRow) {
	var c = emailsColumns_(headerRow, EMAILS_TEST_HEADERS);
	c.missing = ['id', 'askedAt', 'email', 'how', 'to', 'subject', 'content', 'result', 'doneAt', 'testAddress']
		.filter(function (k) { return c[k] < 0; })
		.map(function (k) { return EMAILS_TEST_HEADERS[k]; });
	return c;
}

/** True when `addr` is a single plain email address with no display name or separators. */
function emailsIsPlainAddress(addr) {
	return EMAILS_PLAIN_ADDR_RE.test(emailsTrim_(addr));
}

/**
 * Reads the allowed test address set from the Test address column (row 2 down,
 * at most 20 non-blank entries). Returns a map of normalized address -> true.
 */
function emailsReadTestList(grid, cols) {
	var out = {};
	if (!grid || !cols || cols.testAddress < 0) return out;
	var count = 0;
	for (var r = 1; r < grid.length && count < EMAILS_TEST_MAX_LIST; r++) {
		var raw = emailsTrim_((grid[r] || [])[cols.testAddress]);
		if (!raw) continue;
		count++;
		if (emailsIsPlainAddress(raw)) out[emailsNorm_(raw)] = true;
	}
	return out;
}

/** Parses an ISO UTC timestamp (or Date object) into epoch ms, or null if unreadable. */
function emailsParseTestAskedAt(raw) {
	if (Object.prototype.toString.call(raw) === '[object Date]') {
		var ms = raw.getTime();
		return isNaN(ms) ? null : ms;
	}
	var s = emailsTrim_(raw);
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)) return null;
	var parsed = Date.parse(s);
	return isNaN(parsed) ? null : parsed;
}

/** Reads today's test email count from a stored Script Property value ("yyyy-MM-dd|count"). */
function emailsParseDailyCount(raw, todayEastern) {
	var s = emailsTrim_(raw);
	var m = /^(\d{4}-\d{2}-\d{2})\|(\d+)$/.exec(s);
	if (!m || m[1] !== todayEastern) return 0;
	return Number(m[2]);
}

function emailsFormatDailyCount(todayEastern, count) {
	return todayEastern + '|' + String(count);
}

/**
 * Evaluates one row on the Test emails tab. Pure.
 * Returns { act: 'skip' } | { act: 'recover', result } | { act: 'reject', result } |
 * { act: 'send', mode, recipients, mail }.
 */
function emailsCheckTestRequest(req, opts) {
	if (!req || emailsBlank_(req.id)) return { act: 'skip' };
	if (emailsNorm_(req.result) === 'sending') {
		return { act: 'recover', result: 'Not sure: check the inbox' };
	}
	if (!emailsBlank_(req.result)) return { act: 'skip' };

	var askedMs = emailsParseTestAskedAt(req.askedAt);
	if (askedMs === null || askedMs - opts.nowMs > EMAILS_TEST_CLOCK_SLACK_MS) {
		return { act: 'reject', result: 'Not sent: bad time' };
	}
	if (opts.nowMs - askedMs >= EMAILS_TEST_MAX_AGE_MS) {
		return { act: 'reject', result: 'Not sent: too old' };
	}

	var howNorm = emailsNorm_(req.how);
	var mode = howNorm === 'send' ? 'send' : howNorm === 'draft' ? 'draft' : '';
	if (!mode) {
		return { act: 'reject', result: 'Not sent: choose Send or Draft' };
	}

	var rawTo = emailsTrim_(req.to);
	if (!rawTo) {
		return { act: 'reject', result: 'Not sent: address not on the test list' };
	}
	var parts = rawTo.split(',').map(emailsTrim_);
	var allowedList = opts.allowedList || {};
	var seen = {};
	var recipients = [];
	for (var i = 0; i < parts.length; i++) {
		var addr = parts[i];
		var normAddr = emailsNorm_(addr);
		if (!addr || !emailsIsPlainAddress(addr) || !allowedList[normAddr] || !mailAllowed(opts.gate, addr)) {
			return { act: 'reject', result: 'Not sent: address not on the test list' };
		}
		if (!seen[normAddr]) {
			seen[normAddr] = true;
			recipients.push(addr);
		}
	}
	if (parts.length > EMAILS_TEST_MAX_ADDRESSES || recipients.length > EMAILS_TEST_MAX_ADDRESSES) {
		return { act: 'reject', result: 'Not sent: too many addresses' };
	}
	if ((opts.usedToday || 0) + recipients.length > EMAILS_TEST_DAILY_LIMIT) {
		return { act: 'reject', result: 'Not sent: daily limit' };
	}

	var mail = emailsRenderTestMail(req.email, req.subject, req.content);
	if (!mail) {
		return { act: 'reject', result: 'Not sent: the wording could not be filled in' };
	}
	return { act: 'send', mode: mode, recipients: recipients, mail: mail };
}
