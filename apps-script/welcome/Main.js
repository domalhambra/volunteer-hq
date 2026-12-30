/**
 * The Welcome email's Google calls and Email Status migration. The rules are in Core.js.
 * Specs:
 * - docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * - docs/superpowers/specs/2026-12-09-email-status-column-design.md
 * - docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md
 * Install guide: docs/runbooks/welcome-email-script.md
 *
 * It writes only People's Email Status (or Welcome email sent) column and unticks
 * Ready for Individual Email when that column is present. Script Properties hold
 * only the baseline date, alert dates, the live workbook ID, whether Ready for
 * Individual Email has been seen (`welcomeReadyColSeen`), the hashed People
 * fingerprint, and a sending record (`welcomeSending:<People ID>`) while an email
 * is on its way. Logs carry row numbers and counts, never a name, an email or a
 * link. A new draft that was asked for is kept there too, by People ID, until it
 * is made (`welcomeRedraft:<People ID>`).
 */

var WELCOME_PEOPLE = 'People';
var WELCOME_TEMPLATES = 'Email templates';
var WELCOME_FAILURE_KEY = 'welcomeFailureMailedOn';
var WELCOME_SORT_FAILURE_KEY = 'welcomeSortHoldMailedOn';
var WELCOME_NO_ID_KEY = 'welcomeNoIdAlertedOn';
var WELCOME_BASELINE_KEY = 'welcomeBaselineDone';
var WELCOME_READY_SEEN_KEY = 'welcomeReadyColSeen';
var WELCOME_NO_ID_WORDS =
	'People has no ID column; the People sort guard is off. Add the ID column back to protect against one-column sorts.';
var WELCOME_SWEEP_BUDGET_MS = 4 * 60 * 1000;
/** Google stops a run at 6 minutes. A run already this long leaves the filter check to the next one, 5 minutes later. */
var WELCOME_FILTER_BUDGET_MS = 2 * 60 * 1000;

function welcomeWithLock_(logPrefix, fn) {
	var lock = LockService.getScriptLock();
	var lockStart = Date.now();
	if (!lock.tryLock(20000)) {
		console.log(logPrefix + ': another run is going; this one stopped.');
		return;
	}
	var lockMs = Date.now() - lockStart;
	try {
		fn(lockMs);
	} finally {
		lock.releaseLock();
	}
}

function welcomePass_(edit) {
	try {
		welcomeRun_(edit);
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

/** Run by the timed trigger. Runs Welcome, shift emails, Display Shifts catch-up sweep, and filter check under one lock. */
function runWelcome() {
	var runStart = Date.now();
	welcomeWithLock_('Welcome email', function () {
		var tWelcome = Date.now();
		welcomePass_();
		var welcomeMs = Date.now() - tWelcome;

		var tEmails = Date.now();
		welcomeEmailsPass_(false);
		var emailsMs = Date.now() - tEmails;

		var sweepMs = 0;
		if (typeof spotsSweepTicked_ === 'function') {
			var elapsedMs = Date.now() - runStart;
			if (elapsedMs > WELCOME_SWEEP_BUDGET_MS) {
				console.log('runWelcome: skipped Display Shifts sweep after ' + elapsedMs + 'ms.');
			} else {
				var tSweep = Date.now();
				spotsSweepTicked_();
				if (typeof spotsSettlePlaces_ === 'function') spotsSettlePlaces_();
				sweepMs = Date.now() - tSweep;
			}
		}

		var filterMs = 0;
		if (typeof vhqCheckFilterGaps_ === 'function') {
			var tFilter = Date.now();
			if (tFilter - runStart > WELCOME_FILTER_BUDGET_MS) {
				console.log('runWelcome: skipped filter check after ' + (tFilter - runStart) + 'ms.');
			} else {
				try {
					vhqCheckFilterGaps_();
				} catch (err) {
					console.log('runWelcome filter check error: ' + welcomeErrorKind_(err) + '.');
				}
				filterMs = Date.now() - tFilter;
			}
		}

		var totalMs = Date.now() - runStart;
		console.log(
			'timing runWelcome welcome=' +
				welcomeMs +
				' emails=' +
				emailsMs +
				' sweep=' +
				sweepMs +
				' filter=' +
				filterMs +
				' total=' +
				totalMs
		);
	});
}

/**
 * The edit trigger. Its own work first (welcomeOnEdit_). Then, when Google stopped
 * onEdit at 30 seconds, it finishes that edit's small jobs (vhqFinishStoppedEdit_ in
 * the workbook script's Code.js), also when its own work failed.
 */
function onEditWelcome(e) {
	var startedMs = Date.now();
	try {
		welcomeOnEdit_(e);
	} finally {
		if (typeof vhqFinishStoppedEdit_ === 'function') vhqFinishStoppedEdit_(e, startedMs);
	}
}

/** Handles Email Blast and Test draft on Email templates, Display Shifts (in Shifts tab) on Places, or People / Shifts / Sheet log. */
function welcomeOnEdit_(e) {
	if (typeof welcomeBlastEdit_ === 'function' && welcomeBlastEdit_(e)) return;
	if (typeof emailsTestDraftEdit_ === 'function' && emailsTestDraftEdit_(e)) return;
	if (typeof emailsFollowUpEdit_ === 'function') emailsFollowUpEdit_(e);
	if (typeof spotsFillShiftsEdit_ === 'function' && spotsFillShiftsEdit_(e)) return;
	if (typeof spotsPlacesEdit_ === 'function' && spotsPlacesEdit_(e)) return;
	var sheet = e && e.range && e.range.getSheet();
	if (!sheet) return;
	var name = sheet.getName();
	if (name === WELCOME_PEOPLE) {
		if (typeof welcomeBlastPeopleEdit_ === 'function' && welcomeBlastPeopleEdit_(e, sheet)) return;
		welcomeAskNewDraft_(e, sheet);
		if (welcomePeopleEditMatters_(e, sheet)) {
			var peopleEdit = welcomePeopleEditTarget_(e);
			welcomeWithLock_('Welcome email', function (lockMs) {
				var passStart = Date.now();
				welcomePass_(peopleEdit);
				console.log('timing onEditWelcome pass=welcome lock=' + lockMs + ' run=' + (Date.now() - passStart));
			});
		}
		return;
	}
	if (
		typeof emailsRunLocked_ === 'function' &&
		typeof EMAILS_TABS !== 'undefined' &&
		(name === EMAILS_TABS.shifts || name === EMAILS_TABS.sheetLog)
	) {
		if (typeof emailsEditMatters_ === 'function' && !emailsEditMatters_(e, sheet, name)) return;
		var edit = typeof emailsEditTarget_ === 'function' ? emailsEditTarget_(e) : null;
		welcomeWithLock_('Volunteer emails', function (lockMs) {
			var passStart = Date.now();
			welcomeEmailsPass_(true, edit);
			console.log('timing onEditWelcome pass=emails lock=' + lockMs + ' run=' + (Date.now() - passStart));
		});
	}
}

/**
 * When one person's Status was changed to a Draft Personal Welcome choice, stores that
 * a new draft is wanted (welcomeAsksNewDraft). Stored before the lock, so a busy or
 * stopped run only delays the draft: the next run makes it. A paste asks for nothing,
 * because Google does not say what each cell held before.
 */
function welcomeAskNewDraft_(e, sheet) {
	try {
		var r = e.range;
		if (e.value === undefined || !welcomeAsksNewDraft(e.value, e.oldValue)) return;
		if (r.getRow() < 2 || r.getLastRow() !== r.getRow() || r.getLastColumn() !== r.getColumn()) return;
		var row = sheet.getRange(1, 1, r.getRow(), sheet.getLastColumn()).getValues();
		var cells = row[row.length - 1];
		var columns = findColumns(row[0]);
		if (columns.status + 1 !== r.getColumn() || !welcomePersonal_(cells[columns.status])) return;
		var idCol = welcomePeopleIdColumn(row[0]);
		var id = idCol >= 0 ? welcomeTrim_(cells[idCol]) : '';
		if (!id) {
			console.log('Welcome email: row ' + r.getRow() + ' has no ID, so a new draft could not be asked for.');
			return;
		}
		PropertiesService.getScriptProperties().setProperty(WELCOME_REDRAFT_PREFIX + id, String(Date.now()));
	} catch (err) {
		console.log('Welcome email: a new draft could not be asked for: ' + welcomeErrorKind_(err) + '.');
	}
}

/**
 * For each row, whether a new draft was asked for and is still to be made. Forgets a
 * request when the person is gone or their Status is no longer a Draft choice.
 */
function welcomeAskedRows_(props, rows, columns, idCol, live) {
	var asked = rows.map(function () { return false; });
	if (idCol < 0 || typeof props.getProperties !== 'function') return asked;
	var wanted = Object.keys(props.getProperties()).filter(function (k) { return k.indexOf(WELCOME_REDRAFT_PREFIX) === 0; });
	if (!wanted.length) return asked;
	rows.forEach(function (cells, i) {
		var id = welcomeTrim_(cells[idCol]);
		var at = id ? wanted.indexOf(WELCOME_REDRAFT_PREFIX + id) : -1;
		if (at < 0 || live.counts[id] !== 1 || !welcomePersonal_(cells[columns.status])) return;
		asked[i] = true;
		wanted[at] = '';
	});
	wanted.forEach(function (k) { if (k) welcomeDropSending_(props, k); });
	return asked;
}

/** Whether this person's last personal draft is still in Gmail Drafts. Errors go to the caller. */
function welcomeDraftWaits_(props, id) {
	var rec = null;
	try { rec = JSON.parse(props.getProperty(WELCOME_PERSONAL_PREFIX + id)); } catch (_err) { rec = null; }
	return !!rec && !!rec.draft && GmailApp.getDrafts().some(function (d) { return d.getId() === rec.draft; });
}

function welcomePeopleEditTarget_(e) {
	try {
		var r = e.range;
		return {
			firstRow: r.getRow(),
			lastRow: r.getLastRow(),
			firstCol: r.getColumn(),
			lastCol: r.getLastColumn()
		};
	} catch (err) {
		return null;
	}
}

/**
 * Whether a People edit touches a column the Welcome pass reads (welcomeEditTouches).
 * Edits to any other column, such as Next step or Notes, skip the pass; the 5-minute
 * run still covers every row. If the header row can't be read, the pass runs as before.
 */
function welcomePeopleEditMatters_(e, sheet) {
	try {
		var r = e.range;
		var width = Math.max(sheet.getLastColumn(), r.getLastColumn());
		var headerRow = sheet.getRange(1, 1, 1, width).getValues()[0];
		var readyRequired = false;
		try { readyRequired = Boolean(PropertiesService.getScriptProperties().getProperty(WELCOME_READY_SEEN_KEY)); } catch (_err) { /* The timed run reports a missing heading. */ }
		return welcomeEditTouches(headerRow, r.getColumn(), r.getLastColumn(), readyRequired);
	} catch (err) {
		return true;
	}
}

/** Shows a Volunteer HQ toast; a toast that fails never stops the pass. */
function welcomeToast_(ss, message, seconds) {
	if (!ss || typeof ss.toast !== 'function' || !message) return;
	try {
		ss.toast(message, 'Volunteer HQ', seconds || 8);
	} catch (err) {
		console.log('Welcome email: toast error: ' + welcomeErrorKind_(err) + '.');
	}
}

/** True when a single-cell Status edit set a Send Welcome choice on an open, unticked row. */
function welcomeShouldShowUntickedToast_(edit, rows, columns, readyCol, stampFormulas) {
	if (!edit || readyCol < 0) return false;
	if (edit.firstRow < 2 || edit.firstRow !== edit.lastRow) return false;
	var statusCol1 = columns.status + 1;
	if (edit.firstCol !== statusCol1 || edit.lastCol !== statusCol1) return false;
	var idx = edit.firstRow - 2;
	if (idx < 0 || idx >= rows.length) return false;
	if (stampFormulas && !welcomeBlank_(stampFormulas[idx])) return false;
	var cells = rows[idx] || [];
	return welcomeSendChoice_(cells[columns.status]) && !welcomeIsTicked(cells[readyCol]) && welcomeOpen_(cells[columns.stamp]);
}

/**
 * Run once by the installer. Removes this script's old triggers and adds the
 * two it needs. Only triggers that call runWelcome or onEditWelcome are removed,
 * so the workbook's own script, in the same project, keeps its triggers.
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
 * Retired 2026-12-18 (Status controls Welcome now). Marks the baseline property
 * without writing any retired Email Status chip.
 */
function welcomeBaseline_() {
	var props = PropertiesService.getScriptProperties();
	if (props.getProperty(WELCOME_BASELINE_KEY)) {
		console.log('Welcome email: the baseline was already done; skipped.');
		return;
	}
	console.log('Welcome email: baseline retired (Status controls Welcome); skipped.');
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
		alertCopyTo: String(props.getProperty(ALERT_COPY_KEY) || ''),
		hasTab: Boolean(sheet)
	};
}

function welcomeRun_(edit) {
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
	var readyCol = welcomeReadyColumn(values[0]);
	var props = PropertiesService.getScriptProperties();
	var readySeen = Boolean(props.getProperty(WELCOME_READY_SEEN_KEY));
	var missing = columns.missing.slice();
	if (readyCol < 0 && readySeen) missing.push(WELCOME_READY_HEADER);
	if (missing.length) {
		welcomeFail_(headingAlertWords(WELCOME_PEOPLE, missing, values, 'Welcome emails'));
		return;
	}
	var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
	if (readyCol >= 0 && !readySeen) {
		props.setProperty(WELCOME_READY_SEEN_KEY, today);
	}
	var idCol = welcomePeopleIdColumn(values[0]);
	if (idCol < 0) {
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
	var rows = values.slice(1);
	var formulas = people.getRange(2, columns.stamp + 1, rows.length, 1).getFormulas().map(function (r) { return r[0]; });
	var readyFormulas = readyCol >= 0
		? people.getRange(2, readyCol + 1, rows.length, 1).getFormulas().map(function (r) { return r[0]; })
		: null;
	var live = { id: idCol, cols: welcomeCompareCols(columns, idCol, readyCol), counts: welcomeIdCounts(values, idCol) };
	// After a send the box no longer counts: unticked while the email went, the row must still get Welcome Sent.
	var liveSent = { id: idCol, cols: welcomeCompareCols(columns, idCol), counts: live.counts };
	var asked = welcomeAskedRows_(props, rows, columns, idCol, live);
	function askedAndInDraft(cells, i) { return asked[i] && welcomeInDraft_(cells[columns.stamp]); }
	// Before any new draft: `values` does not show this run's labels yet.
	if (!edit || rows.some(askedAndInDraft)) welcomeFollowDrafts_(people, values, columns, idCol, live, props, t, today);
	rows.forEach(function (cells, i) {
		if (!askedAndInDraft(cells, i)) return;
		// The last draft still waits, so it is the one to edit: never two.
		var id = welcomeTrim_(cells[idCol]);
		try {
			if (!welcomeDraftWaits_(props, id)) return;
			welcomeDropSending_(props, WELCOME_REDRAFT_PREFIX + id);
		} catch (err) {
			console.log('Welcome email: row ' + (i + 2) + ' waits for a new draft: ' + welcomeErrorKind_(err) + '.');
		}
		asked[i] = false;
	});
	function changedRow(rowNumber) {
		console.log('Welcome email: People row ' + rowNumber + ' changed during the run; left for the next run.');
	}
	var counts = { sent: 0, drafted: 0, finished: 0, error: 0, held: 0, failed: 0, refused: 0 };
	var refusalReasons = [];
	if (readyCol >= 0) {
		for (var rIdx = 0; rIdx < rows.length; rIdx++) {
			if (readyFormulas && !welcomeBlank_(readyFormulas[rIdx])) continue;
			var refusal = welcomeRefusalReason(rows[rIdx], columns, readyCol);
			if (!refusal) continue;
			var rRowNumber = rIdx + 2;
			var rLiveRow = welcomeLiveRow_(people, values, rRowNumber, live);
			if (!rLiveRow) {
				changedRow(rRowNumber);
				continue;
			}
			try {
				people.getRange(rLiveRow, readyCol + 1).setValue(false);
				SpreadsheetApp.flush();
				rows[rIdx][readyCol] = false;
				refusalReasons.push(refusal);
				counts.refused++;
				console.log('Welcome email: row ' + rLiveRow + ' refused (' + refusal + ').');
			} catch (err) {
				console.log(
					'Welcome email: row ' + rLiveRow + ' refused (' + refusal + '), but ' +
					WELCOME_READY_HEADER + ' could not be unticked: ' + welcomeErrorKind_(err) + '.'
				);
			}
		}
	}
	if (readyCol >= 0) {
		// Before any send, so a ticked row never keeps the error, whatever happens to its email.
		rows.forEach(function (cells, n) {
			if (!welcomeBlank_(formulas[n]) || !welcomePlanNotReadyCell(cells, columns, readyCol, '', today)) return;
			var at = welcomeLiveRow_(people, values, n + 2, live);
			if (!at) return changedRow(n + 2);
			try {
				var cell = people.getRange(at, columns.stamp + 1);
				var plan = welcomePlanNotReadyCell(cells, columns, readyCol, cell.getNote(), today);
				cell.setValue(plan.value);
				if (plan.note !== null) cell.setNote(plan.note);
				SpreadsheetApp.flush();
				cells[columns.stamp] = plan.value;
			} catch (err) {
				console.log('Welcome email: row ' + at + ' Not Ready error could not be written: ' + welcomeErrorKind_(err) + '.');
			}
		});
	}
	var due = dueRows(rows, columns, formulas, asked, readyCol);
	function sendingKey(cells) {
		var id = idCol >= 0 ? welcomeTrim_(cells[idCol]) : '';
		return id && live.counts[id] === 1 ? WELCOME_SENDING_PREFIX + id : '';
	}
	var dueKeys = {};
	var doneKeys = {};
	rows.forEach(function (cells, r) {
		if (due[r] === 'send') dueKeys[sendingKey(cells)] = true;
		else if (!welcomeOpen_(cells[columns.stamp])) doneKeys[sendingKey(cells)] = true;
	});
	// An edit reads the records only when an email is due; every timed run also tidies them.
	var sending = !edit || Object.keys(dueKeys).length
		? welcomeLoadSending_(props, WELCOME_SENDING_PREFIX, dueKeys, function (k) { return !!doneKeys[k]; })
		: {};

	var failedRows = [];
	var unrecordedRows = [];
	var quotaOut = false;
	var gate = null;
	for (var i = 0; i < rows.length; i++) {
		if (due[i] === 'skip') continue;
		var rowNumber = i + 2;
		if (due[i] !== 'send') {
			if (quotaOut) continue;
			if (welcomeSkipEditError_(edit, columns, rowNumber, due[i])) continue;
			var errCell = people.getRange(rowNumber, columns.stamp + 1);
			var errPlan = welcomePlanErrorCell(errCell.getValue(), errCell.getNote(), due[i], today);
			if (!errPlan.changedValue && !errPlan.changedNote) continue;
			if (welcomeLiveRow_(people, values, rowNumber, live) !== rowNumber) {
				changedRow(rowNumber);
				continue;
			}
			if (errPlan.changedValue) errCell.setValue(errPlan.value);
			if (errPlan.changedNote) errCell.setNote(errPlan.note);
			SpreadsheetApp.flush();
			counts.error++;
			console.log('Welcome email: row ' + rowNumber + ' ' + due[i] + '.');
			continue;
		}
		var cells = rows[i];
		var personal = welcomePersonal_(cells[columns.status]);
		var mode = personal ? 'draft' : t.mode;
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
		var key = sendingKey(cells);
		var rec = sending[key];
		var earlier = null;
		if (rec) {
			var next = welcomeCheckSending_(rec, to, mail.subject);
			if (next.act === 'wait') {
				console.log('Welcome email: row ' + rowNumber + ' was started by an earlier run (' + next.why + '); left for the next run.');
				continue;
			}
			if (next.act === 'finish') earlier = next;
		}
		if (!earlier) {
			if (quotaOut && mode === 'send') continue;
			if (mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) {
				console.log('Welcome email: the daily quota is used up; stopped for today.');
				quotaOut = true;
				continue;
			}
		}
		var liveRow = welcomeLiveRow_(people, values, rowNumber, live);
		if (!liveRow) {
			changedRow(rowNumber);
			continue;
		}
		var stampCell = people.getRange(liveRow, columns.stamp + 1);
		var record = { at: rec ? rec.at : Date.now(), mode: earlier ? rec.mode : mode, stamp: earlier ? earlier.stamp : today };
		var outcome = earlier ? earlier.outcome : mode === 'send' ? 'sent' : 'drafted';
		if (!earlier) {
			var options = { htmlBody: mail.html };
			if (t.fromAddress) options.from = t.fromAddress;
			if (t.fromName) options.name = t.fromName;
			if (key && !welcomePutSending_(props, key, record)) {
				console.log('Welcome email: row ' + liveRow + ' could not be recorded, so it was not sent; left for the next run.');
				continue;
			}
			try {
				if (outcome === 'sent') GmailApp.sendEmail(to, mail.subject, mail.body, options);
				else {
					var made = GmailApp.createDraft(to, mail.subject, mail.body, options);
					if (personal && key) welcomeRememberDraft_(props, welcomeTrim_(cells[idCol]), made, record.at);
				}
				counts[outcome]++;
			} catch (err) {
				// The record stays: a Gmail error can come after the email went.
				counts.failed++;
				failedRows.push(liveRow);
				console.log('Welcome email: row ' + liveRow + ' failed: ' + welcomeErrorKind_(err) + '.');
				continue;
			}
			// Sending takes a second or more, and someone may have sorted People meanwhile.
			liveRow = key ? welcomeLiveRow_(people, values, rowNumber, liveSent) : liveRow;
			if (!liveRow) {
				record.outcome = outcome;
				welcomePutSending_(props, key, record);
				changedRow(rowNumber);
				continue;
			}
			stampCell = people.getRange(liveRow, columns.stamp + 1);
		}
		try {
			var sentPlan = welcomePlanSentCell(stampCell.getValue(), stampCell.getNote(), personal && outcome === 'drafted' ? 'personal' : outcome, record.stamp);
			if (sentPlan.changedValue) stampCell.setValue(sentPlan.value);
			if (sentPlan.changedNote) stampCell.setNote(sentPlan.note);
			SpreadsheetApp.flush();
		} catch (err) {
			record.outcome = outcome;
			if (key) welcomePutSending_(props, key, record);
			unrecordedRows.push(liveRow);
			console.log('Welcome email: row ' + liveRow + ' ' + outcome + ', but Email Status could not be written: ' + welcomeErrorKind_(err) + '.');
			continue;
		}
		// The request first: a stop between the two must not make a second draft.
		if (asked[i] && personal && outcome === 'drafted') welcomeDropSending_(props, WELCOME_REDRAFT_PREFIX + welcomeTrim_(cells[idCol]));
		if (key) welcomeDropSending_(props, key);
		if (readyCol >= 0 && !personal && welcomeIsTicked(cells[readyCol]) && !(readyFormulas && !welcomeBlank_(readyFormulas[i]))) {
			try {
				people.getRange(liveRow, readyCol + 1).setValue(false);
				SpreadsheetApp.flush();
			} catch (err) {
				console.log(
					'Welcome email: row ' + liveRow + ' ' + outcome + ', but ' +
					WELCOME_READY_HEADER + ' could not be unticked: ' + welcomeErrorKind_(err) + '.'
				);
			}
		}
		if (earlier) counts.finished++;
		console.log('Welcome email: row ' + liveRow + ' done' + (earlier ? ' (finished from an earlier run)' : '') + '.');
	}
	if (edit) {
		if (refusalReasons.length) {
			welcomeToast_(ss, welcomeRefusalToast(refusalReasons), 8);
		} else if (welcomeShouldShowUntickedToast_(edit, rows, columns, readyCol, formulas)) {
			welcomeToast_(ss, WELCOME_UNTICKED_TOAST, 8);
		}
	}
	console.log(
		'Welcome email: ' + counts.sent + ' sent, ' + counts.drafted + ' drafted, ' +
		counts.finished + ' finished from an earlier run, ' +
		counts.error + ' missing contact/link, ' + counts.held + ' held, ' + counts.failed + ' failed' +
		(counts.refused ? ', ' + counts.refused + ' refused' : '') + '.'
	);
	var report = [];
	if (failedRows.length) {
		report.push('Gmail refused the Welcome email for People rows ' + failedRows.join(', ') + '. Check the email address on those rows.');
	}
	if (unrecordedRows.length) {
		report.push(
			'The Welcome email went for People rows ' + unrecordedRows.join(', ') +
			', but Email Status could not be written. The script tries again on its next run and does not send them twice.'
		);
	}
	if (report.length) welcomeFail_(report.join('\n'));
	if (Object.keys(currentFp).length > 0) welcomeWritePeopleFp_(props, currentFp);
}

/* ---------- Personal drafts: has the organizer sent it yet? (2026-12-27) ---------- */

/** Stores which Gmail draft is this person's. Without it the label is left for the organizer to change. */
function welcomeRememberDraft_(props, id, made, atMs) {
	try {
		welcomePutSending_(props, WELCOME_PERSONAL_PREFIX + id, { at: atMs, draft: made.getId(), thread: made.getMessage().getThread().getId() });
	} catch (err) {
		console.log('Welcome email: a personal draft could not be remembered: ' + welcomeErrorKind_(err) + '.');
	}
}

/**
 * On a timed run, for each row that says Personal Email in Draft: once the draft
 * was sent, changes that to Personal Welcome Sent; if it is in neither Drafts nor
 * Sent, adds a note. When Gmail does not answer, or cannot say, nothing changes,
 * so a person is never marked as emailed on a guess.
 */
function welcomeFollowDrafts_(people, values, columns, idCol, live, props, t, today) {
	if (idCol < 0 || typeof props.getProperties !== 'function') return;
	var all = props.getProperties();
	var rowOf = {};
	for (var r = 1; r < values.length; r++) {
		var id = welcomeTrim_(values[r][idCol]);
		if (id && live.counts[id] === 1 && welcomeInDraft_(values[r][columns.stamp])) rowOf[WELCOME_PERSONAL_PREFIX + id] = r + 1;
	}
	var drafts = null;
	Object.keys(all).forEach(function (k) {
		if (k.indexOf(WELCOME_PERSONAL_PREFIX) !== 0) return;
		var rec = null;
		try { rec = JSON.parse(all[k]); } catch (_err) { rec = null; }
		var loaded = rowOf[k];
		if (!rec || !rec.draft || !loaded) {
			// The label was cleared or changed by hand, or the row is gone.
			welcomeDropSending_(props, k);
			return;
		}
		try {
			if (!drafts) drafts = GmailApp.getDrafts().map(function (d) { return d.getId(); });
			if (drafts.indexOf(rec.draft) >= 0) return;
			var cells = values[loaded - 1];
			var to = welcomeTrim_(cells[columns.email]);
			var thread = GmailApp.getThreadById(rec.thread);
			var sent = !!thread && thread.getMessages().some(function (m) {
				return welcomePersonalSent({ to: m.getTo(), dateMs: m.getDate().getTime(), isDraft: m.isDraft() }, to, rec.at);
			});
			if (!sent) sent = welcomeMailWent_('send', to, fillWelcome(t.subject, t.body, { name: cells[columns.name], link: cells[columns.link] }).subject, rec.at);
			var row = welcomeLiveRow_(people, values, loaded, live);
			if (!row) return;
			var cell = people.getRange(row, columns.stamp + 1);
			if (sent) {
				var plan = welcomePlanSentCell(cell.getValue(), cell.getNote(), 'personal-sent', today);
				if (plan.changedValue) cell.setValue(plan.value);
				if (plan.changedNote) cell.setNote(plan.note);
				SpreadsheetApp.flush();
				cells[columns.stamp] = plan.value; // so this run knows its own change
				welcomeDropSending_(props, k);
				console.log('Welcome email: row ' + row + ' personal draft was sent.');
				return;
			}
			var note = addEmailNote(cell.getNote(), WELCOME_PERSONAL_GONE_NOTE);
			if (note !== cell.getNote()) cell.setNote(note);
		} catch (err) {
			console.log('Welcome email: a personal draft could not be checked: ' + welcomeErrorKind_(err) + '.');
		}
	});
}

/* ---------- Never send twice: the Google calls (the shift emails use these too) ---------- */

/** The sending records of the emails due in this run, by key. Deletes the finished and the old ones. */
function welcomeLoadSending_(props, prefix, dueKeys, isDone) {
	if (typeof props.getProperties !== 'function') return {};
	var plan = welcomeSendingPlan(props.getProperties(), prefix, dueKeys, isDone, Date.now());
	plan.drop.forEach(function (k) { welcomeDropSending_(props, k); });
	return plan.records;
}

/** Stores a sending record. False when Google's property store failed: without a record, do not send. */
function welcomePutSending_(props, key, record) {
	try {
		props.setProperty(key, JSON.stringify(record));
		return true;
	} catch (_err) {
		return false;
	}
}

/** Deletes a sending record. One that stays behind is deleted by the next timed run. */
function welcomeDropSending_(props, key) {
	try {
		props.deleteProperty(key);
	} catch (err) {
		console.log('A sending record could not be deleted: ' + welcomeErrorKind_(err) + '.');
	}
}

/** welcomeSendingAction for a record, asking Gmail when the record does not say whether the email went. */
function welcomeCheckSending_(rec, to, subject) {
	var gmailHasIt = false;
	if (!rec.outcome) {
		try {
			gmailHasIt = welcomeMailWent_(rec.mode, to, subject, rec.at);
		} catch (err) {
			return { act: 'wait', why: 'Gmail did not answer: ' + welcomeErrorKind_(err) };
		}
	}
	var next = welcomeSendingAction(rec, gmailHasIt, Date.now());
	if (next.act === 'wait') next.why = 'less than 3 minutes ago';
	return next;
}

/** Whether Gmail has this email in Sent (mode 'send') or Drafts ('draft') since `sinceMs`. Errors go to the caller. */
function welcomeMailWent_(mode, to, subject, sinceMs) {
	return GmailApp.search(welcomeMailQuery(mode, to, sinceMs), 0, 20).some(function (thread) {
		return thread.getMessages().some(function (m) {
			var msg = { to: m.getTo(), subject: m.getSubject(), dateMs: m.getDate().getTime(), isDraft: m.isDraft() };
			return welcomeMailMessageMatches(msg, mode, to, subject, sinceMs);
		});
	});
}

/**
 * The number to use now for a row read at the start of the run: the same when it
 * is unchanged, its new one when a sort or an insert moved it (found by its ID),
 * or 0 when it changed or is gone. `loaded` is the grid as first read, `live` is
 * { id, cols, counts }, and `shown` compares what cells show instead of values.
 */
function welcomeLiveRow_(sheet, loaded, row, live, shown) {
	var was = loaded[row - 1];
	var last = sheet.getLastRow();
	function read(r, c, rows, cols) {
		var range = sheet.getRange(r, c, rows, cols);
		return shown ? range.getDisplayValues() : range.getValues();
	}
	function same(r) {
		return welcomeRowsEqual(was, read(r, 1, 1, was.length)[0], live.cols);
	}
	if (row <= last && same(row)) return row;
	var id = live.id >= 0 ? welcomeTrim_(was[live.id]) : '';
	if (!id || live.counts[id] !== 1 || last < 2) return 0;
	var found = [];
	read(2, live.id + 1, last - 1, 1).forEach(function (r, i) {
		if (welcomeTrim_(r[0]) === id) found.push(i + 2);
	});
	return found.length === 1 && found[0] !== row && same(found[0]) ? found[0] : 0;
}

/** Reads the stored People fingerprint from Script Properties, or null on the first run. */
function welcomeReadPeopleFp_(props) {
	return typeof props.getProperties === 'function' ? welcomeUnpackFingerprint(props.getProperties(), WELCOME_PEOPLE_FP_PREFIX) : null;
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
 * Retired 2026-12-18 (superseded by the Status rework).
 */
function migrateEmailStatusDryRun() {
	console.log('Email Status dry run: the Dec 9 migration is retired (2026-12-18 Status rework).');
}

/**
 * Retired 2026-12-18 (superseded by the Status rework).
 */
function migrateEmailStatus() {
	console.log('Email Status migration: the Dec 9 migration is retired (2026-12-18 Status rework).');
}

/** The kind of an error, never its message: a message can quote a cell. */
function welcomeErrorKind_(err) {
	return (err && err.name) || 'Error';
}

/** Mails alertRecipients once per key until cleared. */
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
			alertRecipients(gate, me),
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

/** Logs the problem, and mails alertRecipients at most once a day per property key. */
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
			alertRecipients(gate, me),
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
