/**
 * The workbook email sender's Google calls. The rules are in Core.js; it uses
 * the Welcome script's addEmailChip and addEmailNote (apps-script/welcome/Core.js),
 * so it is installed in the same project, beside the Welcome script.
 *
 * Spec: docs/superpowers/specs/2026-12-09-workbook-email-sender-design.md
 * Install guide: docs/runbooks/workbook-email-sender.md
 *
 * It reads People, Shifts, Places, Sheet log and Email templates. It writes only
 * People's Email Status column (a chip and a dated note line, after an email)
 * and its own Script Properties (the no-repeat record). Logs carry row numbers
 * and counts, never a name, an email or a link.
 */

var EMAILS_TABS = {
	people: 'People',
	shifts: 'Shifts',
	places: 'Places',
	sheetLog: 'Sheet log',
	templates: 'Email templates'
};
var EMAILS_FAILURE_KEY = 'emailsFailureMailedOn';
var EMAILS_BASELINE_KEY = 'emailsBaselineDone';

/** Run by both triggers. One run at a time (the Welcome script shares the lock). */
function runEmails() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) {
		console.log('Volunteer emails: another run is going; this one stopped.');
		return;
	}
	try {
		emailsRun_(false);
	} catch (err) {
		emailsFail_('The run stopped on an error: ' + emailsErrorKind_(err) + '.');
	} finally {
		lock.releaseLock();
	}
}

/** The edit trigger: acts only on edits to Shifts. Bookings the app writes come by the timed trigger. */
function onEditEmails(e) {
	var sheet = e && e.range && e.range.getSheet();
	if (!sheet || sheet.getName() !== EMAILS_TABS.shifts) return;
	runEmails();
}

/**
 * Run once by the installer. First, once only, the baseline: everything already
 * due is recorded as done and nobody is emailed. Then it removes this script's
 * own old triggers (only those calling runEmails or onEditEmails) and adds two.
 */
function installEmailTriggers() {
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) throw new Error('Another run is going. Try again in a minute.');
	try {
		var props = PropertiesService.getScriptProperties();
		if (props.getProperty(EMAILS_BASELINE_KEY)) {
			console.log('Volunteer emails: the baseline was already done; skipped.');
		} else {
			emailsRun_(true);
			props.setProperty(EMAILS_BASELINE_KEY, emailsNow_().date);
		}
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
 * The two menu items, for the workbook's own onOpen to add to its Volunteer HQ
 * menu: `emailsMenuItems_(menu)` before `.addToUi()`.
 */
function emailsMenuItems_(menu) {
	return menu
		.addSeparator()
		.addItem('Email: a spot opened up (selected Shifts row)', 'emailsAskSelected')
		.addItem('Email: their scheduling link (selected People rows)', 'emailsLinkSelected');
}

/** Now in the script's time zone: { date: 'yyyy-MM-dd', minutes }. */
function emailsNow_() {
	var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
	var hm = stamp.slice(11).split(':').map(Number);
	return { date: stamp.slice(0, 10), minutes: hm[0] * 60 + hm[1] };
}

/** A tab's values (each date as yyyy-MM-dd) and what each cell shows; null when the tab is missing. */
function emailsGrid_(ss, name) {
	var sheet = ss.getSheetByName(name);
	if (!sheet) return null;
	var range = sheet.getDataRange();
	var zone = ss.getSpreadsheetTimeZone();
	var values = range.getValues().map(function (r) {
		return r.map(function (v) {
			return Object.prototype.toString.call(v) === '[object Date]' ? Utilities.formatDate(v, zone, 'yyyy-MM-dd') : v;
		});
	});
	return { sheet: sheet, values: values, display: range.getDisplayValues() };
}

/** The account check: true when the script runs as Email templates' send as. */
function emailsSendAsOk_(templates) {
	var me = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
	return !!templates.sendAs && templates.sendAs.toLowerCase() === me;
}

/**
 * Reads every tab a run needs. Returns { error } with words that hold no cell
 * value, or the read tabs.
 */
function emailsLoad_(ss) {
	var templatesSheet = ss.getSheetByName(EMAILS_TABS.templates);
	if (!templatesSheet) return { error: 'The Email templates tab is missing.' };
	var templates = emailsReadTemplates(templatesSheet.getDataRange().getValues());
	var peopleSheet = ss.getSheetByName(EMAILS_TABS.people);
	if (!peopleSheet) return { error: 'The People tab is missing.' };
	var people = emailsReadPeople(peopleSheet.getDataRange().getValues());
	if (people.columns.missing.length) return { error: 'People is missing these columns: ' + people.columns.missing.join(', ') + '.' };
	var shiftsGrid = emailsGrid_(ss, EMAILS_TABS.shifts);
	if (!shiftsGrid) return { error: 'The Shifts tab is missing.' };
	var shiftColumns = emailsShiftColumns(shiftsGrid.values[0]);
	if (shiftColumns.missing.length) return { error: 'Shifts is missing these columns: ' + shiftColumns.missing.join(', ') + '.' };
	var places = emailsGrid_(ss, EMAILS_TABS.places);
	var sheetLog = emailsGrid_(ss, EMAILS_TABS.sheetLog);
	return {
		templates: templates,
		people: people,
		peopleSheet: peopleSheet,
		shiftsGrid: shiftsGrid,
		shifts: emailsReadShifts(shiftsGrid),
		addresses: places ? emailsReadAddresses(places.values) : {},
		stacks: sheetLog ? emailsReadStacks(sheetLog) : {}
	};
}

/**
 * One run. With `baseline`, every due email is recorded as done and nobody is
 * emailed, whatever the modes say; it throws when a tab cannot be read, so the
 * triggers are not installed before the baseline is done.
 */
function emailsRun_(baseline) {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var data = emailsLoad_(ss);
	if (data.error) {
		if (baseline) throw new Error(data.error);
		emailsFail_(data.error);
		return;
	}
	var t = data.templates;
	var anyOn = EMAILS_AUTO.some(function (k) { return t.emails[k].mode !== 'off'; });
	if (!baseline && anyOn && ss.getSpreadsheetTimeZone() !== Session.getScriptTimeZone()) {
		emailsFail_('The workbook and the script are set to different time zones. Set both to Eastern time.');
		return;
	}
	var sendAsOk = !baseline && anyOn ? emailsSendAsOk_(t) : true;
	var props = PropertiesService.getScriptProperties();
	var now = emailsNow_();
	var plan = emailsPlan({
		templates: t,
		shifts: data.shifts,
		people: data.people,
		addresses: data.addresses,
		stacks: data.stacks,
		done: emailsDoneSet(props.getProperties()),
		now: now,
		sendAsOk: sendAsOk,
		baseline: baseline
	});

	var counts = { sent: 0, drafted: 0, marked: 0, held: 0, failed: 0 };
	var held = {};
	var failedRows = [];
	var marks = {};
	var quotaOut = false;
	for (var i = 0; i < plan.steps.length; i++) {
		var s = plan.steps[i];
		if (s.act === 'mark') {
			marks[s.bucket] = emailsAddToken(marks[s.bucket] || props.getProperty(s.bucket), s.token);
			counts.marked++;
			continue;
		}
		if (s.act === 'hold') {
			(held[s.why] = held[s.why] || []).push(s.shiftRow);
			counts.held++;
			continue;
		}
		if (quotaOut) continue;
		var mode = t.emails[s.key].mode;
		if (mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) {
			console.log('Volunteer emails: the daily quota is used up; stopped sending for today.');
			quotaOut = true;
			continue;
		}
		try {
			var outcome = emailsDeliver_(mode, s.mail);
			counts[outcome]++;
			// The record first, straight after the email, so a run that stops never sends twice.
			props.setProperty(s.bucket, emailsAddToken(marks[s.bucket] || props.getProperty(s.bucket), s.token));
			delete marks[s.bucket];
			emailsChip_(data.peopleSheet, data.people.columns, s.person.row, s.key, outcome, now.date);
			SpreadsheetApp.flush();
			console.log('Volunteer emails: ' + s.key + ' ' + outcome + ' for Shifts row ' + s.shiftRow + '.');
		} catch (err) {
			counts.failed++;
			failedRows.push(s.shiftRow);
			console.log('Volunteer emails: ' + s.key + ' for Shifts row ' + s.shiftRow + ' failed: ' + emailsErrorKind_(err) + '.');
		}
	}
	Object.keys(marks).forEach(function (bucket) {
		props.setProperty(bucket, marks[bucket]);
	});
	emailsStaleBuckets(props.getKeys(), now.date).forEach(function (k) {
		props.deleteProperty(k);
	});

	console.log(
		'Volunteer emails' + (baseline ? ' baseline' : '') + ': ' + counts.sent + ' sent, ' + counts.drafted + ' drafted, ' +
		counts.marked + ' recorded without an email, ' + counts.held + ' held, ' + counts.failed + ' failed.'
	);
	Object.keys(held).forEach(function (why) {
		console.log('Volunteer emails: held, ' + EMAILS_WHY_WORDS[why] + ': Shifts rows ' + held[why].join(', ') + '.');
	});
	var report = plan.problems.map(function (p) { return p.words; });
	if (held['send-as']) report.push('The script is not running as the send as address on Email templates, so nothing was drafted or sent.');
	if (failedRows.length) report.push('Gmail refused emails for Shifts rows ' + failedRows.join(', ') + '. Check the email address of the volunteer on those rows.');
	if (report.length) emailsFail_(report.join('\n'));
}

/** Drafts or sends one email by the mode: 'sent' or 'drafted'. */
function emailsDeliver_(mode, mail) {
	if (mode === 'send') {
		GmailApp.sendEmail(mail.to, mail.subject, mail.body);
		return 'sent';
	}
	GmailApp.createDraft(mail.to, mail.subject, mail.body);
	return 'drafted';
}

/** Adds the email's chip and a dated note line to the person's Email Status cell, unless it holds a formula. */
function emailsChip_(peopleSheet, columns, row, key, outcome, today) {
	var cell = peopleSheet.getRange(row, columns.stamp + 1);
	if (String(cell.getFormula() || '').trim() !== '') {
		console.log('Volunteer emails: People row ' + row + ' Email Status holds a formula; no chip written.');
		return;
	}
	cell.setValue(addEmailChip(cell.getValue(), EMAILS_KINDS[key].chip));
	cell.setNote(addEmailNote(cell.getNote(), emailsNoteFor(key, outcome, today)));
}

/* ---------- The menu ---------- */

/** Menu: A spot opened up, for the open spot on the selected Shifts row. */
function emailsAskSelected() {
	emailsMenu_('ask');
}

/** Menu: Your scheduling link, for each selected People row. */
function emailsLinkSelected() {
	emailsMenu_('link');
}

function emailsMenu_(key) {
	var ui = SpreadsheetApp.getUi();
	var name = EMAILS_KINDS[key].name;
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var range = ss.getActiveRange();
	var tab = key === 'ask' ? EMAILS_TABS.shifts : EMAILS_TABS.people;
	if (!range || range.getSheet().getName() !== tab) {
		ui.alert(name, 'First select ' + (key === 'ask' ? 'one open row on Shifts.' : 'one or more rows on People.'), ui.ButtonSet.OK);
		return;
	}
	if (key === 'ask' && range.getNumRows() !== 1) {
		ui.alert(name, 'Select one Shifts row, the open spot.', ui.ButtonSet.OK);
		return;
	}
	var lock = LockService.getScriptLock();
	if (!lock.tryLock(20000)) {
		ui.alert(name, 'The script is busy. Try again in a minute.', ui.ButtonSet.OK);
		return;
	}
	try {
		var data = emailsLoad_(ss);
		if (data.error) {
			ui.alert(name, data.error, ui.ButtonSet.OK);
			return;
		}
		var now = emailsNow_();
		var sendAsOk = emailsSendAsOk_(data.templates);
		var plan;
		if (key === 'ask') {
			var first = range.getRow();
			if (data.templates.emails.ask.mode !== 'off' && first >= 2) {
				var answer = ui.prompt(name, 'Who should get it? Type each name as it is on People, with commas between names.', ui.ButtonSet.OK_CANCEL);
				if (answer.getSelectedButton() !== ui.Button.OK) return;
				plan = emailsAskPlan({
					templates: data.templates,
					shift: data.shifts[first - 2] || null,
					names: answer.getResponseText(),
					people: data.people,
					sendAsOk: sendAsOk,
					now: now
				});
			} else {
				plan = emailsAskPlan({ templates: data.templates, shift: null, names: '', people: data.people, sendAsOk: sendAsOk, now: now });
			}
		} else {
			var rows = [];
			for (var r = range.getRow(); r <= range.getLastRow(); r++) rows.push(r);
			plan = emailsLinkPlan({ templates: data.templates, rows: rows, people: data.people, sendAsOk: sendAsOk, now: now });
		}
		if (plan.error) {
			ui.alert(name, plan.error, ui.ButtonSet.OK);
			return;
		}
		var mode = data.templates.emails[key].mode;
		var verb = mode === 'send' ? 'Send' : 'Draft';
		var skipped = plan.skipped.map(function (s) { return s.name + ': ' + EMAILS_WHY_WORDS[s.why]; });
		if (!plan.emails.length) {
			ui.alert(name, 'Nobody to email.\n' + skipped.join('\n'), ui.ButtonSet.OK);
			return;
		}
		var ask = verb + ' ' + name + ' to ' + plan.emails.length + (plan.emails.length === 1 ? ' person' : ' people') + '?' +
			(skipped.length ? '\n\nLeft out:\n' + skipped.join('\n') : '');
		if (ui.alert(name, ask, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
		var done = 0;
		var failed = 0;
		for (var i = 0; i < plan.emails.length; i++) {
			var e = plan.emails[i];
			if (mode === 'send' && MailApp.getRemainingDailyQuota() <= 0) break;
			try {
				var outcome = emailsDeliver_(mode, e.mail);
				emailsChip_(data.peopleSheet, data.people.columns, e.person.row, key, outcome, now.date);
				SpreadsheetApp.flush();
				done++;
			} catch (err) {
				failed++;
				console.log('Volunteer emails: ' + key + ' for People row ' + e.person.row + ' failed: ' + emailsErrorKind_(err) + '.');
			}
		}
		console.log('Volunteer emails: menu ' + key + ', ' + done + ' ' + (mode === 'send' ? 'sent' : 'drafted') + ', ' + failed + ' failed.');
		ui.alert(
			name,
			done + (mode === 'send' ? ' sent.' : ' drafted: they are in Gmail Drafts.') +
				(failed ? ' ' + failed + ' failed: Gmail refused the address.' : '') +
				(done < plan.emails.length - failed ? ' The daily quota ran out.' : ''),
			ui.ButtonSet.OK
		);
	} finally {
		lock.releaseLock();
	}
}

/** The kind of an error, never its message: a message can quote a cell. */
function emailsErrorKind_(err) {
	return (err && err.name) || 'Error';
}

/** Logs the problem, and mails the account running the script at most once a day. */
function emailsFail_(words) {
	console.log('Volunteer emails need a look: ' + words);
	try {
		var props = PropertiesService.getScriptProperties();
		var today = emailsNow_().date;
		if (props.getProperty(EMAILS_FAILURE_KEY) === today) return;
		var me = Session.getEffectiveUser().getEmail();
		if (!me) return;
		MailApp.sendEmail(
			me,
			'Volunteer HQ: the volunteer email script needs a look',
			'The volunteer email script in ' + SpreadsheetApp.getActiveSpreadsheet().getName() + ' could not do everything.\n\n' +
				words + '\n\n' +
				'Fix it in the workbook and the script tries again within five minutes. ' +
				'You get this email at most once a day.'
		);
		props.setProperty(EMAILS_FAILURE_KEY, today);
	} catch (err) {
		console.log('Volunteer emails: the failure email could not be sent: ' + emailsErrorKind_(err) + '.');
	}
}
