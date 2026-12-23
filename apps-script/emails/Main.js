/**
 * The workbook email sender's Google calls. The rules are in Core.js; it uses
 * the Welcome script's addEmailChip and addEmailNote (apps-script/welcome/Core.js),
 * so it is installed in the same project, beside the Welcome script.
 *
 * Specs:
 * - docs/superpowers/specs/2026-12-09-workbook-email-sender-design.md
 * - docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md
 * Install guide: docs/runbooks/workbook-email-sender.md
 *
 * It can run through its own triggers (`installEmailTriggers`, `runEmails`,
 * `onEditEmails`) or piggyback on the Welcome script's triggers (`runWelcome`,
 * `onEditWelcome`) via `emailsRunLocked_(fromEdit)`. When `emailsBaselineDone`
 * is unset, the first run auto-baselines before sending anything.
 *
 * It reads People, Shifts, Places, Sheet log and Email templates. It writes
 * Shifts' Emails sent cells (the no-repeat record: a chip and a dated note line
 * per email, sent or not, plus the No report chip), Shifts' Status cells moved
 * by the confirmation move, People's Follow up on cells for unreported shifts
 * (writing today's date in pink when blank, clearing untouched pink dates once
 * reported, and clearing pink when a person edits Follow up on), Test draft
 * checkbox resets on Email templates, and its own hidden Address check tab.
 * People's Email Status records the Welcome email only (2026-12-10), which the
 * Welcome script writes. Script Properties hold only the baseline date, the
 * failure email's date, the hashed fingerprints, latched stale-chip Shifts IDs,
 * in-progress sending records (`emailsSending:<Shifts ID>:<email key>`, holding
 * timestamp, mode, People ID, outcome and date text only, never a name,
 * address, link or subject), and the address check's cache. The address check
 * reads People's Home address and never writes to People. Logs carry row
 * numbers and counts, never a name, an email, an address, a link or a subject.
 */

var EMAILS_TABS = {
	people: 'People',
	shifts: 'Shifts',
	places: 'Places',
	sheetLog: 'Sheet log',
	templates: 'Email templates'
};
var EMAILS_FAILURE_KEY = 'emailsFailureMailedOn';
var EMAILS_SORT_FAILURE_KEY = 'emailsSortHoldMailedOn';
var EMAILS_SHIFTS_SORT_FAILURE_KEY = 'emailsShiftsSortHoldMailedOn';
var EMAILS_SHEET_LOG_SORT_FAILURE_KEY = 'emailsSheetLogSortHoldMailedOn';
var EMAILS_NO_ID_KEY = 'emailsNoIdAlertedOn';
var EMAILS_NO_SHIFTS_ID_KEY = 'emailsNoShiftsIdAlertedOn';
var EMAILS_NO_SHEET_LOG_ID_KEY = 'emailsNoSheetLogIdAlertedOn';
var EMAILS_STALE_CHIPS_KEY = 'emailsStaleChipsAlertedOn';
var EMAILS_STALE_HELD_IDS_KEY = 'emailsStaleHeldIds';
var EMAILS_BASELINE_KEY = 'emailsBaselineDone';
var EMAILS_NO_ID_WORDS =
	'People has no ID column; the People sort guard is off. Add the ID column back to protect against one-column sorts.';
/** A timed run clears reassigned chips on fewer rows than this; more looks like a sort. */
var EMAILS_MAX_STALE_ROWS = 3;
/** Past held rows stay in the daily stale-chip alert up to this many days after the shift date. */
var EMAILS_STALE_PAST_ALERT_DAYS = 3;

var EMAILS_NO_SHIFTS_ID_WORDS =
	'Shifts has no ID column; the Shifts sort guard is off. Add the ID column back to protect against one-column sorts.';

var EMAILS_NO_SHEET_LOG_ID_WORDS =
	'Sheet log has no ID column; the Sheet log sort guard is off. Add the ID column back to protect against one-column sorts.';

/**
 * Runs one pass assuming the caller already holds LockService.getScriptLock().
 * On the first run before emailsBaselineDone is set, runs the baseline only
 * (skipping emailsRun_(false) and emailsAddressRun_() on that tick). When
 * `fromEdit` is true, skips emailsAddressRun_() so edit triggers never stall
 * on Maps geocoding.
 */
function emailsRunLocked_(fromEdit, edit) {
	var ranBaseline = false;
	try {
		ranBaseline = emailsBaseline_();
	} catch (err) {
		emailsFail_(err && err.emailsSafeMessage ? err.emailsSafeMessage : 'The run stopped on an error: ' + emailsErrorKind_(err) + '.');
		return;
	}
	if (ranBaseline) return;
	var ok = true;
	try {
		emailsApplyConfirmMoves_(SpreadsheetApp.getActiveSpreadsheet());
		ok = emailsRun_(false, edit, fromEdit) !== false;
	} catch (err) {
		emailsFail_('The run stopped on an error: ' + emailsErrorKind_(err) + '.');
	}
	if (!fromEdit && ok) emailsAddressRun_();
}

/** Whether a Shifts or Sheet log edit can change an email (emailsEditTouches). If that can't be read, the pass runs. */
function emailsEditMatters_(e, sheet, tabName) {
	try {
		var r = e.range;
		var firstRow = r.getRow();
		var firstCol = r.getColumn();
		var lastCol = r.getLastColumn();
		var width = Math.max(sheet.getLastColumn(), lastCol);
		var headerRow = sheet.getRange(1, 1, 1, width).getValues()[0];
		return emailsEditTouches(tabName, headerRow, firstRow, firstCol, lastCol);
	} catch (err) {
		return true;
	}
}

/** Single-cell edit target { tab, row, col } when available, else null. */
function emailsEditTarget_(e) {
	var range = e && e.range;
	var sheet = range && range.getSheet && range.getSheet();
	if (!sheet) return null;
	if (
		typeof range.getRow !== 'function' ||
		typeof range.getLastRow !== 'function' ||
		typeof range.getColumn !== 'function' ||
		typeof range.getLastColumn !== 'function'
	) {
		return null;
	}
	var r1 = range.getRow();
	var r2 = range.getLastRow();
	var c1 = range.getColumn();
	var c2 = range.getLastColumn();
	if (r1 < 2 || r1 !== r2 || c1 < 1 || c1 !== c2) return null;
	return { tab: sheet.getName(), row: r1, col: c1 };
}

/** Run by the standalone timed trigger. One run at a time (the Welcome script shares the lock). */
function runEmails() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) {
		console.log('Volunteer emails: another run is going; this one stopped.');
		return;
	}
	try {
		emailsRunLocked_(false);
	} finally {
		lock.releaseLock();
	}
}

/**
 * Standalone edit trigger: handles Test draft on Email templates, otherwise acts
 * only on edits to Shifts and the Sheet log. Runs the confirmation move first,
 * then the emails, without the address check.
 */
function onEditEmails(e) {
	if (emailsTestDraftEdit_(e)) return;
	if (emailsFollowUpEdit_(e)) return;
	var sheet = e && e.range && e.range.getSheet();
	var name = sheet && sheet.getName();
	if (name !== EMAILS_TABS.shifts && name !== EMAILS_TABS.sheetLog) return;
	var edit = emailsEditTarget_(e);
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) {
		console.log('Volunteer emails: another run is going; this one stopped.');
		return;
	}
	try {
		emailsRunLocked_(true, edit);
	} finally {
		lock.releaseLock();
	}
}

function emailsIsTrueCheck_(v) {
	return v === true || String(v == null ? '' : v).trim().toUpperCase() === 'TRUE';
}

/**
 * Handles a Test draft checkbox tick on Email templates: builds the row's
 * email with EMAILS_EXAMPLE_VALUES, creates a draft to the running user's
 * address (through mailAllowed), clears the box to FALSE, and returns true.
 */
function emailsTestDraftEdit_(e) {
	var target = emailsEditTarget_(e);
	if (!target || target.tab !== EMAILS_TABS.templates) return false;
	if (e && e.value !== undefined && !emailsIsTrueCheck_(e.value)) return false;
	var sheet = e.range.getSheet();
	var headerLimit = Math.min(target.row - 1, 5);
	var headerCol = headerLimit > 0 ? sheet.getRange(1, target.col, headerLimit, 1).getValues() : [];
	var isTestDraftCol = false;
	for (var hr = 0; hr < headerCol.length; hr++) {
		if (emailsNorm_((headerCol[hr] || [])[0]) === 'test draft') {
			isTestDraftCol = true;
			break;
		}
	}
	if (!isTestDraftCol) return false;
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(5000)) {
		var busyCell = sheet.getRange(target.row, target.col);
		if (typeof busyCell.setNote === 'function') {
			busyCell.setNote('Another run is going; test draft did not run. Tick again in a moment.');
		}
		console.log('Volunteer emails: another run is going; test draft skipped.');
		return false;
	}
	try {
		var cell = sheet.getRange(target.row, target.col);
		if (!emailsIsTrueCheck_(cell.getValue())) return false;
		var values = sheet.getDataRange().getValues();
		var rowKey = emailsNorm_((values[target.row - 1] || [])[0]);
		if (!/ subject$/.test(rowKey)) return false;
		var kindKey = rowKey.slice(0, -' subject'.length).trim();
		if (!kindKey) return false;
		var et = emailsReadTemplates(values);
		var mail = null;
		if (kindKey === 'welcome') {
			var wt = typeof readTemplateRows === 'function' ? readTemplateRows(values) : null;
			if (!wt || (!wt.subject.trim() && !wt.body.trim())) return false;
			mail = fillWelcome(wt.subject, wt.body, {
				name: EMAILS_EXAMPLE_VALUES['first name'],
				link: EMAILS_EXAMPLE_VALUES['your link']
			});
		} else {
			var tpl = Object.prototype.hasOwnProperty.call(et.emails, kindKey) ? et.emails[kindKey] : null;
			var subj = tpl ? tpl.subject : '';
			var body = tpl ? tpl.body : '';
			if (!tpl || !tpl.found) {
				for (var r = 0; r < values.length; r++) {
					var rk = emailsNorm_((values[r] || [])[0]);
					if (!subj && rk === kindKey + ' subject') subj = emailsText_(values[r][2]);
					if (!body && rk === kindKey + ' email') body = emailsText_(values[r][2]);
				}
			}
			if (!subj.trim() && !body.trim()) return false;
			mail = emailsRender(subj, body, EMAILS_EXAMPLE_VALUES);
		}
		if (!mail) return false;
		var to = String(Session.getEffectiveUser().getEmail() || '').trim();
		var gate = emailsMailGate_();
		if (!mailAllowed(gate, to)) {
			console.log('Volunteer emails: test draft held: recipient not allowed on this copy.');
			return false;
		}
		var fromOk = emailsFromAddressOk_(et);
		var options = { htmlBody: mail.html };
		if (et.fromAddress && fromOk) options.from = et.fromAddress;
		if (et.fromName) options.name = et.fromName;
		GmailApp.createDraft(to, 'Test: ' + mail.subject, mail.body, options);
		cell.setValue(false);
		if (!fromOk) {
			if (typeof cell.setNote === 'function') {
				cell.setNote('Drafted without from address: it is not a Gmail Send mail as alias for this account.');
			}
			emailsFail_(
				'The from address on Email templates is not a Gmail Send mail as alias for this account. Test draft on row ' +
					target.row +
					' was drafted from the running account instead.'
			);
		} else if (typeof cell.getNote === 'function' && typeof cell.setNote === 'function' && cell.getNote()) {
			cell.setNote('');
		}
		SpreadsheetApp.flush();
		console.log('Volunteer emails: test draft created for template row ' + target.row + '.');
		return true;
	} finally {
		lock.releaseLock();
	}
}

/**
 * Clears the automated pink fill when a person edits a cell in People's
 * Follow up on column, making the date theirs so a later report leaves it alone.
 */
function emailsFollowUpEdit_(e) {
	var target = emailsEditTarget_(e);
	if (!target || target.tab !== EMAILS_TABS.people) return false;
	var sheet = e.range.getSheet();
	var headerRow =
		typeof sheet.getLastColumn === 'function'
			? sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), target.col)).getValues()[0]
			: (sheet.getDataRange().getValues()[0] || []);
	var cols = emailsPeopleColumns(headerRow);
	if (cols.followUp < 0 || target.col !== cols.followUp + 1) return false;
	var cell = sheet.getRange(target.row, target.col);
	if (typeof cell.getBackground !== 'function' || typeof cell.setBackground !== 'function') return false;
	var pinkNorm = emailsNorm_(EMAILS_FOLLOW_UP_PINK);
	if (emailsNorm_(cell.getBackground()) !== pinkNorm) return false;
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) return false;
	try {
		if (emailsNorm_(cell.getBackground()) !== pinkNorm) return false;
		cell.setBackground(null);
		SpreadsheetApp.flush();
		return true;
	} finally {
		lock.releaseLock();
	}
}

/**
 * One-time baseline, assuming the caller holds LockService.getScriptLock().
 * Returns false if already done; otherwise confirms due Tentative rows, marks
 * due emails "not sent, baseline" (flushed before saving emailsBaselineDone),
 * and returns true.
 */
function emailsBaseline_() {
	var props = PropertiesService.getScriptProperties();
	if (props.getProperty(EMAILS_BASELINE_KEY)) {
		console.log('Volunteer emails: the baseline was already done; skipped.');
		return false;
	}
	emailsApplyConfirmMoves_(SpreadsheetApp.getActiveSpreadsheet());
	emailsRun_(true);
	props.setProperty(EMAILS_BASELINE_KEY, emailsNow_().date);
	return true;
}

/**
 * The confirmation move (emailsConfirmMoves): writes "Confirmed, sheets
 * scheduled" to the Status of each Tentative Shifts row, not yet started, whose
 * Stack ID names a Sheet log row with a date in Drop-off/pickup scheduled. Never
 * over a formula. Returns how many rows it moved. Safe to run again: a moved row
 * is no longer Tentative.
 */
function emailsApplyConfirmMoves_(ss) {
	var shiftsGrid = emailsGrid_(ss, EMAILS_TABS.shifts, true);
	var sheetLog = emailsGrid_(ss, EMAILS_TABS.sheetLog);
	if (!shiftsGrid || !sheetLog) return 0;
	var c = emailsShiftColumns(shiftsGrid.values[0]);
	if (c.missing.length || c.stackId < 0) return 0;
	var props = PropertiesService.getScriptProperties();
	var peopleSheet = ss.getSheetByName(EMAILS_TABS.people);
	if (peopleSheet && emailsCheckPeopleSort(emailsReadPeopleFp_(props), emailsPeopleFingerprint(peopleSheet.getDataRange().getValues())).hold) {
		return 0;
	}
	if (emailsCheckShiftsSort(emailsReadShiftsFp_(props), emailsShiftsFingerprint(shiftsGrid)).hold) {
		return 0;
	}
	if (emailsCheckSheetLogSort(emailsReadSheetLogFp_(props), emailsSheetLogFingerprint(sheetLog)).hold) {
		return 0;
	}
	var rows = emailsConfirmMoves(emailsReadShifts(shiftsGrid), emailsReadStacks(sheetLog), emailsNow_());
	var moved = [];
	rows.forEach(function (row) {
		var cell = shiftsGrid.sheet.getRange(row, c.status + 1);
		if (String(cell.getFormula() || '').trim() !== '') {
			console.log('Volunteer emails: Shifts row ' + row + ' Status holds a formula; not moved.');
			return;
		}
		cell.setValue(EMAILS_CONFIRMED_SCHEDULED);
		moved.push(row);
	});
	if (moved.length) {
		SpreadsheetApp.flush();
		console.log('Volunteer emails: moved to Confirmed, sheets scheduled: Shifts rows ' + moved.join(', ') + '.');
	}
	return moved.length;
}

/**
 * Run once by the installer. First, once only, the confirmation move and then
 * the baseline: everything already due gets its Emails sent chip with the note
 * "not sent, baseline", and nobody is emailed. Then it removes this script's own
 * old triggers (only those calling runEmails or onEditEmails) and adds two.
 */
function installEmailTriggers() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) throw new Error('Another run is going. Try again in a minute.');
	try {
		emailsBaseline_();
	} finally {
		lock.releaseLock();
	}
	ScriptApp.getProjectTriggers().forEach(function (t) {
		var fn = t.getHandlerFunction();
		if (fn === 'runEmails' || fn === 'onEditEmails') ScriptApp.deleteTrigger(t);
	});
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	ScriptApp.newTrigger('onEditEmails').forSpreadsheet(ss).onEdit().create();
	ScriptApp.newTrigger('runEmails').timeBased().everyMinutes(5).create();
	console.log('Volunteer emails: 2 triggers installed.');
}

/**
 * Dom-only exit when 3+ genuine renames, 5+ moved/pasted names, or an intentional
 * bulk edit triggered the People sort guard: stores the current People
 * fingerprint as the new baseline for both email scripts and logs only the row
 * count.
 */
function acceptPeopleAsIs() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) throw new Error('Another run is going. Try again in a minute.');
	try {
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		var peopleGrid = emailsGrid_(ss, EMAILS_TABS.people, false);
		if (!peopleGrid || !peopleGrid.values.length) {
			throw new Error('The People tab is missing or empty.');
		}
		if (emailsPeopleColumns(peopleGrid.values[0]).id < 0) {
			console.log('Volunteer emails: People has no ID column; add the ID column back before accepting People as-is.');
			return;
		}
		var fp = emailsPeopleFingerprint(peopleGrid.values);
		emailsWritePeopleFp_(PropertiesService.getScriptProperties(), fp);
		console.log('Volunteer emails: accepted current People rows as baseline (' + Object.keys(fp).length + ' rows with ID).');
	} finally {
		lock.releaseLock();
	}
}

/**
 * Dom-only exit when 3+ genuine Shifts edits, 5+ moved/pasted values, or an
 * intentional bulk edit triggered the Shifts sort guard or latched the
 * stale-chip hold: stores the current Shifts fingerprint as the new baseline
 * for both email scripts, deletes `emailsStaleHeldIds` so latched stale-chip
 * holds release, and logs only the row count.
 */
function acceptShiftsAsIs() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) throw new Error('Another run is going. Try again in a minute.');
	try {
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		var shiftsGrid = emailsGrid_(ss, EMAILS_TABS.shifts, false);
		if (!shiftsGrid || !shiftsGrid.values.length) {
			throw new Error('The Shifts tab is missing or empty.');
		}
		if (emailsShiftsIdColumn_(shiftsGrid.values[0]) < 0) {
			console.log('Volunteer emails: Shifts has no ID column; add the ID column back before accepting Shifts as-is.');
			return;
		}
		var props = PropertiesService.getScriptProperties();
		var fp = emailsShiftsFingerprint(shiftsGrid);
		emailsWriteShiftsFp_(props, fp);
		if (props.getProperty(EMAILS_STALE_HELD_IDS_KEY) != null) {
			if (typeof props.deleteProperty === 'function') props.deleteProperty(EMAILS_STALE_HELD_IDS_KEY);
			else props.setProperty(EMAILS_STALE_HELD_IDS_KEY, '');
		}
		console.log('Volunteer emails: accepted current Shifts rows as baseline (' + Object.keys(fp).length + ' rows with ID).');
	} finally {
		lock.releaseLock();
	}
}

/**
 * Dom-only exit when 3+ genuine Sheet log edits, 5+ moved/pasted names, or an
 * intentional bulk edit triggered the Sheet log sort guard: stores the current
 * Sheet log fingerprint as the new baseline and logs only the row count.
 */
function acceptSheetLogAsIs() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) throw new Error('Another run is going. Try again in a minute.');
	try {
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		var sheetLogGrid = emailsGrid_(ss, EMAILS_TABS.sheetLog, false);
		if (!sheetLogGrid || !sheetLogGrid.values.length) {
			throw new Error('The Sheet log tab is missing or empty.');
		}
		if (emailsIdColumn_(sheetLogGrid.values[0]) < 0) {
			console.log('Volunteer emails: Sheet log has no ID column; add the ID column back before accepting Sheet log as-is.');
			return;
		}
		var fp = emailsSheetLogFingerprint(sheetLogGrid);
		emailsWriteSheetLogFp_(PropertiesService.getScriptProperties(), fp);
		console.log('Volunteer emails: accepted current Sheet log rows as baseline (' + Object.keys(fp).length + ' rows with ID).');
	} finally {
		lock.releaseLock();
	}
}

function emailsIdColumn_(headerRow) {
	return (headerRow || []).map(emailsNorm_).indexOf('id');
}

function emailsShiftsIdColumn_(headerRow) {
	return emailsIdColumn_(headerRow);
}

/** Now in the script's time zone: { date: 'yyyy-MM-dd', minutes }. */
function emailsNow_() {
	var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
	var hm = stamp.slice(11).split(':').map(Number);
	return { date: stamp.slice(0, 10), minutes: hm[0] * 60 + hm[1] };
}

/** A tab's values (each date as yyyy-MM-dd), display, and optionally notes; null when missing. */
function emailsGrid_(ss, name, withNotes) {
	var sheet = ss.getSheetByName(name);
	if (!sheet) return null;
	var range = sheet.getDataRange();
	var zone = ss.getSpreadsheetTimeZone();
	var values = range.getValues().map(function (r) {
		return r.map(function (v) {
			if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, zone, 'yyyy-MM-dd');
			return emailsTextDate_(v) || v;
		});
	});
	return {
		sheet: sheet,
		values: values,
		display: range.getDisplayValues(),
		notes: withNotes && typeof range.getNotes === 'function' ? range.getNotes() : null
	};
}

/** Returns the recipient guard gate, failing closed when WelcomeMain is absent. */
function emailsMailGate_() {
	if (typeof welcomeMailGate_ === 'function') return welcomeMailGate_();
	return { spreadsheetId: '', liveId: '', allowed: [], hasTab: false };
}

/** The account check: true when the script runs as Email templates' send as. */
function emailsSendAsOk_(templates) {
	var me = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
	return !!templates.sendAs && templates.sendAs.toLowerCase() === me;
}

/** True when from address is blank, matches the running account, or is a Gmail alias. */
function emailsFromAddressOk_(templates) {
	if (!templates.fromAddress) return true;
	var me = String(Session.getEffectiveUser().getEmail() || '').trim();
	var aliases = typeof GmailApp.getAliases === 'function' ? GmailApp.getAliases() : [];
	return emailsFromOk(templates.fromAddress, me, aliases);
}

/**
 * Reads every tab a run needs. Returns { error } with words that hold no cell
 * value, or the read tabs.
 */
function emailsLoad_(ss) {
	var templatesSheet = ss.getSheetByName(EMAILS_TABS.templates);
	if (!templatesSheet) return { error: 'The Email templates tab is missing.' };
	var range = templatesSheet.getDataRange(), display = range.getDisplayValues();
	// Sheets stores a time with no date as a Date in 1899. Only those read as their
	// shown text; a cell holding a real date stays a Date, so it is flagged "not a time".
	var values = range.getValues().map(function (r, i) {
		return r.map(function (v, j) {
			var isDate = Object.prototype.toString.call(v) === '[object Date]';
			return isDate && v.getFullYear() < 1900 ? display[i][j] : v;
		});
	});
	var templates = emailsReadTemplates(values);
	var peopleSheet = ss.getSheetByName(EMAILS_TABS.people);
	if (!peopleSheet) return { error: 'The People tab is missing.' };
	var peopleRange = peopleSheet.getDataRange();
	var peopleValues = peopleRange.getValues();
	var zone = ss.getSpreadsheetTimeZone();
	var peopleHeader = emailsPeopleColumns(peopleValues[0]);
	var peopleBackgrounds = null;
	if (peopleHeader.followUp >= 0) {
		var fuCol = peopleHeader.followUp;
		for (var pr = 1; pr < peopleValues.length; pr++) {
			var fv = peopleValues[pr] && peopleValues[pr][fuCol];
			if (Object.prototype.toString.call(fv) === '[object Date]') {
				peopleValues[pr][fuCol] = Utilities.formatDate(fv, zone, 'yyyy-MM-dd');
			} else {
				var iso = emailsTextDate_(fv);
				if (iso) peopleValues[pr][fuCol] = iso;
			}
		}
		if (typeof peopleRange.getBackgrounds === 'function') {
			peopleBackgrounds = peopleRange.getBackgrounds();
		}
	}
	var people = emailsReadPeople(peopleValues, peopleBackgrounds);
	if (people.columns.missing.length) return { error: 'People is missing these columns: ' + people.columns.missing.join(', ') + '.' };
	var shiftsGrid = emailsGrid_(ss, EMAILS_TABS.shifts, true);
	if (!shiftsGrid) return { error: 'The Shifts tab is missing.' };
	var shiftColumns = emailsShiftColumns(shiftsGrid.values[0]);
	if (shiftColumns.missing.length) return { error: 'Shifts is missing these columns: ' + shiftColumns.missing.join(', ') + '.' };
	var places = emailsGrid_(ss, EMAILS_TABS.places);
	var sheetLog = emailsGrid_(ss, EMAILS_TABS.sheetLog);
	return {
		templates: templates,
		people: people,
		shiftsGrid: shiftsGrid,
		shiftColumns: shiftColumns,
		shifts: emailsReadShifts(shiftsGrid),
		addresses: places ? emailsReadAddresses(places.values) : {},
		sheetLogGrid: sheetLog,
		stacks: sheetLog ? emailsReadStacks(sheetLog) : {}
	};
}

function emailsSafeError_(words) {
	var err = new Error(words);
	err.emailsSafeMessage = words;
	return err;
}

/**
 * One run. With `baseline`, every due email is recorded as done and nobody is
 * emailed, whatever the modes say; it throws a tagged error when a tab cannot
 * be read, Shifts has no Emails sent column, or the time zones differ.
 */
function emailsRun_(baseline, edit, fromEdit) {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var data = emailsLoad_(ss);
	if (!data.error && baseline && data.shiftColumns.sent < 0) data.error = 'Shifts is missing the Emails sent column.';
	if (data.error) {
		if (baseline) throw emailsSafeError_(data.error);
		emailsFail_(data.error);
		return;
	}
	if (ss.getSpreadsheetTimeZone() !== Session.getScriptTimeZone()) {
		var tzError = 'The workbook and the script are set to different time zones. Set both to Eastern time.';
		if (baseline) throw emailsSafeError_(tzError);
		emailsFail_(tzError);
		return;
	}
	var props = PropertiesService.getScriptProperties();
	if (data.people.columns.id < 0) {
		console.log('Volunteer emails: People has no ID column; the People sort guard is off.');
		if (!baseline) emailsAlertOnce_(props, EMAILS_NO_ID_KEY, EMAILS_NO_ID_WORDS);
	} else if (props.getProperty(EMAILS_NO_ID_KEY)) {
		props.deleteProperty(EMAILS_NO_ID_KEY);
	}
	var currentFp = emailsPeopleFingerprint(data.people);
	var storedFp = emailsReadPeopleFp_(props);
	var sortCheck = emailsCheckPeopleSort(storedFp, currentFp);
	if (sortCheck.hold) {
		console.log('Volunteer emails: People sort guard triggered (' + sortCheck.changed + ' of ' + sortCheck.anchored + ' rows); holding all emails.');
		if (baseline) throw emailsSafeError_(EMAILS_SORT_HOLD_WORDS);
		emailsFail_(EMAILS_SORT_HOLD_WORDS, EMAILS_SORT_FAILURE_KEY);
		return false;
	}
	if (emailsShiftsIdColumn_(data.shiftsGrid.values[0]) < 0) {
		console.log('Volunteer emails: Shifts has no ID column; the Shifts sort guard is off.');
		if (!baseline) emailsAlertOnce_(props, EMAILS_NO_SHIFTS_ID_KEY, EMAILS_NO_SHIFTS_ID_WORDS);
	} else if (props.getProperty(EMAILS_NO_SHIFTS_ID_KEY)) {
		props.deleteProperty(EMAILS_NO_SHIFTS_ID_KEY);
	}
	var currentShiftsFp = emailsShiftsFingerprint(data.shiftsGrid);
	var storedShiftsFp = emailsReadShiftsFp_(props);
	var shiftsSortCheck = emailsCheckShiftsSort(storedShiftsFp, currentShiftsFp);
	if (shiftsSortCheck.hold) {
		console.log('Volunteer emails: Shifts sort guard triggered (' + shiftsSortCheck.changed + ' of ' + shiftsSortCheck.anchored + ' rows); holding all emails.');
		if (baseline) throw emailsSafeError_(EMAILS_SHIFTS_SORT_HOLD_WORDS);
		emailsFail_(EMAILS_SHIFTS_SORT_HOLD_WORDS, EMAILS_SHIFTS_SORT_FAILURE_KEY);
		return false;
	}
	var currentSheetLogFp = null;
	if (data.sheetLogGrid && data.sheetLogGrid.values && data.sheetLogGrid.values.length) {
		if (emailsIdColumn_(data.sheetLogGrid.values[0]) < 0) {
			console.log('Volunteer emails: Sheet log has no ID column; the Sheet log sort guard is off.');
			if (!baseline) emailsAlertOnce_(props, EMAILS_NO_SHEET_LOG_ID_KEY, EMAILS_NO_SHEET_LOG_ID_WORDS);
		} else if (props.getProperty(EMAILS_NO_SHEET_LOG_ID_KEY)) {
			props.deleteProperty(EMAILS_NO_SHEET_LOG_ID_KEY);
		}
		currentSheetLogFp = emailsSheetLogFingerprint(data.sheetLogGrid);
		var storedSheetLogFp = emailsReadSheetLogFp_(props);
		var sheetLogSortCheck = emailsCheckSheetLogSort(storedSheetLogFp, currentSheetLogFp);
		if (sheetLogSortCheck.hold) {
			console.log('Volunteer emails: Sheet log sort guard triggered (' + sheetLogSortCheck.changed + ' of ' + sheetLogSortCheck.anchored + ' rows); holding all emails.');
			if (baseline) throw emailsSafeError_(EMAILS_SHEET_LOG_SORT_HOLD_WORDS);
			emailsFail_(EMAILS_SHEET_LOG_SORT_HOLD_WORDS, EMAILS_SHEET_LOG_SORT_FAILURE_KEY);
			return false;
		}
	}
	var now = emailsNow_();
	var staleOnlyRow =
		edit &&
		edit.tab === EMAILS_TABS.shifts &&
		edit.col === data.shiftColumns.volunteer + 1
			? edit.row
			: null;
	// Reassignment clearing needs the Shifts sort guard on (an ID column): without
	// it, a one-column sort would look like many reassignments.
	var clearedRows = [];
	var staleRows = {};
	if (data.shiftColumns.sent >= 0 && emailsShiftsIdColumn_(data.shiftsGrid.values[0]) >= 0) {
		var staleRes = emailsClearStaleChips_(data, staleOnlyRow, now, baseline, props);
		clearedRows = staleRes.cleared;
		staleRes.held.forEach(function (r) { staleRows[r] = true; });
		if (clearedRows.length) {
			SpreadsheetApp.flush();
			console.log('Volunteer emails: cleared stale chips on Shifts rows ' + clearedRows.join(', ') + '.');
		}
	}
	var t = data.templates;
	var anyOn = EMAILS_AUTO.some(function (k) { return t.emails[k].mode !== 'off'; });
	var sendAsOk = !baseline && anyOn ? emailsSendAsOk_(t) : true;
	var fromAddressOk = !baseline && anyOn && sendAsOk ? emailsFromAddressOk_(t) : true;
	var plan = emailsPlan({
		templates: t,
		shifts: data.shifts,
		people: data.people,
		addresses: data.addresses,
		stacks: data.stacks,
		now: now,
		sendAsOk: sendAsOk,
		fromAddressOk: fromAddressOk,
		baseline: baseline,
		staleRows: staleRows
	});

	var counts = { sent: 0, drafted: 0, finished: 0, marked: 0, held: 0, failed: 0 };
	var held = {};
	var failedRows = [];
	var unrecordedRows = [];
	var quotaOut = false;
	var bookedRows = {};
	var bookedPlannedRows = {};
	var gate = null;
	var sentColIdx = data.shiftColumns.sent;
	var sentCol = sentColIdx + 1;
	var shiftIdCol = emailsShiftsIdColumn_(data.shiftsGrid.values[0]);
	var uniqueShiftIds = emailsUniqueShiftIdCounts(data.shiftsGrid.display, shiftIdCol);
	data._liveMeta = {
		idCol: shiftIdCol,
		colIndices: emailsShiftCompareCols_(data.shiftsGrid.values[0]),
		width: (data.shiftsGrid.values[0] || []).length,
		uniqueIds: uniqueShiftIds
	};
	function rowSendingKey(shiftRow, emailKey) {
		if (shiftIdCol < 0) return '';
		var disp = data.shiftsGrid.display[shiftRow - 1];
		var id = disp ? emailsTrim_(disp[shiftIdCol]) : '';
		return id && uniqueShiftIds[id] === 1 ? emailsSendingKey(id, emailKey) : '';
	}
	var sending = {};
	if (!baseline) {
		var dueSendKeys = {};
		var hasDueEmail = false;
		for (var di = 0; di < plan.steps.length; di++) {
			if (plan.steps[di].act !== 'email') continue;
			hasDueEmail = true;
			var dk = rowSendingKey(plan.steps[di].shiftRow, plan.steps[di].key);
			if (dk) dueSendKeys[dk] = true;
		}
		if (hasDueEmail) sending = emailsLoadSending_(props, dueSendKeys, Date.now());
	}
	function holdStep(s, why) {
		(held[why] = held[why] || []).push(s.shiftRow);
		counts.held++;
	}
	function patchSent(shiftRow, key, outcome, personId, volunteerName, stamp) {
		var rIdx = shiftRow - 1;
		var curVal = data.shiftsGrid.display[rIdx] ? data.shiftsGrid.display[rIdx][sentColIdx] : '';
		var curNote = data.shiftsGrid.notes && data.shiftsGrid.notes[rIdx] ? data.shiftsGrid.notes[rIdx][sentColIdx] : '';
		var noteStamp = stamp || emailsNoteStamp(key, now);
		emailsPatchShiftsSent_(
			data.shiftsGrid,
			shiftRow,
			sentColIdx,
			addEmailChip(curVal, EMAILS_KINDS[key].shiftChip),
			addEmailNote(curNote, emailsShiftNoteFor(key, outcome, noteStamp, personId, volunteerName))
		);
	}
	for (var i = 0; i < plan.steps.length; i++) {
		var s = plan.steps[i];
		if (s.act === 'hold') {
			holdStep(s, s.why);
			continue;
		}
		if (s.act === 'mark') {
			// A reminder is left out only once You're booked, or You're booked late, really went for that row in this run.
			if (bookedPlannedRows[s.shiftRow] && !bookedRows[s.shiftRow] && (s.outcome === 'not sent, booked' || s.outcome === 'not sent, booked late')) {
				holdStep(s, 'booked-failed');
				continue;
			}
			var markRow = baseline ? s.shiftRow : emailsLiveShiftRow_(data, s.shiftRow);
			if (!markRow) {
				console.log('Volunteer emails: Shifts row ' + s.shiftRow + ' changed during the run; left for the next run.');
				continue;
			}
			var markRecord = data.shiftsGrid.sheet.getRange(markRow, sentCol);
			if (String(markRecord.getFormula() || '').trim() !== '') {
				console.log('Volunteer emails: Shifts row ' + markRow + ' Emails sent holds a formula; held.');
				holdStep(s, 'no-record');
				continue;
			}
			emailsRecord_(markRecord, s.key, s.outcome, emailsNoteStamp(s.key, now), s.person && s.person.id, s.volunteer);
			patchSent(s.shiftRow, s.key, s.outcome, s.person && s.person.id, s.volunteer);
			counts.marked++;
			continue;
		}
		if (s.key === 'booked' || s.key === 'booked-scheduled') bookedPlannedRows[s.shiftRow] = true;
		if (!gate) gate = emailsMailGate_();
		if (!mailAllowed(gate, s.mail.to)) {
			holdStep(s, 'not-allowed');
			continue;
		}
		var personId = (s.person && s.person.id) || '';
		var sendKey = rowSendingKey(s.shiftRow, s.key);
		var rec = sendKey && Object.prototype.hasOwnProperty.call(sending, sendKey) ? sending[sendKey] : null;
		var finishOutcome = null;
		var finishStamp = null;
		var keepAt = null;
		if (rec) {
			if (!emailsSendingSamePerson(rec, personId)) {
				if (typeof props.deleteProperty === 'function') props.deleteProperty(sendKey);
				delete sending[sendKey];
				rec = null;
			} else {
				var gmailWent = false;
				if (!rec.outcome) {
					try {
						if (typeof welcomeMailWent_ !== 'function') throw new Error('missing');
						gmailWent = welcomeMailWent_(rec.mode, s.mail.to, s.mail.subject, rec.at);
					} catch (err) {
						console.log('Volunteer emails: ' + s.key + ' for Shifts row ' + s.shiftRow + ' could not check Gmail: ' + emailsErrorKind_(err) + '; left for the next run.');
						continue;
					}
				}
				var action = emailsSendingAction(rec, personId, gmailWent, Date.now());
				if (action.act === 'wait') {
					console.log('Volunteer emails: ' + s.key + ' for Shifts row ' + s.shiftRow + ' waiting for earlier run; left for the next run.');
					continue;
				}
				if (action.act === 'finish') {
					finishOutcome = action.outcome;
					finishStamp = action.stamp || emailsNoteStamp(s.key, now);
				} else if (action.act === 'send') {
					keepAt = action.at;
				}
			}
		}
		if (finishOutcome) {
			var finRow = emailsLiveShiftRow_(data, s.shiftRow);
			if (!finRow) {
				console.log('Volunteer emails: Shifts row ' + s.shiftRow + ' changed during the run; left for the next run.');
				continue;
			}
			var finRecord = data.shiftsGrid.sheet.getRange(finRow, sentCol);
			if (String(finRecord.getFormula() || '').trim() !== '') {
				console.log('Volunteer emails: Shifts row ' + finRow + ' Emails sent holds a formula; held.');
				holdStep(s, 'no-record');
				continue;
			}
			try {
				emailsRecord_(finRecord, s.key, finishOutcome, finishStamp, personId, s.volunteer);
				SpreadsheetApp.flush();
				patchSent(s.shiftRow, s.key, finishOutcome, personId, s.volunteer, finishStamp);
			} catch (err) {
				if (sendKey && !rec.outcome) {
					try {
						props.setProperty(sendKey, JSON.stringify(emailsMakeSendingRecord(rec.at, rec.mode, personId, finishStamp, finishOutcome)));
					} catch (_propErr) {}
				}
				unrecordedRows.push(finRow);
				console.log('Volunteer emails: ' + s.key + ' ' + finishOutcome + ' for Shifts row ' + finRow + ', but the record failed: ' + emailsErrorKind_(err) + '.');
				continue;
			}
			if (sendKey && typeof props.deleteProperty === 'function') props.deleteProperty(sendKey);
			delete sending[sendKey];
			counts.finished++;
			if (s.key === 'booked' || s.key === 'booked-scheduled') bookedRows[s.shiftRow] = true;
			console.log('Volunteer emails: ' + s.key + ' ' + finishOutcome + ' for Shifts row ' + finRow + ' (finished from an earlier run).');
			continue;
		}
		if (quotaOut) continue;
		var mode = t.emails[s.key].mode;
		if (mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) {
			console.log('Volunteer emails: the daily quota is used up; stopped sending for today.');
			quotaOut = true;
			continue;
		}
		var liveRow = emailsLiveShiftRow_(data, s.shiftRow);
		if (!liveRow) {
			console.log('Volunteer emails: Shifts row ' + s.shiftRow + ' changed during the run; left for the next run.');
			continue;
		}
		var record = data.shiftsGrid.sheet.getRange(liveRow, sentCol);
		if (String(record.getFormula() || '').trim() !== '') {
			console.log('Volunteer emails: Shifts row ' + liveRow + ' Emails sent holds a formula; held.');
			holdStep(s, 'no-record');
			continue;
		}
		var atMs = keepAt != null ? keepAt : Date.now();
		var stamp = emailsNoteStamp(s.key, now);
		if (sendKey) {
			props.setProperty(sendKey, JSON.stringify(emailsMakeSendingRecord(atMs, mode, personId, stamp)));
		}
		var outcome;
		try {
			outcome = emailsDeliver_(mode, s.mail, gate, t.fromAddress, t.fromName);
		} catch (err) {
			counts.failed++;
			failedRows.push(liveRow);
			console.log('Volunteer emails: ' + s.key + ' for Shifts row ' + liveRow + ' failed: ' + emailsErrorKind_(err) + '.');
			continue;
		}
		counts[outcome]++;
		if (s.key === 'booked' || s.key === 'booked-scheduled') bookedRows[s.shiftRow] = true;
		try {
			// The record first, straight after the email, so a run that stops never sends twice.
			emailsRecord_(record, s.key, outcome, stamp, personId, s.volunteer);
			SpreadsheetApp.flush();
			patchSent(s.shiftRow, s.key, outcome, personId, s.volunteer, stamp);
		} catch (err) {
			if (sendKey) {
				try {
					props.setProperty(sendKey, JSON.stringify(emailsMakeSendingRecord(atMs, mode, personId, stamp, outcome)));
				} catch (_propErr) {}
			}
			unrecordedRows.push(liveRow);
			console.log('Volunteer emails: ' + s.key + ' ' + outcome + ' for Shifts row ' + liveRow + ', but the record failed: ' + emailsErrorKind_(err) + '.');
			continue;
		}
		if (sendKey && typeof props.deleteProperty === 'function') props.deleteProperty(sendKey);
		delete sending[sendKey];
		console.log('Volunteer emails: ' + s.key + ' ' + outcome + ' for Shifts row ' + liveRow + '.');
	}
	if (counts.marked) SpreadsheetApp.flush();

	console.log(
		'Volunteer emails' + (baseline ? ' baseline' : '') + ': ' + counts.sent + ' sent, ' + counts.drafted + ' drafted, ' +
		counts.finished + ' finished from an earlier run, ' +
		counts.marked + ' recorded without an email, ' + counts.held + ' held, ' + counts.failed + ' failed.'
	);
	Object.keys(held).forEach(function (why) {
		console.log('Volunteer emails: held, ' + EMAILS_WHY_WORDS[why] + ': Shifts rows ' + held[why].join(', ') + '.');
	});
	var report = plan.problems.map(function (p) { return p.words; });
	if (held['send-as']) report.push('The script is not running as the send as address on Email templates, so nothing was drafted or sent.');
	if (failedRows.length) report.push('Gmail refused emails for Shifts rows ' + failedRows.join(', ') + '. Check the email address of the volunteer on those rows.');
	if (unrecordedRows.length) {
		report.push(
			'Emails went for Shifts rows ' + unrecordedRows.join(', ') +
			', but their Emails sent cells could not be written. The script tries again on its next run and does not send them twice.'
		);
	}
	if (report.length) emailsFail_(report.join('\n'));
	var noReportShiftsChanged = false;
	if (!baseline && !fromEdit) {
		noReportShiftsChanged = emailsApplyNoReport_(ss, data, now, staleRows, patchSent);
	}
	if (Object.keys(currentFp).length > 0) emailsWritePeopleFp_(props, currentFp);
	var finalShiftsFp =
		clearedRows.length || counts.sent || counts.drafted || counts.finished || counts.marked || noReportShiftsChanged
			? emailsShiftsFingerprint(data.shiftsGrid)
			: currentShiftsFp;
	if (Object.keys(finalShiftsFp).length > 0) emailsWriteShiftsFp_(props, finalShiftsFp);
	if (currentSheetLogFp && Object.keys(currentSheetLogFp).length > 0) emailsWriteSheetLogFp_(props, currentSheetLogFp);
	return true;
}

/** Reads all emailsSending:* records in one getProperties() call and prunes those >7 days old not due. */
function emailsLoadSending_(props, dueKeys, nowMs) {
	if (!props || typeof props.getProperties !== 'function') return {};
	var planned = emailsSendingPlan(props.getProperties(), dueKeys, nowMs);
	if (typeof props.deleteProperty === 'function') {
		planned.staleKeys.forEach(function (k) {
			props.deleteProperty(k);
		});
	}
	return planned.records;
}

/**
 * Re-reads one Shifts row right before writing or sending. Returns the row
 * number to use now (same row, or moved row found by unique ID), or 0 if the
 * row changed during the run.
 */
function emailsLiveShiftRow_(data, row) {
	var grid = data && data.shiftsGrid;
	if (!grid || !grid.sheet || !grid.display) return 0;
	var meta = data._liveMeta || {
		idCol: emailsShiftsIdColumn_(grid.values[0]),
		colIndices: emailsShiftCompareCols_(grid.values[0]),
		width: (grid.values[0] || []).length,
		uniqueIds: emailsUniqueShiftIdCounts(grid.display, emailsShiftsIdColumn_(grid.values[0]))
	};
	var loadedRow = grid.display[row - 1];
	if (!loadedRow || !meta.width) return 0;
	var sheet = grid.sheet;
	function getLastRow() {
		return typeof sheet.getLastRow === 'function' ? sheet.getLastRow() : grid.display.length;
	}
	function readDisplayRow(r) {
		var lastRow = getLastRow();
		if (r < 2 || r > lastRow) return null;
		var rng = sheet.getRange(r, 1, 1, meta.width);
		if (typeof rng.getDisplayValues === 'function') {
			var got = rng.getDisplayValues();
			return got && got[0] ? got[0] : null;
		}
		var all = sheet.getDataRange().getDisplayValues();
		return all && all[r - 1] ? all[r - 1] : null;
	}
	var live = readDisplayRow(row);
	if (live && emailsDisplayRowsEqual(loadedRow, live, meta.colIndices)) return row;
	if (meta.idCol < 0) return 0;
	var targetId = emailsTrim_(loadedRow[meta.idCol]);
	if (!targetId || meta.uniqueIds[targetId] !== 1) return 0;
	var lastRow = getLastRow();
	if (lastRow < 2) return 0;
	var idRng = sheet.getRange(2, meta.idCol + 1, lastRow - 1, 1);
	var idCells;
	if (typeof idRng.getDisplayValues === 'function') {
		idCells = idRng.getDisplayValues();
	} else {
		var allDisp = sheet.getDataRange().getDisplayValues();
		idCells = allDisp.slice(1).map(function (r) { return [r[meta.idCol]]; });
	}
	var foundRow = emailsFindUniqueIdRow(idCells, targetId);
	if (!foundRow || foundRow === row) return 0;
	var movedLive = readDisplayRow(foundRow);
	return movedLive && emailsDisplayRowsEqual(loadedRow, movedLive, meta.colIndices) ? foundRow : 0;
}

function emailsFollowUpLiveValue_(raw, zone) {
	if (emailsBlank_(raw)) return '';
	if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
		return Utilities.formatDate(raw, zone, 'yyyy-MM-dd');
	}
	if (emailsIsIso_(raw)) return raw;
	return emailsTextDate_(String(raw)) || emailsTrim_(raw);
}

function emailsPersonRowMatches_(peopleSheet, rowNum, idColIdx, nameColIdx, personId, volunteerName) {
	if (idColIdx >= 0) {
		var liveId = emailsTrim_(peopleSheet.getRange(rowNum, idColIdx + 1).getValue());
		if (personId) return liveId === personId;
		if (liveId) return false;
	}
	if (nameColIdx >= 0) {
		var liveName = emailsKey_(peopleSheet.getRange(rowNum, nameColIdx + 1).getValue());
		return liveName === emailsKey_(volunteerName);
	}
	return false;
}

/**
 * Runs unreported-shift follow-up steps on a timed run, whatever the email
 * modes: writes today's date and pink fill to Follow up on, adds the No report
 * chip to Shifts, and clears untouched pink dates once a shift is reported.
 */
function emailsApplyNoReport_(ss, data, now, staleRows, patchSent) {
	if (data.people.columns.followUp < 0) {
		console.log('Volunteer emails: People has no Follow up on column; unreported follow-ups skipped.');
		return false;
	}
	var steps = emailsNoReportSteps({ today: now.date, shifts: data.shifts, staleRows: staleRows }, data.people, now);
	if (!steps.length) return false;
	var peopleSheet = ss.getSheetByName(EMAILS_TABS.people);
	if (!peopleSheet) return false;
	var fuColIdx = data.people.columns.followUp;
	var fuCol = fuColIdx + 1;
	var idColIdx = data.people.columns.id;
	var nameColIdx = data.people.columns.name;
	var sentColIdx = data.shiftColumns.sent;
	var sentCol = sentColIdx + 1;
	var zone = ss.getSpreadsheetTimeZone();
	var pinkNorm = emailsNorm_(EMAILS_FOLLOW_UP_PINK);
	var shiftByRow = {};
	data.shifts.forEach(function (sh) {
		if (sh) shiftByRow[sh.row] = sh;
	});
	var flagged = 0;
	var chipped = 0;
	var unflagged = 0;
	var changedShifts = false;
	for (var i = 0; i < steps.length; i++) {
		var s = steps[i];
		try {
			var sh = shiftByRow[s.shiftRow];
			if (!sh) continue;
			var person = emailsFindPerson(data.people, sh.volunteer);
			var personId = person.ok ? person.id : '';
			if (s.act === 'flag') {
				var flagShiftRow = emailsLiveShiftRow_(data, s.shiftRow);
				if (!flagShiftRow) {
					console.log('Volunteer emails: Shifts row ' + s.shiftRow + ' changed during the run; left for the next run.');
					continue;
				}
				var recCell = data.shiftsGrid.sheet.getRange(flagShiftRow, sentCol);
				if (String(recCell.getFormula() || '').trim() !== '') continue;
				emailsRecord_(recCell, 'noReport', 'flagged', s.date, personId, sh.volunteer);
				patchSent(s.shiftRow, 'noReport', 'flagged', personId, sh.volunteer);
				changedShifts = true;
				var fuCell = peopleSheet.getRange(s.personRow, fuCol);
				if (String(fuCell.getFormula() || '').trim() !== '') continue;
				if (!emailsPersonRowMatches_(peopleSheet, s.personRow, idColIdx, nameColIdx, personId, sh.volunteer)) continue;
				if (emailsFollowUpLiveValue_(fuCell.getValue(), zone) !== '') continue;
				fuCell.setValue(s.date);
				if (typeof fuCell.setBackground === 'function') fuCell.setBackground(EMAILS_FOLLOW_UP_PINK);
				flagged++;
			} else if (s.act === 'chip') {
				var chipShiftRow = emailsLiveShiftRow_(data, s.shiftRow);
				if (!chipShiftRow) {
					console.log('Volunteer emails: Shifts row ' + s.shiftRow + ' changed during the run; left for the next run.');
					continue;
				}
				var chipCell = data.shiftsGrid.sheet.getRange(chipShiftRow, sentCol);
				if (String(chipCell.getFormula() || '').trim() !== '') continue;
				emailsRecord_(chipCell, 'noReport', 'not flagged', s.date, personId, sh.volunteer);
				patchSent(s.shiftRow, 'noReport', 'not flagged', personId, sh.volunteer);
				chipped++;
				changedShifts = true;
			} else if (s.act === 'unflag') {
				var clearCell = peopleSheet.getRange(s.personRow, fuCol);
				if (String(clearCell.getFormula() || '').trim() !== '') continue;
				if (!emailsPersonRowMatches_(peopleSheet, s.personRow, idColIdx, nameColIdx, personId, sh.volunteer)) continue;
				var liveDate = emailsFollowUpLiveValue_(clearCell.getValue(), zone);
				var liveBg = typeof clearCell.getBackground === 'function' ? emailsNorm_(clearCell.getBackground()) : '';
				if (liveDate !== s.date || liveBg !== pinkNorm) continue;
				clearCell.setValue('');
				if (typeof clearCell.setBackground === 'function') clearCell.setBackground(null);
				unflagged++;
			}
		} catch (err) {
			console.log('Volunteer emails: unreported follow-up step for Shifts row ' + s.shiftRow + ' failed: ' + emailsErrorKind_(err) + '.');
		}
	}
	if (changedShifts || flagged || chipped || unflagged) {
		SpreadsheetApp.flush();
		console.log('Volunteer emails: unreported follow-up: ' + flagged + ' flagged, ' + chipped + ' chipped, ' + unflagged + ' unflagged.');
	}
	return changedShifts;
}

/** Reads the stored People fingerprint from Script Properties, or null on the first run. */
function emailsReadPeopleFp_(props) {
	return emailsUnpackFingerprint(props.getProperties(), EMAILS_PEOPLE_FP_PREFIX);
}

/** Reads the stored Shifts fingerprint from Script Properties, or null on the first run. */
function emailsReadShiftsFp_(props) {
	return emailsUnpackFingerprint(props.getProperties(), EMAILS_SHIFTS_FP_PREFIX);
}

/** Reads the stored Sheet log fingerprint from Script Properties, or null on the first run. */
function emailsReadSheetLogFp_(props) {
	return emailsUnpackFingerprint(props.getProperties(), EMAILS_SHEET_LOG_FP_PREFIX);
}

/** Stores a chunked tab fingerprint in one setProperties call, skipping when unchanged and removing stale extra chunks. */
function emailsWriteFp_(props, fp, prefix) {
	var packed = emailsPackFingerprint(fp, undefined, prefix);
	var keys = Object.keys(packed);
	var existing = props.getProperties();
	var stale = [];
	var existingCount = 0;
	var unchanged = true;
	Object.keys(existing).forEach(function (k) {
		if (k.indexOf(prefix) !== 0) return;
		existingCount++;
		if (!Object.prototype.hasOwnProperty.call(packed, k)) {
			stale.push(k);
			unchanged = false;
		} else if (existing[k] !== packed[k]) {
			unchanged = false;
		}
	});
	if (existingCount !== keys.length) unchanged = false;
	if (unchanged) return;
	if (keys.length) props.setProperties(packed);
	stale.forEach(function (k) {
		props.deleteProperty(k);
	});
}

function emailsWritePeopleFp_(props, fp) {
	emailsWriteFp_(props, fp, EMAILS_PEOPLE_FP_PREFIX);
}

function emailsWriteShiftsFp_(props, fp) {
	emailsWriteFp_(props, fp, EMAILS_SHIFTS_FP_PREFIX);
}

function emailsWriteSheetLogFp_(props, fp) {
	emailsWriteFp_(props, fp, EMAILS_SHEET_LOG_FP_PREFIX);
}

/** Drafts or sends one email by the mode: 'sent' or 'drafted'. */
function emailsDeliver_(mode, mail, gate, fromAddress, fromName) {
	if (!mailAllowed(gate, mail.to)) throw new Error('not allowed');
	var options = {};
	if (mail.html) options.htmlBody = mail.html;
	if (fromAddress) options.from = fromAddress;
	if (fromName) options.name = fromName;
	var hasOptions = Object.keys(options).length > 0;
	if (mode === 'send') {
		if (hasOptions) GmailApp.sendEmail(mail.to, mail.subject, mail.body, options);
		else GmailApp.sendEmail(mail.to, mail.subject, mail.body);
		return 'sent';
	}
	if (hasOptions) GmailApp.createDraft(mail.to, mail.subject, mail.body, options);
	else GmailApp.createDraft(mail.to, mail.subject, mail.body);
	return 'drafted';
}

/** Reads latched Shifts IDs held by the stale-chip cap from Script Properties. */
function emailsReadStaleHeldIds_(props) {
	var raw = props && typeof props.getProperty === 'function' ? props.getProperty(EMAILS_STALE_HELD_IDS_KEY) : null;
	var map = {};
	var list = [];
	if (!raw) return { raw: raw, map: map, list: list };
	var parsed = null;
	try {
		parsed = JSON.parse(raw);
	} catch (_err) {
		parsed = String(raw).split(',');
	}
	if (!Array.isArray(parsed)) parsed = [];
	for (var i = 0; i < parsed.length; i++) {
		var id = emailsTrim_(parsed[i]);
		if (!id || map[id]) continue;
		map[id] = true;
		list.push(id);
	}
	return { raw: raw, map: map, list: list };
}

/** Updates latched stale-chip Shifts IDs in Script Properties only when changed. */
function emailsWriteStaleHeldIds_(props, prevRaw, ids) {
	if (!props) return;
	if (!ids.length) {
		if (prevRaw != null) {
			if (typeof props.deleteProperty === 'function') props.deleteProperty(EMAILS_STALE_HELD_IDS_KEY);
			else if (prevRaw !== '') props.setProperty(EMAILS_STALE_HELD_IDS_KEY, '');
		}
		return;
	}
	var nextRaw = JSON.stringify(ids);
	if (nextRaw === prevRaw) return;
	props.setProperty(EMAILS_STALE_HELD_IDS_KEY, nextRaw);
}

function emailsRowListWords_(rows) {
	return (rows.length === 1 ? 'row ' : 'rows ') + rows.join(', ');
}

/** Plain daily alert naming held future and past Shifts row numbers (never cell values). */
function emailsStaleAlertWords_(futureRows, pastRows, blankIdRows, causeRows, emptyCellRows) {
	var blankRows = blankIdRows || [];
	var emptyRows = emptyCellRows || [];
	var latchedRows = causeRows || [];
	var named = {};
	var i;
	for (i = 0; i < futureRows.length; i++) named[futureRows[i]] = true;
	for (i = 0; i < pastRows.length; i++) named[pastRows[i]] = true;
	if (blankRows.length && latchedRows.length) {
		for (i = 0; i < latchedRows.length; i++) named[latchedRows[i]] = true;
	}
	var total = Object.keys(named).length;
	var lead;
	if (futureRows.length) {
		lead =
			'Shifts ' +
			emailsRowListWords_(futureRows) +
			(futureRows.length === 1 ? ' has' : ' have') +
			' Emails sent chips or notes for a different volunteer, so the script left ' +
			(futureRows.length === 1 ? 'it' : 'them') +
			' alone and is not emailing ' +
			(futureRows.length === 1 ? 'that shift.' : 'those shifts.');
		if (pastRows.length) {
			lead +=
				' Past Shifts ' +
				emailsRowListWords_(pastRows) +
				(pastRows.length === 1 ? ' is' : ' are') +
				' also held.';
		}
	} else {
		lead =
			'Past Shifts ' +
			emailsRowListWords_(pastRows) +
			(pastRows.length === 1 ? ' has' : ' have') +
			' Emails sent chips or notes for a different volunteer, so the script left ' +
			(pastRows.length === 1 ? 'it' : 'them') +
			' alone and is not emailing ' +
			(pastRows.length === 1 ? 'that shift.' : 'those shifts.');
	}
	if (blankRows.length && latchedRows.length) {
		lead +=
			' Shifts ' +
			emailsRowListWords_(blankRows) +
			(blankRows.length === 1 ? ' has' : ' have') +
			' no ID and ' +
			(blankRows.length === 1 ? 'is' : 'are') +
			' held while Shifts ' +
			emailsRowListWords_(latchedRows) +
			(latchedRows.length === 1 ? ' stays held.' : ' stay held.');
	}
	if (emptyRows.length) {
		lead +=
			' Shifts ' +
			emailsRowListWords_(emptyRows) +
			(emptyRows.length === 1 ? ' has an empty Emails sent cell, but its note' : ' have empty Emails sent cells, but their notes') +
			' still name a different volunteer. If the spot was opened on purpose, right-click the Emails sent cell, choose Delete note, and the row is released. If nobody meant to change it, ask Dom.';
	}
	return (
		lead +
		(total === 1
			? " Edit its Volunteer cell or clear its Emails sent cell if you meant to reassign it. If nobody meant to change it, ask Dom."
			: " Edit each row's Volunteer cell or clear its Emails sent cell if you meant to reassign them. If nobody meant to change them, ask Dom.")
	);
}

/**
 * Clears chips and their script notes on Shifts rows whose note records a
 * different recipient People ID and Volunteer hash than the row's current
 * volunteer. Updates both the sheet and `data.shifts` in memory so `emailsPlan`
 * acts on the fresh state. Never overwrites formula cells. When the timed cap
 * trips (`EMAILS_MAX_STALE_ROWS` or more future rows), latches the held rows'
 * Shifts IDs in `emailsStaleHeldIds` so later timed runs keep holding them
 * (along with any mismatched rows that lack a Shifts ID while any latched row
 * remains active on Shifts) until the row's chips are cleared with a filled
 * Volunteer or clean cell note, its Volunteer matches People with no chip or
 * note for a different volunteer, it is past and outside the 5-day report
 * window, edited one row at a time to a person on People, or released by
 * `acceptShiftsAsIs` (which also prunes missing IDs). A latched ID whose row is
 * gone stays in `emailsStaleHeldIds` without holding anything else. Daily alerts
 * name every held future cap/latched row, every held past row up to
 * `EMAILS_STALE_PAST_ALERT_DAYS` days after its shift date, and the latched
 * row(s) causing a blank-ID row hold. Returns `{ cleared, held }`, where `held`
 * lists every un-cleared stale or latched row so `emailsPlan` holds them
 * instead of emailing on stale chips.
 */
function emailsClearStaleChips_(data, onlyRow, now, baseline, props) {
	var sentColIdx = data.shiftColumns.sent;
	if (sentColIdx < 0) return { cleared: [], held: [] };
	var idCol = emailsShiftsIdColumn_(data.shiftsGrid.values[0]);
	if (idCol < 0) return { cleared: [], held: [] };
	var store = props || PropertiesService.getScriptProperties();
	var latch = emailsReadStaleHeldIds_(store);
	var refNow = now || emailsNow_();
	var sentCol = sentColIdx + 1;
	var volColIdx = data.shiftColumns.volunteer;
	var values = data.shiftsGrid.values;
	var notes = data.shiftsGrid.notes;
	var display = data.shiftsGrid.display;
	var clearedRows = [];
	var found = [];
	var extraLatchedIds = [];
	var seenLatchedIds = {};
	var latchedCauseRows = [];
	var hasLatched = false;
	for (var r = 1; r < values.length; r++) {
		var shift = data.shifts[r - 1] || null;
		var rowId = values[r] ? emailsTrim_(values[r][idCol]) : '';
		var latched = !!(rowId && latch.map[rowId]);
		if (latched) seenLatchedIds[rowId] = true;
		var rawCell = display[r] ? display[r][sentColIdx] : '';
		var rawNote = notes && notes[r] ? notes[r][sentColIdx] : '';
		var volName = shift ? shift.volunteer : (volColIdx >= 0 && display[r] ? emailsTrim_(display[r][volColIdx]) : '');
		var res = emailsStaleChipsForRow(rawCell, rawNote, volName, data.people);
		if (!res.clear && !(latched && !res.settled)) continue;
		if (!shift) {
			if (latched && !res.settled && rowId) {
				extraLatchedIds.push(rowId);
				hasLatched = true;
				latchedCauseRows.push(r + 1);
			}
			continue;
		}
		var pastOutsideWindow =
			!emailsNotStarted_(shift, refNow) &&
			emailsDaysBetween(shift.date, refNow.date) > EMAILS_REPORT_DAYS;
		if (pastOutsideWindow) {
			if (onlyRow && shift.row === onlyRow && res.clear) {
				found.push({ shift: shift, res: res, id: rowId, latched: false });
			}
			continue;
		}
		if (latched && !res.settled) {
			hasLatched = true;
			latchedCauseRows.push(shift.row);
		}
		found.push({ shift: shift, res: res, id: rowId, latched: latched, emptyCell: !emailsTrim_(rawCell) });
	}
	var futureFound = [];
	for (var f = 0; f < found.length; f++) {
		if (emailsNotStarted_(found[f].shift, refNow)) futureFound.push(found[f]);
	}
	var capTripped = !onlyRow && futureFound.length >= EMAILS_MAX_STALE_ROWS;
	var toClear;
	if (!onlyRow) {
		// A timed run that finds many reassigned future rows at once is more likely
		// a sort the guard missed than real reassignments: clear none, latch their IDs,
		// alert once a day naming all held future and recent past rows, and hold them all.
		// Latched rows stay held on timed runs whatever the count, and while an active
		// latched row stays on Shifts, timed runs also hold mismatched rows whose Shifts ID is blank.
		toClear = capTripped
			? []
			: futureFound.filter(function (item) {
				return item.res.clear && !item.latched && (item.id || !hasLatched);
			});
	} else {
		// A single Volunteer edit clears only that row while keeping every other
		// mismatched or latched row held in the plan so single-row edits never lift the hold.
		toClear = found.filter(function (item) { return item.res.clear && item.shift.row === onlyRow; });
	}
	var clearedSet = {};
	var settledAfterClear = {};
	for (var k = 0; k < toClear.length; k++) {
		var clearItem = toClear[k];
		var shift = clearItem.shift;
		var res = clearItem.res;
		var record = data.shiftsGrid.sheet.getRange(shift.row, sentCol);
		if (String(record.getFormula() || '').trim() !== '') continue;
		record.setValue(res.cell);
		record.setNote(res.note);
		emailsPatchShiftsSent_(data.shiftsGrid, shift.row, sentColIdx, res.cell, res.note);
		shift.sent = emailsChips_(res.cell);
		shift.confirmedAt = emailsConfirmedAt_(res.note);
		shift.noReportFlaggedDate = emailsNoReportDate_(res.note);
		clearedRows.push(shift.row);
		clearedSet[shift.row] = true;
		settledAfterClear[shift.row] = emailsStaleChipsForRow(res.cell, res.note, shift.volunteer, data.people).settled;
	}
	var heldRows = [];
	var nextLatchedIds = [];
	var nextLatchedSet = {};
	function addLatchedId(id) {
		if (id && !nextLatchedSet[id]) {
			nextLatchedSet[id] = true;
			nextLatchedIds.push(id);
		}
	}
	for (var e = 0; e < extraLatchedIds.length; e++) {
		addLatchedId(extraLatchedIds[e]);
	}
	var alertFuture = [];
	var alertPast = [];
	var blankIdHeldRows = [];
	var emptyCellHeldRows = [];
	for (var h = 0; h < found.length; h++) {
		var item = found[h];
		var rowNum = item.shift.row;
		if (clearedSet[rowNum]) {
			if (item.latched && !settledAfterClear[rowNum]) addLatchedId(item.id);
			continue;
		}
		heldRows.push(rowNum);
		if (capTripped || item.latched) addLatchedId(item.id);
		if (!onlyRow) {
			if (emailsNotStarted_(item.shift, refNow)) {
				if (capTripped || item.latched || (!item.id && hasLatched)) {
					alertFuture.push(rowNum);
					if (item.emptyCell) emptyCellHeldRows.push(rowNum);
					if (!capTripped && !item.latched && !item.id && hasLatched) {
						blankIdHeldRows.push(rowNum);
					}
				}
			} else if (emailsDaysBetween(item.shift.date, refNow.date) <= EMAILS_STALE_PAST_ALERT_DAYS) {
				alertPast.push(rowNum);
				if (item.emptyCell) emptyCellHeldRows.push(rowNum);
			}
		}
	}
	for (var li = 0; li < latch.list.length; li++) {
		var prevId = latch.list[li];
		if (!seenLatchedIds[prevId]) addLatchedId(prevId);
	}
	emailsWriteStaleHeldIds_(store, latch.raw, nextLatchedIds);
	if (!onlyRow && (alertFuture.length || alertPast.length)) {
		var logParts = [];
		if (alertFuture.length) {
			logParts.push(alertFuture.length + ' future Shifts rows have chips for a different volunteer (rows ' + alertFuture.join(', ') + ')');
		}
		if (alertPast.length) {
			logParts.push(alertPast.length + ' past Shifts rows held (rows ' + alertPast.join(', ') + ')');
		}
		if (blankIdHeldRows.length && latchedCauseRows.length) {
			logParts.push(
				blankIdHeldRows.length +
					' blank-ID Shifts rows held (rows ' +
					blankIdHeldRows.join(', ') +
					') because of latched Shifts rows (' +
					latchedCauseRows.join(', ') +
					')'
			);
		}
		console.log('Volunteer emails: ' + logParts.join('; ') + '; cleared none of those. Edit each row\'s Volunteer to clear it.');
		if (!baseline) {
			emailsFail_(emailsStaleAlertWords_(alertFuture, alertPast, blankIdHeldRows, latchedCauseRows, emptyCellHeldRows), EMAILS_STALE_CHIPS_KEY);
		}
	}
	return { cleared: clearedRows, held: heldRows };
}

function emailsPatchShiftsSent_(shiftsGrid, row, colIdx, cellVal, noteVal) {
	var rIdx = row - 1;
	if (shiftsGrid.values && shiftsGrid.values[rIdx]) shiftsGrid.values[rIdx][colIdx] = cellVal;
	if (shiftsGrid.display && shiftsGrid.display[rIdx]) shiftsGrid.display[rIdx][colIdx] = String(cellVal == null ? '' : cellVal);
	if (shiftsGrid.notes && shiftsGrid.notes[rIdx]) shiftsGrid.notes[rIdx][colIdx] = noteVal;
}

/**
 * The no-repeat record: adds the email's chip to a Shifts row's Emails sent
 * cell, keeping its other chips, and the note line "<chip> <outcome> <date>
 * [id:<personId> v:<volHash>]" (Confirmation lines carry the time too: see emailsNoteStamp).
 */
function emailsRecord_(cell, key, outcome, today, personId, volunteerName) {
	cell.setValue(addEmailChip(cell.getValue(), EMAILS_KINDS[key].shiftChip));
	cell.setNote(addEmailNote(cell.getNote(), emailsShiftNoteFor(key, outcome, today, personId, volunteerName)));
}

/* ---------- The address check: read and flag only ---------- */

/**
 * Checks People's Home addresses with the Maps geocoder, held to Washington,
 * DC, and lists each People row whose address is not found in DC, or is
 * outside it, on the hidden Address check tab. It runs only when the Script
 * Property addressCheckOn is `yes`. It reads People and never writes to it: it
 * writes only the Address check tab and its own Script Properties (the cache).
 * Any error is caught and logged by its kind, so it never stops the emails.
 */
function emailsAddressRun_() {
	try {
		var props = PropertiesService.getScriptProperties();
		if (props.getProperty(EMAILS_ADDRESS_SWITCH) !== 'yes') return;
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		var peopleSheet = ss.getSheetByName(EMAILS_TABS.people);
		if (!peopleSheet) {
			console.log('Volunteer emails: address check skipped, the People tab is missing.');
			return;
		}
		var values = peopleSheet.getDataRange().getValues();
		var read = emailsAddressRows(values);
		if (read.column < 0) {
			console.log('Volunteer emails: address check skipped, People has no ' + EMAILS_ADDRESS_HEADER + ' column.');
			return;
		}
		var addressOf = {};
		var rows = read.rows.map(function (r) {
			var address = emailsAddressNorm(values[r.index][read.column]);
			var key = emailsAddressHash_(address);
			addressOf[key] = address;
			return { row: r.row, key: key };
		});
		var cache = props.getProperties();
		var today = emailsNow_().date;
		var ask = emailsAddressPlan({ rows: rows, cache: cache, cap: EMAILS_ADDRESS_CAP, today: today });
		var found = {};
		var looked = 0;
		if (ask.geocode.length) {
			var b = EMAILS_ADDRESS_BOUNDS;
			var geocoder = Maps.newGeocoder().setBounds(b.south, b.west, b.north, b.east).setRegion('us');
			for (var i = 0; i < ask.geocode.length; i++) {
				var key = ask.geocode[i];
				try {
					found[key] = emailsAddressVerdict(geocoder.geocode(addressOf[key]));
				} catch (err) {
					console.log('Volunteer emails: address check, the geocoder failed: ' + emailsErrorKind_(err) + '.');
					break;
				}
				looked++;
				// No answer (a quota or a refusal): the rest wait for a later run.
				if (!found[key]) break;
			}
		}
		var plan = emailsAddressPlan({ rows: rows, cache: cache, cap: EMAILS_ADDRESS_CAP, today: today, found: found });
		Object.keys(plan.updates).forEach(function (k) {
			props.setProperty(k, plan.updates[k]);
		});
		plan.stale.forEach(function (k) {
			props.deleteProperty(k);
		});
		emailsAddressWrite_(ss, plan.flags);
		console.log(
			'Volunteer emails: address check, ' + rows.length + ' addresses, ' + looked + ' looked up, ' +
			plan.flags.length + ' flagged, ' + plan.waiting + ' waiting for a later run.'
		);
	} catch (err) {
		console.log('Volunteer emails: the address check stopped: ' + emailsErrorKind_(err) + '.');
	}
}

/** The cache key of an address: its SHA-256 as hex, so no address is stored. */
function emailsAddressHash_(address) {
	return emailsHex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, address, Utilities.Charset.UTF_8));
}

/** Rewrites the hidden Address check tab (made, hidden, when missing): the header, then one row per flag. */
function emailsAddressWrite_(ss, flags) {
	var sheet = ss.getSheetByName(EMAILS_ADDRESS_TAB);
	if (!sheet) {
		sheet = ss.insertSheet(EMAILS_ADDRESS_TAB);
		sheet.hideSheet();
	}
	var rows = emailsAddressSheetRows(flags);
	var last = sheet.getLastRow();
	if (last > rows.length) sheet.getRange(rows.length + 1, 1, last - rows.length, 2).clearContent();
	sheet.getRange(1, 1, rows.length, 2).setValues(rows);
	SpreadsheetApp.flush();
}

/** The kind of an error, never its message: a message can quote a cell. */
function emailsErrorKind_(err) {
	return (err && err.name) || 'Error';
}

/** Logs the problem, and mails the account running the script once per key until cleared. */
function emailsAlertOnce_(props, propKey, words) {
	try {
		if (props.getProperty(propKey)) return;
		var me = Session.getEffectiveUser().getEmail();
		if (!me) return;
		var gate = emailsMailGate_();
		if (!mailAllowed(gate, me)) {
			console.log('Volunteer emails: alert held, recipient not allowed on this copy.');
			return;
		}
		MailApp.sendEmail(
			me,
			'Volunteer HQ: the volunteer email script needs a look',
			'The volunteer email script in ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' needs a look.\n\n' +
				words + '\n\n' +
				'You get this alert once until the ID column is back.'
		);
		props.setProperty(propKey, emailsNow_().date);
	} catch (err) {
		console.log('Volunteer emails: the alert email could not be sent: ' + emailsErrorKind_(err) + '.');
	}
}

/** Logs the problem, and mails the account running the script at most once a day per property key. */
function emailsFail_(words, propKey) {
	console.log('Volunteer emails need a look: ' + words);
	try {
		var props = PropertiesService.getScriptProperties();
		var today = emailsNow_().date;
		var key = propKey || EMAILS_FAILURE_KEY;
		if (props.getProperty(key) === today) return;
		var me = Session.getEffectiveUser().getEmail();
		if (!me) return;
		var gate = emailsMailGate_();
		if (!mailAllowed(gate, me)) {
			console.log('Volunteer emails: failure alert held, recipient not allowed on this copy.');
			return;
		}
		MailApp.sendEmail(
			me,
			'Volunteer HQ: the volunteer email script needs a look',
			'The volunteer email script in ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' could not do everything.\n\n' +
				words + '\n\n' +
				'Fix it in the workbook and the script tries again within five minutes. ' +
				'You get this email at most once a day.'
		);
		props.setProperty(key, today);
	} catch (err) {
		console.log('Volunteer emails: the failure email could not be sent: ' + emailsErrorKind_(err) + '.');
	}
}
