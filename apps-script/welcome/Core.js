/**
 * The Welcome email's plain rules: no Google calls, so Node tests can run this file.
 * Apps Script shares one global scope across a project's files, so there is no
 * import or export here; Main.js calls these functions by name.
 *
 * Spec: docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * The fill-in and [bracketed] line rules match the app's renderTemplate and compose
 * (src/lib/schedule/templates.ts and src/lib/schedule/messages.ts).
 */

/** The fill-ins the Welcome email may use, and the one it must use. */
var WELCOME_FILL_INS = ['first name', 'your link'];
var WELCOME_MUST = 'your link';

/** People's headers the script reads, by their text. */
var WELCOME_HEADERS = {
	name: 'Name',
	email: 'Email',
	onboarded: 'Onboarded',
	link: 'Web app link',
	stamp: 'Welcome email sent'
};

var WELCOME_FILL = /\{([^{}]*)\}/g;
var WELCOME_BRACKETED = /\[[^\]]*\]/;

function welcomeNorm_(c) {
	return String(c == null ? '' : c).trim().toLowerCase();
}

/** A template cell as the app reads it: carriage returns out, each line's end trimmed. */
function welcomeText_(c) {
	return String(c == null ? '' : c)
		.replace(/\r/g, '')
		.split('\n')
		.map(function (l) { return l.replace(/\s+$/, ''); })
		.join('\n');
}

function welcomeFillNames_(text) {
	var out = [];
	var re = new RegExp(WELCOME_FILL.source, 'g');
	var m;
	while ((m = re.exec(text)) !== null) out.push(welcomeNorm_(m[1]));
	return out;
}

/** 'off', 'draft' or 'send'. Case and spaces ignored; anything else is off. */
function welcomeMode(text) {
	var t = welcomeNorm_(text);
	return t === 'draft' || t === 'send' ? t : 'off';
}

/**
 * The welcome rows from Email templates' values: a row is found by its key in
 * column A, its value is in column C, and other rows are ignored. The first row
 * with a key wins, as in the app.
 */
function readTemplateRows(grid) {
	var rows = grid || [];
	function value(key) {
		for (var i = 0; i < rows.length; i++) {
			var cells = rows[i] || [];
			if (welcomeNorm_(cells[0]) === key) return cells[2];
		}
		return undefined;
	}
	var from = value('welcome from');
	return {
		subject: welcomeText_(value('welcome subject')),
		body: welcomeText_(value('welcome email')),
		mode: welcomeMode(value('welcome mode')),
		sendAs: String(value('send as') == null ? '' : value('send as')).trim(),
		from: from === undefined || from === '' ? null : from
	};
}

/**
 * What is wrong with the subject and body, as a list; empty when they are fine.
 * Each problem is { kind, fillIn?, words }: kind is 'blank', 'unknown' or 'needs'.
 */
function checkTemplate(subject, body) {
	var s = String(subject == null ? '' : subject);
	var b = String(body == null ? '' : body);
	var problems = [];
	if (!s.trim() || !b.trim()) {
		problems.push({ kind: 'blank', words: 'The welcome subject or the welcome email is blank.' });
		return problems;
	}
	var used = welcomeFillNames_(s).concat(welcomeFillNames_(b));
	var seen = {};
	used.forEach(function (n) {
		if (WELCOME_FILL_INS.indexOf(n) < 0 && !seen[n]) {
			seen[n] = true;
			problems.push({ kind: 'unknown', fillIn: n, words: 'The Welcome email uses a fill-in it cannot fill: {' + n + '}.' });
		}
	});
	var left = (s + '\n' + b).replace(new RegExp(WELCOME_FILL.source, 'g'), '');
	var brace = left.match(/[{}]/);
	if (brace) {
		problems.push({ kind: 'unknown', fillIn: brace[0], words: 'The Welcome email has a stray curly bracket.' });
	}
	if (used.indexOf(WELCOME_MUST) < 0) {
		problems.push({ kind: 'needs', fillIn: WELCOME_MUST, words: 'The Welcome email is missing {your link}.' });
	}
	return problems;
}

/** The first word of a name, or "there" when the name is blank, as the app does. */
function welcomeFirstName_(name) {
	return String(name == null ? '' : name).trim().split(/\s+/)[0] || 'there';
}

/**
 * The subject and body with {first name} and {your link} put in, in one pass.
 * A line in [square brackets] is held out, and a line whose fill-in has no value
 * is left out; then no two blank lines in a row and no blank line at either end.
 * `person` is { name, link }.
 */
function fillWelcome(subject, body, person) {
	var p = person || {};
	var values = {
		'first name': welcomeFirstName_(p.name),
		'your link': String(p.link == null ? '' : p.link).trim()
	};
	function has(n) {
		return Object.prototype.hasOwnProperty.call(values, n) && values[n] !== '';
	}
	function fill(text) {
		return text.replace(new RegExp(WELCOME_FILL.source, 'g'), function (_all, name) {
			var n = welcomeNorm_(name);
			return Object.prototype.hasOwnProperty.call(values, n) ? values[n] : '';
		});
	}
	var kept = [];
	welcomeText_(body).split('\n').forEach(function (raw) {
		if (WELCOME_BRACKETED.test(raw)) return;
		if (welcomeFillNames_(raw).some(function (n) { return !has(n); })) return;
		fill(raw).split('\n').forEach(function (line) {
			if (line === '' && (kept.length === 0 || kept[kept.length - 1] === '')) return;
			kept.push(line);
		});
	});
	while (kept.length && kept[kept.length - 1] === '') kept.pop();
	return {
		subject: fill(welcomeText_(subject)).replace(/\s+/g, ' ').trim(),
		body: kept.join('\n')
	};
}

/**
 * Where each column People needs is, by header text (trimmed, case ignored).
 * Returns { name, email, onboarded, link, stamp } as 0-based indexes, or -1,
 * and `missing`: the headers not found.
 */
function findColumns(headerRow) {
	var heads = (headerRow || []).map(welcomeNorm_);
	var out = { missing: [] };
	Object.keys(WELCOME_HEADERS).forEach(function (k) {
		var i = heads.indexOf(welcomeNorm_(WELCOME_HEADERS[k]));
		out[k] = i;
		if (i < 0) out.missing.push(WELCOME_HEADERS[k]);
	});
	return out;
}

var WELCOME_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function welcomePad_(n) {
	return (n < 10 ? '0' : '') + n;
}

function welcomeYmd_(y, m, d) {
	if (y < 100) y += 2000;
	var t = new Date(Date.UTC(y, m - 1, d));
	if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
	return y + '-' + welcomePad_(m) + '-' + welcomePad_(d);
}

/**
 * A cell's calendar day as 'YYYY-MM-DD', or null when it is not a date.
 * A Date (what Apps Script's getValues gives for a date cell) is read in the
 * script's time zone; text may be 2026-12-07, 12/7/2026, 12/7/26 or Dec 7, 2026.
 */
function welcomeDay(value) {
	if (value instanceof Date || Object.prototype.toString.call(value) === '[object Date]') {
		if (isNaN(value.getTime())) return null;
		return welcomeYmd_(value.getFullYear(), value.getMonth() + 1, value.getDate());
	}
	if (typeof value !== 'string') return null;
	var t = value.trim();
	var m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
	if (m) return welcomeYmd_(+m[1], +m[2], +m[3]);
	m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s.*)?$/);
	if (m) return welcomeYmd_(+m[3], +m[1], +m[2]);
	m = t.match(/^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
	if (m) {
		var month = WELCOME_MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
		if (month >= 0) return welcomeYmd_(+m[3], month + 1, +m[2]);
	}
	return null;
}

function welcomeBlank_(c) {
	return String(c == null ? '' : c).trim() === '';
}

/**
 * What to do with each People row (data rows, no header): 'send' (draft or send
 * the email), 'no-email' (stamp Not sent: no email) or 'skip' (leave it alone).
 * `fromDate` is the welcome from cell (a Date or text). With no readable
 * `fromDate`, every row is skipped. `stampFormulas`, when given, holds each
 * row's formula in Welcome email sent: a row with a formula there is skipped.
 */
function dueRows(rows, columns, fromDate, stampFormulas) {
	var from = welcomeDay(fromDate);
	return (rows || []).map(function (cells, i) {
		cells = cells || [];
		if (!from) return 'skip';
		if (stampFormulas && !welcomeBlank_(stampFormulas[i])) return 'skip';
		var day = welcomeDay(cells[columns.onboarded]);
		if (!day || day < from) return 'skip';
		if (!welcomeBlank_(cells[columns.stamp])) return 'skip';
		if (welcomeBlank_(cells[columns.link])) return 'skip';
		if (welcomeBlank_(cells[columns.email])) return 'no-email';
		return 'send';
	});
}

/** The stamp for Welcome email sent: result is 'sent', 'drafted' or 'no-email'. */
function stampFor(result, isoDate) {
	if (result === 'sent') return 'Sent ' + isoDate;
	if (result === 'drafted') return 'Drafted ' + isoDate;
	if (result === 'no-email') return 'Not sent: no email';
	throw new Error('Unknown result for a stamp');
}
