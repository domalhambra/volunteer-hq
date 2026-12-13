/**
 * The Welcome email's plain rules and shared Email Status helpers: no Google
 * calls, so Node tests can run this file. Apps Script shares one global scope
 * across a project's files, so there is no import or export here; Main.js
 * calls these functions by name.
 *
 * Specs:
 * - docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * - docs/superpowers/specs/2026-12-09-email-status-column-design.md
 * The fill-in and [bracketed] line rules match the app's renderTemplate and compose
 * (src/lib/schedule/templates.ts and src/lib/schedule/messages.ts).
 */

/** The fill-ins the Welcome email may use, and the one it must use. */
var WELCOME_FILL_INS = ['first name', 'your link'];
var WELCOME_MUST = 'your link';

var EMAIL_STATUS_HEADER = 'Email Status';
var WELCOME_STAMP_HEADER_OLD = 'Welcome email sent';

/** People's headers the script reads, by their text. */
var WELCOME_HEADERS = {
	name: 'Name',
	email: 'Email',
	status: 'Status',
	link: 'Web app link',
	stamp: EMAIL_STATUS_HEADER
};

/**
 * Email Status dropdown chips in pipeline order (Email templates tab numbers),
 * plus the non-send status chips. Shared with future email scripts.
 */
var EMAIL_STATUS_CHIPS = [
	'1 Onboarding form',
	'4 Booked',
	'6 Reminder',
	'8 How did it go',
	'Shift changed',
	'Spot opened',
	'Scheduling link',
	'Welcome',
	'Already onboarded',
	'Not sent: no email',
	'skip'
];

/** Non-Welcome email chips that leave a row open for the Welcome email. */
var EMAIL_STATUS_OTHER_CHIPS = [
	'1 Onboarding form',
	'4 Booked',
	'6 Reminder',
	'8 How did it go',
	'Shift changed',
	'Spot opened',
	'Scheduling link'
];

var WELCOME_CHIP = 'Welcome';
var WELCOME_NO_EMAIL_CHIP = 'Not sent: no email';
var WELCOME_SKIP_CHIP = 'skip';

/** The Status that makes a row due, and the chip the one-time baseline writes. */
var WELCOME_STATUS = 'onboarding call done';
var WELCOME_BASELINE_STAMP = 'Already onboarded';

var WELCOME_FILL = /\{([^{}]*)\}/g;
var WELCOME_BRACKETED = /\[[^\]]*\]/;
var WELCOME_SENT_STAMP_RE = /^sent\s+(\d{4}-\d{2}-\d{2})$/i;
var WELCOME_DRAFTED_STAMP_RE = /^drafted\s+(\d{4}-\d{2}-\d{2})$/i;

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
	return {
		subject: welcomeText_(value('welcome subject')),
		body: welcomeText_(value('welcome email')),
		mode: welcomeMode(value('welcome mode')),
		sendAs: String(value('send as') == null ? '' : value('send as')).trim(),
		fromAddress: String(value('from address') == null ? '' : value('from address')).trim()
	};
}

/** True when `fromAddress` is blank, equals `me`, or is one of the account's send-as aliases (Main.js reads them). */
function welcomeFromOk(fromAddress, me, aliases) {
	var target = welcomeNorm_(fromAddress);
	if (!target) return true;
	if (me && target === welcomeNorm_(me)) return true;
	return (aliases || []).some(function (a) { return welcomeNorm_(a) === target; });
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
 * For `stamp`, accepts Email Status first, else Welcome email sent.
 * Returns { name, email, status, link, stamp } as 0-based indexes, or -1,
 * and `missing`: the headers not found.
 */
function findColumns(headerRow) {
	var heads = (headerRow || []).map(welcomeNorm_);
	var out = { missing: [] };
	Object.keys(WELCOME_HEADERS).forEach(function (k) {
		var i = heads.indexOf(welcomeNorm_(WELCOME_HEADERS[k]));
		if (k === 'stamp' && i < 0) {
			i = heads.indexOf(welcomeNorm_(WELCOME_STAMP_HEADER_OLD));
		}
		out[k] = i;
		if (i < 0) out.missing.push(WELCOME_HEADERS[k]);
	});
	return out;
}

function welcomeBlank_(c) {
	return String(c == null ? '' : c).trim() === '';
}

/** Whether a row's Status is Onboarding call done: trimmed, case and inner spaces ignored. */
function welcomeCallDone_(c) {
	return welcomeNorm_(c).replace(/\s+/g, ' ') === WELCOME_STATUS;
}

/**
 * Adds `chip` once to a comma-and-space separated Email Status cell value,
 * keeping existing chips and entries in their current order. Pure.
 */
function addEmailChip(cellText, chip) {
	var rawChip = String(chip == null ? '' : chip).trim();
	var parts = String(cellText == null ? '' : cellText)
		.split(',')
		.map(function (s) { return s.trim(); })
		.filter(function (s) { return s !== ''; });
	var out = [];
	var seen = {};
	parts.forEach(function (p) {
		var norm = welcomeNorm_(p);
		if (!seen[norm]) {
			seen[norm] = true;
			out.push(p);
		}
	});
	if (rawChip) {
		var target = welcomeNorm_(rawChip);
		if (!seen[target]) out.push(rawChip);
	}
	return out.join(', ');
}

/**
 * Appends a dated entry line to an Email Status cell note if that line is not
 * already present, preserving any existing lines in order. Pure.
 */
function addEmailNote(noteText, entry) {
	var line = String(entry == null ? '' : entry).trim();
	var lines = welcomeText_(noteText).split('\n');
	while (lines.length && lines[0].trim() === '') lines.shift();
	while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
	if (!line) return lines.join('\n');
	var target = welcomeNorm_(line);
	var seen = lines.some(function (l) { return welcomeNorm_(l) === target; });
	if (!seen) lines.push(line);
	return lines.join('\n');
}

/**
 * True when Email Status is blank or holds only other known non-Welcome email
 * chips, so the Welcome email has not been sent, drafted, skipped, or blocked.
 */
function welcomeOpen_(cellText) {
	if (welcomeBlank_(cellText)) return true;
	var otherSet = EMAIL_STATUS_OTHER_CHIPS.map(welcomeNorm_);
	var parts = String(cellText).split(',').map(welcomeNorm_).filter(function (s) { return s !== ''; });
	return parts.length > 0 && parts.every(function (p) { return otherSet.indexOf(p) >= 0; });
}

/**
 * What to do with each People row (data rows, no header): 'send' (draft or send
 * the email), 'no-email' (write Not sent: no email) or 'skip' (leave it alone).
 * A row is due when its Status is Onboarding call done, Email Status has no
 * Welcome chip or stop token (blank or other email chips only) and Web app link
 * is filled. `stampFormulas`, when given, holds each row's formula in that
 * column: a row with a formula there is skipped.
 */
function dueRows(rows, columns, stampFormulas) {
	return (rows || []).map(function (cells, i) {
		cells = cells || [];
		if (stampFormulas && !welcomeBlank_(stampFormulas[i])) return 'skip';
		if (!welcomeCallDone_(cells[columns.status])) return 'skip';
		if (!welcomeOpen_(cells[columns.stamp])) return 'skip';
		if (welcomeBlank_(cells[columns.link])) return 'skip';
		if (welcomeBlank_(cells[columns.email])) return 'no-email';
		return 'send';
	});
}

/**
 * The one-time baseline: true for each row (data rows, no header) whose Status is
 * Onboarding call done and whose Email Status is open for Welcome with no formula.
 * Those rows get WELCOME_BASELINE_STAMP and no email. Link and email do not matter.
 */
function baselineRows(rows, columns, stampFormulas) {
	return (rows || []).map(function (cells, i) {
		cells = cells || [];
		if (stampFormulas && !welcomeBlank_(stampFormulas[i])) return false;
		return welcomeCallDone_(cells[columns.status]) && welcomeOpen_(cells[columns.stamp]);
	});
}

/** The Email Status chip for a Welcome run: result is 'sent', 'drafted' or 'no-email'. */
function welcomeChipFor(result) {
	if (result === 'sent' || result === 'drafted') return WELCOME_CHIP;
	if (result === 'no-email') return WELCOME_NO_EMAIL_CHIP;
	throw new Error('Unknown result for a chip');
}

/** The cell note line for a Welcome run: result is 'sent', 'drafted' or 'no-email'. */
function welcomeNoteFor(result, isoDate) {
	if (result === 'sent') return 'Welcome sent ' + isoDate;
	if (result === 'drafted') return 'Welcome drafted ' + isoDate;
	if (result === 'no-email') return '';
	throw new Error('Unknown result for a note');
}

/**
 * Converts one existing Welcome email sent / Email Status cell into its chip
 * value and dated cell note. Pure.
 * Returns { kind, value, note, changedValue, changedNote }.
 */
function migrateStamp(cellValue, noteValue, formulaValue) {
	var note = String(noteValue == null ? '' : noteValue);
	if (!welcomeBlank_(formulaValue)) {
		return { kind: 'formula', value: String(cellValue == null ? '' : cellValue), note: note, changedValue: false, changedNote: false };
	}
	var raw = String(cellValue == null ? '' : cellValue);
	var trimmed = raw.trim();
	if (trimmed === '') {
		return { kind: 'blank', value: '', note: note, changedValue: false, changedNote: false };
	}
	var mSent = trimmed.match(WELCOME_SENT_STAMP_RE);
	if (mSent) {
		var nextSentNote = addEmailNote(note, welcomeNoteFor('sent', mSent[1]));
		return {
			kind: 'sent',
			value: WELCOME_CHIP,
			note: nextSentNote,
			changedValue: raw !== WELCOME_CHIP,
			changedNote: nextSentNote !== note
		};
	}
	var mDrafted = trimmed.match(WELCOME_DRAFTED_STAMP_RE);
	if (mDrafted) {
		var nextDraftedNote = addEmailNote(note, welcomeNoteFor('drafted', mDrafted[1]));
		return {
			kind: 'drafted',
			value: WELCOME_CHIP,
			note: nextDraftedNote,
			changedValue: raw !== WELCOME_CHIP,
			changedNote: nextDraftedNote !== note
		};
	}
	var lower = welcomeNorm_(trimmed);
	if (lower === welcomeNorm_(WELCOME_NO_EMAIL_CHIP)) {
		return {
			kind: 'no-email',
			value: WELCOME_NO_EMAIL_CHIP,
			note: note,
			changedValue: raw !== WELCOME_NO_EMAIL_CHIP,
			changedNote: false
		};
	}
	if (lower === welcomeNorm_(WELCOME_BASELINE_STAMP)) {
		return {
			kind: 'already-onboarded',
			value: WELCOME_BASELINE_STAMP,
			note: note,
			changedValue: raw !== WELCOME_BASELINE_STAMP,
			changedNote: false
		};
	}
	if (lower === WELCOME_SKIP_CHIP) {
		return {
			kind: 'skip',
			value: WELCOME_SKIP_CHIP,
			note: note,
			changedValue: raw !== WELCOME_SKIP_CHIP,
			changedNote: false
		};
	}
	var chipSet = EMAIL_STATUS_CHIPS.map(welcomeNorm_);
	var parts = trimmed.split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
	if (parts.length > 0 && parts.every(function (p) { return chipSet.indexOf(welcomeNorm_(p)) >= 0; })) {
		return { kind: 'already-chips', value: raw, note: note, changedValue: false, changedNote: false };
	}
	return { kind: 'other', value: raw, note: note, changedValue: false, changedNote: false };
}

/**
 * Plans the one-time migration of People's Welcome email sent column to Email Status.
 * `rows` are data rows (no header). Returns { headerNeedsRename, counts, rows, otherRows }.
 */
function planEmailStatusMigration(headerRow, rows, stampCol, formulas, notes) {
	var headerText = String((headerRow && headerRow[stampCol]) == null ? '' : headerRow[stampCol]).trim();
	var counts = {
		total: (rows || []).length,
		sent: 0,
		drafted: 0,
		noEmail: 0,
		alreadyOnboarded: 0,
		skip: 0,
		alreadyChips: 0,
		blank: 0,
		formula: 0,
		other: 0
	};
	var otherRows = [];
	var countKey = {
		sent: 'sent',
		drafted: 'drafted',
		'no-email': 'noEmail',
		'already-onboarded': 'alreadyOnboarded',
		skip: 'skip',
		'already-chips': 'alreadyChips',
		blank: 'blank',
		formula: 'formula',
		other: 'other'
	};
	var plannedRows = (rows || []).map(function (cells, i) {
		var cell = cells ? cells[stampCol] : '';
		var formula = formulas ? formulas[i] : '';
		var note = notes ? notes[i] : '';
		var res = migrateStamp(cell, note, formula);
		counts[countKey[res.kind]]++;
		if (res.kind === 'other') otherRows.push(i + 2);
		return res;
	});
	return {
		headerNeedsRename: headerText !== EMAIL_STATUS_HEADER,
		counts: counts,
		rows: plannedRows,
		otherRows: otherRows
	};
}

var AUDIT_SETTINGS_TAB = 'Audit settings';
var LIVE_ID_KEY = 'liveSpreadsheetId';
var AUDIT_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * Reads allowed recipient addresses from column A of Audit settings (row 2 down),
 * trimmed and lowercased. Non-email cells such as notes are ignored.
 */
function readAllowedRecipients(grid) {
	var rows = grid || [];
	var out = [];
	for (var i = 1; i < rows.length; i++) {
		var addr = welcomeNorm_((rows[i] || [])[0]);
		if (AUDIT_EMAIL_RE.test(addr)) out.push(addr);
	}
	return out;
}

/**
 * True when this spreadsheet is live (liveId non-empty and matches spreadsheetId),
 * or every non-empty address in `to` (split on comma or semicolon, trimmed and
 * lowercased) is listed in `gate.allowed`. Empty `to` is false.
 */
function mailAllowed(gate, to) {
	var g = gate || {};
	var liveId = String(g.liveId == null ? '' : g.liveId).trim();
	var spreadsheetId = String(g.spreadsheetId == null ? '' : g.spreadsheetId).trim();
	if (liveId && liveId === spreadsheetId) return true;
	var parts = String(to == null ? '' : to)
		.split(/[,;]/)
		.map(welcomeNorm_)
		.filter(function (p) { return p !== ''; });
	if (!parts.length) return false;
	var allowed = (g.allowed || []).map(welcomeNorm_);
	return parts.every(function (p) { return allowed.indexOf(p) >= 0; });
}

/* ---------- People one-column sort guard ---------- */

/**
 * Suspected partial or one-column sort of the People tab: for each tracked
 * field (Name, Email, Phone, Web app link, Status), count rows whose value
 * changed to the old value of another changed row. Hold Welcome emails when
 * any field reaches `minRows`.
 */
var WELCOME_SORT_GUARD = { minRows: 3 };

/** Alert words used when the People sort guard holds a Welcome run. */
var WELCOME_SORT_HOLD_WORDS =
	'Welcome emails held: People looks sorted one column at a time. If you just did it, use Edit then Undo. Otherwise open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Nothing was sent.';

/** Script Properties prefix for chunked People fingerprints (shared with the shift-email script). */
var WELCOME_PEOPLE_FP_PREFIX = 'emailsPeopleFp:';

/** Max characters per Script Property chunk, well below Apps Script's 9 KB per-value limit. */
var WELCOME_PEOPLE_FP_CHUNK = 7500;

function welcomeTrim_(c) {
	return String(c == null ? '' : c).trim();
}

function welcomeKey_(c) {
	return welcomeNorm_(c).replace(/\s+/g, ' ');
}

function welcomePhoneNorm_(c) {
	var digits = String(c == null ? '' : c).replace(/\D/g, '');
	return digits.length === 11 && digits.charAt(0) === '1' ? digits.slice(1) : digits;
}

/**
 * Short 6-char lowercase hex hash (FNV-1a 32-bit folded to 24 bits). Pure JS
 * so Core.js needs no Apps Script calls; used only for change detection.
 */
function welcomeShortHash_(text) {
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

/** 0-based index of the hidden ID column on People, or -1 when missing. */
function welcomePeopleIdColumn(headerRow) {
	return (headerRow || []).map(welcomeNorm_).indexOf('id');
}

/**
 * Compact 5-field fingerprint of People per unique ID, byte-identical to
 * `emailsPeopleFingerprint`: `"<name>.<email>.<phone>.<link>.<status>"`,
 * where each slot is a 6-char hash, `""` when blank, or `"-"` when the column
 * is absent. Accepts a raw People grid (header row at index 0). Rows without an
 * ID, with a duplicate ID, or with a blank Name are skipped. Holds no cell values.
 */
function welcomePeopleFingerprint(grid) {
	var values = grid || [];
	var out = {};
	if (values.length < 2) return out;
	var heads = (values[0] || []).map(welcomeNorm_);
	var idCol = heads.indexOf('id');
	var nameCol = heads.indexOf('name');
	var emailCol = heads.indexOf('email');
	var phoneCol = heads.indexOf('phone');
	var linkCol = heads.indexOf('web app link');
	var statusCol = heads.indexOf('status');
	if (idCol < 0 || nameCol < 0) return out;
	var idCount = {};
	var i;
	for (i = 1; i < values.length; i++) {
		var seenId = welcomeTrim_((values[i] || [])[idCol]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(col, val) {
		if (col < 0) return '-';
		return val ? welcomeShortHash_(val) : '';
	}
	for (i = 1; i < values.length; i++) {
		var row = values[i] || [];
		var id = welcomeTrim_(row[idCol]);
		if (!id || idCount[id] !== 1) continue;
		var name = welcomeKey_(row[nameCol]);
		if (!name) continue;
		var email = emailCol >= 0 ? welcomeNorm_(row[emailCol]) : '';
		var phone = phoneCol >= 0 ? welcomePhoneNorm_(row[phoneCol]) : '';
		var link = linkCol >= 0 ? welcomeTrim_(row[linkCol]) : '';
		var status = statusCol >= 0 ? welcomeKey_(row[statusCol]) : '';
		out[id] = [
			slot(nameCol, name),
			slot(emailCol, email),
			slot(phoneCol, phone),
			slot(linkCol, link),
			slot(statusCol, status)
		].join('.');
	}
	return out;
}

/** Splits a fingerprint map into Script Property chunks each at most `maxBytes` characters. */
function welcomePackFingerprint(fp, maxBytes) {
	var limit = maxBytes || WELCOME_PEOPLE_FP_CHUNK;
	var keys = Object.keys(fp || {}).sort();
	var out = {};
	if (!keys.length) return out;
	var chunk = {};
	var chunkLen = 2;
	var chunkCount = 0;
	var index = 0;
	for (var i = 0; i < keys.length; i++) {
		var k = keys[i];
		var entry = JSON.stringify(k) + ':' + JSON.stringify(fp[k]);
		var add = (chunkCount > 0 ? 1 : 0) + entry.length;
		if (chunkCount > 0 && chunkLen + add > limit) {
			out[WELCOME_PEOPLE_FP_PREFIX + index] = JSON.stringify(chunk);
			index++;
			chunk = {};
			chunkLen = 2;
			chunkCount = 0;
			add = entry.length;
		}
		chunk[k] = fp[k];
		chunkLen += add;
		chunkCount++;
	}
	if (chunkCount > 0) out[WELCOME_PEOPLE_FP_PREFIX + index] = JSON.stringify(chunk);
	return out;
}

/** Reads chunked fingerprint properties back into one map, or null when none are stored yet. */
function welcomeUnpackFingerprint(props) {
	var all = props || {};
	var chunkKeys = Object.keys(all)
		.filter(function (k) { return k.indexOf(WELCOME_PEOPLE_FP_PREFIX) === 0; })
		.sort();
	if (!chunkKeys.length) return null;
	var out = {};
	var parsedAny = false;
	for (var i = 0; i < chunkKeys.length; i++) {
		try {
			var parsed = JSON.parse(all[chunkKeys[i]]);
			if (parsed && typeof parsed === 'object') {
				parsedAny = true;
				Object.keys(parsed).forEach(function (id) {
					if (typeof parsed[id] === 'string') out[id] = parsed[id];
				});
			}
		} catch (_err) {
			// Skip a corrupt chunk; if nothing parses, treat as first run.
		}
	}
	return parsedAny ? out : null;
}

/**
 * Compares the stored fingerprint against the current read's fingerprint.
 * On the first run (`storedFp == null`), returns `{ hold: false, firstRun: true }`.
 * Otherwise checks each of the 5 tracked fields for rows whose new non-blank
 * hash claims an old hash of a changed row in the same field (each old hash
 * once), and holds when that count reaches `WELCOME_SORT_GUARD.minRows` and is at least three
 * quarters of that field's changed rows.
 */
function welcomeCheckPeopleSort(storedFp, currentFp) {
	if (!storedFp) return { hold: false, firstRun: true, changed: 0, anchored: 0 };
	var cur = currentFp || {};
	var pairs = [];
	Object.keys(cur).forEach(function (id) {
		if (!Object.prototype.hasOwnProperty.call(storedFp, id)) return;
		var oldParts = String(storedFp[id] || '').split('.');
		var newParts = String(cur[id] || '').split('.');
		if (oldParts.length !== 5 || newParts.length !== 5) return;
		pairs.push({ oldParts: oldParts, newParts: newParts });
	});
	var anchored = pairs.length;
	var maxMoved = 0;
	for (var f = 0; f < 5; f++) {
		var changedCount = 0;
		var oldCounts = {};
		var newVals = [];
		for (var i = 0; i < pairs.length; i++) {
			var oldVal = pairs[i].oldParts[f];
			var newVal = pairs[i].newParts[f];
			if (oldVal === '-' || newVal === '-' || oldVal === newVal) continue;
			changedCount++;
			oldCounts['h:' + oldVal] = (oldCounts['h:' + oldVal] || 0) + 1;
			newVals.push(newVal);
		}
		// Multiset match: each old value can be claimed once. A sort moves the
		// changed rows' own values between them; real edits bring new values or
		// shift how many rows hold each value (a Status pipeline update).
		var moved = 0;
		for (var j = 0; j < newVals.length; j++) {
			var key = 'h:' + newVals[j];
			if (newVals[j] !== '' && oldCounts[key] > 0) {
				oldCounts[key]--;
				moved++;
			}
		}
		if (moved * 4 < changedCount * 3) continue;
		if (moved > maxMoved) maxMoved = moved;
	}
	var hold = maxMoved >= WELCOME_SORT_GUARD.minRows;
	return { hold: hold, firstRun: false, changed: maxMoved, anchored: anchored };
}
