/**
 * The Welcome email's Google calls and Email Status migration. The rules are in Core.js.
 * Specs:
 * - docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * - docs/superpowers/specs/2026-12-09-email-status-column-design.md
 * - docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md
 * Install guide: docs/runbooks/welcome-email-script.md
 *
 * It writes only People's Email Status (or Welcome email sent) column. Logs carry
 * row numbers and counts, never a name, an email or a link.
 */

var WELCOME_PEOPLE = 'People';
var WELCOME_SHIFTS = 'Shifts';
var WELCOME_TEMPLATES = 'Email templates';
var WELCOME_FAILURE_KEY = 'welcomeFailureMailedOn';
var WELCOME_SORT_FAILURE_KEY = 'welcomeSortHoldMailedOn';
var WELCOME_SHIFTS_SORT_FAILURE_KEY = 'welcomeShiftsSortHoldMailedOn';
var WELCOME_NO_ID_KEY = 'welcomeNoIdAlertedOn';
var WELCOME_NO_SHIFTS_ID_KEY = 'welcomeNoShiftsIdAlertedOn';
var WELCOME_BASELINE_KEY = 'welcomeBaselineDone';
var WELCOME_NO_ID_WORDS =
	'People has no ID column; the People sort guard is off. Add the ID column back to protect against one-column sorts.';
var WELCOME_NO_SHIFTS_ID_WORDS =
	'Shifts has no ID column; the Shifts sort guard is off. Add the ID column back to protect against one-column sorts.';

function welcomeWithLock_(logPrefix, fn) {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) {
		console.log(logPrefix + ': another run is going; this one stopped.');
		return;
	}
	try {
		fn();
	} finally {
		lock.releaseLock();
	}
}

function welcomePass_() {
	try {
		welcomeRun_();
	} catch (err) {
		welcomeFail_('The run stopped on an error: ' + welcomeErrorKind_(err) + '.');
	}
}

function welcomeEmailsPass_(fromEdit, edit) {
	if (typeof emailsRunLocked_ !== 'function') return;
	try {
		emailsRunLocked_(fromEdit, edit);
	} catch (err) {
		if (typeof emailsFail_ === 'function') {
			emailsFail_('The run stopped on an error: ' + welcomeErrorKind_(err) + '.');
		} else {
			console.log('Volunteer emails stopped: ' + welcomeErrorKind_(err) + '.');
		}
	}
}

/** Run by the timed trigger. Runs Welcome first, then shift emails under one lock. */
function runWelcome() {
	welcomeWithLock_('Welcome email', function () {
		welcomePass_();
		welcomeEmailsPass_(false);
	});
}

/** The edit trigger: acts on People for Welcome, or Shifts / Sheet log for shift emails. */
function onEditWelcome(e) {
	var sheet = e && e.range && e.range.getSheet();
	if (!sheet) return;
	var name = sheet.getName();
	if (name === WELCOME_PEOPLE) {
		welcomeWithLock_('Welcome email', welcomePass_);
		return;
	}
	if (
		typeof emailsRunLocked_ === 'function' &&
		typeof EMAILS_TABS !== 'undefined' &&
		(name === EMAILS_TABS.shifts || name === EMAILS_TABS.sheetLog)
	) {
		var edit = typeof emailsEditTarget_ === 'function' ? emailsEditTarget_(e) : null;
		welcomeWithLock_('Volunteer emails', function () {
			welcomeEmailsPass_(true, edit);
		});
	}
}

/**
 * Run once by the installer. First, once only, the baseline: every People row
 * already at Onboarding call done gets Already onboarded and no email, so the
 * first timed run cannot email them. Then it removes this script's old triggers
 * and adds the two it needs. Only triggers that call runWelcome or onEditWelcome
 * are removed, so the workbook's own script, in the same project, keeps its triggers.
 */
function installTriggers() {
	welcomeBaseline_();
	ScriptApp.getProjectTriggers().forEach(function (t) {
		var fn = t.getHandlerFunction();
		if (fn === 'runWelcome' || fn === 'onEditWelcome') ScriptApp.deleteTrigger(t);
	});
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	ScriptApp.newTrigger('onEditWelcome').forSpreadsheet(ss).onEdit().create();
	ScriptApp.newTrigger('runWelcome').timeBased().everyMinutes(5).create();
	console.log('Welcome email: 2 triggers installed.');
}

/**
 * The one-time baseline. Skipped when the welcomeBaselineDone property is set.
 * Writes only Email Status (or Welcome email sent), leaves formulas and handled
 * cells as they are, and sends and drafts nothing. Throws when People cannot be
 * read, so the triggers are not installed before the baseline is done.
 */
function welcomeBaseline_() {
	var props = PropertiesService.getScriptProperties();
	if (props.getProperty(WELCOME_BASELINE_KEY)) {
		console.log('Welcome email: the baseline was already done; skipped.');
		return;
	}
	var people = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(WELCOME_PEOPLE);
	if (!people) throw new Error('The People tab is missing.');
	var values = people.getDataRange().getValues();
	var marked = 0;
	if (values.length >= 2) {
		var columns = findColumns(values[0]);
		if (columns.missing.length) {
			throw new Error('People is missing these columns: ' + columns.missing.join(', ') + '.');
		}
		var rows = values.slice(1);
		var formulas = people.getRange(2, columns.stamp + 1, rows.length, 1).getFormulas().map(function (r) { return r[0]; });
		var mark = baselineRows(rows, columns, formulas);
		// Write each run of marked rows with one setValues; other cells are not touched.
		for (var i = 0; i < rows.length; i++) {
			if (!mark[i]) continue;
			var end = i;
			while (end + 1 < rows.length && mark[end + 1]) end++;
			var run = [];
			for (var j = i; j <= end; j++) {
				run.push([addEmailChip(rows[j][columns.stamp], WELCOME_BASELINE_STAMP)]);
			}
			people.getRange(i + 2, columns.stamp + 1, run.length, 1).setValues(run);
			marked += run.length;
			i = end;
		}
		if (marked) SpreadsheetApp.flush();
	}
	console.log('Welcome email: baseline marked ' + marked + ' rows Already onboarded.');
	props.setProperty(
		WELCOME_BASELINE_KEY,
		Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
	);
}

function welcomeIsLive_(gate) {
	var liveId = String((gate && gate.liveId) || '').trim();
	return !!liveId && liveId === String((gate && gate.spreadsheetId) || '').trim();
}

/** Reads the recipient guard inputs for the active spreadsheet. */
function welcomeMailGate_() {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var spreadsheetId = String(ss.getId() || '');
	var props = PropertiesService.getScriptProperties();
	var liveId = String(props.getProperty(LIVE_ID_KEY) || '');
	var sheet = ss.getSheetByName(AUDIT_SETTINGS_TAB);
	var allowed = sheet ? readAllowedRecipients(sheet.getDataRange().getValues()) : [];
	return {
		spreadsheetId: spreadsheetId,
		liveId: liveId,
		allowed: allowed,
		hasTab: Boolean(sheet)
	};
}

function welcomeRun_() {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var templatesSheet = ss.getSheetByName(WELCOME_TEMPLATES);
	if (!templatesSheet) {
		welcomeFail_('The Email templates tab is missing.');
		return;
	}
	var t = readTemplateRows(templatesSheet.getDataRange().getValues());
	if (t.mode === 'off') return;

	var me = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
	if (!t.sendAs || t.sendAs.toLowerCase() !== me) {
		welcomeFail_('The script is not running as the send as address on Email templates, so nothing was drafted or sent.');
		return;
	}
	if (t.fromAddress) {
		var aliases = typeof GmailApp.getAliases === 'function' ? GmailApp.getAliases() : [];
		if (!welcomeFromOk(t.fromAddress, me, aliases)) {
			welcomeFail_('The from address on Email templates is not a Gmail Send mail as alias for this account, so nothing was drafted or sent.');
			return;
		}
	}

	var problems = checkTemplate(t.subject, t.body);
	if (problems.length) {
		welcomeFail_(problems.map(function (p) { return p.words; }).join('\n'));
		return;
	}
	if (ss.getSpreadsheetTimeZone() !== Session.getScriptTimeZone()) {
		welcomeFail_('The workbook and the script are set to different time zones. Set both to Eastern time.');
		return;
	}

	var people = ss.getSheetByName(WELCOME_PEOPLE);
	if (!people) {
		welcomeFail_('The People tab is missing.');
		return;
	}
	var values = people.getDataRange().getValues();
	if (values.length < 2) return;
	var columns = findColumns(values[0]);
	if (columns.missing.length) {
		welcomeFail_('People is missing these columns: ' + columns.missing.join(', ') + '.');
		return;
	}
	var props = PropertiesService.getScriptProperties();
	if (welcomePeopleIdColumn(values[0]) < 0) {
		console.log('Welcome email: People has no ID column; the People sort guard is off.');
		welcomeAlertOnce_(props, WELCOME_NO_ID_KEY, WELCOME_NO_ID_WORDS);
	} else if (typeof props.deleteProperty === 'function' && props.getProperty(WELCOME_NO_ID_KEY)) {
		props.deleteProperty(WELCOME_NO_ID_KEY);
	}
	var currentFp = welcomePeopleFingerprint(values);
	var storedFp = welcomeReadPeopleFp_(props);
	var sortCheck = welcomeCheckPeopleSort(storedFp, currentFp);
	if (sortCheck.hold) {
		console.log('Welcome email: People sort guard triggered (' + sortCheck.changed + ' of ' + sortCheck.anchored + ' rows); holding all emails.');
		welcomeFail_(WELCOME_SORT_HOLD_WORDS, WELCOME_SORT_FAILURE_KEY);
		return;
	}
	var currentShiftsFp = null;
	var shiftsSheet = ss.getSheetByName(WELCOME_SHIFTS);
	if (shiftsSheet) {
		var shiftsRange = shiftsSheet.getDataRange();
		var zone = ss.getSpreadsheetTimeZone();
		var shiftsValues = shiftsRange.getValues().map(function (r) {
			return r.map(function (v) {
				if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, zone, 'yyyy-MM-dd');
				return welcomeTextDate_(v) || v;
			});
		});
		if (shiftsValues.length >= 2) {
			if (welcomeShiftsIdColumn(shiftsValues[0]) < 0) {
				console.log('Welcome email: Shifts has no ID column; the Shifts sort guard is off.');
				welcomeAlertOnce_(props, WELCOME_NO_SHIFTS_ID_KEY, WELCOME_NO_SHIFTS_ID_WORDS);
			} else if (typeof props.deleteProperty === 'function' && props.getProperty(WELCOME_NO_SHIFTS_ID_KEY)) {
				props.deleteProperty(WELCOME_NO_SHIFTS_ID_KEY);
			}
			var shiftsDisplay = typeof shiftsRange.getDisplayValues === 'function' ? shiftsRange.getDisplayValues() : shiftsValues;
			currentShiftsFp = welcomeShiftsFingerprint({ values: shiftsValues, display: shiftsDisplay });
			var storedShiftsFp = welcomeReadShiftsFp_(props);
			var shiftsSortCheck = welcomeCheckShiftsSort(storedShiftsFp, currentShiftsFp);
			if (shiftsSortCheck.hold) {
				console.log('Welcome email: Shifts sort guard triggered (' + shiftsSortCheck.changed + ' of ' + shiftsSortCheck.anchored + ' rows); holding all emails.');
				welcomeFail_(WELCOME_SHIFTS_SORT_HOLD_WORDS, WELCOME_SHIFTS_SORT_FAILURE_KEY);
				return;
			}
		}
	}
	var rows = values.slice(1);
	var formulas = people.getRange(2, columns.stamp + 1, rows.length, 1).getFormulas().map(function (r) { return r[0]; });
	var due = dueRows(rows, columns, formulas);

	var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
	var counts = { sent: 0, drafted: 0, noEmail: 0, held: 0, failed: 0 };
	var failedRows = [];
	var gate = null;
	for (var i = 0; i < rows.length; i++) {
		if (due[i] === 'skip') continue;
		var rowNumber = i + 2;
		var stampCell = people.getRange(rowNumber, columns.stamp + 1);
		if (due[i] === 'no-email') {
			stampCell.setValue(addEmailChip(stampCell.getValue(), welcomeChipFor('no-email')));
			SpreadsheetApp.flush();
			counts.noEmail++;
			console.log('Welcome email: row ' + rowNumber + ' has no email.');
			continue;
		}
		if (t.mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) {
			console.log('Welcome email: the daily quota is used up; stopped for today.');
			break;
		}
		var cells = rows[i];
		var mail = fillWelcome(t.subject, t.body, { name: cells[columns.name], link: cells[columns.link] });
		var to = String(cells[columns.email]).trim();
		if (!gate) {
			gate = welcomeMailGate_();
			if (!gate.hasTab && !welcomeIsLive_(gate)) {
				console.log('Welcome email: no Audit settings tab and not the live workbook; nothing will be sent.');
			}
		}
		if (!mailAllowed(gate, to)) {
			counts.held++;
			console.log('Welcome email: row ' + rowNumber + ' held: recipient not allowed on this copy.');
			continue;
		}
		var options = t.fromAddress ? { from: t.fromAddress } : null;
		try {
			var outcome = t.mode === 'send' ? 'sent' : 'drafted';
			if (outcome === 'sent') {
				if (options) GmailApp.sendEmail(to, mail.subject, mail.body, options);
				else GmailApp.sendEmail(to, mail.subject, mail.body);
				counts.sent++;
			} else {
				if (options) GmailApp.createDraft(to, mail.subject, mail.body, options);
				else GmailApp.createDraft(to, mail.subject, mail.body);
				counts.drafted++;
			}
			stampCell.setValue(addEmailChip(stampCell.getValue(), welcomeChipFor(outcome)));
			stampCell.setNote(addEmailNote(stampCell.getNote(), welcomeNoteFor(outcome, today)));
			SpreadsheetApp.flush();
			console.log('Welcome email: row ' + rowNumber + ' done.');
		} catch (err) {
			counts.failed++;
			failedRows.push(rowNumber);
			console.log('Welcome email: row ' + rowNumber + ' failed: ' + welcomeErrorKind_(err) + '.');
		}
	}
	console.log(
		'Welcome email: ' + counts.sent + ' sent, ' + counts.drafted + ' drafted, ' +
		counts.noEmail + ' with no email, ' + counts.held + ' held, ' + counts.failed + ' failed.'
	);
	if (failedRows.length) {
		welcomeFail_('Gmail refused the Welcome email for People rows ' + failedRows.join(', ') + '. Check the email address on those rows.');
	}
	if (Object.keys(currentFp).length > 0) welcomeWritePeopleFp_(props, currentFp);
	if (currentShiftsFp && Object.keys(currentShiftsFp).length > 0) welcomeWriteShiftsFp_(props, currentShiftsFp);
}

/** Reads the stored People fingerprint from Script Properties, or null on the first run. */
function welcomeReadPeopleFp_(props) {
	return typeof props.getProperties === 'function' ? welcomeUnpackFingerprint(props.getProperties(), WELCOME_PEOPLE_FP_PREFIX) : null;
}

/** Reads the stored Shifts fingerprint from Script Properties, or null on the first run. */
function welcomeReadShiftsFp_(props) {
	return typeof props.getProperties === 'function' ? welcomeUnpackFingerprint(props.getProperties(), WELCOME_SHIFTS_FP_PREFIX) : null;
}

/** Stores a chunked tab fingerprint in one setProperties call, skipping when unchanged and removing stale extra chunks. */
function welcomeWriteFp_(props, fp, prefix) {
	var packed = welcomePackFingerprint(fp, undefined, prefix);
	var keys = Object.keys(packed);
	if (typeof props.getProperties !== 'function' || typeof props.setProperties !== 'function') {
		if (!keys.length) return;
		keys.forEach(function (k) {
			props.setProperty(k, packed[k]);
		});
		return;
	}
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
	if (typeof props.deleteProperty === 'function') {
		stale.forEach(function (k) {
			props.deleteProperty(k);
		});
	}
}

function welcomeWritePeopleFp_(props, fp) {
	welcomeWriteFp_(props, fp, WELCOME_PEOPLE_FP_PREFIX);
}

function welcomeWriteShiftsFp_(props, fp) {
	welcomeWriteFp_(props, fp, WELCOME_SHIFTS_FP_PREFIX);
}

function emailStatusMigrationContext_() {
	var people = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(WELCOME_PEOPLE);
	if (!people) throw new Error('The People tab is missing.');
	var values = people.getDataRange().getValues();
	if (!values.length) throw new Error('The People tab is empty.');
	var columns = findColumns(values[0]);
	if (columns.stamp < 0) {
		throw new Error('People is missing the Email Status (or Welcome email sent) column.');
	}
	var rows = values.slice(1);
	var formulas = [];
	var notes = [];
	if (rows.length) {
		var colRange = people.getRange(2, columns.stamp + 1, rows.length, 1);
		formulas = colRange.getFormulas().map(function (r) { return r[0]; });
		notes = colRange.getNotes().map(function (r) { return r[0]; });
	}
	return {
		people: people,
		col: columns.stamp + 1,
		plan: planEmailStatusMigration(values[0], rows, columns.stamp, formulas, notes)
	};
}

function logMigrationPlan_(prefix, plan, applied) {
	var c = plan.counts;
	var headerState = plan.headerNeedsRename
		? (applied ? 'renamed to "' + EMAIL_STATUS_HEADER + '"' : 'will become "' + EMAIL_STATUS_HEADER + '"')
		: 'is already "' + EMAIL_STATUS_HEADER + '"';
	console.log(prefix + ': header ' + headerState + '.');
	console.log(
		prefix + ': ' + c.total + ' rows checked (' +
		c.sent + ' sent, ' + c.drafted + ' drafted, ' + c.noEmail + ' no-email, ' +
		c.alreadyOnboarded + ' already-onboarded, ' + c.skip + ' skip, ' +
		c.alreadyChips + ' already-chips, ' + c.blank + ' blank, ' +
		c.formula + ' formula, ' + c.other + ' other).'
	);
	if (plan.otherRows.length) {
		console.log(prefix + ': rows with unrecognized text (left as-is): ' + plan.otherRows.join(', ') + '.');
	}
}

/**
 * Dry run for the one-time Email Status migration. Logs counts and row numbers
 * only; writes nothing to the workbook. Run from the Apps Script editor first.
 */
function migrateEmailStatusDryRun() {
	welcomeWithLock_('Email Status dry run', function () {
		var ctx = emailStatusMigrationContext_();
		logMigrationPlan_('Email Status dry run', ctx.plan, false);
	});
}

/**
 * One-time migration from Welcome email sent to Email Status.
 * Renames the header, converts each old stamp into its chip and dated note,
 * and sets the dropdown validation rule. Afterwards, turn on "Allow multiple
 * selections" (Chip style) under Data > Data validation in Google Sheets.
 */
function migrateEmailStatus() {
	welcomeWithLock_('Email Status migration', function () {
		var ctx = emailStatusMigrationContext_();
		var plan = ctx.plan;
		if (plan.headerNeedsRename) {
			ctx.people.getRange(1, ctx.col).setValue(EMAIL_STATUS_HEADER);
		}
		for (var i = 0; i < plan.rows.length; i++) {
			var r = plan.rows[i];
			if (!r.changedValue && !r.changedNote) continue;
			var cell = ctx.people.getRange(i + 2, ctx.col);
			if (r.changedValue) cell.setValue(r.value);
			if (r.changedNote) cell.setNote(r.note);
		}
		var maxRows = typeof ctx.people.getMaxRows === 'function' ? ctx.people.getMaxRows() : plan.counts.total + 1;
		var dataRows = Math.max(maxRows - 1, 1);
		var rule = SpreadsheetApp.newDataValidation()
			.requireValueInList(EMAIL_STATUS_CHIPS, true)
			.setAllowInvalid(true)
			.build();
		ctx.people.getRange(2, ctx.col, dataRows, 1).setDataValidation(rule);
		SpreadsheetApp.flush();
		logMigrationPlan_('Email Status migration', plan, true);
		console.log('Email Status migration: done. Open Data > Data validation on Email Status and turn on Allow multiple selections (Chip style).');
	});
}

/** The kind of an error, never its message: a message can quote a cell. */
function welcomeErrorKind_(err) {
	return (err && err.name) || 'Error';
}

/** Mails the account running the script once per key until cleared. */
function welcomeAlertOnce_(props, propKey, words) {
	try {
		if (props.getProperty(propKey)) return;
		var me = Session.getEffectiveUser().getEmail();
		if (!me) return;
		var gate = welcomeMailGate_();
		if (!mailAllowed(gate, me)) {
			console.log('Welcome email: alert held, recipient not allowed on this copy.');
			return;
		}
		MailApp.sendEmail(
			me,
			'Volunteer HQ: the Welcome email script needs a look',
			'The Welcome email script in ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' needs a look.\n\n' +
				words + '\n\n' +
				'You get this alert once until the ID column is back.'
		);
		props.setProperty(propKey, Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'));
	} catch (err) {
		console.log('Welcome email: the alert email could not be sent: ' + welcomeErrorKind_(err) + '.');
	}
}

/** Logs the problem, and mails the account running the script at most once a day per property key. */
function welcomeFail_(words, propKey) {
	console.log('Welcome email stopped: ' + words);
	try {
		var props = PropertiesService.getScriptProperties();
		var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
		var key = propKey || WELCOME_FAILURE_KEY;
		if (props.getProperty(key) === today) return;
		var me = Session.getEffectiveUser().getEmail();
		if (!me) return;
		var gate = welcomeMailGate_();
		if (!mailAllowed(gate, me)) {
			console.log('Welcome email: failure alert held, recipient not allowed on this copy.');
			return;
		}
		MailApp.sendEmail(
			me,
			'Volunteer HQ: the Welcome email script needs a look',
			'The Welcome email script in ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' did not finish.\n\n' +
				words + '\n\n' +
				'Fix it in the workbook and the script tries again within five minutes. ' +
				'You get this email at most once a day.'
		);
		props.setProperty(key, today);
	} catch (err) {
		console.log('Welcome email: the failure email could not be sent: ' + welcomeErrorKind_(err) + '.');
	}
}
