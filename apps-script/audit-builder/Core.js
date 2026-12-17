/**
 * The audit copy builder's pure cleaning and safety rules: no Google calls,
 * so Node tests can run this file. Apps Script shares one global scope across
 * a project's files, so there is no import or export here; Main.js calls
 * these functions by name.
 *
 * Spec: docs/superpowers/specs/2026-12-11-test-copy-design.md (sections 5, 6.3).
 * Never log a cell value or a note.
 */

var AUDIT_CLEAN_TABS = [
	'People',
	'Shifts',
	'Places',
	'Availability',
	'Sheet log',
	'Onboarding form responses',
	'Onboarding Form responses',
	'Onboarding form log',
	'Priority data',
	'Home data',
	'Signups',
	'Phone & text signups',
	'Form responses (raw)',
	'Calendar data'
];

var AUDIT_KEEP_TABS = [
	'Home',
	'Problems',
	'Email templates',
	'Audit settings',
	'Address check',
	'Calendar',
	'Priorities',
	'Needs Attention',
	'Priority choices',
	'Developer Decoded'
];

/* Any tab whose name holds the word "backup" is a dated copy of another tab: clean it. */
var AUDIT_BACKUP_TAB_RE_ = /\bbackup\b/i;

/* Stand-ins the scrub writes into kept tabs. The phone passes phoneAllowed. */
var AUDIT_TEST_HOST = 'plateworks-volunteer-hq-audit.netlify.app';
var AUDIT_STAND_IN_EMAIL = 'organizer@example.com';
var AUDIT_STAND_IN_PHONE = '202-555-0100';
var AUDIT_STAND_IN_NAME = 'Made-up name';

// Order matters: a tab is filled after the tabs its dropdowns list from
// (Shifts Volunteer from People, Shifts Location from Places).
var AUDIT_FILL_TABS = [
	'People',
	'Places',
	'Shifts',
	'Availability',
	'Sheet log'
];

var AUDIT_SPILL_MARKERS_ = [
	'ARRAYFORMULA(',
	'FILTER(',
	'QUERY(',
	'MAP(',
	'BYROW(',
	'SORT(',
	'UNIQUE(',
	'={'
];

var AUDIT_IMPORT_MARKERS_ = [
	'IMPORTRANGE(',
	'IMPORTDATA(',
	'IMPORTXML(',
	'IMPORTHTML(',
	'IMPORTFEED('
];

var AUDIT_EMAIL_RE_ = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+/g;
var AUDIT_PHONE_RE_ = /(?<![\w])(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}(?![\w])/g;
var AUDIT_PHONE_ALLOWED_RE_ = /^\d{3}55501\d\d$/;

var AUDIT_RECIPIENT_TABS_ = [
	'Onboarding form responses',
	'Onboarding form log',
	'Audit settings'
];

/**
 * Formula views of People: Home, Problems and Needs Attention,
 * and backups of any tab. Their formulas list People rows, so the made-up
 * recipient row shows there by design. No script sends from these tabs.
 */
var AUDIT_RECIPIENT_VIEW_TABS_ = ['Home', 'Problems', 'Needs Attention'];

function auditRecipientMayShow_(tabName) {
	return AUDIT_RECIPIENT_TABS_.indexOf(tabName) >= 0 ||
		AUDIT_RECIPIENT_VIEW_TABS_.indexOf(tabName) >= 0 ||
		AUDIT_BACKUP_TAB_RE_.test(tabName);
}

var AUDIT_SEND_AS_TABS_ = [
	'Email templates',
	'Audit settings',
	'Priority data',
	'Onboarding form log'
];

/** Classifies workbook tab names into clean, keep, and unknown lists. */
function tabPlan(names) {
	var clean = [];
	var keep = [];
	var unknown = [];
	(names || []).forEach(function (name) {
		if (AUDIT_CLEAN_TABS.indexOf(name) >= 0 || AUDIT_BACKUP_TAB_RE_.test(String(name))) clean.push(name);
		else if (AUDIT_KEEP_TABS.indexOf(name) >= 0) keep.push(name);
		else unknown.push(name);
	});
	return { clean: clean, keep: keep, unknown: unknown };
}

/**
 * Columns a clean tab keeps by header: configuration typed beside data that
 * is cleared. Home data's Setting and Setting key hold the copy's settings
 * labels, not people, and the Value formulas beside them read them.
 */
var AUDIT_CLEAN_KEEP_HEADERS = {
	'Home data': ['Setting', 'Setting key']
};

/**
 * Returns the 0-based columns of `tabName` whose row 1 header is kept by
 * AUDIT_CLEAN_KEEP_HEADERS, so cellsToClear skips them like spilling columns.
 */
function keptCleanColumns(tabName, headerRow) {
	var keep = AUDIT_CLEAN_KEEP_HEADERS[tabName] || [];
	var want = {};
	keep.forEach(function (h) { want[String(h).trim().toLowerCase()] = true; });
	var cols = [];
	(headerRow || []).forEach(function (h, c) {
		if (want[String(h == null ? '' : h).trim().toLowerCase()]) cols.push(c);
	});
	return cols;
}

/** Minutes after midnight for "10am", "10:30am", "10:00 AM" or "12 PM"; null otherwise. */
function auditTimeMinutes_(text) {
	var m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\s*$/i.exec(String(text == null ? '' : text));
	if (!m) return null;
	var h = Number(m[1]) % 12;
	if (m[3].toLowerCase() === 'p') h += 12;
	return h * 60 + Number(m[2] || 0);
}

/**
 * Fits one made-up value to a column's dropdown or limit rule, so the copy
 * accepts it. `rule` is {type, values, strict}: type is list, checkbox,
 * number-gte, date-between or other; values holds the allowed options, the
 * minimum, or [min, max] as date serials. A rule that is not strict, a blank
 * value and type other leave the value as is. A list value is matched
 * exactly, then case-insensitively, then by part of a comma list, then by
 * time (nearest allowed slot), then true/false to a yes or no option, and
 * last falls back to the first option (blank when the list is empty).
 * Returns {value, changed}.
 */
function conformToRule(value, rule) {
	var same = { value: value, changed: false };
	if (!rule || !rule.strict || value === null || value === undefined || value === '') return same;
	var opts = rule.values || [];
	function out(v) { return { value: v, changed: v !== value }; }
	if (rule.type === 'checkbox') return out(value === true || /^(true|yes|y|1)$/i.test(String(value)));
	if (rule.type === 'number-gte') {
		var n = Number(value);
		var min = Number(opts[0]);
		return isNaN(n) || n < min ? out(min) : same;
	}
	if (rule.type === 'date-between') {
		var d = Number(value);
		if (isNaN(d)) return same;
		if (d < Number(opts[0])) return out(Number(opts[0]));
		if (d > Number(opts[1])) return out(Number(opts[1]));
		return same;
	}
	if (rule.type !== 'list') return same;
	var text = String(value).trim();
	var lower = text.toLowerCase();
	var i;
	for (i = 0; i < opts.length; i++) if (String(opts[i]) === text) return opts[i] === value ? same : out(opts[i]);
	for (i = 0; i < opts.length; i++) if (String(opts[i]).trim().toLowerCase() === lower) return out(opts[i]);
	if (text.indexOf(',') >= 0) {
		var parts = text.split(',');
		for (var p = 0; p < parts.length; p++) {
			var part = parts[p].trim().toLowerCase();
			for (i = 0; i < opts.length; i++) if (String(opts[i]).trim().toLowerCase() === part) return out(opts[i]);
		}
	}
	var mins = auditTimeMinutes_(text);
	if (mins !== null) {
		var best = null;
		var bestGap = Infinity;
		for (i = 0; i < opts.length; i++) {
			var om = auditTimeMinutes_(opts[i]);
			if (om === null) continue;
			var gap = Math.abs(om - mins);
			if (gap < bestGap) { bestGap = gap; best = opts[i]; }
		}
		if (best !== null) return out(best);
	}
	if (value === true || value === false) {
		var yes = value === true;
		for (i = 0; i < opts.length; i++) {
			var o = String(opts[i]).trim().toLowerCase();
			if (yes ? (o === 'yes' || o === 'y') : (o === 'no' || o === 'n')) return out(opts[i]);
		}
	}
	return out(opts.length ? opts[0] : '');
}

/**
 * Returns 0-based column indexes whose row 1 or row 2 formula spills down
 * the column. `formulaRows` holds row 1 and row 2 from `getFormulas()`.
 */
function spillingColumns(formulaRows) {
	var rows = formulaRows || [];
	var cols = {};
	var limit = Math.min(2, rows.length);
	for (var r = 0; r < limit; r++) {
		var row = rows[r] || [];
		for (var c = 0; c < row.length; c++) {
			var upper = String(row[c] == null ? '' : row[c]).toUpperCase();
			if (!upper) continue;
			for (var m = 0; m < AUDIT_SPILL_MARKERS_.length; m++) {
				if (upper.indexOf(AUDIT_SPILL_MARKERS_[m]) >= 0) {
					cols[c] = true;
					break;
				}
			}
		}
	}
	return Object.keys(cols)
		.map(function (k) { return Number(k); })
		.sort(function (a, b) { return a - b; });
}

/**
 * Lists non-formula cells from row 2 down to clear, skipping spilling columns.
 * Both `row` and `col` are 1-based sheet coordinates. Includes blank cells
 * that hold a note (`note: true`).
 */
function cellsToClear(values, formulas, notes, spilling) {
	var vRows = values || [];
	var fRows = formulas || [];
	var nRows = notes || [];
	var spillSet = {};
	(spilling || []).forEach(function (c) { spillSet[c] = true; });
	var maxRows = Math.max(vRows.length, fRows.length, nRows.length);
	var targets = [];
	for (var r = 1; r < maxRows; r++) {
		var vRow = vRows[r] || [];
		var fRow = fRows[r] || [];
		var nRow = nRows[r] || [];
		var maxCols = Math.max(vRow.length, fRow.length, nRow.length);
		for (var c = 0; c < maxCols; c++) {
			if (spillSet[c]) continue;
			var formula = String(fRow[c] == null ? '' : fRow[c]).trim();
			if (formula !== '') continue;
			var val = vRow[c];
			var hasVal = val !== '' && val !== null && val !== undefined;
			var note = String(nRow[c] == null ? '' : nRow[c]);
			var hasNote = note !== '';
			if (hasVal || hasNote) {
				targets.push({ row: r + 1, col: c + 1, note: hasNote });
			}
		}
	}
	return targets;
}

/** Extracts all email addresses found inside a cell value or note, lowercased. */
function findEmails(cell) {
	if (cell === null || cell === undefined) return [];
	var matches = String(cell).match(AUDIT_EMAIL_RE_);
	if (!matches) return [];
	return matches.map(function (m) { return m.toLowerCase(); });
}

/**
 * Extracts 10-digit North American phone numbers from a cell value or note,
 * including 10-digit numbers or 11-digit numbers starting with 1 stored as
 * numeric cells.
 */
function findPhones(cell) {
	if (cell === null || cell === undefined) return [];
	if (typeof cell === 'number') {
		if (Number.isInteger(cell) && cell > 0) {
			var numStr = String(cell);
			if (/^\d{10}$/.test(numStr) || /^1\d{10}$/.test(numStr)) {
				return [numStr.slice(-10)];
			}
		}
		return [];
	}
	var text = String(cell);
	var re = new RegExp(AUDIT_PHONE_RE_.source, 'g');
	var out = [];
	var m;
	while ((m = re.exec(text)) !== null) {
		var digits = m[0].replace(/\D/g, '');
		if (digits.length >= 10) out.push(digits.slice(-10));
	}
	return out;
}

/** True only for fictional 555-01xx phone numbers. */
function phoneAllowed(digits) {
	return AUDIT_PHONE_ALLOWED_RE_.test(String(digits == null ? '' : digits));
}

/** Normalizes a name or street address for hashing: trimmed, lowercased, single spaces. */
function nameKey(text) {
	return String(text == null ? '' : text).trim().toLowerCase().replace(/\s+/g, ' ');
}

function auditHasHash_(liveHashes, h) {
	if (!liveHashes) return false;
	if (typeof liveHashes.has === 'function') return liveHashes.has(h);
	return Boolean(liveHashes[h]);
}

function auditMatchesLiveHash_(text, liveHashes, hashFn) {
	if (typeof text !== 'string') return false;
	var whole = nameKey(text);
	if (!whole) return false;
	if (auditHasHash_(liveHashes, hashFn(whole))) return true;
	if (text.indexOf('\n') >= 0 || text.indexOf('\r') >= 0) {
		var lines = text.split(/\r?\n/);
		for (var i = 0; i < lines.length; i++) {
			var line = nameKey(lines[i]);
			if (line && auditHasHash_(liveHashes, hashFn(line))) return true;
		}
	}
	// A live name inside longer text ("<name>, Dec 6 afternoon"): every run of
	// two or three words, punctuation dropped, is checked against the hashes.
	var windows = auditWordWindows_(text);
	for (var w = 0; w < windows.length; w++) {
		if (auditHasHash_(liveHashes, hashFn(windows[w]))) return true;
	}
	return false;
}

/** Runs of two and three words in `text`, lower case, punctuation dropped. */
function auditWordWindows_(text) {
	var words = String(text == null ? '' : text).toLowerCase().match(/[a-z0-9\u00c0-\u024f'\-]+/g) || [];
	var out = [];
	for (var i = 0; i < words.length; i++) {
		if (i + 1 < words.length) out.push(words[i] + ' ' + words[i + 1]);
		if (i + 2 < words.length) out.push(words[i] + ' ' + words[i + 1] + ' ' + words[i + 2]);
	}
	return out;
}

/* Made-up stand-ins for Home's Settings team row: the Sheet log's Who delivers and Who collects lists read it. */
var AUDIT_TEAM_NAMES = ['Organizer Ash', 'Organizer Birch', 'Organizer Cedar', 'Organizer Dale', 'Organizer Elm', 'Organizer Fir'];

/**
 * Home's typed input that names people: the Signature counts block (each
 * source label and its Notes, between the Source header and the Total row,
 * except the Shifts row the template writes) and the Settings team row.
 * Returns the 0-based cells to change and the made-up value for each. Never
 * returns an old value. Empty when Home is already clean.
 */
function homeInputScrub(values) {
	var rows = values || [];
	var changes = [];
	var header = -1;
	var notesCol = -1;
	for (var r = 0; r < rows.length; r++) {
		var row = rows[r] || [];
		if (nameKey(row[0]) === 'source') {
			for (var c = 1; c < row.length; c++) {
				if (nameKey(row[c]) === 'notes') notesCol = c;
			}
			header = r;
			break;
		}
	}
	if (header >= 0) {
		var n = 0;
		for (var r2 = header + 1; r2 < rows.length; r2++) {
			var row2 = rows[r2] || [];
			var label = nameKey(row2[0]);
			if (label === 'total') break;
			if (label.indexOf('shifts (') === 0) continue;
			if (label !== '') {
				n++;
				var want = 'Made-up source ' + n;
				if (String(row2[0]) !== want) changes.push({ row: r2, col: 0, value: want });
			}
			if (notesCol >= 0 && String(row2[notesCol] == null ? '' : row2[notesCol]).trim() !== '') {
				changes.push({ row: r2, col: notesCol, value: '' });
			}
		}
	}
	for (var r3 = 0; r3 < rows.length; r3++) {
		var row3 = rows[r3] || [];
		if (nameKey(row3[0]).indexOf('team (') !== 0) continue;
		var k = 0;
		for (var c3 = 1; c3 < row3.length; c3++) {
			if (String(row3[c3] == null ? '' : row3[c3]).trim() === '') continue;
			var name = AUDIT_TEAM_NAMES[k % AUDIT_TEAM_NAMES.length];
			k++;
			if (String(row3[c3]) !== name) changes.push({ row: r3, col: c3, value: name });
		}
	}
	return changes;
}

function auditHasImportFormula_(formula) {
	var upper = String(formula == null ? '' : formula).toUpperCase();
	if (!upper) return false;
	for (var i = 0; i < AUDIT_IMPORT_MARKERS_.length; i++) {
		if (upper.indexOf(AUDIT_IMPORT_MARKERS_[i]) >= 0) return true;
	}
	return false;
}

function auditHasLiveMarker_(text, liveMarkers) {
	if (!liveMarkers.length || text === '' || text === null || text === undefined) return false;
	var lower = String(text).toLowerCase();
	for (var i = 0; i < liveMarkers.length; i++) {
		if (lower.indexOf(liveMarkers[i]) >= 0) return true;
	}
	return false;
}

function auditEscapeRe_(text) {
	return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrites one kept-tab cell so the copy carries no live address, real
 * email, real phone or live volunteer name. Returns `{ text, kinds }`, where
 * `kinds` names what changed (never the text). `ctx` holds `liveHosts`
 * (lowercase hosts), `allowedEmails` (lowercase), `liveHashes` and `hash`.
 * With `ctx.formula` set, only hosts and emails change, so formula syntax and
 * numbers stay intact. Numbers and other non-strings change only when a
 * number is a real phone.
 */
function scrubKeptText(cell, ctx) {
	var c = ctx || {};
	var kinds = [];
	if (typeof cell === 'number') {
		var numPhones = c.formula ? [] : findPhones(cell);
		if (numPhones.length && !phoneAllowed(numPhones[0])) {
			return { text: AUDIT_STAND_IN_PHONE, kinds: ['phone'] };
		}
		return { text: cell, kinds: kinds };
	}
	if (typeof cell !== 'string' || cell === '') return { text: cell, kinds: kinds };
	var text = cell;

	(c.liveHosts || []).forEach(function (host) {
		var h = String(host || '').trim().toLowerCase();
		if (!h || h.indexOf('.') < 0) return;
		var re = new RegExp(auditEscapeRe_(h), 'gi');
		if (re.test(text)) {
			text = text.replace(new RegExp(auditEscapeRe_(h), 'gi'), AUDIT_TEST_HOST);
			if (kinds.indexOf('live-url') < 0) kinds.push('live-url');
		}
	});

	var allowed = (c.allowedEmails || []).map(function (e) { return nameKey(e); });
	text = text.replace(new RegExp(AUDIT_EMAIL_RE_.source, 'g'), function (em) {
		var lower = em.toLowerCase();
		if (allowed.indexOf(lower) >= 0 || /@example\.com$/.test(lower)) return em;
		if (kinds.indexOf('email-domain') < 0) kinds.push('email-domain');
		return AUDIT_STAND_IN_EMAIL;
	});

	if (c.formula) return { text: text, kinds: kinds };

	text = text.replace(new RegExp(AUDIT_PHONE_RE_.source, 'g'), function (m) {
		var digits = m.replace(/\D/g, '');
		if (digits.length >= 10 && !phoneAllowed(digits.slice(-10))) {
			if (kinds.indexOf('phone') < 0) kinds.push('phone');
			return AUDIT_STAND_IN_PHONE;
		}
		return m;
	});

	var hashFn = c.hash || function (s) { return s; };
	if (c.liveHashes) {
		var lines = text.split(/(\r?\n)/);
		var named = false;
		for (var i = 0; i < lines.length; i += 2) {
			var key = nameKey(lines[i]);
			if (key && auditHasHash_(c.liveHashes, hashFn(key))) {
				lines[i] = AUDIT_STAND_IN_NAME;
				named = true;
			}
		}
		if (named) {
			text = lines.join('');
			kinds.push('name-match');
		}
	}
	return { text: text, kinds: kinds };
}

/**
 * Live Home's typed names, as nameKey strings for the safety check's hashes:
 * each Signature counts source label, the part of it before a comma when
 * that part has two or more words, and each team name. These people are not
 * on People, so the People hashes cannot catch them on the copy.
 */
/**
 * Every word and 2- or 3-word run in Home's title row. The title names the
 * campaign, which is public and kept on the copy, so none of these is a name
 * for the safety check to catch, even when the same person is on live's
 * People or Home lists.
 */
function homeTitleKeys(values) {
	var title = {};
	((values || [])[0] || []).forEach(function (cell) {
		var text = String(cell == null ? '' : cell).toLowerCase();
		(text.match(/[a-z0-9\u00c0-\u024f'\-]+/g) || []).forEach(function (w) { title[w] = true; });
		auditWordWindows_(text).forEach(function (w) { title[w] = true; });
	});
	return Object.keys(title);
}

function homeLiveNameKeys(values) {
	var rows = values || [];
	var title = {};
	homeTitleKeys(rows).forEach(function (k) { title[k] = true; });
	var keys = [];
	function add(key) {
		if (key && !title[key]) keys.push(key);
	}
	homeInputScrub(rows).forEach(function (ch) {
		var raw = rows[ch.row] && rows[ch.row][ch.col];
		var key = nameKey(raw);
		if (!key || ch.value === '') return;
		add(key);
		var head = nameKey(key.split(',')[0]);
		if (head !== key && head.split(' ').length >= 2) add(head);
	});
	return keys;
}

/**
 * Checks an entire workbook snapshot for real volunteer data, misplaced
 * operational addresses, import formulas, and unsafe Drive sharing.
 * Never returns any cell value or note.
 */
function safetyVerdict(input) {
	var tabs = (input && input.tabs) || {};
	var emailColumns = (input && input.emailColumns) || {};
	var recipient = nameKey(input && input.recipient);
	var sendAs = nameKey(input && input.sendAs);
	var liveHashes = input && input.liveHashes;
	var hashFn = (input && input.hash) || function (s) { return s; };
	var sharing = (input && input.sharing) || { access: '', people: [] };
	var allowedSharers = ((input && input.allowedSharers) || []).map(function (s) {
		return nameKey(s);
	});
	var liveMarkers = ((input && input.liveMarkers) || [])
		.map(function (m) { return String(m == null ? '' : m).trim().toLowerCase(); })
		.filter(function (m) { return m !== ''; });
	var afterBuild = Boolean(input && input.afterBuild);

	var counts = {
		cells: 0,
		notes: 0,
		emails: 0,
		allowed: 0,
		refused: 0,
		phones: 0,
		nameMatches: 0
	};
	var failures = [];
	var recipientOnPeopleCount = 0;

	function checkText(tabName, rowNum, colIdx, text, isValue) {
		var emails = findEmails(text);
		var tabEmailCols = emailColumns[tabName] || [];
		for (var i = 0; i < emails.length; i++) {
			var em = emails[i];
			counts.emails++;
			if (recipient && em === recipient) {
				counts.allowed++;
				var inPeopleEmail = tabName === 'People' && tabEmailCols.indexOf(colIdx) >= 0;
				if (inPeopleEmail && isValue) recipientOnPeopleCount++;
				if (!inPeopleEmail && !auditRecipientMayShow_(tabName)) {
					failures.push({ tab: tabName, row: rowNum, kind: 'recipient-place' });
				}
			} else if (sendAs && em === sendAs) {
				counts.allowed++;
				if (AUDIT_SEND_AS_TABS_.indexOf(tabName) < 0) {
					failures.push({ tab: tabName, row: rowNum, kind: 'send-as-place' });
				}
			} else if (/@example\.com$/.test(em)) {
				counts.allowed++;
			} else {
				counts.refused++;
				failures.push({ tab: tabName, row: rowNum, kind: 'email-domain' });
			}
		}

		var phones = findPhones(text);
		for (var p = 0; p < phones.length; p++) {
			counts.phones++;
			if (!phoneAllowed(phones[p])) {
				failures.push({ tab: tabName, row: rowNum, kind: 'phone' });
			}
		}

		if (auditMatchesLiveHash_(text, liveHashes, hashFn)) {
			counts.nameMatches++;
			failures.push({ tab: tabName, row: rowNum, kind: 'name-match' });
		}
	}

	Object.keys(tabs).forEach(function (tabName) {
		var tab = tabs[tabName] || {};
		var vRows = tab.values || [];
		var nRows = tab.notes || [];
		var fRows = tab.formulas || [];
		var maxRows = Math.max(vRows.length, nRows.length, fRows.length);
		for (var r = 0; r < maxRows; r++) {
			var vRow = vRowOf_(vRows[r]);
			var nRow = vRowOf_(nRows[r]);
			var fRow = vRowOf_(fRows[r]);
			var maxCols = Math.max(vRow.length, nRow.length, fRow.length);
			for (var c = 0; c < maxCols; c++) {
				counts.cells++;
				var val = vRow[c];
				var note = nRow[c];
				var formula = fRow[c];
				if (val !== '' && val !== null && val !== undefined) {
					checkText(tabName, r + 1, c, val, true);
				}
				if (note !== '' && note !== null && note !== undefined) {
					counts.notes++;
					checkText(tabName, r + 1, c, String(note), false);
				}
				if (auditHasImportFormula_(formula)) {
					failures.push({ tab: tabName, row: r + 1, kind: 'import-formula' });
				}
				if (
					auditHasLiveMarker_(val, liveMarkers) ||
					auditHasLiveMarker_(note, liveMarkers) ||
					auditHasLiveMarker_(formula, liveMarkers)
				) {
					failures.push({ tab: tabName, row: r + 1, kind: 'live-url' });
				}
			}
		}
	});

	if (tabs.Home) {
		var homeRows = {};
		homeInputScrub(tabs.Home.values || []).forEach(function (ch) {
			if (homeRows[ch.row]) return;
			homeRows[ch.row] = true;
			failures.push({ tab: 'Home', row: ch.row + 1, kind: 'home-input' });
		});
	}

	if (afterBuild && recipientOnPeopleCount !== 1) {
		failures.push({ tab: 'People', row: 0, kind: 'recipient-count' });
	}

	var access = String(sharing.access == null ? '' : sharing.access).trim().toUpperCase();
	var people = sharing.people || [];
	var badPerson = people.some(function (person) {
		var k = nameKey(person);
		return k !== '' && allowedSharers.indexOf(k) < 0;
	});
	if (access !== 'PRIVATE' || badPerson) {
		failures.push({ tab: '', row: 0, kind: 'shared' });
	}

	var formSharings = (input && input.formSharings) || [];
	for (var fsIdx = 0; fsIdx < formSharings.length; fsIdx++) {
		var fs = formSharings[fsIdx] || {};
		var fAccess = String(fs.access == null ? '' : fs.access).trim().toUpperCase();
		var fPeople = fs.people || [];
		var badFormPerson = fPeople.some(function (person) {
			var k = nameKey(person);
			return k !== '' && k !== sendAs;
		});
		if (fAccess !== 'PRIVATE' || badFormPerson) {
			failures.push({ tab: '', row: 0, kind: 'form-shared' });
		}
	}

	return {
		ok: failures.length === 0,
		counts: counts,
		failures: failures
	};
}

function vRowOf_(row) {
	return row || [];
}
