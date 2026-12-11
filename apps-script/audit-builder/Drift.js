/**
 * Structure snapshot flattening, comparison, and reporting for Volunteer HQ
 * (audit). Takes plain data and makes no Google calls, so Node tests and the
 * repair runbook can reuse it.
 *
 * Report lines carry key names only, never header text, formulas, or cell values.
 */

var DRIFT_IGNORE_TABS = ['Audit settings', 'Address check'];
var DRIFT_IGNORE_KEYS = ['form title'];

function driftColLetter_(zeroBased) {
	var n = zeroBased + 1;
	var out = '';
	while (n > 0) {
		var rem = (n - 1) % 26;
		out = String.fromCharCode(65 + rem) + out;
		n = Math.floor((n - 1) / 26);
	}
	return out;
}

function driftTabOfKey_(key) {
	if (key.indexOf('tab ') === 0) return key.slice(4);
	var bang;
	if (
		key.indexOf('header ') === 0 ||
		key.indexOf('formula ') === 0 ||
		key.indexOf('validation ') === 0
	) {
		var afterSpace = key.slice(key.indexOf(' ') + 1);
		bang = afterSpace.indexOf('!');
		return bang >= 0 ? afterSpace.slice(0, bang) : afterSpace;
	}
	if (key.indexOf('protection ') === 0) {
		var rest = key.slice('protection '.length);
		bang = rest.indexOf('!');
		return bang >= 0 ? rest.slice(0, bang) : rest;
	}
	if (key.indexOf('conditional ') === 0) {
		var cond = key.slice('conditional '.length);
		var hash = cond.indexOf('#');
		return hash >= 0 ? cond.slice(0, hash) : null;
	}
	return null;
}

/**
 * Turns a workbook + form structure snapshot into a flat map of structural
 * keys to comparable value strings.
 */
function flattenStructure(s) {
	var src = s || {};
	var out = {};

	(src.tabs || []).forEach(function (t) {
		out['tab ' + t.name] = 'index=' + t.index + ';hidden=' + Boolean(t.hidden);
		var headers = t.headers || [];
		for (var i = 0; i < headers.length; i++) {
			out['header ' + t.name + '!' + driftColLetter_(i) + '1'] = String(
				headers[i] == null ? '' : headers[i]
			);
		}
		var formulas = t.formulas || {};
		Object.keys(formulas).forEach(function (ref) {
			out['formula ' + t.name + '!' + ref] = String(formulas[ref]);
		});
		var validation = t.validation || {};
		Object.keys(validation).forEach(function (col) {
			out['validation ' + t.name + '!' + col] = String(validation[col]);
		});
	});

	(src.protections || []).forEach(function (p) {
		out['protection ' + p.range] = 'warningOnly=' + Boolean(p.warningOnly);
	});

	var condCounts = {};
	(src.conditional || []).forEach(function (c) {
		condCounts[c.tab] = (condCounts[c.tab] || 0) + 1;
		out['conditional ' + c.tab + '#' + condCounts[c.tab] + ' ' + c.ranges] = String(c.rule);
	});

	var named = src.named || {};
	Object.keys(named).forEach(function (name) {
		out['named ' + name] = String(named[name]);
	});

	out['form title'] = String(src.formTitle == null ? '' : src.formTitle);
	(src.form || []).forEach(function (item, i) {
		out['form item ' + (i + 1)] = String(item.type || '') + ':' + String(item.title || '');
	});

	return out;
}

function driftFilterFlat_(flat, ignoreTabs, ignoreKeys) {
	var tabSet = {};
	(ignoreTabs || []).forEach(function (t) { tabSet[t] = true; });
	var keySet = {};
	(ignoreKeys || []).forEach(function (k) { keySet[k] = true; });
	var out = {};
	Object.keys(flat).forEach(function (key) {
		if (keySet[key]) return;
		var tab = driftTabOfKey_(key);
		if (tab && tabSet[tab]) return;
		out[key] = flat[key];
	});
	return out;
}

/**
 * Compares two Structure snapshots, dropping ignored tabs and keys.
 * A key present in both whose value differs is placed in both lists.
 */
function compareStructure(live, copy, ignoreTabs, ignoreKeys) {
	var liveFlat = driftFilterFlat_(flattenStructure(live), ignoreTabs, ignoreKeys);
	var copyFlat = driftFilterFlat_(flattenStructure(copy), ignoreTabs, ignoreKeys);
	var liveOnly = [];
	var copyOnly = [];

	Object.keys(liveFlat).forEach(function (key) {
		if (!Object.prototype.hasOwnProperty.call(copyFlat, key) || liveFlat[key] !== copyFlat[key]) {
			liveOnly.push(key);
		}
	});
	Object.keys(copyFlat).forEach(function (key) {
		if (!Object.prototype.hasOwnProperty.call(liveFlat, key) || copyFlat[key] !== liveFlat[key]) {
			copyOnly.push(key);
		}
	});

	return { liveOnly: liveOnly, copyOnly: copyOnly };
}

/** Formats a compareStructure result using key names only, never values. */
function driftReport(result) {
	var liveOnly = (result && result.liveOnly) || [];
	var copyOnly = (result && result.copyOnly) || [];
	if (!liveOnly.length && !copyOnly.length) {
		return 'No structure drift (0 live-only, 0 copy-only).';
	}
	var lines = ['Live has, copy does not (' + liveOnly.length + '):'];
	liveOnly.forEach(function (k) { lines.push('  ' + k); });
	lines.push('Copy has, live does not (' + copyOnly.length + '):');
	copyOnly.forEach(function (k) { lines.push('  ' + k); });
	return lines.join('\n');
}
