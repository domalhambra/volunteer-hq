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
	'Onboarding form log',
	'Priority data',
	'Home data'
];

var AUDIT_KEEP_TABS = [
	'Home',
	'Highlights',
	'Problems',
	'Email templates',
	'Audit settings',
	'Address check'
];

var AUDIT_FILL_TABS = [
	'People',
	'Shifts',
	'Places',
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
		if (AUDIT_CLEAN_TABS.indexOf(name) >= 0) clean.push(name);
		else if (AUDIT_KEEP_TABS.indexOf(name) >= 0) keep.push(name);
		else unknown.push(name);
	});
	return { clean: clean, keep: keep, unknown: unknown };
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
	return false;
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
				if (!inPeopleEmail && AUDIT_RECIPIENT_TABS_.indexOf(tabName) < 0) {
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
