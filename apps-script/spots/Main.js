/* Sheet-touching entry points for Volunteer HQ spot builder (Places -> Shifts).
 * Runs under the existing installable edit trigger (via onEditWelcome) and simple onOpen menu.
 * Never log cell values: log only tab names, row numbers, counts, and error kinds.
 */

var SPOTS_PLACES_TAB = 'Places';
var SPOTS_SHIFTS_TAB = 'Shifts';
var SPOTS_LINKS_TAB = 'Developer Decoded';
/** How the heading over the links starts, in lowercase. */
var SPOTS_LINKS_HEADING = 'quick links';
var SPOTS_LOCK_MS = 20000;
/** Shifts columns that fill themselves, by their key in spotsReadShiftsGrid_. */
var SPOTS_FORMULA_KEYS = ['time', 'ward', 'spots', 'placePriority', 'onScheduler'];

/** Add the Volunteer HQ menu with Refresh all places, Clear Email Blast, and Useful links. */
function onOpen() {
	SpreadsheetApp.getUi()
		.createMenu('Volunteer HQ')
		.addItem('Refresh all places', 'refreshAllPlaces')
		.addItem('Clear Email Blast', 'clearWelcomeBlastTicks')
		.addItem('Useful links', 'openUsefulLinks')
		.addToUi();
}

/**
 * Menu command: Volunteer HQ > Useful links. Goes to the Quick Links on Developer
 * Decoded, found by their heading. A pop-up with links in it would need a
 * permission this script does not have.
 */
function openUsefulLinks() {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var sheet = ss.getSheetByName(SPOTS_LINKS_TAB);
	var row = 0;
	if (sheet && sheet.getLastRow() > 0) {
		var cells = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
		for (var r = 0; r < cells.length && !row; r++) {
			if (spotsNormLower(cells[r][0]).indexOf(SPOTS_LINKS_HEADING) === 0) row = r + 1;
		}
	}
	if (!row) {
		var ui = SpreadsheetApp.getUi();
		ui.alert('Useful links', 'The Quick Links on Developer Decoded are missing. Ask Dom to put them back.', ui.ButtonSet.OK);
		return;
	}
	ss.setActiveSheet(sheet);
	sheet.getRange(row, 1).activate();
}

/** Called from onEditWelcome(e). Handles Display Shifts (in Shifts tab) ticks on Places; returns true if handled. */
function spotsFillShiftsEdit_(e) {
	try {
		if (!e || !e.range) return false;
		var sheet = e.range.getSheet();
		if (!sheet || sheet.getName() !== SPOTS_PLACES_TAB) return false;
		var lastRow = e.range.getLastRow();
		if (lastRow < 2) return false;
		var lastCol = sheet.getLastColumn();
		if (lastCol < 1) return false;

		var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
		var found = spotsFindCols(headers, {
			fillShifts: { header: 'Display Shifts (in Shifts tab)', aliases: ['Create Shifts'] }
		});
		if (found.cols.fillShifts < 0) {
			console.log(
				'spotsFillShiftsEdit: Display Shifts header not found on ' +
					SPOTS_PLACES_TAB +
					' (row=' +
					e.range.getRow() +
					' col=' +
					e.range.getColumn() +
					')'
			);
			return false;
		}
		var fillCol = found.cols.fillShifts + 1;

		if (e.range.getColumn() > fillCol || e.range.getLastColumn() < fillCol) return false;
		var startRow = Math.max(2, e.range.getRow());
		if (startRow > lastRow) return false;

		if (e.range.getNumRows() === 1 && e.range.getNumColumns() === 1) {
			var singleVal = e.value !== undefined ? e.value : e.range.getValue();
			if (!spotsIsChecked(singleVal)) {
				console.log(
					'spotsFillShiftsEdit: cell not ticked on ' +
						SPOTS_PLACES_TAB +
						' (row=' +
						startRow +
						' col=' +
						fillCol +
						')'
				);
				return false;
			}
		} else {
			var boxSlice = sheet.getRange(startRow, fillCol, lastRow - startRow + 1, 1).getValues();
			var anyTrue = false;
			for (var i = 0; i < boxSlice.length; i++) {
				if (spotsIsChecked(boxSlice[i][0])) {
					anyTrue = true;
					break;
				}
			}
			if (!anyTrue) {
				console.log(
					'spotsFillShiftsEdit: cell not ticked on ' +
						SPOTS_PLACES_TAB +
						' (rows=' +
						startRow +
						'-' +
						lastRow +
						' col=' +
						fillCol +
						')'
				);
				return false;
			}
		}

		var totalStart = Date.now();
		var ss = sheet.getParent();
		// Tell the person right away: the trigger can queue behind other edits for half a minute.
		// The checkbox note holds the row's fill memory, so progress goes in a toast, never the note.
		spotsToast_(ss, 'Displaying shifts for the next two weeks. This can take about half a minute.', 30);
		var lock = LockService.getScriptLock();
		var lockStart = Date.now();
		var locked = lock.tryLock(SPOTS_LOCK_MS);
		var lockMs = Date.now() - lockStart;
		if (!locked) {
			console.log('spotsFillShiftsEdit: lock busy on ' + SPOTS_PLACES_TAB + ' rows ' + startRow + '-' + lastRow);
			spotsToast_(ss, 'Still working. This will finish within 5 minutes.', 8);
			console.log(
				'timing spotsFillShiftsEdit lock=' +
					lockMs +
					' run=0 total=' +
					(Date.now() - totalStart) +
					' rows=0'
			);
			return true;
		}

		var runMs = 0;
		var rowNumbers = [];
		try {
			var values = sheet.getRange(startRow, fillCol, lastRow - startRow + 1, 1).getValues();
			for (var r = 0; r < values.length; r++) {
				if (spotsIsChecked(values[r][0])) rowNumbers.push(startRow + r);
			}
			if (!rowNumbers.length) return true;
			var runStart = Date.now();
			try {
				var result = spotsRunPlaceRows_(ss, rowNumbers, { includeSiblings: true });
				runMs = Date.now() - runStart;
				if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
					SpreadsheetApp.flush();
				}
				spotsToast_(ss, spotsFormatEditToast(result), 8);
				console.log(
					'spotsFillShiftsEdit: tab=' +
						SPOTS_PLACES_TAB +
						' rows=' +
						(result.ranRows && result.ranRows.length ? result.ranRows.join(',') : rowNumbers.join(',')) +
						' added=' +
						result.totalAdded +
						' removed=' +
						result.totalRemoved
				);
			} catch (runErr) {
				runMs = Date.now() - runStart;
				var errKind = runErr && runErr.name ? runErr.name : 'Error';
				spotsUntickRowNumbers_(sheet, fillCol, rowNumbers, 'Not displayed: ' + errKind + '.');
				spotsThroughFailRows_(sheet, rowNumbers);
				spotsToast_(ss, "Didn't work. Tick the box again.", 8);
				console.log('spotsFillShiftsEdit error: tab=' + SPOTS_PLACES_TAB + ' rows=' + rowNumbers.join(',') + ' kind=' + errKind);
			}
		} finally {
			lock.releaseLock();
			console.log(
				'timing spotsFillShiftsEdit lock=' +
					lockMs +
					' run=' +
					runMs +
					' total=' +
					(Date.now() - totalStart) +
					' rows=' +
					rowNumbers.length
			);
		}
		return true;
	} catch (err) {
		console.log('spotsFillShiftsEdit error: ' + (err && err.name ? err.name : 'Error'));
		return false;
	}
}

/** Catch-up sweep called from runWelcome under ScriptLock. Runs every ticked Display Shifts row in one batch. Never throws. */
function spotsSweepTicked_() {
	try {
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		if (!ss) return 0;
		var sheet = ss.getSheetByName(SPOTS_PLACES_TAB);
		if (!sheet) return 0;
		var lastRow = sheet.getLastRow();
		var lastCol = sheet.getLastColumn();
		if (lastRow < 2 || lastCol < 1) return 0;

		var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
		var found = spotsFindCols(headers, {
			fillShifts: { header: 'Display Shifts (in Shifts tab)', aliases: ['Create Shifts'] }
		});
		if (found.cols.fillShifts < 0) {
			console.log('spotsSweepTicked: Display Shifts header not found on ' + SPOTS_PLACES_TAB);
			return 0;
		}
		var fillCol = found.cols.fillShifts + 1;
		var colValues = sheet.getRange(2, fillCol, lastRow - 1, 1).getValues();
		var rowNumbers = [];
		for (var r = 0; r < colValues.length; r++) {
			if (spotsIsChecked(colValues[r][0])) rowNumbers.push(r + 2);
		}
		if (!rowNumbers.length) return 0;

		try {
			var result = spotsRunPlaceRows_(ss, rowNumbers, { includeSiblings: true });
			if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
				SpreadsheetApp.flush();
			}
			console.log(
				'spotsSweepTicked: tab=' +
					SPOTS_PLACES_TAB +
					' rows=' +
					(result.ranRows && result.ranRows.length ? result.ranRows.join(',') : rowNumbers.join(',')) +
					' added=' +
					result.totalAdded +
					' removed=' +
					result.totalRemoved
			);
			return result.processedCount;
		} catch (runErr) {
			var errKind = runErr && runErr.name ? runErr.name : 'Error';
			spotsUntickRowNumbers_(sheet, fillCol, rowNumbers, 'Not displayed: ' + errKind + '.');
			spotsThroughFailRows_(sheet, rowNumbers);
			console.log(
				'spotsSweepTicked error: tab=' +
					SPOTS_PLACES_TAB +
					' rows=' +
					rowNumbers.join(',') +
					' kind=' +
					errKind
			);
			return 0;
		}
	} catch (err) {
		console.log('spotsSweepTicked error: ' + (err && err.name ? err.name : 'Error'));
		return 0;
	}
}

/** Shows a Volunteer HQ toast; a toast that fails never stops a fill. */
function spotsToast_(ss, message, seconds) {
	try {
		ss.toast(message, 'Volunteer HQ', seconds);
	} catch (toastErr) {
		console.log('spotsToast error: ' + (toastErr && toastErr.name ? toastErr.name : 'Error'));
	}
}

/** Menu command: Volunteer HQ > Refresh all places. */
function refreshAllPlaces() {
	var ss = SpreadsheetApp.getActiveSpreadsheet();
	var ui = SpreadsheetApp.getUi();
	try {
		var placesSheet = ss.getSheetByName(SPOTS_PLACES_TAB);
		if (!placesSheet) {
			ui.alert('Refresh all places', 'Could not find the Places tab.', ui.ButtonSet.OK);
			return;
		}
		var placesGrid = spotsReadPlacesGrid_(placesSheet);
		if (!placesGrid.ok) {
			ui.alert(
				'Refresh all places',
				'Places is missing required columns: ' + placesGrid.missing.join(', '),
				ui.ButtonSet.OK
			);
			return;
		}

		var tz = ss.getSpreadsheetTimeZone() || SPOTS_TZ;
		var todayIso = spotsTodayIso_(tz);
		var preview = spotsSelectRefreshRows(placesGrid.values, placesGrid.fillNotesCol, todayIso);
		if (!preview.rows.length) {
			ui.alert(
				'Refresh all places',
				'No Places rows have Info is in Order ticked.',
				ui.ButtonSet.OK
			);
			return;
		}

		var prompt =
			spotsFormatOrphanWarning(spotsReadOrphanShifts_(ss, placesGrid, tz, todayIso)) +
			spotsFormatRefreshPrompt(preview.rows, todayIso);
		var choice = ui.alert('Refresh all places', prompt, ui.ButtonSet.OK_CANCEL);
		if (choice !== ui.Button.OK) return;
		spotsToast_(ss, 'Displaying shifts for the next two weeks. This can take a minute.', 60);

		var lock = LockService.getScriptLock();
		if (!lock.tryLock(SPOTS_LOCK_MS)) {
			ui.alert(
				'Refresh all places',
				'Another update is running right now. Wait a moment and try again.',
				ui.ButtonSet.OK
			);
			return;
		}

		var summary;
		try {
			// Re-read inside lock and select current eligible rows
			var lockedPlaces = spotsReadPlacesGrid_(placesSheet);
			if (!lockedPlaces.ok) {
				ui.alert(
					'Refresh all places',
					'Places is missing required columns: ' + lockedPlaces.missing.join(', '),
					ui.ButtonSet.OK
				);
				return;
			}
			var lockedToday = spotsTodayIso_(tz);
			var selected = spotsSelectRefreshRows(
				lockedPlaces.values,
				lockedPlaces.fillNotesCol,
				lockedToday
			);
			if (!selected.rows.length) {
				ui.alert('Refresh all places', 'Nothing to refresh.', ui.ButtonSet.OK);
				return;
			}
			var rowNumbers = [];
			for (var k = 0; k < selected.rows.length; k++) rowNumbers.push(selected.rows[k].rowIndex);
			summary = spotsRunPlaceRows_(ss, rowNumbers, { includeSiblings: false });
			console.log(
				'refreshAllPlaces: rows=' +
					rowNumbers.join(',') +
					' added=' +
					summary.totalAdded +
					' removed=' +
					summary.totalRemoved +
					' refused=' +
					summary.refusedCount
			);
		} finally {
			lock.releaseLock();
		}

		spotsToast_(ss, 'Done.', 5);
		var parts = [
			'Refreshed ' +
				String(summary.processedCount - summary.refusedCount) +
				' of ' +
				String(summary.processedCount) +
				' Places row' +
				(summary.processedCount === 1 ? '' : 's') +
				'.',
			'Added ' + String(summary.totalAdded) + ', removed ' + String(summary.totalRemoved) + '.'
		];
		if (summary.keptBookedCount > 0) {
			parts.push(
				String(summary.keptBookedCount) +
					' booked row' +
					(summary.keptBookedCount === 1 ? '' : 's') +
					' stayed unchanged (listed on each checkbox note).'
			);
		}
		if (summary.refusedCount > 0) {
			parts.push(
				String(summary.refusedCount) +
					' not displayed because something was missing or invalid (the reason is in Shifts displayed through).'
			);
		}
		ui.alert('Refresh all places', parts.join('\n\n'), ui.ButtonSet.OK);
	} catch (err) {
		console.log('refreshAllPlaces error: ' + (err && err.name ? err.name : 'Error'));
		ui.alert('Refresh all places', 'Could not finish refreshing (' + (err && err.name ? err.name : 'Error') + ').', ui.ButtonSet.OK);
	}
}

/** Upcoming Shifts rows left under a name that is not on Places. Reads only. */
function spotsReadOrphanShifts_(ss, placesGrid, tz, todayIso) {
	var shiftsSheet = ss.getSheetByName(SPOTS_SHIFTS_TAB);
	var shifts = shiftsSheet ? spotsReadShiftsGrid_(shiftsSheet) : { ok: false };
	if (!shifts.ok) return [];
	var sc = shifts.cols;
	var tzDateFn = function (dt) {
		return Utilities.formatDate(dt, tz, 'yyyy-MM-dd');
	};
	var rows = [];
	for (var r = 1; r < shifts.values.length; r++) {
		var dateCell = shifts.values[r][sc.date] instanceof Date ? shifts.values[r][sc.date] : shifts.display[r][sc.date];
		rows.push({
			dateIso: spotsDateIso(dateCell, tzDateFn),
			location: shifts.values[r][sc.location],
			status: shifts.values[r][sc.status]
		});
	}
	var names = [];
	for (var p = 1; p < placesGrid.values.length; p++) names.push(placesGrid.values[p][placesGrid.cols.name]);
	return spotsOrphanShiftNames(rows, names, todayIso);
}

/** After a run that stopped on an error: says so in Shifts displayed through, when Places has it. Never throws. */
function spotsThroughFailRows_(sheet, rowNumbers) {
	try {
		var lastCol = sheet.getLastColumn();
		if (lastCol < 1) return;
		var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
		var found = spotsFindCols(headers, {
			displayedThrough: { header: 'Shifts displayed through', required: false }
		});
		if (found.cols.displayedThrough < 0) return;
		var col = found.cols.displayedThrough + 1;
		for (var i = 0; i < rowNumbers.length; i++) {
			var cell = sheet.getRange(rowNumbers[i], col);
			if (typeof cell.getFormula === 'function' && cell.getFormula()) continue;
			var text = spotsThroughFailureText(cell.getValue(), '');
			if (typeof cell.setNumberFormat === 'function') cell.setNumberFormat('@');
			cell.setValue(text);
		}
	} catch (err) {
		console.log('spotsThroughFailRows error: ' + (err && err.name ? err.name : 'Error'));
	}
}

/** Untick specific 1-based row numbers and write a failure note without logging cell values. */
function spotsUntickRowNumbers_(sheet, fillCol, rowNumbers, noteText) {
	for (var i = 0; i < rowNumbers.length; i++) {
		var cell = sheet.getRange(rowNumbers[i], fillCol);
		cell.setValue(false);
		if (noteText) cell.setNote(noteText);
	}
	if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
		SpreadsheetApp.flush();
	}
}

/** Read Places tab values, display strings, and Display Shifts (in Shifts tab) notes. */
function spotsReadPlacesGrid_(placesSheet) {
	var lastRow = placesSheet.getLastRow();
	var lastCol = placesSheet.getLastColumn();
	if (lastRow < 1 || lastCol < 1) {
		return { ok: false, missing: ['Places headers'] };
	}
	var range = placesSheet.getRange(1, 1, lastRow, lastCol);
	var values = range.getValues();
	var display = range.getDisplayValues();
	var found = spotsFindCols(values[0], {
		name: 'Name',
		type: { header: 'Type', required: false },
		status: 'Status',
		days: 'Days (locations)',
		eventDate: 'Date (events)',
		startTime: 'Start time',
		endTime: 'End time',
		spotsPerShift: 'Spots per shift',
		fillShifts: { header: 'Display Shifts (in Shifts tab)', aliases: ['Create Shifts'] },
		displayedThrough: { header: 'Shifts displayed through', required: false },
		sendVolunteers: { header: 'Info is in Order', aliases: ['Ready for Shifts', 'Send volunteers'] },
		placeList: { header: 'Place list for Shifts (automatic)', required: false }
	});
	if (found.missing.length) {
		return { ok: false, missing: found.missing };
	}
	var fillCol = found.cols.fillShifts + 1;
	var displayedThroughCol = found.cols.displayedThrough >= 0 ? found.cols.displayedThrough + 1 : -1;
	var noteGrid = placesSheet.getRange(1, fillCol, lastRow, 1).getNotes();
	var fillNotesCol = [];
	for (var r = 0; r < noteGrid.length; r++) fillNotesCol.push(noteGrid[r][0] || '');
	return {
		ok: true,
		cols: found.cols,
		values: values,
		display: display,
		fillCol: fillCol,
		displayedThroughCol: displayedThroughCol,
		fillNotesCol: fillNotesCol
	};
}

/** Read Shifts tab values, display strings, and column indices. */
function spotsReadShiftsGrid_(shiftsSheet) {
	var lastRow = shiftsSheet.getLastRow();
	var lastCol = shiftsSheet.getLastColumn();
	if (lastRow < 1 || lastCol < 1) {
		return { ok: false, missing: ['Shifts headers'] };
	}
	var range = shiftsSheet.getRange(1, 1, lastRow, lastCol);
	var values = range.getValues();
	var display = range.getDisplayValues();
	var found = spotsFindCols(values[0], {
		date: 'Date',
		start: 'Start',
		end: 'End',
		time: { header: 'Time', required: false },
		location: 'Location',
		ward: { header: 'Ward', required: false },
		spots: { header: 'Spots', required: false },
		volunteer: 'Volunteer',
		status: 'Status',
		source: { header: SPOTS_SOURCE_HEADER, required: false },
		priority: { header: SPOTS_PRIORITY_HEADER, aliases: SPOTS_PRIORITY_OLD_HEADERS, required: false },
		placePriority: { header: SPOTS_PLACE_PRIORITY_HEADER, aliases: SPOTS_PLACE_PRIORITY_OLD_HEADERS, required: false },
		onScheduler: { header: SPOTS_ON_SCHEDULER_HEADER, required: false },
		id: 'ID'
	});
	if (found.missing.length) {
		return { ok: false, missing: found.missing };
	}
	return {
		ok: true,
		cols: found.cols,
		values: values,
		display: display,
		lastRow: lastRow,
		lastCol: lastCol
	};
}

/** Read strict DataValidation rules from Shifts template row so invalid writes are refused before mutating. */
function spotsReadShiftsDvRules_(shiftsSheet, sc, placeListSet, tzDateFn) {
	var rules = {
		startList: null,
		endList: null,
		locationSet: placeListSet || null,
		minDateIso: '',
		maxDateIso: ''
	};
	if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.DataValidationCriteria) return rules;
	var maxRows = shiftsSheet.getMaxRows();
	if (maxRows < 2) return rules;
	var probeRow = Math.min(2, maxRows);
	var criteriaEnum = SpreadsheetApp.DataValidationCriteria;

	var extractStrictList = function (col0) {
		if (col0 < 0) return null;
		var dv = shiftsSheet.getRange(probeRow, col0 + 1).getDataValidation();
		if (!dv || dv.getAllowInvalid()) return null;
		if (dv.getCriteriaType() === criteriaEnum.VALUE_IN_LIST) {
			var vals = dv.getCriteriaValues()[0];
			return Array.isArray(vals) ? vals : null;
		}
		return null;
	};

	rules.startList = extractStrictList(sc.start);
	rules.endList = extractStrictList(sc.end);

	if (sc.date >= 0) {
		var dateDv = shiftsSheet.getRange(probeRow, sc.date + 1).getDataValidation();
		if (dateDv && !dateDv.getAllowInvalid() && dateDv.getCriteriaType() === criteriaEnum.DATE_BETWEEN) {
			var dVals = dateDv.getCriteriaValues();
			if (dVals && dVals[0]) rules.minDateIso = spotsDateIso(dVals[0], tzDateFn);
			if (dVals && dVals[1]) rules.maxDateIso = spotsDateIso(dVals[1], tzDateFn);
		}
	}
	return rules;
}
/** Places rows as the planners read them, by row number too, and the names in the place list (null without that column). */
function spotsPlaceRowsOf_(places) {
	var pc = places.cols;
	var allPlaceRows = [];
	var placeByRowNum = {};
	var placeListSet = null;
	if (pc.placeList >= 0) {
		placeListSet = {};
		for (var pr = 1; pr < places.values.length; pr++) {
			var plName = spotsNormLower(places.values[pr][pc.placeList]);
			if (plName) placeListSet[plName] = true;
		}
	}
	for (var r = 1; r < places.values.length; r++) {
		var vals = places.values[r];
		var disp = places.display[r];
		var obj = {
			rowIndex: r + 1,
			name: vals[pc.name],
			type: pc.type >= 0 ? vals[pc.type] : '',
			status: vals[pc.status],
			days: vals[pc.days],
			eventDate: vals[pc.eventDate] instanceof Date ? vals[pc.eventDate] : disp[pc.eventDate],
			startTime: disp[pc.startTime] || vals[pc.startTime],
			endTime: disp[pc.endTime] || vals[pc.endTime],
			spotsPerShift: vals[pc.spotsPerShift],
			sendVolunteers: vals[pc.sendVolunteers],
			note: places.fillNotesCol[r] || '',
			through: pc.displayedThrough >= 0 ? vals[pc.displayedThrough] : ''
		};
		allPlaceRows.push(obj);
		placeByRowNum[obj.rowIndex] = obj;
	}
	return { rows: allPlaceRows, byRowNum: placeByRowNum, placeListSet: placeListSet };
}

/** Shifts rows as the planners read them, blank ones left out, and every ID in use. */
function spotsShiftRowsOf_(shifts, tzDateFn) {
	var sc = shifts.cols;
	var existingIds = {};
	var shiftRows = [];
	for (var sr = 1; sr < shifts.values.length; sr++) {
		var sv = shifts.values[sr];
		var sd = shifts.display[sr];
		var idVal = spotsNorm(sv[sc.id]);
		if (idVal) existingIds[idVal] = true;
		var dateCell = sv[sc.date] instanceof Date ? sv[sc.date] : sd[sc.date];
		var startCell = sd[sc.start] || sv[sc.start];
		var endCell = sd[sc.end] || sv[sc.end];
		var locCell = sv[sc.location];
		if (!dateCell && !startCell && !endCell && !locCell && !sv[sc.volunteer]) continue;
		shiftRows.push({
			rowIndex: sr + 1,
			isExistingSheetRow: true,
			date: dateCell,
			dateIso: spotsDateIso(dateCell, tzDateFn),
			start: startCell,
			startMin: spotsClock(startCell),
			end: endCell,
			endMin: spotsClock(endCell),
			location: locCell,
			volunteer: sv[sc.volunteer],
			status: sv[sc.status],
			source: sc.source >= 0 ? sv[sc.source] : '',
			pinned: sc.priority >= 0 && spotsIsChecked(sv[sc.priority])
		});
	}
	return { rows: shiftRows, existingIds: existingIds };
}

/** Deletes the planned Shifts rows (highest first) that a fresh read still shows as open and unchanged. Returns how many. */
function spotsDeleteOpenRows_(shiftsSheet, toDelete, plannedValues, sc) {
	if (!toDelete.length) return 0;
	// Read sheet bounds before the fresh snapshot so no extra reads sit between it and the deletes.
	var frozen = shiftsSheet.getFrozenRows();
	var maxRows = shiftsSheet.getMaxRows();
	var freshLastRow = shiftsSheet.getLastRow();
	var freshLastCol = shiftsSheet.getLastColumn();
	var freshValues =
		freshLastRow >= 1 && freshLastCol >= 1
			? shiftsSheet.getRange(1, 1, freshLastRow, freshLastCol).getValues()
			: [];
	var stillOpen = spotsRowsStillOpen(toDelete, plannedValues, freshValues, sc);
	if (stillOpen.length) {
		// Sheets refuses to delete every row below the frozen header; add a blank row at the bottom first.
		if (maxRows - stillOpen.length <= frozen) {
			shiftsSheet.insertRowAfter(maxRows);
		}
		// Delete bottom-to-top in neighbouring runs so earlier row numbers never shift.
		var di = 0;
		while (di < stillOpen.length) {
			var runEnd = stillOpen[di];
			var runStart = runEnd;
			while (di + 1 < stillOpen.length && stillOpen[di + 1] === runStart - 1) {
				di += 1;
				runStart = stillOpen[di];
			}
			shiftsSheet.deleteRows(runStart, runEnd - runStart + 1);
			di += 1;
		}
		if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
			SpreadsheetApp.flush();
		}
	}
	var leftAlone = toDelete.length - stillOpen.length;
	if (leftAlone > 0) {
		console.log(
			'spotsRunPlaceRows: left ' +
				leftAlone +
				' Shifts ' +
				(leftAlone === 1 ? 'row' : 'rows') +
				' that changed during the run.'
		);
	}
	return stillOpen.length;
}

/**
 * Keeps Places and Shifts in step after an edit that was not a tick of Display Shifts. A
 * displayed row whose Info is in Order went off has its open shifts taken off Shifts
 * (spotsPlanOffRow). Then every Shifts displayed through cell says what is true now
 * (spotsThroughNow). Writes only what changed. The caller holds the lock. Never throws.
 */
function spotsSettlePlaces_() {
	var done = { removed: 0, written: 0 };
	try {
		var ss = SpreadsheetApp.getActiveSpreadsheet();
		var placesSheet = ss && ss.getSheetByName(SPOTS_PLACES_TAB);
		var shiftsSheet = ss && ss.getSheetByName(SPOTS_SHIFTS_TAB);
		if (!placesSheet || !shiftsSheet) return done;
		var places = spotsReadPlacesGrid_(placesSheet);
		if (!places.ok || places.displayedThroughCol < 1) return done;
		var shifts = spotsReadShiftsGrid_(shiftsSheet);
		if (!shifts.ok) return done;
		var tz = ss.getSpreadsheetTimeZone() || SPOTS_TZ;
		var tzDateFn = function (dt) {
			return Utilities.formatDate(dt, tz, 'yyyy-MM-dd');
		};
		var placeRead = spotsPlaceRowsOf_(places);
		var input = {
			allPlaceRows: placeRead.rows,
			shiftRows: spotsShiftRowsOf_(shifts, tzDateFn).rows,
			todayIso: spotsTodayIso_(tz),
			whenLabel: spotsWhenLabel_(tz),
			tzPartsFn: tzDateFn
		};
		var writes = [];
		var gone = {};
		for (var i = 0; i < placeRead.rows.length; i++) {
			var row = placeRead.rows[i];
			// A row still waiting for its tick to run is left to that run.
			if (spotsIsChecked(places.values[row.rowIndex - 1][places.cols.fillShifts])) continue;
			input.placeRow = row;
			var off = spotsPlanOffRow(input);
			if (off) {
				for (var g = 0; g < off.removedRowIndices.length; g++) gone[off.removedRowIndices[g]] = true;
				writes.push({ row: row, note: off.note, through: off.through });
				continue;
			}
			var text = spotsThroughNow(input);
			if (text !== null && text !== String(row.through)) writes.push({ row: row, through: text });
		}
		var toDelete = Object.keys(gone)
			.map(Number)
			.sort(function (a, b) {
				return b - a;
			});
		done.removed = spotsDeleteOpenRows_(shiftsSheet, toDelete, shifts.values, shifts.cols);
		for (var w = 0; w < writes.length; w++) {
			var rowNum = writes[w].row.rowIndex;
			var cell = placesSheet.getRange(rowNum, places.displayedThroughCol);
			if (cell.getFormula()) continue;
			if (writes[w].note) placesSheet.getRange(rowNum, places.fillCol).setNote(writes[w].note);
			cell.setNumberFormat('@');
			cell.setValue(writes[w].through);
			done.written += 1;
		}
		if (done.removed || done.written) {
			console.log('spotsSettlePlaces: removed=' + done.removed + ' messages=' + done.written);
		}
	} catch (err) {
		console.log('spotsSettlePlaces error: ' + (err && err.name ? err.name : 'Error'));
	}
	return done;
}

/** Called from onEditWelcome(e) for any other edit on Places. A busy lock leaves it to the 5-minute run. Returns true for a Places edit. */
function spotsPlacesEdit_(e) {
	try {
		var sheet = e && e.range && e.range.getSheet();
		if (!sheet || sheet.getName() !== SPOTS_PLACES_TAB) return false;
		if (e.range.getLastRow() < 2) return true;
		var cols = spotsFindCols(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0], {
			name: 'Name',
			status: 'Status',
			days: 'Days (locations)',
			eventDate: 'Date (events)',
			startTime: 'Start time',
			endTime: 'End time',
			spotsPerShift: 'Spots per shift',
			sendVolunteers: { header: 'Info is in Order', aliases: ['Ready for Shifts', 'Send volunteers'] }
		}).cols;
		var first = e.range.getColumn() - 1;
		var last = e.range.getLastColumn() - 1;
		var matters = Object.keys(cols).some(function (key) {
			return cols[key] >= first && cols[key] <= last;
		});
		if (!matters) return true;
		var lock = LockService.getScriptLock();
		if (!lock.tryLock(SPOTS_LOCK_MS)) return true;
		var done;
		try {
			done = spotsSettlePlaces_();
		} finally {
			lock.releaseLock();
		}
		if (done.removed) {
			spotsToast_(sheet.getParent(), 'Took ' + done.removed + ' open ' + (done.removed === 1 ? 'shift' : 'shifts') + ' off the Shifts tab, because Info is in Order is off.', 8);
		}
		return true;
	} catch (err) {
		console.log('spotsPlacesEdit error: ' + (err && err.name ? err.name : 'Error'));
		return true;
	}
}

/** Execute planning and sheet writes for a list of 1-based Places row numbers. */
function spotsRunPlaceRows_(ss, rowNumbers, opts) {
	var placesSheet = ss.getSheetByName(SPOTS_PLACES_TAB);
	var shiftsSheet = ss.getSheetByName(SPOTS_SHIFTS_TAB);
	if (!placesSheet || !shiftsSheet) {
		throw new Error('Missing Places or Shifts tab');
	}
	var places = spotsReadPlacesGrid_(placesSheet);
	if (!places.ok) {
		throw new Error('Missing Places columns: ' + places.missing.join(', '));
	}
	var shifts = spotsReadShiftsGrid_(shiftsSheet);
	if (!shifts.ok) {
		throw new Error('Missing Shifts columns: ' + shifts.missing.join(', '));
	}

	var tz = ss.getSpreadsheetTimeZone() || SPOTS_TZ;
	var todayIso = spotsTodayIso_(tz);
	var whenLabel = spotsWhenLabel_(tz);
	var tzDateFn = function (dt) {
		return Utilities.formatDate(dt, tz, 'yyyy-MM-dd');
	};

	var placeRead = spotsPlaceRowsOf_(places);
	var allPlaceRows = placeRead.rows;
	var placeByRowNum = placeRead.byRowNum;
	var placeListSet = placeRead.placeListSet;

	var sc = shifts.cols;
	var shiftsDvRules = spotsReadShiftsDvRules_(shiftsSheet, sc, placeListSet, tzDateFn);
	var shiftRead = spotsShiftRowsOf_(shifts, tzDateFn);
	var existingIds = shiftRead.existingIds;
	var shiftRows = shiftRead.rows;

	var includeSiblings = !opts || opts.includeSiblings !== false;
	var runEntries;
	if (includeSiblings) {
		runEntries = spotsExpandTickedRows(rowNumbers, allPlaceRows);
	} else {
		runEntries = [];
		var seenReq = {};
		for (var rq = 0; rq < rowNumbers.length; rq++) {
			var rn = rowNumbers[rq];
			if (seenReq[rn] || !placeByRowNum[rn]) continue;
			seenReq[rn] = true;
			runEntries.push({ rowIndex: rn, ticked: true });
		}
	}

	var placeRowCountByName = {};
	for (var cni = 0; cni < allPlaceRows.length; cni++) {
		var cKey = spotsNormLower(allPlaceRows[cni].name);
		if (cKey) placeRowCountByName[cKey] = (placeRowCountByName[cKey] || 0) + 1;
	}

	// Pinned shifts this run removes, so the ones that replace them are pinned too.
	var goneRows = [];
	var allRemovedExisting = {};
	var allAdded = [];
	var noteUpdates = [];
	var throughUpdates = [];
	var totalAdded = 0;
	var totalRemoved = 0;
	var refusedCount = 0;
	var notDisplayedCount = 0;
	var updatedCount = 0;
	var siblingUpdatedCount = 0;
	var updatedPlaceKeys = {};
	var ranRows = [];
	var keptBookedKeys = {};
	var nextTempRow = -1;

	for (var i = 0; i < runEntries.length; i++) {
		var entry = runEntries[i];
		var rowNum = entry.rowIndex;
		var isSibling = !entry.ticked;
		var placeRow = placeByRowNum[rowNum];
		if (!placeRow) continue;
		var plan = spotsPlanRow({
			placeRow: placeRow,
			allPlaceRows: allPlaceRows,
			shiftRows: shiftRows,
			todayIso: todayIso,
			whenLabel: whenLabel,
			tzPartsFn: tzDateFn,
			placeListSet: placeListSet,
			goneRows: goneRows
		});
		if (plan.ok && plan.added.length) {
			var dvCheck = spotsValidateNewRows(plan.added, shiftsDvRules);
			if (!dvCheck.ok) {
				if (isSibling) continue;
				noteUpdates.push({ rowNum: rowNum, note: 'Not displayed: ' + dvCheck.reason, untick: true });
				throughUpdates.push({ rowNum: rowNum, reason: 'Not displayed: ' + dvCheck.reason });
				refusedCount += 1;
				notDisplayedCount += 1;
				ranRows.push(rowNum);
				continue;
			}
		}
		if (!plan.ok) {
			if (isSibling) continue;
			noteUpdates.push({ rowNum: rowNum, note: plan.note, untick: true });
			throughUpdates.push({ rowNum: rowNum, reason: plan.note });
			refusedCount += 1;
			notDisplayedCount += 1;
			ranRows.push(rowNum);
			continue;
		}
		var isNotDisplayedNote = Boolean(plan.note && plan.note.indexOf('Not displayed:') === 0);
		if (isNotDisplayedNote && isSibling) {
			continue;
		}
		noteUpdates.push({ rowNum: rowNum, note: plan.note, untick: !isSibling });
		ranRows.push(rowNum);
		if (isNotDisplayedNote) {
			throughUpdates.push({ rowNum: rowNum, reason: plan.note });
			notDisplayedCount += 1;
		} else {
			updatedCount += 1;
			if (isSibling) siblingUpdatedCount += 1;
			var uKey = spotsNormLower(placeRow.name);
			if (uKey) updatedPlaceKeys[uKey] = true;
			if (plan.displayedThrough) {
				throughUpdates.push({ rowNum: rowNum, text: plan.displayedThrough });
			}
		}
		totalAdded += plan.added.length;
		totalRemoved += plan.removedRowIndices.length;

		var removedNow = {};
		for (var ri = 0; ri < plan.removedRowIndices.length; ri++) {
			var remIdx = plan.removedRowIndices[ri];
			removedNow[remIdx] = true;
			if (remIdx > 0) allRemovedExisting[remIdx] = true;
		}
		if (plan.removedRowIndices.length) {
			var nextShifts = [];
			for (var si = 0; si < shiftRows.length; si++) {
				var kept = shiftRows[si];
				if (!removedNow[kept.rowIndex]) nextShifts.push(kept);
				else if (kept.pinned) goneRows.push({ nameKey: spotsNormLower(kept.location), dateIso: kept.dateIso, startMin: kept.startMin, endMin: kept.endMin, pinned: true });
			}
			shiftRows = nextShifts;
		}
		for (var ai = 0; ai < plan.added.length; ai++) {
			var item = plan.added[ai];
			allAdded.push(item);
			shiftRows.push({
				rowIndex: nextTempRow--,
				isExistingSheetRow: false,
				dateIso: item.dateIso,
				start: item.start,
				startMin: item.startMin,
				end: item.end,
				endMin: item.endMin,
				location: item.location,
				volunteer: '',
				status: '',
				source: SPOTS_SOURCE_AUTOMATIC,
				pinned: item.pinned === true
			});
		}
		for (var bi = 0; bi < plan.keptBooked.length; bi++) {
			keptBookedKeys[plan.keptBooked[bi].rowIndex] = true;
		}
	}

	// Re-check planned removals right before deleting: edits during planning can book or move rows.
	var toDelete = Object.keys(allRemovedExisting)
		.map(Number)
		.sort(function (a, b) {
			return b - a;
		});
	totalRemoved -= toDelete.length - spotsDeleteOpenRows_(shiftsSheet, toDelete, shifts.values, sc);

	// Append newly generated open spots
	if (allAdded.length) {
		spotsAppendShiftsRows_(shiftsSheet, sc, allAdded, existingIds, tz);
	}

	// Update Display Shifts (in Shifts tab) checkboxes (false for ticked rows) and notes on Places
	for (var ni = 0; ni < noteUpdates.length; ni++) {
		var cell = placesSheet.getRange(noteUpdates[ni].rowNum, places.fillCol);
		if (noteUpdates[ni].untick) cell.setValue(false);
		cell.setNote(noteUpdates[ni].note);
	}

	// Update the optional Shifts displayed through column in one batched write: the date for a
	// row that displayed, the reason (after any earlier date) for a row that did not.
	if (places.displayedThroughCol > 0 && throughUpdates.length) {
		var minRow = throughUpdates[0].rowNum;
		var maxRow = throughUpdates[0].rowNum;
		var byRow = {};
		for (var ti = 0; ti < throughUpdates.length; ti++) {
			var tu = throughUpdates[ti];
			if (tu.rowNum < minRow) minRow = tu.rowNum;
			if (tu.rowNum > maxRow) maxRow = tu.rowNum;
			byRow[tu.rowNum] = tu;
		}
		var span = maxRow - minRow + 1;
		var throughRange = placesSheet.getRange(minRow, places.displayedThroughCol, span, 1);
		var curVals = throughRange.getValues();
		var curFormulas = throughRange.getFormulas();
		var nextVals = [];
		for (var si = 0; si < span; si++) {
			var rNum = minRow + si;
			if (Object.prototype.hasOwnProperty.call(byRow, rNum)) {
				var upd = byRow[rNum];
				nextVals.push([upd.text ? upd.text : spotsThroughFailureText(curVals[si][0], upd.reason)]);
			} else {
				nextVals.push([curFormulas[si][0] ? curFormulas[si][0] : curVals[si][0]]);
			}
		}
		throughRange.setNumberFormat('@');
		throughRange.setValues(nextVals);
	}

	var updatedPlaceKeyList = Object.keys(updatedPlaceKeys);
	var updatedPlaceCount = updatedPlaceKeyList.length;
	var singlePlaceAllRowsUpdated =
		updatedPlaceCount === 1 && updatedCount === (placeRowCountByName[updatedPlaceKeyList[0]] || 0);

	return {
		processedCount: noteUpdates.length,
		refusedCount: refusedCount,
		notDisplayedCount: notDisplayedCount,
		updatedCount: updatedCount,
		siblingUpdatedCount: siblingUpdatedCount,
		updatedPlaceCount: updatedPlaceCount,
		singlePlaceAllRowsUpdated: singlePlaceAllRowsUpdated,
		ranRows: ranRows,
		totalAdded: totalAdded,
		totalRemoved: totalRemoved,
		keptBookedCount: Object.keys(keptBookedKeys).length
	};
}

/** Append new open Shifts rows atomically in one setValues without overwriting formula cells. */
function spotsAppendShiftsRows_(shiftsSheet, sc, added, existingIds, tz) {
	var oldMaxRows = shiftsSheet.getMaxRows();
	var numCols = shiftsSheet.getLastColumn();
	var checkCols = [sc.date, sc.start, sc.end, sc.location, sc.volunteer, sc.status].filter(function (c) {
		return c >= 0;
	});
	var lastUsed = 1;
	if (oldMaxRows >= 2 && checkCols.length) {
		var allVals = shiftsSheet.getRange(2, 1, oldMaxRows - 1, numCols).getValues();
		for (var r = allVals.length - 1; r >= 0; r--) {
			var row = allVals[r];
			var hasData = false;
			for (var c = 0; c < checkCols.length; c++) {
				if (spotsNorm(row[checkCols[c]]) !== '') {
					hasData = true;
					break;
				}
			}
			if (hasData) {
				lastUsed = r + 2;
				break;
			}
		}
	}

	var startRow = lastUsed + 1;
	var endRow = startRow + added.length - 1;
	var templateRow = Math.max(2, lastUsed);
	var insertedCount = 0;
	var attemptedWrite = false;

	try {
		if (endRow > oldMaxRows) {
			insertedCount = endRow - oldMaxRows;
			shiftsSheet.insertRowsAfter(oldMaxRows, insertedCount);
			if (templateRow >= 2 && templateRow <= oldMaxRows) {
				var tmpl = shiftsSheet.getRange(templateRow, 1, 1, numCols);
				var dest = shiftsSheet.getRange(oldMaxRows + 1, 1, insertedCount, numCols);
				tmpl.copyTo(dest, { formatOnly: true });
				for (var f = 0; f < SPOTS_FORMULA_KEYS.length; f++) {
					var fc = sc[SPOTS_FORMULA_KEYS[f]];
					if (typeof fc === 'number' && fc >= 0) {
						var aboveF = shiftsSheet.getRange(templateRow, fc + 1);
						if (aboveF.getFormula()) {
							aboveF.copyTo(shiftsSheet.getRange(oldMaxRows + 1, fc + 1, insertedCount, 1));
						}
					}
				}
				var dvCols = [sc.date, sc.start, sc.end, sc.location, sc.source, sc.priority];
				for (var dc = 0; dc < dvCols.length; dc++) {
					var col0 = dvCols[dc];
					if (!(col0 >= 0)) continue;
					var dv = shiftsSheet.getRange(templateRow, col0 + 1).getDataValidation();
					if (dv) {
						shiftsSheet.getRange(oldMaxRows + 1, col0 + 1, insertedCount, 1).setDataValidation(dv);
					}
				}
			}
		}

		// Ensure pre-filled formula columns have formulas in the target range before reading getFormulas()
		var copiedFormula = false;
		for (var fi = 0; fi < SPOTS_FORMULA_KEYS.length; fi++) {
			var fCol = sc[SPOTS_FORMULA_KEYS[fi]];
			if (typeof fCol !== 'number' || fCol < 0 || startRow <= 2) continue;
			var formulaSlice = shiftsSheet.getRange(startRow, fCol + 1, added.length, 1).getFormulas();
			var aboveCell = shiftsSheet.getRange(startRow - 1, fCol + 1);
			if (!aboveCell.getFormula()) continue;
			for (var ri = 0; ri < formulaSlice.length; ri++) {
				if (!formulaSlice[ri][0]) {
					aboveCell.copyTo(shiftsSheet.getRange(startRow + ri, fCol + 1));
					copiedFormula = true;
				}
			}
		}

		// Force Start and End cells to plain text (@) before writing so stray TIME formats never coerce e.g. '4:30pm'
		if (sc.start >= 0) shiftsSheet.getRange(startRow, sc.start + 1, added.length, 1).setNumberFormat('@');
		if (sc.end >= 0) shiftsSheet.getRange(startRow, sc.end + 1, added.length, 1).setNumberFormat('@');
		if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
			SpreadsheetApp.flush();
		}

		var targetRange = shiftsSheet.getRange(startRow, 1, added.length, numCols);
		var baseValues = targetRange.getValues();
		var baseFormulas = targetRange.getFormulas();
		var rowsToWrite = [];
		for (var i = 0; i < added.length; i++) {
			var item = added[i];
			var rowArr = [];
			for (var ci = 0; ci < numCols; ci++) {
				rowArr.push(baseFormulas[i][ci] ? baseFormulas[i][ci] : baseValues[i][ci]);
			}
			rowArr[sc.date] = spotsIsoToSheetDate_(item.dateIso, tz);
			rowArr[sc.start] = item.start;
			rowArr[sc.end] = item.end;
			rowArr[sc.location] = item.location;
			rowArr[sc.volunteer] = '';
			rowArr[sc.status] = '';
			if (sc.source >= 0) rowArr[sc.source] = SPOTS_SOURCE_AUTOMATIC;
			if (sc.priority >= 0) rowArr[sc.priority] = item.pinned === true;
			rowArr[sc.id] = spotsNewId(existingIds);
			rowsToWrite.push(rowArr);
		}

		attemptedWrite = true;
		targetRange.setValues(rowsToWrite);
		// Flush inside try so any Sheets validation error throws here rather than after onEditWelcome returns
		if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
			SpreadsheetApp.flush();
		}
	} catch (err) {
		spotsRollbackAppend_(shiftsSheet, sc, startRow, added.length, oldMaxRows, insertedCount, attemptedWrite);
		throw err;
	}
}

/** Roll back partial row insertions/writes on Shifts if appending throws. */
function spotsRollbackAppend_(shiftsSheet, sc, startRow, count, oldMaxRows, insertedCount, attemptedWrite) {
	try {
		if (attemptedWrite && count > 0) {
			var clearCols = [sc.date, sc.start, sc.end, sc.location, sc.volunteer, sc.status, sc.source, sc.priority, sc.id];
			for (var c = 0; c < clearCols.length; c++) {
				if (clearCols[c] >= 0) {
					shiftsSheet.getRange(startRow, clearCols[c] + 1, count, 1).clearContent();
				}
			}
		}
		if (insertedCount > 0 && shiftsSheet.getMaxRows() > oldMaxRows) {
			for (var r = shiftsSheet.getMaxRows(); r > oldMaxRows; r--) {
				shiftsSheet.deleteRow(r);
			}
		}
		if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') {
			SpreadsheetApp.flush();
		}
	} catch (rollbackErr) {
		console.log('spotsRollbackAppend error: ' + (rollbackErr && rollbackErr.name ? rollbackErr.name : 'Error'));
	}
}

/** Today's YYYY-MM-DD in spreadsheet timezone. */
function spotsTodayIso_(tz) {
	return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
}

/** Short timestamp label like 'Dec 18, 4:12pm'. */
function spotsWhenLabel_(tz) {
	var datePart = Utilities.formatDate(new Date(), tz, 'MMM d');
	var timePart = Utilities.formatDate(new Date(), tz, 'h:mma').toLowerCase();
	return datePart + ', ' + timePart;
}

/** Convert ISO YYYY-MM-DD to a Date in spreadsheet timezone for writing to Sheets. */
function spotsIsoToSheetDate_(iso, tz) {
	if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.parseDate === 'function') {
		return Utilities.parseDate(iso, tz || SPOTS_TZ, 'yyyy-MM-dd');
	}
	var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
}
