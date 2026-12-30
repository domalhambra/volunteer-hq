/**
 * The Welcome email's plain rules and shared Email Status helpers: no Google
 * calls, so Node tests can run this file. Apps Script shares one global scope
 * across a project's files, so there is no import or export here; Main.js
 * calls these functions by name.
 *
 * Specs:
 * - docs/superpowers/specs/2026-12-07-welcome-email-script-design.md
 * - docs/superpowers/specs/2026-12-09-email-status-column-design.md
 * The fill-in and [bracketed] line rules match the app's renderTemplate and compose
 * (src/lib/schedule/templates.ts and src/lib/schedule/messages.ts).
 */

/** The fill-ins the Welcome email may use, and the one it must use. */
var WELCOME_FILL_INS = ['first name', 'your link'];
var WELCOME_MUST = 'your link';

var EMAIL_STATUS_HEADER = 'Email Status';
var WELCOME_STAMP_HEADER_OLD = 'Welcome email sent';
var WELCOME_READY_HEADER = 'Ready for Individual Email';
var WELCOME_UNTICKED_TOAST = 'Not sent yet. Tick Ready for Individual Email to send it.';

/** People's headers the script reads, by their text. */
var WELCOME_HEADERS = {
	name: 'Name',
	email: 'Email',
	status: 'Status',
	link: 'Web app link',
	stamp: EMAIL_STATUS_HEADER
};

var WELCOME_CHIP = 'Welcome Sent';
/** A draft waits in Gmail for the organizer to edit and send, then has been sent. Like Welcome Sent, each stops any other Welcome email. */
var WELCOME_PERSONAL_CHIP = 'Personal Email in Draft';
var WELCOME_PERSONAL_SENT_CHIP = 'Personal Welcome Sent';
var WELCOME_PERSONAL_GONE_NOTE = 'This email is no longer in Gmail Drafts, and no sent copy was found. To make a new draft, clear this label.';
var WELCOME_ERROR_NO_EMAIL_CHIP = 'Email Error: No Email Address';
var WELCOME_ERROR_NO_LINK_CHIP = 'Email Error: Needs Web App Link';
/** A Send Welcome Status without the tick in Ready for Individual Email (Dom, 2026-12-30). */
var WELCOME_ERROR_NOT_READY_CHIP = 'Email Error: Not Ready for Individual Email';
var WELCOME_ERROR_CHIPS = [WELCOME_ERROR_NO_EMAIL_CHIP, WELCOME_ERROR_NO_LINK_CHIP, WELCOME_ERROR_NOT_READY_CHIP];

/**
 * Email Status dropdown chips: the Welcome outcome chips plus the chips
 * written by other emails, in pipeline order. Shared with future email scripts.
 */
var EMAIL_STATUS_CHIPS = [
	WELCOME_CHIP,
	WELCOME_PERSONAL_CHIP,
	WELCOME_PERSONAL_SENT_CHIP,
	WELCOME_ERROR_NO_EMAIL_CHIP,
	WELCOME_ERROR_NO_LINK_CHIP,
	WELCOME_ERROR_NOT_READY_CHIP,
	'1 Onboarding form',
	'4 Booked',
	'6 Reminder',
	'8 How did it go',
	'Shift changed',
	'Spot opened',
	'Email Blast Sent',
	'Blast Error: No Email Address',
	'Blast Error: Invalid Email',
	'Blast Error: Duplicate Email',
	'Blast Error: Missing Name or ID',
	'Blast Error: Needs Web App Link',
	'Blast Error: Address Blocked',
	'Blast Error: Script Problem',
	'Blast Error: Check Sent Mail'
];

/** Non-Welcome email chips that leave a row open for the Welcome email. */
var EMAIL_STATUS_OTHER_CHIPS = [
	'1 Onboarding form',
	'4 Booked',
	'6 Reminder',
	'8 How did it go',
	'Shift changed',
	'Spot opened',
	'Email Blast Sent',
	'Welcome Blast Sent', // TODO 2026-12-27: the old name; drop once the Live sheet is renamed
	'Blast Error: No Email Address',
	'Blast Error: Invalid Email',
	'Blast Error: Duplicate Email',
	'Blast Error: Missing Name or ID',
	'Blast Error: Needs Web App Link',
	'Blast Error: Address Blocked',
	'Blast Error: Script Problem',
	'Blast Error: Check Sent Mail'
];

/** The Status that makes a row due for the Welcome email after the onboarding call. */
var WELCOME_STATUS = 'onboard call done, send welcome';
/** The Status that sends the same Welcome email to someone nobody has called yet (Dom, 2026-12-25). */
var WELCOME_STATUS_NO_CALL = 'not called, send welcome';
/** The Statuses that draft that email for the organizer to edit and send, even when Welcome mode is Send (Dom, 2026-12-27). */
var WELCOME_STATUS_PERSONAL = ['not called, draft personal welcome', 'onboard call done, draft personal welcome'];

var WELCOME_FILL = /\{([^{}]*)\}/g;
var WELCOME_SENT_STAMP_RE = /^sent\s+(\d{4}-\d{2}-\d{2})$/i;
var WELCOME_DRAFTED_STAMP_RE = /^drafted\s+(\d{4}-\d{2}-\d{2})$/i;

function welcomeNorm_(c) {
	return String(c == null ? '' : c).trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");
}

/** A template cell as the app reads it: carriage returns out, each line's end trimmed. */
function welcomeText_(c) {
	return String(c == null ? '' : c)
		.replace(/\r/g, '')
		.split('\n')
		.map(function (l) { return l.replace(/\s+$/, ''); })
		.join('\n');
}

function welcomeFillNames_(text) {
	var out = [];
	var re = new RegExp(WELCOME_FILL.source, 'g');
	var m;
	while ((m = re.exec(text)) !== null) out.push(welcomeNorm_(m[1]));
	return out;
}

/** 'off', 'draft' or 'send'. Case and spaces ignored; anything else is off. */
function welcomeMode(text) {
	var t = welcomeNorm_(text);
	return t === 'draft' || t === 'send' ? t : 'off';
}

/**
 * The welcome rows from Email templates' values: a row is found by its key in
 * column A, its value is in column C, and other rows are ignored. The first row
 * with a key wins, as in the app.
 */
function readTemplateRows(grid) {
	var rows = grid || [];
	function value(key) {
		for (var i = 0; i < rows.length; i++) {
			var cells = rows[i] || [];
			if (welcomeNorm_(cells[0]) === key) return cells[2];
		}
		return undefined;
	}
	return {
		subject: welcomeText_(value('welcome subject')),
		body: welcomeText_(value('welcome email')),
		mode: welcomeMode(value('welcome mode')),
		sendAs: String(value('send as') == null ? '' : value('send as')).trim(),
		fromAddress: String(value('from address') == null ? '' : value('from address')).trim(),
		fromName: String(value('from name') == null ? '' : value('from name')).trim()
	};
}

/** True when `fromAddress` is blank, equals `me`, or is one of the account's send-as aliases (Main.js reads them). */
function welcomeFromOk(fromAddress, me, aliases) {
	var target = welcomeNorm_(fromAddress);
	if (!target) return true;
	if (me && target === welcomeNorm_(me)) return true;
	return (aliases || []).some(function (a) { return welcomeNorm_(a) === target; });
}

/**
 * What is wrong with the subject and body, as a list; empty when they are fine.
 * Each problem is { kind, fillIn?, words }: kind is 'blank', 'unknown' or 'needs'.
 */
function checkTemplate(subject, body) {
	var s = String(subject == null ? '' : subject);
	var b = String(body == null ? '' : body);
	var problems = [];
	if (!s.trim() || !b.trim()) {
		problems.push({ kind: 'blank', words: 'The welcome subject or the welcome email is blank.' });
		return problems;
	}
	var used = welcomeFillNames_(s).concat(welcomeFillNames_(b));
	var seen = {};
	used.forEach(function (n) {
		if (WELCOME_FILL_INS.indexOf(n) < 0 && !seen[n]) {
			seen[n] = true;
			problems.push({ kind: 'unknown', fillIn: n, words: 'The Welcome email uses a fill-in it cannot fill: {' + n + '}.' });
		}
	});
	var left = (s + '\n' + b).replace(new RegExp(WELCOME_FILL.source, 'g'), '');
	var brace = left.match(/[{}]/);
	if (brace) {
		problems.push({ kind: 'unknown', fillIn: brace[0], words: 'The Welcome email has a stray curly bracket.' });
	}
	if (used.indexOf(WELCOME_MUST) < 0) {
		problems.push({ kind: 'needs', fillIn: WELCOME_MUST, words: 'The Welcome email is missing {your link}.' });
	}
	return problems;
}

/** The first word of a name, or "there" when the name is blank, as the app does. */
function welcomeFirstName_(name) {
	return String(name == null ? '' : name).trim().split(/\s+/)[0] || 'there';
}

/**
 * The subject and body with {first name} and {your link} put in, in one pass.
 * A line in [square brackets] is held out (a [words](link) is not one), and a line whose fill-in has no value
 * is left out; then no two blank lines in a row and no blank line at either end.
 * `person` is { name, link }.
 */
function fillWelcome(subject, body, person) {
	var p = person || {};
	var values = {
		'first name': welcomeFirstName_(p.name),
		'your link': String(p.link == null ? '' : p.link).trim()
	};
	function has(n) {
		return Object.prototype.hasOwnProperty.call(values, n) && values[n] !== '';
	}
	function fill(text) {
		return text.replace(new RegExp(WELCOME_FILL.source, 'g'), function (_all, name) {
			var n = welcomeNorm_(name);
			return Object.prototype.hasOwnProperty.call(values, n) ? values[n] : '';
		});
	}
	var kept = [];
	welcomeText_(body).split('\n').forEach(function (raw) {
		if (emailHeldLine_(raw)) return;
		if (welcomeFillNames_(raw).some(function (n) { return !has(n); })) return;
		if (raw === '' && (kept.length === 0 || kept[kept.length - 1] === '')) return;
		kept.push(raw);
	});
	while (kept.length && kept[kept.length - 1] === '') kept.pop();
	var formatted = emailFormat(kept.join('\n'), function (n) {
		return Object.prototype.hasOwnProperty.call(values, n) ? values[n] : undefined;
	});
	return {
		subject: fill(emailStripMarks(welcomeText_(subject))).replace(/\s+/g, ' ').trim(),
		body: formatted.text,
		html: formatted.html
	};
}

var EMAIL_BOLD_RE_ = /\*\*([^\s*](?:(?:[^*\n]|\*(?!\*))*?[^\s*])??)\*\*/g;
var EMAIL_ITALIC_RE_ = /(^|[\s(])_([^\s_](?:[^\n]*?[^\s_])??)_(?=$|[\s.,;:!?)])/gm;
var EMAIL_LINK_RE_ = /https?:\/\/[^\s<>"{}]+/gi;
var EMAIL_ADDR_RE_ = /[A-Za-z0-9][A-Za-z0-9._%*+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/**
 * A typed link, [words](address). The address is a web address (https:// may
 * be left off), an email address, or one link fill-in such as {your link}.
 * The app has the same pattern (LINK_RE in src/lib/schedule/templates.ts), and
 * so do the check and preview formulas on Email templates: change all three.
 */
var EMAIL_TYPED_LINK_RE_ = /\[[ \t]*([^[\]\s][^[\]\n]*)\]\([ \t]*(?:mailto:)?((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#:](?:[^\s<>"{}()[\]]|\([^\s<>"{}()[\]]*\))*)?|[a-z0-9][a-z0-9._%*+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,}|\{[ \t]*(?:your|yes or no|form|sheets|report|runs) link[ \t]*\})[ \t]*\)/gi;

/** True when a line has a [bracketed] note, so it stays out of the email. A typed link is not a note. */
function emailHeldLine_(line) {
	return /\[[^\]]*\]/.test(String(line).replace(new RegExp(EMAIL_TYPED_LINK_RE_.source, 'gi'), '$1'));
}

/** Where a typed link goes: the href for a web address or an email address, or '' when it is neither. */
function emailHref_(address) {
	var a = String(address).trim();
	if (/^https?:\/\//i.test(a)) return a;
	if (/^[^\s@/?#]+@[^\s@/?#]+$/.test(a)) return 'mailto:' + a;
	return /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#:]\S*)?$/i.test(a) ? 'https://' + a : '';
}

/** A typed link in plain text: the words, then the address in round brackets, or the address once when they are the same. */
function emailPlainLink_(words, address) {
	function bare(x) { return x.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase(); }
	if (!address) return words;
	return bare(words) === bare(address) ? address : words + ' (' + address + ')';
}

function emailEscapeHtml_(s) {
	return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function emailEscapeAttr_(s) {
	return emailEscapeHtml_(s).replace(/"/g, '&quot;');
}

function emailHasOpenMarks_(prefix) {
	if (!prefix) return { bold: false, italic: false };
	var scratch = String(prefix).replace(/\\[*_]/g, 'xx');
	var remBold = scratch.replace(new RegExp(EMAIL_BOLD_RE_.source, 'g'), '');
	var remItalic = scratch.replace(new RegExp(EMAIL_ITALIC_RE_.source, 'gm'), '$1');
	return {
		bold: /\*\*(?:[^\s*]|$)/.test(remBold),
		italic: /(?:^|[\s(])_(?:[^\s_]|$)/.test(remItalic)
	};
}

function emailSplitTrailingLinkPunct_(url, prefix) {
	var open = emailHasOpenMarks_(prefix);
	var end = url.length;
	while (end > 0) {
		var ch = url.charAt(end - 1);
		if (/[.,;:!?]/.test(ch)) {
			end--;
		} else if (ch === ')') {
			var sub = url.slice(0, end);
			var opens = (sub.match(/\(/g) || []).length;
			var closes = (sub.match(/\)/g) || []).length;
			if (closes > opens) end--;
			else break;
		} else if (open.bold && end >= 2 && url.slice(end - 2, end) === '**') {
			end -= 2;
			open.bold = false;
		} else if (open.italic && ch === '_') {
			end--;
			open.italic = false;
		} else {
			break;
		}
	}
	return { url: url.slice(0, end), rest: url.slice(end) };
}

function emailFormatPrepare_(template) {
	var src = String(template == null ? '' : template).replace(/\r\n?/g, '\n');
	var openTok = '\uE000';
	var closeTok = '\uE001';
	while (src.indexOf(openTok) >= 0 || src.indexOf(closeTok) >= 0) {
		openTok += '\uE000';
		closeTok += '\uE001';
	}
	var fills = [];
	var links = [];
	var emails = [];
	var escapes = [];
	var typed = [];
	function tok(kind, idx) {
		return openTok + kind + idx + closeTok;
	}
	var linkRe = new RegExp('https?:\\/\\/[^\\s<>"{}' + openTok + closeTok + ']+', 'gi');
	function setAside(str) {
		return str
			.replace(/\{([^{}]*)\}/g, function (raw, name) {
				var idx = fills.length;
				fills.push({ raw: raw, norm: welcomeNorm_(name) });
				return tok('F', idx);
			})
			.replace(linkRe, function (match, offset, whole) {
				var lineStart = offset > 0 ? whole.lastIndexOf('\n', offset - 1) + 1 : 0;
				var split = emailSplitTrailingLinkPunct_(match, whole.slice(lineStart, offset));
				var idx = links.length;
				links.push(split.url);
				return tok('L', idx) + split.rest;
			})
			.replace(new RegExp(EMAIL_ADDR_RE_.source, 'g'), function (match) {
				var idx = emails.length;
				emails.push(match);
				return tok('E', idx);
			})
			.replace(/\\([*_])/g, function (_m, ch) {
				var idx = escapes.length;
				escapes.push(ch);
				return tok('X', idx);
			});
	}
	// Typed links first: their words are formatted on their own, so a mark never straddles the link.
	var work = setAside(src.replace(new RegExp(EMAIL_TYPED_LINK_RE_.source, 'gi'), function (_m, words, address) {
		var idx = typed.length;
		var fill = /^\{([^{}]*)\}$/.exec(address);
		typed.push({ words: setAside(words.trim()), address: address, fill: fill ? { raw: address, norm: welcomeNorm_(fill[1]) } : null });
		return tok('A', idx);
	}));
	var tokRe = new RegExp(openTok + '([FLXEA])(\\d+)' + closeTok, 'g');
	return {
		work: work,
		fills: fills,
		links: links,
		emails: emails,
		escapes: escapes,
		typed: typed,
		tokRe: tokRe
	};
}

function emailRestoreTokens_(str, prep, fillFn, linkFn, emailFn, typedFn) {
	return str.replace(new RegExp(prep.tokRe.source, 'g'), function (_m, kind, idxStr) {
		var idx = Number(idxStr);
		if (kind === 'X') return prep.escapes[idx];
		if (kind === 'A') return typedFn(prep.typed[idx]);
		if (kind === 'L') return linkFn(prep.links[idx]);
		if (kind === 'E') return emailFn(prep.emails[idx]);
		return fillFn(prep.fills[idx]);
	});
}

/** The text with its bold and italic marks taken out. */
function emailPlainMarks_(str) {
	return str
		.replace(new RegExp(EMAIL_BOLD_RE_.source, 'g'), '$1')
		.replace(new RegExp(EMAIL_ITALIC_RE_.source, 'gm'), '$1$2');
}

/** The text HTML-escaped, with its bold and italic marks as tags. */
function emailHtmlMarks_(str) {
	return emailEscapeHtml_(str)
		.replace(new RegExp(EMAIL_BOLD_RE_.source, 'g'), '<strong>$1</strong>')
		.replace(new RegExp(EMAIL_ITALIC_RE_.source, 'gm'), '$1<em>$2</em>');
}

function emailSame_(x) {
	return x;
}

/**
 * Turns a template body (lines already dropped, fill-in tokens still in place)
 * into { text, html }, filling in values last so volunteer data is never
 * formatted and always HTML-escaped.
 */
function emailFormat(template, valueOf) {
	var prep = emailFormatPrepare_(template);
	var cache = {};
	function lookup(fill) {
		if (!Object.prototype.hasOwnProperty.call(cache, fill.norm)) {
			var v = typeof valueOf === 'function' ? valueOf(fill.norm) : undefined;
			cache[fill.norm] = v === undefined || v === null ? '' : String(v).replace(/\r\n?/g, '\n');
		}
		return cache[fill.norm];
	}

	function addressOf(link) {
		return link.fill ? lookup(link.fill).trim() : link.address;
	}

	var text = emailRestoreTokens_(emailPlainMarks_(prep.work), prep, lookup, emailSame_, emailSame_, function (link) {
		var words = emailRestoreTokens_(emailPlainMarks_(link.words), prep, lookup, emailSame_, emailSame_);
		return emailPlainLink_(words, addressOf(link));
	});

	var lines = emailHtmlMarks_(prep.work).split('\n');
	var blocks = [];
	var para = [];
	var list = [];
	function flushPara() {
		if (!para.length) return;
		blocks.push('<p>' + para.join('<br>') + '</p>');
		para = [];
	}
	function flushList() {
		if (!list.length) return;
		blocks.push('<ul>' + list.map(function (item) { return '<li>' + item + '</li>'; }).join('') + '</ul>');
		list = [];
	}
	for (var i = 0; i < lines.length; i++) {
		var line = lines[i];
		if (line.trim() === '') {
			flushPara();
			flushList();
		} else if (line.indexOf('- ') === 0) {
			flushPara();
			list.push(line.slice(2));
		} else {
			flushList();
			para.push(line);
		}
	}
	flushPara();
	flushList();

	var linkFillIns = typeof EMAILS_LINK_FILL_INS !== 'undefined'
		? EMAILS_LINK_FILL_INS
		: ['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'runs link'];
	function htmlValue(fill) {
		return emailEscapeHtml_(lookup(fill)).replace(/\n/g, '<br>');
	}
	function anchor(href, inner) {
		return '<a href="' + emailEscapeAttr_(href) + '">' + inner + '</a>';
	}
	var html = emailRestoreTokens_(
		blocks.join('\n'),
		prep,
		function (fill) {
			var v = lookup(fill);
			if (linkFillIns.indexOf(fill.norm) >= 0 && /^https?:\/\//i.test(v)) {
				return anchor(v, emailEscapeHtml_(v));
			}
			return htmlValue(fill);
		},
		function (u) { return anchor(u, emailEscapeHtml_(u)); },
		emailEscapeHtml_,
		function (link) {
			var words = emailRestoreTokens_(emailHtmlMarks_(link.words), prep, htmlValue, emailEscapeHtml_, emailEscapeHtml_);
			var href = emailHref_(addressOf(link));
			return href ? anchor(href, words) : words;
		}
	);
	return { text: text, html: html };
}

/** Strips formatting marks from plain-text-only strings such as subjects. A typed link keeps its words only. */
function emailStripMarks(text) {
	var prep = emailFormatPrepare_(text);
	function raw(fill) {
		return fill.raw;
	}
	return emailRestoreTokens_(emailPlainMarks_(prep.work), prep, raw, emailSame_, emailSame_, function (link) {
		return emailRestoreTokens_(emailPlainMarks_(link.words), prep, raw, emailSame_, emailSame_);
	});
}

/**
 * Where each column People needs is, by header text (trimmed, case ignored).
 * For `stamp`, accepts Email Status first, else Welcome email sent.
 * Returns { name, email, status, link, stamp } as 0-based indexes, or -1,
 * and `missing`: the headers not found.
 */
function findColumns(headerRow) {
	var heads = (headerRow || []).map(welcomeNorm_);
	var out = { missing: [] };
	Object.keys(WELCOME_HEADERS).forEach(function (k) {
		var i = heads.indexOf(welcomeNorm_(WELCOME_HEADERS[k]));
		if (k === 'stamp' && i < 0) {
			i = heads.indexOf(welcomeNorm_(WELCOME_STAMP_HEADER_OLD));
		}
		out[k] = i;
		if (i < 0) out.missing.push(WELCOME_HEADERS[k]);
	});
	return out;
}

function welcomeBlank_(c) {
	return String(c == null ? '' : c).trim() === '';
}

/** Whether a row's Status is Onboard Call Done, Send Welcome: trimmed, case and inner spaces ignored. */
function welcomeCallDone_(c) {
	return welcomeNorm_(c).replace(/\s+/g, ' ') === WELCOME_STATUS;
}

/** Whether a row's Status is one of the two Send Welcome choices: trimmed, case and inner spaces ignored. */
function welcomeSendChoice_(c) {
	var norm = welcomeNorm_(c).replace(/\s+/g, ' ');
	return norm === WELCOME_STATUS || norm === WELCOME_STATUS_NO_CALL;
}

/** Whether a row's Status is either Draft Personal Welcome choice: trimmed, case and inner spaces ignored. */
function welcomePersonal_(c) {
	return WELCOME_STATUS_PERSONAL.indexOf(welcomeNorm_(c).replace(/\s+/g, ' ')) >= 0;
}

/** Whether a row's Status asks for the Welcome email, sent or drafted: after the onboarding call, or before it. */
function welcomeWanted_(c) {
	return welcomeSendChoice_(c) || welcomePersonal_(c);
}

/** 0-based index of Ready for Individual Email on People, or -1 when missing. */
function welcomeReadyColumn(headerRow) {
	return (headerRow || []).map(welcomeNorm_).indexOf(welcomeNorm_(WELCOME_READY_HEADER));
}

/** True when a Ready for Individual Email cell is ticked (boolean true or pasted text TRUE). Anything else is false. */
function welcomeIsTicked(value) {
	if (value === true) return true;
	return typeof value === 'string' && welcomeNorm_(value) === 'true';
}

/**
 * Why a ticked Ready for Individual Email row is refused, or '' when it is not refused.
 * Only a ticked row can be refused. Missing email or link is not a refusal (box stays ticked).
 */
function welcomeRefusalReason(cells, columns, readyCol) {
	if (typeof readyCol !== 'number' || readyCol < 0) return '';
	var row = cells || [];
	if (!welcomeIsTicked(row[readyCol])) return '';
	var status = row[columns.status];
	if (welcomePersonal_(status)) return 'draft-choice';
	if (!welcomeSendChoice_(status)) return 'wrong-status';
	var stamp = row[columns.stamp];
	if (!welcomeOpen_(stamp)) {
		return welcomeInDraft_(stamp) ? 'draft-waiting' : 'already-sent';
	}
	return '';
}

/**
 * What Email Status should say about the box, or null when it already says it. The
 * Not Ready error stands while Status is a Send Welcome choice, the box is unticked
 * and no Welcome email went; a tick or another Status takes it off. Its dated note stays.
 */
function welcomePlanNotReadyCell(cells, columns, readyCol, noteValue, isoDate) {
	var row = cells || [];
	var stamp = row[columns.stamp];
	var want = welcomeSendChoice_(row[columns.status]) && !welcomeIsTicked(row[readyCol]) && welcomeOpen_(stamp);
	var has = welcomeChips_(stamp).indexOf(welcomeNorm_(WELCOME_ERROR_NOT_READY_CHIP)) >= 0;
	if (want === has) return null;
	if (!want) return { value: removeEmailChip(stamp, WELCOME_ERROR_NOT_READY_CHIP), note: null };
	return { value: addEmailChip(stamp, WELCOME_ERROR_NOT_READY_CHIP), note: addEmailNote(noteValue, welcomeNoteFor('not-ready', isoDate)) };
}

/** Plain pop-up message for one or more Ready for Individual Email refusals. Never holds a name, email, or link. */
function welcomeRefusalToast(reasons) {
	var list = reasons || [];
	if (!list.length) return '';
	var counts = { wrongStatus: 0, draftChoice: 0, alreadySent: 0, draftWaiting: 0 };
	for (var i = 0; i < list.length; i++) {
		if (list[i] === 'wrong-status') counts.wrongStatus++;
		else if (list[i] === 'draft-choice') counts.draftChoice++;
		else if (list[i] === 'already-sent') counts.alreadySent++;
		else if (list[i] === 'draft-waiting') counts.draftWaiting++;
	}
	var total = counts.wrongStatus + counts.draftChoice + counts.alreadySent + counts.draftWaiting;
	if (!total) return '';
	if (total === 1) {
		if (counts.wrongStatus) return 'Not sent. Pick a Send Welcome Status first, then tick Ready for Individual Email.';
		if (counts.draftChoice) return 'Not sent. Draft Personal Welcome saves a draft on its own and does not use Ready for Individual Email.';
		if (counts.draftWaiting) return 'Not sent. A personal Welcome draft is already waiting in Gmail Drafts. Send or delete it, and clear Personal Email in Draft to send again.';
		return 'Not sent. This person already has a Welcome email. Clear the Welcome label in Email Status to send another.';
	}
	if (counts.wrongStatus === total) {
		return total + ' not sent: Status is not a Send Welcome choice. Pick a Send Welcome Status first, then tick Ready for Individual Email.';
	}
	if (counts.draftChoice === total) {
		return total + ' not sent: Draft Personal Welcome saves a draft on its own and does not use Ready for Individual Email.';
	}
	if (counts.draftWaiting === total) {
		return total + ' not sent: a personal Welcome draft is already waiting in Gmail Drafts. Send or delete it, and clear Personal Email in Draft to send again.';
	}
	if (counts.alreadySent === total) {
		return total + ' not sent: already have a Welcome email. Clear the Welcome label in Email Status to send another.';
	}
	var parts = [];
	if (counts.wrongStatus) parts.push(counts.wrongStatus + ' not set to Send Welcome');
	if (counts.draftChoice) parts.push(counts.draftChoice + ' set to Draft Personal Welcome');
	if (counts.alreadySent) parts.push(counts.alreadySent + (counts.alreadySent === 1 ? ' already has a Welcome email' : ' already have a Welcome email'));
	if (counts.draftWaiting) parts.push(counts.draftWaiting + (counts.draftWaiting === 1 ? ' has a personal draft waiting' : ' have a personal draft waiting'));
	return total + ' not sent: ' + parts.join(', ') + '. Fix Status or clear the Welcome label in Email Status, then tick again.';
}

/**
 * Removes `chip` (trimmed, case ignored) from a comma-and-space separated
 * Email Status cell value, keeping remaining chips in order. Pure.
 */
function removeEmailChip(cellText, chip) {
	var target = welcomeNorm_(chip);
	var parts = String(cellText == null ? '' : cellText)
		.split(',')
		.map(function (s) { return s.trim(); })
		.filter(function (s) { return s !== ''; });
	var out = [];
	var seen = {};
	parts.forEach(function (p) {
		var norm = welcomeNorm_(p);
		if (norm === target || seen[norm]) return;
		seen[norm] = true;
		out.push(p);
	});
	return out.join(', ');
}

/**
 * Adds `chip` once to a comma-and-space separated Email Status cell value,
 * keeping existing chips and entries in their current order. Pure.
 */
function addEmailChip(cellText, chip) {
	var rawChip = String(chip == null ? '' : chip).trim();
	var parts = String(cellText == null ? '' : cellText)
		.split(',')
		.map(function (s) { return s.trim(); })
		.filter(function (s) { return s !== ''; });
	var out = [];
	var seen = {};
	parts.forEach(function (p) {
		var norm = welcomeNorm_(p);
		if (!seen[norm]) {
			seen[norm] = true;
			out.push(p);
		}
	});
	if (rawChip) {
		var target = welcomeNorm_(rawChip);
		if (!seen[target]) out.push(rawChip);
	}
	return out.join(', ');
}

/**
 * Appends a dated entry line to an Email Status cell note if that line is not
 * already present, preserving any existing lines in order. Pure.
 */
function addEmailNote(noteText, entry) {
	var line = String(entry == null ? '' : entry).trim();
	var lines = welcomeText_(noteText).split('\n');
	while (lines.length && lines[0].trim() === '') lines.shift();
	while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
	if (!line) return lines.join('\n');
	var target = welcomeNorm_(line);
	var seen = lines.some(function (l) { return welcomeNorm_(l) === target; });
	if (!seen) lines.push(line);
	return lines.join('\n');
}

/**
 * True when Email Status is blank or holds only non-Welcome email chips and/or
 * Welcome error chips, so a later run can send once Email and Web app link
 * are filled. Welcome Sent, the two Personal chips and any legacy stop/sent words
 * return false.
 */
function welcomeOpen_(cellText) {
	if (welcomeBlank_(cellText)) return true;
	var allowedSet = EMAIL_STATUS_OTHER_CHIPS.concat(WELCOME_ERROR_CHIPS).map(welcomeNorm_);
	var parts = String(cellText).split(',').map(welcomeNorm_).filter(function (s) { return s !== ''; });
	return parts.length > 0 && parts.every(function (p) { return allowedSet.indexOf(p) >= 0; });
}

/**
 * Whether a Web app link cell holds a real link. No email goes to a person
 * without one, even when the email's words don't use it (Dom, 2026-12-22).
 */
function welcomeHasLink_(c) {
	return /^https?:\/\/\S+$/i.test(String(c == null ? '' : c).trim());
}

/**
 * What to do with each People row (data rows, no header): 'send' (draft or send
 * the email), 'missing-email', 'missing-link', 'missing-both' (write the
 * corresponding Email Error chip(s) with dated notes) or 'skip' (leave it alone).
 * A row is due when its Status is Onboard Call Done, Send Welcome; Not Called, Send
 * Welcome; or either Draft Personal Welcome, and Email Status has no Welcome Sent,
 * Personal Email in Draft, Personal Welcome Sent or legacy stop/sent word. When
 * `readyCol` is 0 or higher, Send Welcome rows also require Ready for Individual Email
 * to be ticked (Draft Personal Welcome rows do not use the box). `stampFormulas`, when
 * given, holds each row's formula in that column: a row with a formula there is skipped.
 * `asked`, when given, is true for each row whose new draft was asked for
 * (welcomeAsksNewDraft): there, Email Status does not hold it back.
 */
function dueRows(rows, columns, stampFormulas, asked, readyCol) {
	var hasReady = typeof readyCol === 'number' && readyCol >= 0;
	return (rows || []).map(function (cells, i) {
		cells = cells || [];
		if (stampFormulas && !welcomeBlank_(stampFormulas[i])) return 'skip';
		var status = cells[columns.status];
		if (!welcomeWanted_(status)) return 'skip';
		if (hasReady && welcomeSendChoice_(status) && !welcomeIsTicked(cells[readyCol])) return 'skip';
		if (!welcomeOpen_(cells[columns.stamp]) && !(asked && asked[i] && welcomePersonal_(status))) return 'skip';
		var noEmail = welcomeBlank_(cells[columns.email]);
		var noLink = !welcomeHasLink_(cells[columns.link]);
		if (noEmail && noLink) return 'missing-both';
		if (noEmail) return 'missing-email';
		if (noLink) return 'missing-link';
		return 'send';
	});
}

/**
 * Retired 2026-12-18 (Status controls Welcome now). Returns all false.
 */
function baselineRows(rows) {
	return (rows || []).map(function () { return false; });
}

/** The Email Status chip for a single Welcome outcome. */
function welcomeChipFor(result) {
	if (result === 'sent' || result === 'drafted') return WELCOME_CHIP;
	if (result === 'personal') return WELCOME_PERSONAL_CHIP;
	if (result === 'personal-sent') return WELCOME_PERSONAL_SENT_CHIP;
	if (result === 'missing-email') return WELCOME_ERROR_NO_EMAIL_CHIP;
	if (result === 'missing-link') return WELCOME_ERROR_NO_LINK_CHIP;
	throw new Error('Unknown result for a chip');
}

/** The cell note line for a single Welcome outcome. */
function welcomeNoteFor(result, isoDate) {
	if (result === 'sent') return 'Welcome sent ' + isoDate;
	if (result === 'drafted') return 'Welcome drafted ' + isoDate;
	if (result === 'personal') return 'Personal Welcome drafted ' + isoDate + ': edit and send it from Gmail Drafts';
	if (result === 'personal-sent') return 'Personal Welcome sent, seen in Gmail ' + isoDate;
	if (result === 'missing-email') return 'Welcome not sent ' + isoDate + ': no email address';
	if (result === 'missing-link') return 'Welcome not sent ' + isoDate + ': needs Web app link';
	if (result === 'not-ready') return 'Welcome not sent ' + isoDate + ': Ready for Individual Email is not ticked';
	throw new Error('Unknown result for a note');
}

function welcomeHasNoteReason_(noteText, suffix) {
	var target = suffix.toLowerCase();
	var lines = welcomeText_(noteText).split('\n');
	for (var i = 0; i < lines.length; i++) {
		var trimmed = lines[i].trim().toLowerCase();
		if (trimmed.indexOf('welcome not sent ') === 0 && trimmed.slice(-target.length) === target) {
			return true;
		}
	}
	return false;
}

/**
 * On the People edit pass, skips writing Welcome error chips for an edited row
 * when Status was touched and Email is blank, so the installable edit trigger
 * does not race the simple onEdit revert. The timed run writes error chips if kept.
 */
function welcomeSkipEditError_(edit, columns, rowNumber, dueKind) {
	if (!edit) return false;
	if (dueKind !== 'missing-email' && dueKind !== 'missing-both') return false;
	var statusCol1 = columns.status + 1;
	if (edit.firstCol > statusCol1 || edit.lastCol < statusCol1) return false;
	return rowNumber >= edit.firstRow && rowNumber <= edit.lastRow;
}

/**
 * Plans the Email Status cell value and note for a missing-data error row. Pure.
 * Sets Email Error: No Email Address and/or Email Error: Needs Web App Link as
 * needed, removes any error chip whose field is now filled, and appends a dated
 * note line for each newly added error chip.
 */
function welcomePlanErrorCell(cellValue, noteValue, result, isoDate) {
	var rawVal = String(cellValue == null ? '' : cellValue);
	var rawNote = String(noteValue == null ? '' : noteValue);
	var wantEmailErr = result === 'missing-email' || result === 'missing-both';
	var wantLinkErr = result === 'missing-link' || result === 'missing-both';
	var curChips = welcomeChips_(rawVal);
	var hadEmailChip = curChips.indexOf(welcomeNorm_(WELCOME_ERROR_NO_EMAIL_CHIP)) >= 0;
	var hadLinkChip = curChips.indexOf(welcomeNorm_(WELCOME_ERROR_NO_LINK_CHIP)) >= 0;

	var nextValue = rawVal;
	nextValue = wantEmailErr
		? addEmailChip(nextValue, WELCOME_ERROR_NO_EMAIL_CHIP)
		: removeEmailChip(nextValue, WELCOME_ERROR_NO_EMAIL_CHIP);
	nextValue = wantLinkErr
		? addEmailChip(nextValue, WELCOME_ERROR_NO_LINK_CHIP)
		: removeEmailChip(nextValue, WELCOME_ERROR_NO_LINK_CHIP);

	var nextNote = rawNote;
	if (wantEmailErr && !(hadEmailChip && welcomeHasNoteReason_(rawNote, ': no email address'))) {
		nextNote = addEmailNote(nextNote, welcomeNoteFor('missing-email', isoDate));
	}
	if (wantLinkErr && !(hadLinkChip && welcomeHasNoteReason_(rawNote, ': needs Web app link'))) {
		nextNote = addEmailNote(nextNote, welcomeNoteFor('missing-link', isoDate));
	}
	return {
		value: nextValue,
		note: nextNote,
		changedValue: nextValue !== rawVal,
		changedNote: nextNote !== rawNote
	};
}

/**
 * Plans the Email Status cell value and note after sending or drafting Welcome:
 * drops any Welcome error chips if present, adds Welcome Sent (or
 * Personal Email in Draft for the outcome 'personal'), and appends the
 * dated note line. Pure.
 */
function welcomePlanSentCell(cellValue, noteValue, outcome, isoDate) {
	var rawVal = String(cellValue == null ? '' : cellValue);
	var rawNote = String(noteValue == null ? '' : noteValue);
	var cleaned = WELCOME_ERROR_CHIPS.reduce(removeEmailChip, rawVal);
	if (outcome === 'personal-sent') cleaned = removeEmailChip(cleaned, WELCOME_PERSONAL_CHIP);
	var nextValue = addEmailChip(cleaned, welcomeChipFor(outcome));
	if (outcome === 'personal') {
		// A new draft replaces one that was gone.
		rawNote = welcomeText_(rawNote).split('\n').filter(function (l) { return l.trim() !== WELCOME_PERSONAL_GONE_NOTE; }).join('\n');
	}
	var nextNote = addEmailNote(rawNote, welcomeNoteFor(outcome, isoDate));
	return {
		value: nextValue,
		note: nextNote,
		changedValue: nextValue !== rawVal,
		changedNote: nextNote !== String(noteValue == null ? '' : noteValue)
	};
}

/**
 * Retired 2026-12-18 (superseded by the Status rework). Kept as a pure no-op
 * reference stub so callers never emit retired Email Status chips.
 */
function migrateStamp(cellValue, noteValue) {
	return {
		kind: 'retired',
		value: String(cellValue == null ? '' : cellValue),
		note: String(noteValue == null ? '' : noteValue),
		changedValue: false,
		changedNote: false
	};
}

/**
 * Retired 2026-12-18 (superseded by apply_status_rework.py).
 */
function planEmailStatusMigration(headerRow, rows, stampCol, formulas, notes) {
	var headerText = String((headerRow && headerRow[stampCol]) == null ? '' : headerRow[stampCol]).trim();
	var plannedRows = (rows || []).map(function (cells, i) {
		var cell = cells ? cells[stampCol] : '';
		var note = notes ? notes[i] : '';
		return migrateStamp(cell, note, formulas ? formulas[i] : '');
	});
	return {
		headerNeedsRename: headerText !== EMAIL_STATUS_HEADER,
		counts: {
			total: (rows || []).length,
			sent: 0,
			drafted: 0,
			noEmail: 0,
			alreadyOnboarded: 0,
			skip: 0,
			alreadyChips: 0,
			blank: 0,
			formula: 0,
			other: 0
		},
		rows: plannedRows,
		otherRows: []
	};
}

var AUDIT_SETTINGS_TAB = 'Audit settings';
var LIVE_ID_KEY = 'liveSpreadsheetId';
var ALERT_COPY_KEY = 'alertCopyTo';
var AUDIT_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * Reads allowed recipient addresses from column A of Audit settings (row 2 down),
 * trimmed and lowercased. Non-email cells such as notes are ignored.
 */
function readAllowedRecipients(grid) {
	var rows = grid || [];
	var out = [];
	for (var i = 1; i < rows.length; i++) {
		var addr = welcomeNorm_((rows[i] || [])[0]);
		if (AUDIT_EMAIL_RE.test(addr)) out.push(addr);
	}
	return out;
}

/**
 * True when this spreadsheet is live (liveId non-empty and matches spreadsheetId),
 * or every non-empty address in `to` (split on comma or semicolon, trimmed and
 * lowercased) is listed in `gate.allowed`. Empty `to` is false.
 */
function mailAllowed(gate, to) {
	var g = gate || {};
	var liveId = String(g.liveId == null ? '' : g.liveId).trim();
	var spreadsheetId = String(g.spreadsheetId == null ? '' : g.spreadsheetId).trim();
	if (liveId && liveId === spreadsheetId) return true;
	var parts = String(to == null ? '' : to)
		.split(/[,;]/)
		.map(welcomeNorm_)
		.filter(function (p) { return p !== ''; });
	if (!parts.length) return false;
	var allowed = (g.allowed || []).map(welcomeNorm_);
	return parts.every(function (p) { return allowed.indexOf(p) >= 0; });
}

/**
 * Who a "needs a look" alert goes to: the account running the script, plus the one
 * address in the Script Property `alertCopyTo`. The copy is left out when it is blank,
 * not one plain address, the same account, or not allowed on this copy of the workbook,
 * so a bad copy address never costs the account its own alert.
 */
function alertRecipients(gate, me) {
	var copy = welcomeNorm_(gate && gate.alertCopyTo);
	if (!AUDIT_EMAIL_RE.test(copy) || copy === welcomeNorm_(me) || !mailAllowed(gate, copy)) return me;
	return me + ',' + copy;
}

/**
 * What an alert says when a tab's headings are not where the scripts look (row 1):
 * what is wrong, what waits, and the steps to fix it. `values` is the whole tab, so
 * a heading row that is lower down is found and named by its row. The only fix it
 * gives is Undo: moving the rows back by hand turns A2:A into A1:A in the formulas
 * (tried on the Sandbox, 2026-12-29).
 * `waits` is what does not go out until then. Holds no cell value. Pure.
 */
function headingAlertWords(tabName, missing, values, waits) {
	var wanted = missing.map(welcomeNorm_);
	var at = -1;
	// One heading word alone could be somebody's data; two or more in one row is the heading row.
	for (var i = 1; wanted.length > 1 && at < 0 && i < (values || []).length; i++) {
		var cells = values[i].map(welcomeNorm_);
		if (wanted.every(function (w) { return cells.indexOf(w) >= 0; })) at = i + 1;
	}
	var stopped = 'Until this is fixed, no ' + waits + ' go out.';
	var undo = 'press Undo in the window where it happened (Command+Z on a Mac, Ctrl+Z on Windows)';
	if (at > 0) {
		return 'The heading row on ' + tabName + ' has moved. It is in row ' + at + ' and it has to be in row 1. ' +
			'Rows below it were probably dragged above it by accident. ' + stopped + '\n\n' +
			'What to do:\n' +
			'1. If it just happened, ' + undo + ' until the headings are back in row 1.\n' +
			'2. If Undo does not bring them back, stop there and ask whoever looks after the workbook to put them back.\n' +
			'3. Do not drag rows, type the headings in or delete anything to fix it. The formulas would then read the wrong rows, and nothing would show it.';
	}
	return 'Row 1 of ' + tabName + ' is missing ' + (missing.length > 1 ? 'these headings: ' : 'this heading: ') + missing.join(', ') + '. ' +
		'A heading may have been reworded, or its column deleted. ' + stopped + '\n\n' +
		'What to do:\n' +
		'1. If it just happened, ' + undo + '.\n' +
		'2. If a heading was reworded, type it back in row 1 exactly as written above.\n' +
		'3. If a whole column is gone, do not make a new one. Open File > Version history to see when it went, and ask whoever looks after the workbook before you restore, because restoring also undoes later changes.';
}

/* ---------- People one-column sort guard ---------- */

/**
 * Suspected partial or one-column sort of a guarded tab: for each tracked
 * field, hold Welcome emails when the changed rows' multiset is reshuffled
 * with at least `minRows` (4) non-blank moved values across `minDistinct` (3+)
 * distinct values, or `twoValueMinRows` (8) non-blank moved values across 2
 * distinct values.
 */
var WELCOME_SORT_GUARD = { minRows: 4, minDistinct: 3, twoValueMinRows: 8, orderMaxRows: 4 };

/** Shared alert wording when a tab sort guard holds a Welcome run. */
function welcomeSortHoldWords_(tab) {
	return (
		'Welcome emails held: on ' +
		tab +
		', this may be a one-column sort, or several values moved or pasted at once. If it was a sort, undo it with Edit then Undo, or open File, then Version history, and restore the version from before the sort. Sorting again does not fix it. Otherwise, ask Dom to release the hold. Nothing was sent.'
	);
}

/** Alert words used when the People sort guard holds a Welcome run. */
var WELCOME_SORT_HOLD_WORDS = welcomeSortHoldWords_('People');

/** Alert words used when the Shifts sort guard holds a Welcome run. */
var WELCOME_SHIFTS_SORT_HOLD_WORDS = welcomeSortHoldWords_('Shifts');

/** Script Properties prefix for chunked People fingerprints (shared with the shift-email script). */
var WELCOME_PEOPLE_FP_PREFIX = 'emailsPeopleFp:';

/** Script Properties prefix for chunked Shifts fingerprints (shared with the shift-email script). */
var WELCOME_SHIFTS_FP_PREFIX = 'emailsShiftsFp:';

/** Max characters per Script Property chunk, well below Apps Script's 9 KB per-value limit. */
var WELCOME_PEOPLE_FP_CHUNK = 7500;
var WELCOME_SHIFTS_FP_CHUNK = 7500;

function welcomeTrim_(c) {
	return String(c == null ? '' : c).trim();
}

function welcomeKey_(c) {
	return welcomeNorm_(c).replace(/\s+/g, ' ');
}

function welcomePhoneNorm_(c) {
	var digits = String(c == null ? '' : c).replace(/\D/g, '');
	return digits.length === 11 && digits.charAt(0) === '1' ? digits.slice(1) : digits;
}

/**
 * Short 6-char lowercase hex hash (FNV-1a 32-bit folded to 24 bits). Pure JS
 * so Core.js needs no Apps Script calls; used only for change detection.
 */
function welcomeShortHash_(text) {
	var h = 2166136261;
	var s = String(text == null ? '' : text);
	for (var i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
	}
	var hex = ((h ^ (h >>> 24)) & 0xffffff).toString(16);
	while (hex.length < 6) hex = '0' + hex;
	return hex;
}

/** 0-based index of the hidden ID column on People, or -1 when missing. */
function welcomePeopleIdColumn(headerRow) {
	return (headerRow || []).map(welcomeNorm_).indexOf('id');
}

/**
 * Whether a People edit across 1-based columns firstCol to lastCol can change the
 * Welcome pass: it touches Name, Email, Status, Web app link, Email Status (or
 * Welcome email sent), Ready for Individual Email (when present) or ID, the columns
 * the pass and its sort guard read. True when any required column is missing (including
 * Ready for Individual Email once `readyRequired` is true), so the pass runs and
 * reports it as before. Pure. Added 2026-12-18: before it, every People edit ran a full pass.
 */
function welcomeEditTouches(headerRow, firstCol, lastCol, readyRequired) {
	var cols = findColumns(headerRow);
	if (cols.missing.length) return true;
	var ready = welcomeReadyColumn(headerRow);
	if (readyRequired && ready < 0) return true;
	var read = [cols.name, cols.email, cols.status, cols.link, cols.stamp];
	if (ready >= 0) read.push(ready);
	var id = welcomePeopleIdColumn(headerRow);
	if (id >= 0) read.push(id);
	for (var i = 0; i < read.length; i++) {
		var c = read[i] + 1;
		if (c >= firstCol && c <= lastCol) return true;
	}
	return false;
}

/** 0-based index of the hidden ID column on Shifts, or -1 when missing. */
function welcomeShiftsIdColumn(headerRow) {
	return (headerRow || []).map(welcomeNorm_).indexOf('id');
}

function welcomeTextDate_(v) {
	if (typeof v !== 'string') return null;
	var text = v.trim();
	var y, mo, d;
	var iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
	if (iso) {
		y = Number(iso[1]);
		mo = Number(iso[2]);
		d = Number(iso[3]);
	} else {
		var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
		if (!us) return null;
		y = Number(us[3]);
		mo = Number(us[1]);
		d = Number(us[2]);
	}
	if (y < 1000 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
	var probe = new Date(Date.UTC(y, mo - 1, d));
	if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
	return String(y) + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

function welcomeHhmm_(minutes) {
	var h = Math.floor(minutes / 60);
	var m = minutes % 60;
	return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function welcomeMinutes_(hhmm) {
	var p = hhmm.split(':').map(Number);
	return p[0] * 60 + p[1];
}

function welcomeClock_(text) {
	var t = welcomeNorm_(text).replace(/\./g, '');
	if (!t) return null;
	if (t === 'noon') return '12:00';
	if (t === 'midnight') return '00:00';
	var m = /^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a|p)?$/.exec(t);
	if (!m) return null;
	var h = Number(m[1]);
	var min = Number(m[2] || '0');
	if (min > 59) return null;
	var half = m[3] ? m[3].charAt(0) : '';
	if (half) {
		if (h < 1 || h > 12) return null;
		return welcomeHhmm_(((h % 12) + (half === 'p' ? 12 : 0)) * 60 + min);
	}
	if (h > 23) return null;
	if (m[2] !== undefined) return welcomeHhmm_(h * 60 + min);
	if (h < 1 || h > 12) return null;
	var pm = h === 12 || h < 7;
	return welcomeHhmm_(((h % 12) + (pm ? 12 : 0)) * 60 + min);
}

function welcomeTimeRange_(text) {
	var t = welcomeTrim_(text);
	if (!t) return null;
	var parts = t.split(/\s*[-\u2013\u2014]\s*/);
	if (parts.length === 1) {
		var only = welcomeClock_(parts[0]);
		return only ? { start: only, end: '' } : null;
	}
	if (parts.length !== 2) return null;
	var endHalf = /(am|pm)\s*$/i.exec(parts[1]);
	var startHasHalf = /(am|pm)\s*$/i.test(parts[0]);
	var end = welcomeClock_(parts[1]);
	var start = welcomeClock_(startHasHalf || !endHalf ? parts[0] : parts[0] + endHalf[1]);
	if (!start || !end) return null;
	if (!startHasHalf && endHalf && welcomeMinutes_(start) >= welcomeMinutes_(end)) {
		start = welcomeClock_(parts[0] + (endHalf[1].toLowerCase() === 'pm' ? 'am' : 'pm'));
	}
	if (!start || welcomeMinutes_(start) >= welcomeMinutes_(end)) return null;
	return { start: start, end: end };
}

function welcomeChips_(cell) {
	return String(cell == null ? '' : cell)
		.split(',')
		.map(welcomeKey_)
		.filter(function (c) { return c !== ''; });
}

/**
 * Compact 5-field fingerprint of People per unique ID, byte-identical to
 * `emailsPeopleFingerprint`: `"<name>.<email>.<phone>.<link>.<status>"`,
 * where each slot is a 6-char hash, `""` when blank, or `"-"` when the column
 * is absent. Accepts a raw People grid (header row at index 0). Rows without an
 * ID or with a duplicate ID are skipped; a blank Name is kept as an empty slot. Holds no cell values.
 */
function welcomeBlank_(c) {
	return c == null || String(c).trim() === '';
}

function welcomeRawOrderCell_(cell) {
	if (cell == null) return '';
	if (typeof cell === 'number') return isFinite(cell) ? cell : '';
	if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
	var s = String(cell);
	return s.trim() === '' ? '' : s;
}

function welcomeRawValueOrDisplayCell_(raw, disp) {
	if (typeof raw === 'number' && isFinite(raw)) return raw;
	return welcomeRawOrderCell_(disp != null && !welcomeBlank_(disp) ? disp : raw);
}

function welcomeRawDateOrderCell_(raw, disp, normIso) {
	if (welcomeBlank_(raw) && welcomeBlank_(disp)) return '';
	if (
		(typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) ||
		typeof raw === 'number' ||
		(Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime()))
	) {
		return normIso;
	}
	return welcomeRawOrderCell_(disp != null && !welcomeBlank_(disp) ? disp : raw);
}

var WELCOME_SHEET_COLLATOR_ =
	typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
		? new Intl.Collator('en', { sensitivity: 'base' })
		: null;

function welcomeSortKey_(cell) {
	if (cell == null) return { kind: 2, num: 0, text: '' };
	if (typeof cell === 'number') {
		return isFinite(cell) ? { kind: 0, num: cell, text: '' } : { kind: 2, num: 0, text: '' };
	}
	var raw = String(cell);
	if (!raw.trim()) return { kind: 2, num: 0, text: '' };
	return { kind: 1, num: 0, text: raw };
}

function welcomeCompareSortKeys_(a, b) {
	if (a.kind !== b.kind) return a.kind - b.kind;
	if (a.kind === 0) return a.num < b.num ? -1 : a.num > b.num ? 1 : 0;
	if (a.kind === 1) {
		if (WELCOME_SHEET_COLLATOR_) return WELCOME_SHEET_COLLATOR_.compare(a.text, b.text);
		var at = a.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		var bt = b.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return at < bt ? -1 : at > bt ? 1 : 0;
	}
	return 0;
}

function welcomeSortKeyId_(k) {
	return k.kind === 0 ? 'n:' + k.num : k.kind === 1 ? 't:' + k.text : '';
}

function welcomePeopleFingerprint(grid) {
	var values = grid || [];
	var out = {};
	if (values.length < 2) return out;
	var heads = (values[0] || []).map(welcomeNorm_);
	var idCol = heads.indexOf('id');
	var nameCol = heads.indexOf('name');
	var emailCol = heads.indexOf('email');
	var phoneCol = heads.indexOf('phone');
	var linkCol = heads.indexOf('web app link');
	var statusCol = heads.indexOf('status');
	if (idCol < 0 || nameCol < 0) return out;
	var idCount = {};
	var rawById = {};
	var rawIdById = {};
	var order = [];
	var i;
	for (i = 1; i < values.length; i++) {
		var seenId = welcomeTrim_((values[i] || [])[idCol]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(col, val) {
		if (col < 0) return '-';
		return val ? welcomeShortHash_(val) : '';
	}
	for (i = 1; i < values.length; i++) {
		var row = values[i] || [];
		var id = welcomeTrim_(row[idCol]);
		if (!id || idCount[id] !== 1) continue;
		var name = welcomeKey_(row[nameCol]);
		var email = emailCol >= 0 ? welcomeNorm_(row[emailCol]) : '';
		var phone = phoneCol >= 0 ? welcomePhoneNorm_(row[phoneCol]) : '';
		var link = linkCol >= 0 ? welcomeTrim_(row[linkCol]) : '';
		var status = statusCol >= 0 ? welcomeKey_(row[statusCol]) : '';
		out[id] = [
			slot(nameCol, name),
			slot(emailCol, email),
			slot(phoneCol, phone),
			slot(linkCol, link),
			slot(statusCol, status)
		].join('.');
		rawById[id] = [
			welcomeRawOrderCell_(row[nameCol]),
			emailCol >= 0 ? welcomeRawOrderCell_(row[emailCol]) : '-',
			phoneCol >= 0 ? welcomeRawOrderCell_(row[phoneCol]) : '-',
			linkCol >= 0 ? welcomeRawOrderCell_(row[linkCol]) : '-',
			statusCol >= 0 ? welcomeRawOrderCell_(row[statusCol]) : '-'
		];
		rawIdById[id] = welcomeRawOrderCell_(row[idCol]);
		order.push(id);
	}
	welcomeAttachOrderRanks_(out, rawById, 5, order, rawIdById);
	return out;
}

/**
 * Compact 7-field fingerprint of Shifts per unique ID, byte-identical to
 * `emailsShiftsFingerprint`: `"<volunteer>.<date>.<time>.<location>.<status>.<sent>.<stackId>"`,
 * where each slot is a 6-char hash, `""` when blank, or `"-"` when the column
 * is absent. Accepts `{ values, display }` or a raw Shifts grid.
 */
function welcomeShiftsFingerprint(shiftsOrGrid) {
	var values = Array.isArray(shiftsOrGrid) ? shiftsOrGrid : (shiftsOrGrid && shiftsOrGrid.values) || [];
	var display = Array.isArray(shiftsOrGrid) ? shiftsOrGrid : (shiftsOrGrid && shiftsOrGrid.display) || values;
	var out = {};
	if (values.length < 2) return out;
	var heads = (values[0] || []).map(welcomeNorm_);
	var idCol = heads.indexOf('id');
	var volCol = heads.indexOf('volunteer');
	var dateCol = heads.indexOf('date');
	var startCol = heads.indexOf('start');
	var timeCol = heads.indexOf('time');
	var locCol = heads.indexOf('location');
	var statusCol = heads.indexOf('status');
	var sentCol = heads.indexOf('emails sent');
	var stackIdCol = heads.indexOf('stack id');
	if (idCol < 0 || volCol < 0 || dateCol < 0) return out;
	var idCount = {};
	var i;
	for (i = 1; i < values.length; i++) {
		var seenId = welcomeTrim_((values[i] || [])[idCol]);
		if (seenId) idCount[seenId] = (idCount[seenId] || 0) + 1;
	}
	function slot(present, val) {
		if (!present) return '-';
		return val ? welcomeShortHash_(val) : '';
	}
	function normDateCell(raw, disp) {
		if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
		if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
			return raw.toISOString().slice(0, 10);
		}
		var textIso = welcomeTextDate_(raw);
		if (textIso) return textIso;
		return welcomeKey_(disp);
	}
	function normTimeCell(d) {
		if (startCol >= 0 && !welcomeBlank_(d[startCol])) {
			return welcomeClock_(d[startCol]) || welcomeKey_(d[startCol]);
		}
		if (timeCol >= 0 && !welcomeBlank_(d[timeCol])) {
			var r = welcomeTimeRange_(d[timeCol]);
			return r ? r.start : welcomeKey_(d[timeCol]);
		}
		return '';
	}
	var hasTimeCol = startCol >= 0 || timeCol >= 0;
	var rawById = {};
	var rawIdById = {};
	var order = [];
	for (i = 1; i < values.length; i++) {
		var v = values[i] || [];
		var d = display[i] || v;
		var id = welcomeTrim_(v[idCol]);
		if (!id || idCount[id] !== 1) continue;
		var volunteer = welcomeKey_(d[volCol]);
		var date = normDateCell(v[dateCol], d[dateCol]);
		var time = hasTimeCol ? normTimeCell(d) : '';
		var location = locCol >= 0 ? welcomeKey_(d[locCol]) : '';
		var status = statusCol >= 0 ? welcomeKey_(d[statusCol]) : '';
		var sent = sentCol >= 0 ? welcomeChips_(d[sentCol]).join(', ') : '';
		var stackId = stackIdCol >= 0 ? welcomeKey_(d[stackIdCol]) : '';
		if (!volunteer && !date && !time && !location && !status && !sent && !stackId) continue;
		out[id] = [
			slot(true, volunteer),
			slot(true, date),
			slot(hasTimeCol, time),
			slot(locCol >= 0, location),
			slot(statusCol >= 0, status),
			slot(sentCol >= 0, sent),
			slot(stackIdCol >= 0, stackId)
		].join('.');
		rawById[id] = [
			welcomeRawValueOrDisplayCell_(v[volCol], d[volCol]),
			welcomeRawDateOrderCell_(v[dateCol], d[dateCol], date),
			hasTimeCol ? time : '-',
			locCol >= 0 ? welcomeRawValueOrDisplayCell_(v[locCol], d[locCol]) : '-',
			statusCol >= 0 ? welcomeRawValueOrDisplayCell_(v[statusCol], d[statusCol]) : '-',
			sentCol >= 0 ? welcomeRawValueOrDisplayCell_(v[sentCol], d[sentCol]) : '-',
			stackIdCol >= 0 ? welcomeRawValueOrDisplayCell_(v[stackIdCol], d[stackIdCol]) : '-'
		];
		rawIdById[id] = welcomeRawValueOrDisplayCell_(v[idCol], d[idCol]);
		order.push(id);
	}
	welcomeAttachOrderRanks_(out, rawById, 7, order, rawIdById);
	return out;
}

/** Splits a fingerprint map into Script Property chunks each at most `maxBytes` characters. */
function welcomePackFingerprint(fp, maxBytes, prefix) {
	var propPrefix = prefix || WELCOME_PEOPLE_FP_PREFIX;
	var limit = maxBytes || (propPrefix === WELCOME_SHIFTS_FP_PREFIX ? WELCOME_SHIFTS_FP_CHUNK : WELCOME_PEOPLE_FP_CHUNK);
	var keys = Object.keys(fp || {}).sort();
	var out = {};
	if (!keys.length) return out;
	var order = fp && Array.isArray(fp._order) ? fp._order : null;
	var posOf = {};
	var hasOrder = false;
	if (order && order.length >= keys.length) {
		hasOrder = true;
		for (var o = 0; o < order.length; o++) posOf[order[o]] = o;
		for (var ok = 0; ok < keys.length; ok++) {
			if (posOf[keys[ok]] === undefined) {
				hasOrder = false;
				break;
			}
		}
	}
	function emitChunk(chunkMap, idx) {
		if (hasOrder) {
			var chunkIds = Object.keys(chunkMap).sort();
			chunkMap.__ord = chunkIds.map(function (cid) { return posOf[cid]; });
		}
		out[propPrefix + idx] = JSON.stringify(chunkMap);
	}
	var chunk = {};
	var chunkLen = 2;
	var chunkOrdLen = 0;
	var chunkCount = 0;
	var index = 0;
	for (var i = 0; i < keys.length; i++) {
		var k = keys[i];
		var entry = JSON.stringify(k) + ':' + JSON.stringify(fp[k]);
		var add = (chunkCount > 0 ? 1 : 0) + entry.length;
		var ordAdd = hasOrder ? (chunkOrdLen === 0 ? 11 : 1) + String(posOf[k]).length : 0;
		if (chunkCount > 0 && chunkLen + add + chunkOrdLen + ordAdd > limit) {
			emitChunk(chunk, index);
			index++;
			chunk = {};
			chunkLen = 2;
			chunkOrdLen = 0;
			chunkCount = 0;
			add = entry.length;
			ordAdd = hasOrder ? 11 + String(posOf[k]).length : 0;
		}
		chunk[k] = fp[k];
		chunkLen += add;
		chunkOrdLen += ordAdd;
		chunkCount++;
	}
	if (chunkCount > 0) emitChunk(chunk, index);
	return out;
}

/** Reads chunked fingerprint properties back into one map, or null when none are stored yet. */
function welcomeUnpackFingerprint(props, prefix) {
	var propPrefix = prefix || WELCOME_PEOPLE_FP_PREFIX;
	var all = props || {};
	var chunkKeys = Object.keys(all)
		.filter(function (k) { return k.indexOf(propPrefix) === 0; })
		.sort();
	if (!chunkKeys.length) return null;
	var out = {};
	var parsedAny = false;
	var ordPairs = [];
	var missingOrd = false;
	for (var i = 0; i < chunkKeys.length; i++) {
		try {
			var parsed = JSON.parse(all[chunkKeys[i]]);
			if (parsed && typeof parsed === 'object') {
				parsedAny = true;
				var chunkIds = [];
				Object.keys(parsed).forEach(function (id) {
					if (id !== '__ord' && typeof parsed[id] === 'string') {
						out[id] = parsed[id];
						chunkIds.push(id);
					}
				});
				if (Array.isArray(parsed.__ord) && parsed.__ord.length === chunkIds.length) {
					chunkIds.sort();
					for (var j = 0; j < chunkIds.length; j++) {
						ordPairs.push({ pos: parsed.__ord[j], id: chunkIds[j] });
					}
				} else if (chunkIds.length > 0) {
					missingOrd = true;
				}
			}
		} catch (_err) {
			// Skip a corrupt chunk; if nothing parses, treat as first run.
		}
	}
	if (!parsedAny) return null;
	if (!missingOrd && ordPairs.length > 0) {
		ordPairs.sort(function (a, b) { return a.pos - b.pos; });
		Object.defineProperty(out, '_order', {
			value: ordPairs.map(function (p) { return p.id; }),
			enumerable: false
		});
	}
	return out;
}

function welcomeAttachOrderRanks_(out, rawById, slotCount, order, rawIdById) {
	var ids = order && order.length ? order : Object.keys(rawById);
	if (!ids.length) return;
	var ranks = {};
	var i;
	for (var f = 0; f < slotCount; f++) {
		var seen = {};
		var items = [];
		for (i = 0; i < ids.length; i++) {
			var v = rawById[ids[i]][f];
			if (v === '-' || v === '') continue;
			var sk = welcomeSortKey_(v);
			if (sk.kind === 2) continue;
			var kid = welcomeSortKeyId_(sk);
			if (!seen[kid]) {
				seen[kid] = true;
				items.push({ key: sk, kid: kid });
			}
		}
		items.sort(function (a, b) {
			return welcomeCompareSortKeys_(a.key, b.key);
		});
		var map = {};
		var rank = 0;
		for (var j = 0; j < items.length; j++) {
			if (j === 0 || welcomeCompareSortKeys_(items[j - 1].key, items[j].key) !== 0) rank++;
			map[items[j].kid] = rank;
		}
		for (var m = 0; m < ids.length; m++) {
			var id = ids[m];
			if (!ranks[id]) ranks[id] = [];
			var cell = rawById[id][f];
			if (cell === '-') {
				ranks[id][f] = -1;
			} else {
				var ck = welcomeSortKey_(cell);
				ranks[id][f] = ck.kind === 2 ? 0 : map[welcomeSortKeyId_(ck)];
			}
		}
	}
	var idItems = [];
	var seenId = {};
	for (i = 0; i < ids.length; i++) {
		var rawId = rawIdById && Object.prototype.hasOwnProperty.call(rawIdById, ids[i]) ? rawIdById[ids[i]] : ids[i];
		var isk = welcomeSortKey_(rawId);
		if (isk.kind === 2) continue;
		var ikid = welcomeSortKeyId_(isk);
		if (!seenId[ikid]) {
			seenId[ikid] = true;
			idItems.push({ key: isk, kid: ikid });
		}
	}
	idItems.sort(function (a, b) {
		return welcomeCompareSortKeys_(a.key, b.key);
	});
	var idRankMap = {};
	var idRank = 0;
	for (var r = 0; r < idItems.length; r++) {
		if (r === 0 || welcomeCompareSortKeys_(idItems[r - 1].key, idItems[r].key) !== 0) idRank++;
		idRankMap[idItems[r].kid] = idRank;
	}
	var idRanks = {};
	for (i = 0; i < ids.length; i++) {
		var rid = ids[i];
		var rraw = rawIdById && Object.prototype.hasOwnProperty.call(rawIdById, rid) ? rawIdById[rid] : rid;
		var rsk = welcomeSortKey_(rraw);
		idRanks[rid] = rsk.kind === 2 ? 0 : idRankMap[welcomeSortKeyId_(rsk)];
	}
	Object.defineProperty(out, '_ranks', { value: ranks, enumerable: false });
	Object.defineProperty(out, '_idRanks', { value: idRanks, enumerable: false });
	Object.defineProperty(out, '_order', { value: ids.slice(), enumerable: false });
}

function welcomeRanksSorted_(ranks) {
	if (ranks.length <= 1) return true;
	var blanks = 0;
	var i;
	for (i = 0; i < ranks.length; i++) {
		if (ranks[i] === 0) blanks++;
	}
	var nonBlanks = [];
	if (blanks > 0) {
		var blanksFirst = true;
		var blanksLast = true;
		for (i = 0; i < blanks; i++) {
			if (ranks[i] !== 0) {
				blanksFirst = false;
				break;
			}
		}
		for (i = ranks.length - blanks; i < ranks.length; i++) {
			if (ranks[i] !== 0) {
				blanksLast = false;
				break;
			}
		}
		if (!blanksFirst && !blanksLast) return false;
		for (i = 0; i < ranks.length; i++) {
			if (ranks[i] !== 0) nonBlanks.push(ranks[i]);
		}
	} else {
		nonBlanks = ranks;
	}
	if (nonBlanks.length <= 1) return true;
	var asc = true;
	var desc = true;
	for (i = 1; i < nonBlanks.length; i++) {
		if (nonBlanks[i - 1] > nonBlanks[i]) asc = false;
		if (nonBlanks[i - 1] < nonBlanks[i]) desc = false;
		if (!asc && !desc) return false;
	}
	return true;
}

function welcomeMeetsMovedThreshold_(nonBlankMoved, distinctCount) {
	if (distinctCount >= WELCOME_SORT_GUARD.minDistinct) {
		return nonBlankMoved >= WELCOME_SORT_GUARD.minRows;
	}
	if (distinctCount === 2) {
		return nonBlankMoved >= WELCOME_SORT_GUARD.twoValueMinRows;
	}
	return false;
}

// 5+ moved or pasted values hold here; Dom releases holds after checking the sheet.
function welcomeIsBulkMoveHold_(nonBlankMoved) {
	return nonBlankMoved > WELCOME_SORT_GUARD.orderMaxRows;
}

/** Shared multiset + sorted-order sort detector for any fixed-slot tab fingerprint. */
function welcomeCheckTabSort_(storedFp, currentFp, slotCount) {
	if (!storedFp) return { hold: false, firstRun: true, changed: 0, anchored: 0 };
	var cur = currentFp || {};
	var curRanks = cur._ranks || null;
	var curIdRanks = cur._idRanks || null;
	var storedOrderRaw = Array.isArray(storedFp._order) ? storedFp._order : Object.keys(storedFp);
	var curOrderRaw = Array.isArray(cur._order) ? cur._order : Object.keys(cur);
	var partsByOldId = {};
	var partsByCurId = {};
	var existingOrder = [];
	var i;
	for (i = 0; i < curOrderRaw.length; i++) {
		var cid = curOrderRaw[i];
		if (!Object.prototype.hasOwnProperty.call(cur, cid) || !Object.prototype.hasOwnProperty.call(storedFp, cid)) continue;
		var cp = String(cur[cid] || '').split('.');
		var sp = String(storedFp[cid] || '').split('.');
		if (cp.length !== slotCount || sp.length !== slotCount) continue;
		partsByCurId[cid] = cp;
		partsByOldId[cid] = sp;
	}
	for (i = 0; i < storedOrderRaw.length; i++) {
		var oid = storedOrderRaw[i];
		if (partsByOldId[oid]) existingOrder.push(oid);
	}
	var pairs = [];
	var pos = 0;
	for (i = 0; i < curOrderRaw.length; i++) {
		var id = curOrderRaw[i];
		if (!partsByCurId[id]) continue;
		pairs.push({
			id: id,
			oldIdAtPos: existingOrder[pos++],
			oldParts: partsByOldId[id],
			newParts: partsByCurId[id]
		});
	}
	var anchored = pairs.length;
	var maxHeld = 0;
	var maxCandidate = 0;
	for (var f = 0; f < slotCount; f++) {
		var changedCount = 0;
		var oldCounts = {};
		var newVals = [];
		var newRanks = [];
		var changedIdx = [];
		for (i = 0; i < pairs.length; i++) {
			var oldVal = pairs[i].oldParts[f];
			var newVal = pairs[i].newParts[f];
			if (oldVal === '-' || newVal === '-' || oldVal === newVal) continue;
			changedCount++;
			var oldKey = 'h:' + oldVal;
			oldCounts[oldKey] = (oldCounts[oldKey] || 0) + 1;
			newVals.push(newVal);
			changedIdx.push(i);
			if (curRanks && curRanks[pairs[i].id]) newRanks.push(curRanks[pairs[i].id][f]);
		}
		if (!changedCount) continue;
		// Set test (blanks included): a sort reshuffles the changed rows' own
		// multiset (including blanks); Status chains and genuine edits change counts.
		var nonBlankMoved = 0;
		var distinctMoved = {};
		var distinctCount = 0;
		var sameMultiset = true;
		for (var j = 0; j < newVals.length; j++) {
			var v = newVals[j];
			var key = 'h:' + v;
			if (!oldCounts[key]) {
				sameMultiset = false;
				break;
			}
			oldCounts[key]--;
			if (v !== '') {
				nonBlankMoved++;
				if (!distinctMoved[key]) {
					distinctMoved[key] = true;
					distinctCount++;
				}
			}
		}
		if (!sameMultiset) continue;
		var changedAtPosField = 0;
		for (var fpIdx = 0; fpIdx < changedIdx.length; fpIdx++) {
			var chPos = changedIdx[fpIdx];
			var atPosF = partsByOldId[pairs[chPos].oldIdAtPos];
			if (atPosF && atPosF[f] !== pairs[chPos].newParts[f]) changedAtPosField++;
		}
		var fieldSorted = changedAtPosField >= 2 && (!curRanks || welcomeRanksSorted_(newRanks));
		if (!welcomeMeetsMovedThreshold_(nonBlankMoved, distinctCount)) {
			if (fieldSorted && nonBlankMoved > maxCandidate) maxCandidate = nonBlankMoved;
			continue;
		}
		var hasSortEvidence = welcomeIsBulkMoveHold_(nonBlankMoved) || fieldSorted;
		if (!hasSortEvidence && curRanks) {
			var allMovedId = changedIdx.every(function (p) { return pairs[p].oldIdAtPos !== pairs[p].id; });
			if (allMovedId) {
				if (curIdRanks && changedIdx.length >= WELCOME_SORT_GUARD.minDistinct) {
					var idRanksList = changedIdx.map(function (p) { return curIdRanks[pairs[p].id]; });
					if (welcomeRanksSorted_(idRanksList)) hasSortEvidence = true;
				}
				if (!hasSortEvidence) {
					for (var g = 0; g < slotCount; g++) {
						if (g === f) continue;
						var missingOther = false;
						var distinctOther = {};
						var distinctOtherCount = 0;
						var changedAtPos = 0;
						var otherRanks = [];
						for (var cIdx = 0; cIdx < changedIdx.length; cIdx++) {
							var pIdx = changedIdx[cIdx];
							var oldAtPosParts = partsByOldId[pairs[pIdx].oldIdAtPos];
							var gOld = oldAtPosParts ? oldAtPosParts[g] : '-';
							var gNew = pairs[pIdx].newParts[g];
							var gOldById = pairs[pIdx].oldParts[g];
							if (gOld === '-' || gNew === '-' || gOldById === '-') {
								missingOther = true;
								break;
							}
							if (gOld !== gNew) changedAtPos++;
							if (gNew !== '') {
								var gk = 'h:' + gNew;
								if (!distinctOther[gk]) {
									distinctOther[gk] = true;
									distinctOtherCount++;
								}
							}
							otherRanks.push(curRanks[pairs[pIdx].id] ? curRanks[pairs[pIdx].id][g] : 0);
						}
						if (
							!missingOther &&
							distinctOtherCount >= WELCOME_SORT_GUARD.minDistinct &&
							changedAtPos >= 2 &&
							welcomeRanksSorted_(otherRanks)
						) {
							hasSortEvidence = true;
							break;
						}
					}
				}
			}
		}
		if (hasSortEvidence && nonBlankMoved > maxHeld) maxHeld = nonBlankMoved;
	}
	var hold = maxHeld >= WELCOME_SORT_GUARD.minRows;
	return { hold: hold, firstRun: false, changed: hold ? maxHeld : maxCandidate, anchored: anchored };
}

/**
 * Compares the stored People fingerprint against the current read's fingerprint.
 */
function welcomeCheckPeopleSort(storedFp, currentFp) {
	return welcomeCheckTabSort_(storedFp, currentFp, 5);
}

/**
 * Compares the stored Shifts fingerprint against the current read's fingerprint.
 */
function welcomeCheckShiftsSort(storedFp, currentFp) {
	return welcomeCheckTabSort_(storedFp, currentFp, 7);
}

/* ---------- Never send twice (the Welcome and shift emails both use this) ---------- */

/*
 * A sending record is a Script Property written just before an email and deleted
 * once its chip is on the sheet: { at, mode, person, stamp, outcome }. `outcome`
 * is there only when the email is known to have gone. It holds IDs and times,
 * never a name, address, link or subject.
 */
var WELCOME_SENDING_PREFIX = 'welcomeSending:';
/** Gmail's search can lag behind a send, so an email it does not find is sent again only after this long. */
var WELCOME_SENDING_RETRY_MS = 3 * 60 * 1000;
var WELCOME_SENDING_EXPIRE_MS = 7 * 24 * 60 * 60 * 1000;
/** Gmail's clock and the script's can differ a little. */
var WELCOME_MAIL_LAG_MS = 60 * 1000;

/** One sending record from its JSON, or null when it cannot be read. */
function welcomeParseSending(raw) {
	var o;
	try {
		o = JSON.parse(raw);
	} catch (_err) {
		return null;
	}
	if (!o || typeof o.at !== 'number' || (o.mode !== 'send' && o.mode !== 'draft')) return null;
	return {
		at: o.at,
		mode: o.mode,
		person: welcomeTrim_(o.person),
		stamp: welcomeTrim_(o.stamp),
		outcome: o.outcome === 'sent' || o.outcome === 'drafted' ? o.outcome : ''
	};
}

/**
 * Sorts the stored records: `records` are those whose email is due in this run,
 * `drop` those to delete. `isDone(key)` says an email's chip is on the sheet. Its
 * record must go: clearing the chip is how a person asks for the email again.
 */
function welcomeSendingPlan(allProps, prefix, dueKeys, isDone, nowMs) {
	var out = { records: {}, drop: [] };
	Object.keys(allProps || {}).forEach(function (k) {
		if (k.indexOf(prefix) !== 0) return;
		var rec = welcomeParseSending(allProps[k]);
		if (rec && dueKeys[k]) out.records[k] = rec;
		else if (!rec || isDone(k) || nowMs - rec.at > WELCOME_SENDING_EXPIRE_MS) out.drop.push(k);
	});
	return out;
}

/** What to do about an email an earlier run started: 'finish' (write its chip), 'send', or 'wait'. */
function welcomeSendingAction(rec, gmailHasIt, nowMs) {
	if (rec.outcome) return { act: 'finish', outcome: rec.outcome, stamp: rec.stamp };
	if (gmailHasIt) return { act: 'finish', outcome: rec.mode === 'send' ? 'sent' : 'drafted', stamp: rec.stamp };
	return { act: nowMs - rec.at >= WELCOME_SENDING_RETRY_MS ? 'send' : 'wait' };
}

function welcomeNormSubject_(s) {
	return welcomeNorm_(String(s == null ? '' : s).replace(/\s+/g, ' '));
}

/** Whether a To header ("Name <address>, address") holds exactly this address. */
function welcomeMailToHas_(toHeader, address) {
	var want = welcomeNorm_(address);
	return !!want && String(toHeader == null ? '' : toHeader).split(/[,;]/).some(function (part) {
		var angle = /<([^>]+)>/.exec(part);
		return welcomeNorm_(angle ? angle[1] : part) === want;
	});
}

function welcomeMailQuery(mode, to, sinceMs) {
	return (mode === 'send' ? 'in:sent' : 'in:drafts') + ' to:' + welcomeTrim_(to) + ' after:' + Math.floor((sinceMs - WELCOME_MAIL_LAG_MS) / 1000);
}

/** Whether one Gmail message, { to, subject, dateMs, isDraft }, is the email started at `sinceMs`. */
function welcomeMailMessageMatches(msg, mode, to, subject, sinceMs) {
	return msg.isDraft === (mode === 'draft') &&
		msg.dateMs >= sinceMs - WELCOME_MAIL_LAG_MS &&
		welcomeMailToHas_(msg.to, to) &&
		welcomeNormSubject_(msg.subject) === welcomeNormSubject_(subject);
}

/**
 * A personal draft's record, a Script Property kept while Email Status says
 * Personal Email in Draft: { at, draft, thread }, Gmail's IDs and a time only.
 */
var WELCOME_PERSONAL_PREFIX = 'welcomePersonalDraft:';

/** Script Properties prefix, before a People ID, for a new draft the organizer asked for and that is not made yet. */
var WELCOME_REDRAFT_PREFIX = 'welcomeRedraft:';

/**
 * Whether a Status change asks for a new personal draft, even for someone already
 * emailed: from any other Status to a Draft Personal Welcome choice (Dom, 2026-12-28).
 * Between the two Draft choices, or to a Send Welcome choice, it does not.
 */
function welcomeAsksNewDraft(value, oldValue) {
	return welcomePersonal_(value) && !welcomePersonal_(oldValue);
}

/** Whether an Email Status cell holds Personal Email in Draft. */
function welcomeInDraft_(cellText) {
	return String(cellText == null ? '' : cellText).split(',').map(welcomeNorm_).indexOf(welcomeNorm_(WELCOME_PERSONAL_CHIP)) >= 0;
}

/**
 * Whether one message in the draft's own Gmail conversation is that draft, sent.
 * The subject may have been edited, so it is not compared; a reply from the
 * volunteer is not to the volunteer.
 */
function welcomePersonalSent(msg, to, sinceMs) {
	return !msg.isDraft && msg.dateMs >= sinceMs - WELCOME_MAIL_LAG_MS && welcomeMailToHas_(msg.to, to);
}

/** How many rows hold each ID in a grid with a header row. */
function welcomeIdCounts(grid, idCol) {
	var counts = {};
	for (var i = 1; idCol >= 0 && i < grid.length; i++) {
		var id = welcomeTrim_((grid[i] || [])[idCol]);
		if (id) counts[id] = (counts[id] || 0) + 1;
	}
	return counts;
}

/** Whether two reads of a row agree in the given 0-based columns. */
function welcomeRowsEqual(a, b, cols) {
	return !!a && !!b && cols.every(function (c) {
		return String(a[c] == null ? '' : a[c]) === String(b[c] == null ? '' : b[c]);
	});
}

/** The People columns that decide the Welcome email, 0-based. */
function welcomeCompareCols(columns, idCol, readyCol) {
	var cols = [columns.name, columns.email, columns.status, columns.link, columns.stamp, idCol];
	if (typeof readyCol === 'number' && readyCol >= 0) cols.push(readyCol);
	return cols.filter(function (c) { return c >= 0; });
}
