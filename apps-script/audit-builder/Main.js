/**
 * Standalone builder for Volunteer HQ (audit): previewClean, build,
 * checkSafety, and checkDrift. Pure rules live in Core.js, Rows.js, and Drift.js.
 *
 * Spec: docs/superpowers/specs/2026-12-11-test-copy-design.md (sections 5, 6.3).
 *
 * Safety invariants:
 * - Writes only to the copy, never to live (enforced by auditTarget_, auditFile_, auditForm_).
 * - Never deletes any Drive file.
 * - Never calls Session.getEffectiveUser() (uses Script Property auditSendAs).
 * - Never logs a cell value or note.
 */

var AUDIT_PROP_LIVE_ID = 'liveSpreadsheetId';
var AUDIT_PROP_FOLDER_ID = 'auditFolderId';
var AUDIT_PROP_SEND_AS = 'auditSendAs';
var AUDIT_PROP_RECIPIENT = 'auditRecipient';
var AUDIT_PROP_SERVICE_ACCOUNT = 'auditServiceAccount';
var AUDIT_PROP_COPY_ID = 'auditCopyId';
var AUDIT_PROP_LIVE_MARKERS = 'liveMarkers';

var AUDIT_COPY_NAME = 'Volunteer HQ (audit)';
var AUDIT_FORM_NAME = 'Onboarding form (audit)';
var AUDIT_TIMEZONE = 'America/New_York';
var AUDIT_FORMULA_ALL_TABS_ = ['Home', 'Problems', 'Needs Attention'];

function auditProp_(key, required) {
	var val = PropertiesService.getScriptProperties().getProperty(key);
	var trimmed = String(val == null ? '' : val).trim();
	if (required && !trimmed) {
		throw new Error('missing Script Property: ' + key);
	}
	return trimmed;
}

/** Gate: opens a spreadsheet only if its ID is not live's ID. */
function auditTarget_(id) {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var targetId = String(id == null ? '' : id).trim();
	if (!targetId || targetId === liveId) {
		throw new Error('refused: that is the live workbook');
	}
	return SpreadsheetApp.openById(targetId);
}

/** Gate: opens a Drive file only if its ID is not live's ID. */
function auditFile_(id) {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var targetId = String(id == null ? '' : id).trim();
	if (!targetId || targetId === liveId) {
		throw new Error('refused: that is the live workbook');
	}
	return DriveApp.getFileById(targetId);
}

/** Gate: accepts a Form only if it targets copyId and is not one of live's forms. */
function auditForm_(form, copyId, liveFormIds) {
	if (!form) throw new Error('no linked form');
	var formId = form.getId();
	var blocked = [];
	if (typeof liveFormIds === 'string' && liveFormIds) {
		blocked = [liveFormIds];
	} else if (Array.isArray(liveFormIds)) {
		blocked = liveFormIds;
	}
	if (!copyId || form.getDestinationId() !== copyId || !formId || blocked.indexOf(formId) >= 0) {
		throw new Error('refused: form is not linked to the audit copy');
	}
	return form;
}

function auditColLetter_(zeroBased) {
	var n = zeroBased + 1;
	var out = '';
	while (n > 0) {
		var rem = (n - 1) % 26;
		out = String.fromCharCode(65 + rem) + out;
		n = Math.floor((n - 1) / 26);
	}
	return out;
}

function auditTodayIso_() {
	return Utilities.formatDate(new Date(), AUDIT_TIMEZONE, 'yyyy-MM-dd');
}

function auditSerialToday_() {
	var parts = auditTodayIso_().split('-').map(Number);
	var ms = Date.UTC(parts[0], parts[1] - 1, parts[2]) - Date.UTC(1899, 11, 30);
	return Math.round(ms / 86400000);
}

function auditHash_(text) {
	var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text));
	var hex = '';
	for (var i = 0; i < bytes.length; i++) {
		var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
		hex += (b < 16 ? '0' : '') + b.toString(16);
	}
	return hex;
}

function auditLinkedFormUrls_(ss) {
	var seen = {};
	var urls = [];
	function add(u) {
		if (!u || seen[u]) return;
		seen[u] = true;
		urls.push(u);
	}
	add(ss.getFormUrl());
	var sheets = ss.getSheets();
	for (var i = 0; i < sheets.length; i++) {
		if (typeof sheets[i].getFormUrl === 'function') {
			add(sheets[i].getFormUrl());
		}
	}
	return urls;
}

function auditLinkedFormUrl_(ss) {
	var urls = auditLinkedFormUrls_(ss);
	return urls.length ? urls[0] : null;
}

function auditOpenUniqueForms_(ss) {
	var seenIds = {};
	var out = [];
	auditLinkedFormUrls_(ss).forEach(function (url) {
		var fm = FormApp.openByUrl(url);
		var fid = fm && fm.getId();
		if (!fid || seenIds[fid]) return;
		seenIds[fid] = true;
		out.push(fm);
	});
	return out;
}

function auditReadSheetData_(sheet) {
	var lastRow = sheet.getLastRow();
	var lastCol = sheet.getLastColumn();
	if (lastRow < 1 || lastCol < 1) {
		return { values: [], formulas: [], notes: [] };
	}
	var range = sheet.getRange(1, 1, lastRow, lastCol);
	return {
		values: range.getValues(),
		formulas: range.getFormulas(),
		notes: range.getNotes()
	};
}

function auditEmailColumns_(tabsData) {
	var emailColumns = {};
	Object.keys(tabsData).forEach(function (tabName) {
		var headerRow = (tabsData[tabName].values && tabsData[tabName].values[0]) || [];
		var cols = [];
		for (var c = 0; c < headerRow.length; c++) {
			if (nameKey(headerRow[c]) === 'email') cols.push(c);
		}
		if (cols.length) emailColumns[tabName] = cols;
	});
	return emailColumns;
}

/**
 * titleSs: the copy, whose Home row 1 still holds the campaign title as built.
 * Live moved its title off row 1 (2026-12-12), so the copy's title words are
 * excluded too: the title is public and kept on the copy.
 */
function auditLiveHashes_(liveSs, titleSs) {
	var hashes = new Set();
	var titleKeys = [];
	var home = liveSs.getSheetByName('Home');
	if (home && home.getLastRow() >= 1) {
		var homeValues = home.getDataRange().getValues();
		titleKeys = homeTitleKeys(homeValues);
		homeLiveNameKeys(homeValues).forEach(function (key) {
			hashes.add(auditHash_(key));
		});
	}
	// Title rows: Home and every "Home backup ..." tab, on live and on the copy.
	// A backup keeps an older title, whose words are the campaign's public name.
	[liveSs, titleSs].forEach(function (ss) {
		if (!ss) return;
		ss.getSheets().forEach(function (sh) {
			var n = sh.getName();
			if (n !== 'Home' && n.indexOf('Home backup') !== 0) return;
			if (sh.getLastRow() < 1 || sh.getLastColumn() < 1) return;
			titleKeys = titleKeys.concat(homeTitleKeys([sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]]));
		});
	});
	function withoutTitle() {
		titleKeys.forEach(function (key) { hashes.delete(auditHash_(key)); });
		return hashes;
	}
	var people = liveSs.getSheetByName('People');
	if (!people) return withoutTitle();
	var lastRow = people.getLastRow();
	var lastCol = people.getLastColumn();
	if (lastRow < 2 || lastCol < 1) return withoutTitle();
	var values = people.getRange(1, 1, lastRow, lastCol).getValues();
	var headers = values[0] || [];
	var targetCols = [];
	for (var c = 0; c < headers.length; c++) {
		var h = nameKey(headers[c]);
		if (h === 'name' || h === 'home address') targetCols.push(c);
	}
	for (var r = 1; r < values.length; r++) {
		for (var k = 0; k < targetCols.length; k++) {
			var key = nameKey(values[r][targetCols[k]]);
			if (key) hashes.add(auditHash_(key));
		}
	}
	return withoutTitle();
}

function auditLiveMarkers_(liveSs) {
	var markers = [];
	var seen = {};
	function add(m) {
		var s = String(m == null ? '' : m).trim().toLowerCase();
		if (s && !seen[s]) {
			seen[s] = true;
			markers.push(s);
		}
	}
	add(liveSs.getId());
	auditOpenUniqueForms_(liveSs).forEach(function (fm) {
		add(fm.getId());
	});
	var prop = auditProp_(AUDIT_PROP_LIVE_MARKERS, false);
	if (prop) {
		prop.split(',').forEach(function (part) {
			add(part);
		});
	}
	return markers;
}

/**
 * Returns the cells someone typed on one tab, keyed "row,col" (0-based):
 * cells with a user-entered value that is not a formula. Cells a spilling
 * formula fills have no user-entered value, and Apps Script's getFormulas()
 * can't tell them from typed cells, so this asks the Sheets advanced service.
 */
function auditTypedCells_(ssId, tabName) {
	var resp = Sheets.Spreadsheets.get(ssId, {
		ranges: ["'" + String(tabName).replace(/'/g, "''") + "'"],
		includeGridData: true,
		fields: 'sheets.data(startRow,startColumn,rowData.values.userEnteredValue)'
	});
	var typed = {};
	var sheet = (resp && resp.sheets && resp.sheets[0]) || {};
	(sheet.data || []).forEach(function (block) {
		var r0 = block.startRow || 0;
		var c0 = block.startColumn || 0;
		(block.rowData || []).forEach(function (rowData, ri) {
			((rowData && rowData.values) || []).forEach(function (cell, ci) {
				var u = cell && cell.userEnteredValue;
				if (u && u.formulaValue === undefined) typed[(r0 + ri) + ',' + (c0 + ci)] = true;
			});
		});
	});
	return typed;
}

function auditLiveHosts_() {
	var prop = auditProp_(AUDIT_PROP_LIVE_MARKERS, false);
	if (!prop) return [];
	return prop.split(',')
		.map(function (part) { return String(part).trim().toLowerCase(); })
		.filter(function (part) { return part && part.indexOf('.') >= 0; });
}

/**
 * Runs scrubKeptText over every typed cell (see auditTypedCells_), note and
 * formula of one kept tab's data, in place. With `sheet` set, writes each
 * changed cell back.
 * Returns counts by kind. Never logs or returns a value.
 */
function auditScrubTab_(data, ctx, typed, sheet) {
	var counts = {};
	var formulaCtx = {};
	Object.keys(ctx).forEach(function (k) { formulaCtx[k] = ctx[k]; });
	formulaCtx.formula = true;
	function tally(kinds) {
		kinds.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
	}
	var maxRows = Math.max(data.values.length, data.formulas.length, data.notes.length);
	for (var r = 0; r < maxRows; r++) {
		var vRow = data.values[r] || [];
		var fRow = data.formulas[r] || [];
		var nRow = data.notes[r] || [];
		var maxCols = Math.max(vRow.length, fRow.length, nRow.length);
		for (var c = 0; c < maxCols; c++) {
			var formula = String(fRow[c] == null ? '' : fRow[c]);
			if (formula.trim() !== '') {
				var fOut = scrubKeptText(formula, formulaCtx);
				if (fOut.kinds.length) {
					tally(fOut.kinds);
					fRow[c] = fOut.text;
					if (sheet) sheet.getRange(r + 1, c + 1).setFormula(fOut.text);
				}
			} else if (typed[r + ',' + c] && vRow[c] !== '' && vRow[c] !== null && vRow[c] !== undefined) {
				var vOut = scrubKeptText(vRow[c], ctx);
				if (vOut.kinds.length) {
					tally(vOut.kinds);
					vRow[c] = vOut.text;
					if (sheet) sheet.getRange(r + 1, c + 1).setValue(vOut.text);
				}
			}
			var note = nRow[c];
			if (note !== '' && note !== null && note !== undefined) {
				var nOut = scrubKeptText(String(note), ctx);
				if (nOut.kinds.length) {
					tally(nOut.kinds);
					nRow[c] = nOut.text;
					if (sheet) sheet.getRange(r + 1, c + 1).setNote(nOut.text);
				}
			}
		}
	}
	return counts;
}

/** Writes homeInputScrub's made-up values into the copy's Home. Logs a count only. */
function auditScrubHomeInputs_(ss) {
	var sheet = ss.getSheetByName('Home');
	if (!sheet) return 0;
	var values = sheet.getDataRange().getValues();
	var changes = homeInputScrub(values);
	changes.forEach(function (ch) {
		sheet.getRange(ch.row + 1, ch.col + 1).setValue(ch.value);
	});
	console.log('build: scrub Home typed input -> ' + changes.length + ' cells');
	return changes.length;
}

function auditCountsText_(counts) {
	var keys = Object.keys(counts).sort();
	if (!keys.length) return 'nothing';
	return keys.map(function (k) { return k + ' ' + counts[k]; }).join(', ');
}

function auditScrubKeptTabs_(ss, plan, ctx) {
	plan.keep.forEach(function (tabName) {
		var sheet = ss.getSheetByName(tabName);
		if (!sheet) return;
		var typed = auditTypedCells_(ss.getId(), tabName);
		var counts = auditScrubTab_(auditReadSheetData_(sheet), ctx, typed, sheet);
		if (Object.keys(counts).length) {
			console.log('build: scrub ' + tabName + ' -> ' + auditCountsText_(counts));
		}
	});
}

function auditReadSharing_(file) {
	var access = String(file.getSharingAccess());
	var people = [];
	(file.getEditors() || []).forEach(function (u) {
		if (u && typeof u.getEmail === 'function') people.push(u.getEmail());
	});
	(file.getViewers() || []).forEach(function (u) {
		if (u && typeof u.getEmail === 'function') people.push(u.getEmail());
	});
	return { access: access, people: people };
}

function auditGroupRanges_(targets) {
	if (!targets.length) return [];
	var byCol = {};
	for (var i = 0; i < targets.length; i++) {
		var t = targets[i];
		if (!byCol[t.col]) byCol[t.col] = [];
		byCol[t.col].push(t.row);
	}
	var ranges = [];
	Object.keys(byCol)
		.map(Number)
		.sort(function (a, b) { return a - b; })
		.forEach(function (col) {
			var letter = auditColLetter_(col - 1);
			var rows = byCol[col].slice().sort(function (a, b) { return a - b; });
			var start = rows[0];
			var prev = rows[0];
			for (var i = 1; i < rows.length; i++) {
				if (rows[i] === prev) continue;
				if (rows[i] === prev + 1) {
					prev = rows[i];
					continue;
				}
				ranges.push(start === prev ? letter + start : letter + start + ':' + letter + prev);
				start = rows[i];
				prev = rows[i];
			}
			ranges.push(start === prev ? letter + start : letter + start + ':' + letter + prev);
		});
	return ranges;
}

function auditClearBatches_(sheet, targets) {
	var valRanges = auditGroupRanges_(targets);
	var noteTargets = targets.filter(function (t) { return t.note; });
	var noteRanges = auditGroupRanges_(noteTargets);
	var chunk = 500;
	for (var i = 0; i < valRanges.length; i += chunk) {
		sheet.getRangeList(valRanges.slice(i, i + chunk)).clearContent();
	}
	for (var j = 0; j < noteRanges.length; j += chunk) {
		sheet.getRangeList(noteRanges.slice(j, j + chunk)).clearNote();
	}
}

function auditRenameOldCopies_(folderId, sendAs, today) {
	var folder = DriveApp.getFolderById(folderId);
	var files = folder.getFilesByName(AUDIT_COPY_NAME);
	var expectedOwner = nameKey(sendAs);
	while (files.hasNext()) {
		var file = files.next();
		var owner = file.getOwner();
		var ownerEmail = owner && typeof owner.getEmail === 'function' ? nameKey(owner.getEmail()) : '';
		if (ownerEmail === expectedOwner) {
			auditFile_(file.getId()).setName('Volunteer HQ (audit, old ' + today + ')');
		}
	}
}

function auditUpdateTemplates_(copySs, sendAs) {
	var sheet = copySs.getSheetByName('Email templates');
	if (!sheet) return;
	var lastRow = sheet.getLastRow();
	var lastCol = sheet.getLastColumn();
	if (lastRow < 1 || lastCol < 3) return;
	var range = sheet.getRange(1, 1, lastRow, lastCol);
	var values = range.getValues();
	var formulas = range.getFormulas();
	for (var r = 0; r < values.length; r++) {
		var key = nameKey(values[r][0]);
		if (formulas[r] && String(formulas[r][2] || '').trim() !== '') continue;
		if (key === 'send as') {
			sheet.getRange(r + 1, 3).setValue(sendAs);
		} else if (/ mode$/.test(key)) {
			sheet.getRange(r + 1, 3).setValue('Off');
		}
	}
}

function auditWriteSettingsTab_(copySs, recipient, sendAs) {
	var sheet = copySs.getSheetByName('Audit settings');
	if (!sheet) {
		sheet = copySs.insertSheet('Audit settings', copySs.getNumSheets());
	} else {
		sheet.clearContents();
	}
	sheet.getRange(1, 1, 3, 1).setValues([['Allowed recipient'], [recipient], [sendAs]]);
	sheet.hideSheet();
}

/**
 * Reads the dropdown or limit rule of each column of `sheet`, as
 * conformToRule takes it: the first rule found in rows 2 to numRows + 1, so a
 * rule that starts below row 2 still counts. A range rule is read now, so
 * call this after the tabs it lists from are filled and flushed.
 */
function auditColumnRules_(sheet, numCols, numRows) {
	var range = sheet.getRange(2, 1, Math.max(1, numRows || 1), numCols);
	if (typeof range.getDataValidations !== 'function') return [];
	var C = SpreadsheetApp.DataValidationCriteria || {};
	var grid = range.getDataValidations() || [];
	var firstByCol = [];
	for (var c = 0; c < numCols; c++) {
		firstByCol[c] = null;
		for (var r = 0; r < grid.length; r++) {
			if (grid[r] && grid[r][c]) { firstByCol[c] = grid[r][c]; break; }
		}
	}
	return firstByCol.map(function (dv) {
		if (!dv) return null;
		var type = dv.getCriteriaType();
		var vals = dv.getCriteriaValues() || [];
		var strict = !dv.getAllowInvalid();
		if (type === C.VALUE_IN_LIST) return { type: 'list', values: (vals[0] || []).map(String), strict: strict };
		if (type === C.VALUE_IN_RANGE) {
			var listed = [];
			(vals[0] ? vals[0].getValues() : []).forEach(function (row) {
				row.forEach(function (v) { if (v !== '' && v !== null) listed.push(String(v)); });
			});
			return { type: 'list', values: listed, strict: strict };
		}
		if (type === C.CHECKBOX) return { type: 'checkbox', values: [], strict: strict };
		if (type === C.NUMBER_GREATER_THAN_OR_EQUAL_TO) return { type: 'number-gte', values: [Number(vals[0])], strict: strict };
		if (type === C.DATE_BETWEEN) {
			return { type: 'date-between', values: [auditDateSerial_(vals[0]), auditDateSerial_(vals[1])], strict: strict };
		}
		return { type: 'other', values: [], strict: strict };
	});
}

/** Spreadsheet date serial for a Date (days since 1899-12-30, local). */
function auditDateSerial_(d) {
	if (!(d instanceof Date)) return Number(d);
	return Math.round((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569);
}

function auditFillTabs_(copySs, todaySerial, recipient) {
	var headersByTab = {};
	AUDIT_FILL_TABS.forEach(function (tabName) {
		var sheet = copySs.getSheetByName(tabName);
		if (!sheet) return;
		var lastCol = sheet.getLastColumn();
		headersByTab[tabName] = lastCol >= 1
			? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
					return String(h == null ? '' : h);
				})
			: [];
	});
	var generated = madeUpRows(headersByTab, { today: todaySerial, recipient: recipient });

	AUDIT_FILL_TABS.forEach(function (tabName) {
		var sheet = copySs.getSheetByName(tabName);
		var rows = generated[tabName] || [];
		var headers = headersByTab[tabName] || [];
		if (!sheet || !rows.length || !headers.length) return;
		var numCols = headers.length;
		var existingRows = Math.min(sheet.getLastRow(), rows.length + 1);
		var allFormulas = existingRows >= 1 ? sheet.getRange(1, 1, existingRows, numCols).getFormulas() : [];
		var spilling = spillingColumns(allFormulas.slice(0, 2));
		var spillSet = {};
		spilling.forEach(function (c) { spillSet[c] = true; });
		SpreadsheetApp.flush();
		var rules = auditColumnRules_(sheet, numCols, rows.length);
		var conformed = {};
		rows = rows.map(function (row) {
			return row.map(function (v, c) {
				var fit = conformToRule(v, rules[c]);
				if (fit.changed) conformed[headers[c]] = (conformed[headers[c]] || 0) + 1;
				return fit.value;
			});
		});
		var fitText = Object.keys(conformed).map(function (h) { return h + ' ' + conformed[h]; }).join(', ');
		if (fitText) console.log('build: fill ' + tabName + ' fitted to rules -> ' + fitText);

		for (var c = 0; c < numCols; c++) {
			if (spillSet[c]) continue;
			var hasAny = false;
			for (var r = 0; r < rows.length; r++) {
				var v = rows[r][c];
				if (v !== null && v !== undefined && v !== '') {
					hasAny = true;
					break;
				}
			}
			if (!hasAny) continue;

			var runStart = -1;
			var runValues = [];
			for (var rowIdx = 0; rowIdx < rows.length; rowIdx++) {
				var fRow = allFormulas[rowIdx + 1];
				var isFormula = fRow && String(fRow[c] == null ? '' : fRow[c]).trim() !== '';
				if (isFormula) {
					if (runStart >= 0) {
						sheet.getRange(runStart + 2, c + 1, runValues.length, 1).setValues(runValues);
						runStart = -1;
						runValues = [];
					}
					continue;
				}
				if (runStart < 0) runStart = rowIdx;
				var cellVal = rows[rowIdx][c];
				runValues.push([cellVal == null ? '' : cellVal]);
			}
			if (runStart >= 0) {
				sheet.getRange(runStart + 2, c + 1, runValues.length, 1).setValues(runValues);
			}
		}
	});
}

function auditRunSafety_(afterBuild) {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var copyId = auditProp_(AUDIT_PROP_COPY_ID, true);
	var sendAs = auditProp_(AUDIT_PROP_SEND_AS, true);
	var recipient = auditProp_(AUDIT_PROP_RECIPIENT, true);
	var serviceAccount = auditProp_(AUDIT_PROP_SERVICE_ACCOUNT, true);

	var liveSs = SpreadsheetApp.openById(liveId);
	var copySs = auditTarget_(copyId);
	var copyFile = auditFile_(copyId);
	var liveHashes = auditLiveHashes_(liveSs, copySs);
	var liveMarkers = auditLiveMarkers_(liveSs);
	var sharing = auditReadSharing_(copyFile);
	var formSharings = auditOpenUniqueForms_(copySs).map(function (fm) {
		return auditReadSharing_(auditFile_(fm.getId()));
	});

	var tabsData = {};
	copySs.getSheets().forEach(function (sheet) {
		tabsData[sheet.getName()] = auditReadSheetData_(sheet);
	});
	var verdict = safetyVerdict({
		tabs: tabsData,
		emailColumns: auditEmailColumns_(tabsData),
		recipient: recipient,
		sendAs: sendAs,
		liveHashes: liveHashes,
		hash: auditHash_,
		sharing: sharing,
		allowedSharers: [sendAs, serviceAccount],
		formSharings: formSharings,
		liveMarkers: liveMarkers,
		afterBuild: Boolean(afterBuild)
	});

	console.log(
		'checkSafety: cells=' + verdict.counts.cells +
		', notes=' + verdict.counts.notes +
		', emails=' + verdict.counts.emails +
		', allowed=' + verdict.counts.allowed +
		', refused=' + verdict.counts.refused +
		', phones=' + verdict.counts.phones +
		', nameMatches=' + verdict.counts.nameMatches
	);
	for (var i = 0; i < verdict.failures.length; i++) {
		var f = verdict.failures[i];
		console.log('checkSafety failure: tab=' + f.tab + ', row=' + f.row + ', kind=' + f.kind);
	}
	console.log('checkSafety: ' + (verdict.ok ? 'checkSafety ok' : 'unsafe'));
	return verdict.ok;
}

function auditValidationString_(rule) {
	if (!rule) return '';
	var type = typeof rule.getCriteriaType === 'function' ? String(rule.getCriteriaType()) : '';
	var vals = typeof rule.getCriteriaValues === 'function'
		? (rule.getCriteriaValues() || []).map(function (v) {
				if (v && typeof v.getA1Notation === 'function') {
					var sh = typeof v.getSheet === 'function' ? v.getSheet() : null;
					return (sh ? sh.getName() + '!' : '') + v.getA1Notation();
				}
				return v;
			})
		: [];
	return type + ':' + JSON.stringify(vals);
}

function auditConditionalString_(rule) {
	if (!rule) return '';
	if (typeof rule.getBooleanCondition === 'function') {
		var cond = rule.getBooleanCondition();
		if (cond) {
			var type = typeof cond.getCriteriaType === 'function' ? String(cond.getCriteriaType()) : '';
			var vals = typeof cond.getCriteriaValues === 'function' ? cond.getCriteriaValues() : [];
			return type + ':' + JSON.stringify(vals);
		}
	}
	return 'GRADIENT';
}

function auditSnapshot_(ss) {
	var sheets = ss.getSheets();
	var tabs = [];
	var conditional = [];

	for (var idx = 0; idx < sheets.length; idx++) {
		var sheet = sheets[idx];
		var name = sheet.getName();
		var lastRow = sheet.getLastRow();
		var lastCol = sheet.getLastColumn();
		var headers = [];
		var formulas = {};
		var validation = {};

		if (lastRow >= 1 && lastCol >= 1) {
			headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
				return String(h == null ? '' : h);
			});
			var formulaRowCount = AUDIT_FORMULA_ALL_TABS_.indexOf(name) >= 0 ? lastRow : Math.min(2, lastRow);
			var fGrid = sheet.getRange(1, 1, formulaRowCount, lastCol).getFormulas();
			for (var r = 0; r < fGrid.length; r++) {
				for (var c = 0; c < fGrid[r].length; c++) {
					var f = String(fGrid[r][c] == null ? '' : fGrid[r][c]);
					if (f !== '') formulas[auditColLetter_(c) + (r + 1)] = f;
				}
			}
			if (lastRow >= 2 && typeof sheet.getRange(2, 1, 1, lastCol).getDataValidations === 'function') {
				var vRow = sheet.getRange(2, 1, 1, lastCol).getDataValidations()[0] || [];
				for (var vc = 0; vc < vRow.length; vc++) {
					if (vRow[vc]) validation[auditColLetter_(vc)] = auditValidationString_(vRow[vc]);
				}
			}
		}

		tabs.push({
			name: name,
			index: idx,
			hidden: Boolean(sheet.isSheetHidden()),
			headers: headers,
			formulas: formulas,
			validation: validation
		});

		if (typeof sheet.getConditionalFormatRules === 'function') {
			(sheet.getConditionalFormatRules() || []).forEach(function (rule) {
				var rangeList = typeof rule.getRanges === 'function' ? rule.getRanges() : [];
				var ranges = (rangeList || []).map(function (rg) { return rg.getA1Notation(); }).join(',');
				conditional.push({ tab: name, ranges: ranges, rule: auditConditionalString_(rule) });
			});
		}
	}

	var protections = [];
	if (typeof ss.getProtections === 'function' && SpreadsheetApp.ProtectionType) {
		(ss.getProtections(SpreadsheetApp.ProtectionType.RANGE) || []).forEach(function (p) {
			var rg = p.getRange();
			protections.push({
				range: rg.getSheet().getName() + '!' + rg.getA1Notation(),
				warningOnly: Boolean(p.isWarningOnly())
			});
		});
		(ss.getProtections(SpreadsheetApp.ProtectionType.SHEET) || []).forEach(function (p) {
			var rg = p.getRange();
			protections.push({
				range: rg.getSheet().getName(),
				warningOnly: Boolean(p.isWarningOnly())
			});
		});
	}

	var named = {};
	if (typeof ss.getNamedRanges === 'function') {
		(ss.getNamedRanges() || []).forEach(function (nr) {
			var rg = nr.getRange();
			named[nr.getName()] = rg.getSheet().getName() + '!' + rg.getA1Notation();
		});
	}

	var formUrl = auditLinkedFormUrl_(ss);
	var formTitle = '';
	var formItems = [];
	if (formUrl) {
		var form = FormApp.openByUrl(formUrl);
		formTitle = form.getTitle();
		formItems = (form.getItems() || []).map(function (it) {
			return { title: it.getTitle(), type: String(it.getType()) };
		});
	}

	return {
		tabs: tabs,
		protections: protections,
		conditional: conditional,
		named: named,
		formTitle: formTitle,
		form: formItems
	};
}

/**
 * Dry run on the live workbook: reads only, writes nothing, and logs per-tab
 * clear counts, spilling columns, kept-tab safety findings, and Sheet log's ID formula.
 */
function previewClean() {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var sendAs = auditProp_(AUDIT_PROP_SEND_AS, true);
	var recipient = auditProp_(AUDIT_PROP_RECIPIENT, true);
	var serviceAccount = auditProp_(AUDIT_PROP_SERVICE_ACCOUNT, true);

	var liveSs = SpreadsheetApp.openById(liveId);
	var sheets = liveSs.getSheets();
	var plan = tabPlan(sheets.map(function (s) { return s.getName(); }));
	var liveHashes = auditLiveHashes_(liveSs);
	var keptTabs = {};
	var scrubCtx = {
		liveHosts: auditLiveHosts_(),
		allowedEmails: [sendAs, recipient],
		liveHashes: liveHashes,
		hash: auditHash_
	};

	sheets.forEach(function (sheet) {
		var name = sheet.getName();
		if (plan.unknown.indexOf(name) >= 0) {
			console.log('previewClean: unknown tab ' + name);
			return;
		}
		var data = auditReadSheetData_(sheet);
		if (plan.clean.indexOf(name) >= 0) {
			var spilling = spillingColumns(data.formulas.slice(0, 2));
			var kept = keptCleanColumns(name, data.values[0]);
			var targets = cellsToClear(data.values, data.formulas, data.notes, spilling.concat(kept));
			var noteCount = targets.filter(function (t) { return t.note; }).length;
			var letters = spilling.map(auditColLetter_);
			console.log(
				'previewClean: clean ' + name + ' -> ' + targets.length + ' cells (' +
				noteCount + ' notes); skip spilling cols: ' + (letters.join(', ') || 'none') +
				(kept.length ? '; keep cols: ' + kept.map(auditColLetter_).join(', ') : '')
			);
			if (name === 'Sheet log' && data.values.length >= 1) {
				var idCol = -1;
				for (var c = 0; c < data.values[0].length; c++) {
					if (nameKey(data.values[0][c]) === 'id') {
						idCol = c;
						break;
					}
				}
				var idFormula = idCol >= 0 && data.formulas[1] ? String(data.formulas[1][idCol] || '') : '';
				console.log('previewClean: Sheet log ID row 2 formula: ' + (idFormula || '(none)'));
			}
			return;
		}
		var typed = auditTypedCells_(liveSs.getId(), name);
		var counts = auditScrubTab_(data, scrubCtx, typed, null);
		if (name === 'Home') {
			var homeChanges = homeInputScrub(data.values);
			homeChanges.forEach(function (ch) { data.values[ch.row][ch.col] = ch.value; });
			console.log('previewClean: scrub Home typed input -> ' + homeChanges.length + ' cells');
		}
		if (Object.keys(counts).length) {
			console.log('previewClean: scrub ' + name + ' -> ' + auditCountsText_(counts));
		}
		// A formula's or spill's result here comes from live rows. On the copy it
		// is recomputed from made-up rows, and build's checkSafety judges it then.
		for (var fr = 0; fr < data.values.length; fr++) {
			for (var fc = 0; fc < (data.values[fr] || []).length; fc++) {
				if (!typed[fr + ',' + fc]) data.values[fr][fc] = '';
			}
		}
		keptTabs[name] = data;
	});

	var verdict = safetyVerdict({
		tabs: keptTabs,
		emailColumns: auditEmailColumns_(keptTabs),
		recipient: recipient,
		sendAs: sendAs,
		liveHashes: liveHashes,
		hash: auditHash_,
		sharing: { access: 'PRIVATE', people: [sendAs] },
		allowedSharers: [sendAs, serviceAccount],
		liveMarkers: auditLiveMarkers_(liveSs),
		afterBuild: false
	});
	verdict.failures.forEach(function (f) {
		console.log('previewClean: kept tab refused cell: tab=' + f.tab + ', row=' + f.row + ', kind=' + f.kind);
	});
	console.log(
		'previewClean: ' + (plan.unknown.length ? plan.unknown.length + ' unknown tabs, ' : 'no unknown tabs, ') +
		verdict.failures.length + ' refused cells after scrub'
	);
	return { plan: plan, keptFailures: verdict.failures };
}

function auditCloseCopyForms_(copySs, copyId, liveFormIds, baseName, folder) {
	var base = baseName || AUDIT_FORM_NAME;
	var forms = auditOpenUniqueForms_(copySs);
	if (!forms.length) throw new Error('no linked form');
	var ids = [];
	for (var i = 0; i < forms.length; i++) {
		var copyForm = forms[i];
		auditForm_(copyForm, copyId, liveFormIds);
		var formName = i === 0 ? base : base + ' ' + (i + 1);
		copyForm.setTitle(formName);
		var formFile = auditFile_(copyForm.getId());
		formFile.setName(formName);
		// A copied form can land in My Drive's root; keep every form in the
		// private audit folder, so the unclean ones are found and deleted.
		if (folder && typeof formFile.moveTo === 'function') formFile.moveTo(folder);
		copyForm.setAcceptingResponses(false);
		copyForm.deleteAllResponses();
		ids.push(copyForm.getId());
	}
	return ids;
}

/**
 * Builds a fresh Volunteer HQ (audit) copy from live, cleans real data, fills
 * made-up rows, configures templates and Audit settings, and runs checkSafety.
 */
function build() {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var folderId = auditProp_(AUDIT_PROP_FOLDER_ID, true);
	var sendAs = auditProp_(AUDIT_PROP_SEND_AS, true);
	var recipient = auditProp_(AUDIT_PROP_RECIPIENT, true);
	auditProp_(AUDIT_PROP_SERVICE_ACCOUNT, true);

	var props = PropertiesService.getScriptProperties();
	var liveSs = SpreadsheetApp.openById(liveId);
	var plan = tabPlan(liveSs.getSheets().map(function (s) { return s.getName(); }));
	if (plan.unknown.length) {
		console.log('build stopped: unknown tabs on live: ' + plan.unknown.join(', '));
		throw new Error('unknown tabs: ' + plan.unknown.join(', '));
	}

	var liveFormIds = auditOpenUniqueForms_(liveSs).map(function (fm) { return fm.getId(); });
	var today = auditTodayIso_();
	var todaySerial = auditSerialToday_();

	auditRenameOldCopies_(folderId, sendAs, today);

	var folder = DriveApp.getFolderById(folderId);
	var firstFile = DriveApp.getFileById(liveId).makeCopy(AUDIT_COPY_NAME, folder);
	var firstId = firstFile.getId();
	var firstSs = auditTarget_(firstId);
	auditCloseCopyForms_(firstSs, firstId, liveFormIds, 'Onboarding form (audit, unclean ' + today + ')', folder);

	plan.clean.forEach(function (tabName) {
		var sheet = firstSs.getSheetByName(tabName);
		if (!sheet) return;
		var data = auditReadSheetData_(sheet);
		if (data.values.length < 2 && data.notes.length < 2) return;
		var spilling = spillingColumns(data.formulas.slice(0, 2));
		var kept = keptCleanColumns(tabName, data.values[0]);
		var targets = cellsToClear(data.values, data.formulas, data.notes, spilling.concat(kept));
		if (targets.length) auditClearBatches_(sheet, targets);
	});

	auditUpdateTemplates_(firstSs, sendAs);
	auditWriteSettingsTab_(firstSs, recipient, sendAs);
	// Before the fill, so a fill that stops leaves no kept tab unscrubbed.
	auditScrubKeptTabs_(firstSs, plan, {
		liveHosts: auditLiveHosts_(),
		allowedEmails: [sendAs, recipient],
		liveHashes: auditLiveHashes_(liveSs),
		hash: auditHash_
	});
	// Also before the fill: the team row feeds the Sheet log name dropdowns the fill snaps to.
	auditScrubHomeInputs_(firstSs);
	SpreadsheetApp.flush();
	auditFillTabs_(firstSs, todaySerial, recipient);
	SpreadsheetApp.flush();

	var copyFile = auditFile_(firstId).makeCopy(AUDIT_COPY_NAME, folder);
	var copyId = copyFile.getId();
	auditFile_(firstId).setName('Volunteer HQ (audit, unclean ' + today + ')');
	props.setProperty(AUDIT_PROP_COPY_ID, copyId);

	var copySs = auditTarget_(copyId);
	var copyFormIds = auditCloseCopyForms_(copySs, copyId, liveFormIds, null, folder);
	var copyFormId = copyFormIds[0];

	var ok = auditRunSafety_(true);
	console.log('build: delete the unclean copy by hand (id=' + firstId + ').');
	console.log(
		'build: copyId=' + copyId +
		', formId=' + copyFormId +
		', status=' + (ok ? 'checkSafety ok' : 'unsafe')
	);
	return { ok: ok, copyId: copyId, formId: copyFormId, formIds: copyFormIds, uncleanCopyId: firstId };
}

/**
 * Runs safetyVerdict on the current audit copy (auditCopyId).
 * Pass `false` (or `{ afterBuild: false }`) after test cases that add extra recipient rows.
 */
function checkSafety(afterBuild) {
	var isAfterBuild = true;
	if (typeof afterBuild === 'boolean') {
		isAfterBuild = afterBuild;
	} else if (afterBuild && typeof afterBuild === 'object' && 'afterBuild' in afterBuild) {
		isAfterBuild = Boolean(afterBuild.afterBuild);
	}
	return auditRunSafety_(isAfterBuild);
}

/**
 * Zero-argument wrapper for the Apps Script editor Run button after a test case.
 */
function checkSafetyAfterCase() {
	return checkSafety(false);
}

/** Compares live and the current audit copy's structure and logs the drift report. */
function checkDrift() {
	var liveId = auditProp_(AUDIT_PROP_LIVE_ID, true);
	var copyId = auditProp_(AUDIT_PROP_COPY_ID, true);
	var liveSs = SpreadsheetApp.openById(liveId);
	var copySs = auditTarget_(copyId);
	var result = compareStructure(
		auditSnapshot_(liveSs),
		auditSnapshot_(copySs),
		DRIFT_IGNORE_TABS,
		DRIFT_IGNORE_KEYS
	);
	console.log(driftReport(result));
	return result;
}

/** checkDrift, summarized: counts per side, kind and tab. Key names only, never values. */
function checkDriftSummary() {
	var result = checkDriftQuiet_();
	function summarize(keys) {
		var counts = {};
		keys.forEach(function (k) {
			var m = /^(\S+)\s+([^!#:]+)/.exec(k);
			var label = m ? m[2].trim() + ' / ' + m[1] : k;
			counts[label] = (counts[label] || 0) + 1;
		});
		return Object.keys(counts).sort().map(function (l) { return '  ' + l + ': ' + counts[l]; }).join('\n');
	}
	console.log('Live only (' + result.liveOnly.length + '):\n' + summarize(result.liveOnly));
	console.log('Copy only (' + result.copyOnly.length + '):\n' + summarize(result.copyOnly));
	return result;
}

function checkDriftQuiet_() {
	var liveSs = SpreadsheetApp.openById(auditProp_(AUDIT_PROP_LIVE_ID, true));
	var copySs = auditTarget_(auditProp_(AUDIT_PROP_COPY_ID, true));
	return compareStructure(auditSnapshot_(liveSs), auditSnapshot_(copySs), DRIFT_IGNORE_TABS, DRIFT_IGNORE_KEYS);
}

/**
 * Reads Live People's Email column only. Logs two counts, never a value:
 * cells holding more than one address, and cells row 24 would flag for any reason.
 */
function countLiveEmailCells() {
	var live = SpreadsheetApp.openById(auditProp_(AUDIT_PROP_LIVE_ID, true));
	var sheet = live.getSheetByName('People');
	var values = sheet.getDataRange().getDisplayValues();
	var col = values[0].map(function (h) { return String(h).trim().toLowerCase(); }).indexOf('email');
	if (col < 0) { console.log('countLiveEmailCells: no Email column'); return; }
	var multi = 0, flagged = 0, filled = 0;
	for (var r = 1; r < values.length; r++) {
		var cell = String(values[r][col] || '').trim();
		if (!cell) continue;
		filled++;
		if ((cell.match(/@/g) || []).length > 1) multi++;
		if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(cell)) flagged++;
	}
	console.log('countLiveEmailCells: filled ' + filled + ', more than one address ' + multi + ', row 24 would flag ' + flagged);
}
