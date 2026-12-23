/**
 * The Welcome email's Google calls and Email Status migration. The rules are in Core.js.
 * Specs:
 * - docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * - docs/superpowers/specs/2026-12-09-email-status-column-design.md
 * - docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md
 * Install guide: docs/runbooks/welcome-email-script.md
 *
 * It writes only People's Email Status (or Welcome email sent) column. Script
 * Properties hold only the baseline date, alert dates, the live workbook ID,
 * the hashed People fingerprint, and in-progress sending records
 * (`welcomeSending:<People ID>`, holding timestamp, mode, outcome and date
 * text only, never a name, address, link or subject). Logs carry row numbers
 * and counts, never a name, an email, an address, a link or a subject.
 */

var WELCOME_PEOPLE = 'People';
var WELCOME_TEMPLATES = 'Email templates';
var WELCOME_FAILURE_KEY = 'welcomeFailureMailedOn';
var WELCOME_SORT_FAILURE_KEY = 'welcomeSortHoldMailedOn';
var WELCOME_NO_ID_KEY = 'welcomeNoIdAlertedOn';
var WELCOME_BASELINE_KEY = 'welcomeBaselineDone';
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

/** The edit trigger: handles Welcome Blast and Test draft on Email templates, Display Shifts (in Shifts tab) on Places, or People / Shifts / Sheet log. */
function onEditWelcome(e) {
	if (typeof welcomeBlastEdit_ === 'function' && welcomeBlastEdit_(e)) return;
	if (typeof emailsTestDraftEdit_ === 'function' && emailsTestDraftEdit_(e)) return;
	if (typeof emailsFollowUpEdit_ === 'function') emailsFollowUpEdit_(e);
	if (typeof spotsFillShiftsEdit_ === 'function' && spotsFillShiftsEdit_(e)) return;
	var sheet = e && e.range && e.range.getSheet();
	if (!sheet) return;
	var name = sheet.getName();
	if (name === WELCOME_PEOPLE) {
		if (typeof welcomeBlastPeopleEdit_ === 'function' && welcomeBlastPeopleEdit_(e, sheet)) return;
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
		return welcomeEditTouches(headerRow, r.getColumn(), r.getLastColumn());
	} catch (err) {
		return true;
	}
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
	if (columns.missing.length) {
		welcomeFail_('People is missing these columns: ' + columns.missing.join(', ') + '.');
		return;
	}
	var idCol = welcomePeopleIdColumn(values[0]);
	var props = PropertiesService.getScriptProperties();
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
	var due = dueRows(rows, columns, formulas);
	var uniqueIds = welcomeUniqueIdCounts(values, idCol);

	var dueSendKeys = {};
	var hasDueSend = false;
	for (var dIdx = 0; dIdx < due.length; dIdx++) {
		if (due[dIdx] !== 'send') continue;
		hasDueSend = true;
		if (idCol >= 0) {
			var dueId = welcomeTrim_((rows[dIdx] || [])[idCol]);
			if (dueId && uniqueIds[dueId] === 1) dueSendKeys[welcomeSendingKey(dueId)] = true;
		}
	}
	var sending = hasDueSend ? welcomeLoadSending_(props, dueSendKeys, Date.now()) : {};

	var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
	var counts = { sent: 0, drafted: 0, finished: 0, error: 0, held: 0, failed: 0 };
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
			var errLiveRow = welcomeLivePeopleRow_(people, values, columns, idCol, uniqueIds, rowNumber);
			if (!errLiveRow) {
				console.log('Welcome email: People row ' + rowNumber + ' changed during the run; left for the next run.');
				continue;
			}
			var errCell = people.getRange(errLiveRow, columns.stamp + 1);
			if (errLiveRow !== rowNumber && welcomeCellHasFormula_(errCell)) continue;
			var errPlan = welcomePlanErrorCell(errCell.getValue(), errCell.getNote(), due[i], today);
			if (errPlan.changedValue) errCell.setValue(errPlan.value);
			if (errPlan.changedNote) errCell.setNote(errPlan.note);
			if (errPlan.changedValue || errPlan.changedNote) {
				SpreadsheetApp.flush();
				counts.error++;
				console.log('Welcome email: row ' + errLiveRow + ' ' + due[i] + '.');
			}
			continue;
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
		var rowId = idCol >= 0 ? welcomeTrim_(cells[idCol]) : '';
		var sendKey = rowId && uniqueIds[rowId] === 1 ? welcomeSendingKey(rowId) : '';
		var rec = sendKey && Object.prototype.hasOwnProperty.call(sending, sendKey) ? sending[sendKey] : null;
		var finishOutcome = null;
		var finishStamp = null;
		var keepAt = null;
		if (rec) {
			var gmailWent = false;
			if (!rec.outcome) {
				try {
					gmailWent = welcomeMailWent_(rec.mode, to, mail.subject, rec.at);
				} catch (err) {
					console.log('Welcome email: row ' + rowNumber + ' could not check Gmail: ' + welcomeErrorKind_(err) + '; left for the next run.');
					continue;
				}
			}
			var action = welcomeSendingAction(rec, gmailWent, Date.now());
			if (action.act === 'wait') {
				console.log('Welcome email: row ' + rowNumber + ' waiting for earlier run; left for the next run.');
				continue;
			}
			if (action.act === 'finish') {
				finishOutcome = action.outcome;
				finishStamp = action.stamp || today;
			} else if (action.act === 'send') {
				keepAt = action.at;
			}
		}
		if (finishOutcome) {
			var finRow = welcomeLivePeopleRow_(people, values, columns, idCol, uniqueIds, rowNumber);
			if (!finRow) {
				console.log('Welcome email: People row ' + rowNumber + ' changed during the run; left for the next run.');
				continue;
			}
			var finCell = people.getRange(finRow, columns.stamp + 1);
			if (finRow !== rowNumber && welcomeCellHasFormula_(finCell)) continue;
			try {
				var finPlan = welcomePlanSentCell(finCell.getValue(), finCell.getNote(), finishOutcome, finishStamp);
				if (finPlan.changedValue) finCell.setValue(finPlan.value);
				if (finPlan.changedNote) finCell.setNote(finPlan.note);
				SpreadsheetApp.flush();
			} catch (err) {
				if (sendKey && !rec.outcome) {
					try {
						props.setProperty(sendKey, JSON.stringify(welcomeMakeSendingRecord(rec.at, rec.mode, finishStamp, finishOutcome)));
					} catch (_propErr) {}
				}
				unrecordedRows.push(finRow);
				console.log('Welcome email: row ' + finRow + ' ' + finishOutcome + ', but Email Status could not be written: ' + welcomeErrorKind_(err) + '.');
				continue;
			}
			if (sendKey && typeof props.deleteProperty === 'function') props.deleteProperty(sendKey);
			delete sending[sendKey];
			counts.finished++;
			console.log('Welcome email: row ' + finRow + ' done (finished from an earlier run).');
			continue;
		}
		if (quotaOut) continue;
		if (t.mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) {
			console.log('Welcome email: the daily quota is used up; stopped for today.');
			quotaOut = true;
			continue;
		}
		var liveRow = welcomeLivePeopleRow_(people, values, columns, idCol, uniqueIds, rowNumber);
		if (!liveRow) {
			console.log('Welcome email: People row ' + rowNumber + ' changed during the run; left for the next run.');
			continue;
		}
		var stampCell = people.getRange(liveRow, columns.stamp + 1);
		if (liveRow !== rowNumber && welcomeCellHasFormula_(stampCell)) continue;
		var options = { htmlBody: mail.html };
		if (t.fromAddress) options.from = t.fromAddress;
		if (t.fromName) options.name = t.fromName;
		var atMs = keepAt != null ? keepAt : Date.now();
		if (sendKey) {
			props.setProperty(sendKey, JSON.stringify(welcomeMakeSendingRecord(atMs, t.mode, today)));
		}
		var outcome = t.mode === 'send' ? 'sent' : 'drafted';
		try {
			if (outcome === 'sent') {
				GmailApp.sendEmail(to, mail.subject, mail.body, options);
				counts.sent++;
			} else {
				GmailApp.createDraft(to, mail.subject, mail.body, options);
				counts.drafted++;
			}
		} catch (err) {
			counts.failed++;
			failedRows.push(liveRow);
			console.log('Welcome email: row ' + liveRow + ' failed: ' + welcomeErrorKind_(err) + '.');
			continue;
		}
		try {
			var sentPlan = welcomePlanSentCell(stampCell.getValue(), stampCell.getNote(), outcome, today);
			if (sentPlan.changedValue) stampCell.setValue(sentPlan.value);
			if (sentPlan.changedNote) stampCell.setNote(sentPlan.note);
			SpreadsheetApp.flush();
		} catch (err) {
			if (sendKey) {
				try {
					props.setProperty(sendKey, JSON.stringify(welcomeMakeSendingRecord(atMs, t.mode, today, outcome)));
				} catch (_propErr) {}
			}
			unrecordedRows.push(liveRow);
			console.log('Welcome email: row ' + liveRow + ' ' + outcome + ', but Email Status could not be written: ' + welcomeErrorKind_(err) + '.');
			continue;
		}
		if (sendKey && typeof props.deleteProperty === 'function') props.deleteProperty(sendKey);
		delete sending[sendKey];
		console.log('Welcome email: row ' + liveRow + ' done.');
	}
	console.log(
		'Welcome email: ' + counts.sent + ' sent, ' + counts.drafted + ' drafted, ' +
		counts.finished + ' finished from an earlier run, ' +
		counts.error + ' missing contact/link, ' + counts.held + ' held, ' + counts.failed + ' failed.'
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

/**
 * Shared Gmail lookup used by both senders: asks whether an email in `mode`
 * ('send' or 'draft') to `to` with `subject` went on or after `sinceMs - 1 min`.
 * Lets errors through to the caller and never logs address, subject or query.
 */
function welcomeMailWent_(mode, to, subject, sinceMs) {
	var query = welcomeMailQuery(mode, to, sinceMs);
	if (!query) return false;
	var threads = GmailApp.search(query, 0, 20) || [];
	for (var i = 0; i < threads.length; i++) {
		var msgs = threads[i].getMessages() || [];
		for (var j = 0; j < msgs.length; j++) {
			var msg = msgs[j];
			var d = msg.getDate();
			var dateMs = d && typeof d.getTime === 'function' ? d.getTime() : Number(d);
			var info = {
				to: msg.getTo(),
				subject: msg.getSubject(),
				dateMs: dateMs,
				isDraft: typeof msg.isDraft === 'function' ? Boolean(msg.isDraft()) : false
			};
			if (welcomeMailMessageMatches(info, mode, to, subject, sinceMs)) return true;
		}
	}
	return false;
}

/** Reads all welcomeSending:* records in one getProperties() call and prunes those >7 days old not due. */
function welcomeLoadSending_(props, dueKeys, nowMs) {
	if (!props || typeof props.getProperties !== 'function') return {};
	var planned = welcomeSendingPlan(props.getProperties(), WELCOME_SENDING_PREFIX, dueKeys, nowMs);
	if (typeof props.deleteProperty === 'function') {
		planned.staleKeys.forEach(function (k) {
			props.deleteProperty(k);
		});
	}
	return planned.records;
}

function welcomeCellHasFormula_(cell) {
	if (!cell) return false;
	if (typeof cell.getFormula === 'function') return String(cell.getFormula() || '').trim() !== '';
	if (typeof cell.getFormulas === 'function') {
		var f = cell.getFormulas();
		return !!(f && f[0] && String(f[0][0] || '').trim() !== '');
	}
	return false;
}

/**
 * Re-reads one People row before writing or sending. Returns the row number to
 * use now (same row, or moved row found by unique ID), or 0 if the row changed.
 */
function welcomeLivePeopleRow_(people, values, columns, idCol, uniqueIds, rowNumber) {
	var width = (values[0] || []).length;
	var colIndices = welcomeRowCompareCols_(columns, idCol);
	var loadedRow = values[rowNumber - 1];
	if (!loadedRow || !width) return 0;
	function getLastRow() {
		if (typeof people.getLastRow === 'function') return people.getLastRow();
		return values.length;
	}
	function readRow(r) {
		var lastRow = getLastRow();
		if (r < 2 || r > lastRow) return null;
		var rng = people.getRange(r, 1, 1, width);
		if (typeof rng.getValues === 'function') {
			var got = rng.getValues();
			return got && got[0] ? got[0] : null;
		}
		var all = people.getDataRange().getValues();
		return all && all[r - 1] ? all[r - 1] : null;
	}
	var live = readRow(rowNumber);
	if (live && welcomeRowsEqual(loadedRow, live, colIndices)) return rowNumber;
	if (idCol < 0) return 0;
	var targetId = welcomeTrim_(loadedRow[idCol]);
	if (!targetId || uniqueIds[targetId] !== 1) return 0;
	var lastRow = getLastRow();
	if (lastRow < 2) return 0;
	var idRng = people.getRange(2, idCol + 1, lastRow - 1, 1);
	var idCells;
	if (typeof idRng.getValues === 'function') {
		idCells = idRng.getValues();
	} else {
		var all = people.getDataRange().getValues();
		idCells = all.slice(1).map(function (r) { return [r[idCol]]; });
	}
	var foundRow = welcomeFindUniqueIdRow(idCells, targetId);
	if (!foundRow || foundRow === rowNumber) return 0;
	var movedLive = readRow(foundRow);
	return movedLive && welcomeRowsEqual(loadedRow, movedLive, colIndices) ? foundRow : 0;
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
