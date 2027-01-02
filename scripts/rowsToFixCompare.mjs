/**
 * Compares the app's Rows to fix with the workbook's Needs Attention tab, for
 * the rules both have. Reads only. Prints tabs, row numbers and rule names,
 * never a cell's words.
 *
 *   WORKBOOK_ID=... GOOGLE_SERVICE_ACCOUNT_JSON=... node scripts/rowsToFixCompare.mjs
 *
 * Exit 0 when the two agree, 1 when a row is on one list only, 2 when it could not read.
 */
import { pathToFileURL } from 'node:url';

/**
 * One line for each rule both sides have: the tab, the app's kinds, and how Needs
 * Attention words it. `appWider`: the app lists more on purpose. It lists two
 * bookings whose times overlap; Needs Attention, two at the very same time.
 */
export const SHARED_RULES = [
	{ tab: 'Shifts', rule: 'date', kinds: ['no-date', 'date-as-text', 'date-unreadable'], words: /\bNo date\b|Date is typed as text/ },
	{ tab: 'Shifts', rule: 'time', kinds: ['time-unreadable'], words: /No start time|End is filled in but Start|End isn't after Start/ },
	{ tab: 'Shifts', rule: 'place', kinds: ['unknown-place', 'event-other-day'], words: /\bNo place\b|Place isn't on Places|event isn't on this date/ },
	{ tab: 'Shifts', rule: 'volunteer', kinds: ['unknown-person'], words: /Name isn't on People/ },
	{ tab: 'Shifts', rule: 'booked twice', kinds: ['double-booked'], words: /Booked twice/, appWider: true },
	{ tab: 'Shifts', rule: 'sheets link', kinds: ['unknown-stack'], words: /hidden link to Sheet log is broken/ },
	{ tab: 'People', rule: 'phone', kinds: ['short-phone'], words: /Phone isn't 10 digits/ },
	{ tab: 'Places', rule: 'exact copy', kinds: ['same-name-twice'], words: /Same place, days and times/ },
	{ tab: 'Places', rule: 'no date', kinds: ['no-date'], words: /ticked but no date/ },
	{ tab: 'Places', rule: 'date as text', kinds: ['date-as-text', 'date-unreadable'], words: /Date is typed as text/ },
	{ tab: 'Places', rule: 'type', kinds: ['unknown-type'], words: /No Type/ },
	{ tab: 'Sheet log', rule: 'circulator', kinds: ['unknown-person'], words: /Name isn't on People/ },
	{ tab: 'Sheet log', rule: 'date as text', kinds: ['date-as-text', 'date-unreadable'], words: /A date is typed as text/ },
	{ tab: 'Sheet log', rule: 'ID twice', kinds: ['same-id-twice'], words: /ID is on more than one row/ }
];

/**
 * @param {{ tab: string; row: number; kind: string }[]} problems the app's list
 * @param {unknown[][]} attention Needs Attention's rows: Tab, Row, Who or what, Date, Problem
 */
export function compareRowsToFix(problems, attention) {
	const app = new Set();
	const sheet = new Set();
	/** @type {Record<string, number>} */
	const appOnlyRules = {};
	/** @type {Record<string, number>} */
	const sheetOnlyRules = {};
	for (const p of problems) {
		const shared = SHARED_RULES.find((s) => s.tab === p.tab && s.kinds.includes(p.kind));
		if (shared) app.add(`${p.tab} row ${p.row}: ${shared.rule}`);
		else appOnlyRules[`${p.tab}, ${p.kind}`] = (appOnlyRules[`${p.tab}, ${p.kind}`] ?? 0) + 1;
	}
	for (const [tab, row, , , words] of attention) {
		const shared = SHARED_RULES.filter((s) => s.tab === tab && s.words.test(String(words ?? '')));
		for (const s of shared) sheet.add(`${tab} row ${row}: ${s.rule}`);
		if (!shared.length && tab && Number(row) > 0) sheetOnlyRules[String(tab)] = (sheetOnlyRules[String(tab)] ?? 0) + 1;
	}
	const wider = (/** @type {string} */ x) => SHARED_RULES.some((s) => s.appWider && x.startsWith(`${s.tab} row `) && x.endsWith(`: ${s.rule}`));
	const alone = [...app].filter((x) => !sheet.has(x));
	return {
		both: [...app].filter((x) => sheet.has(x)),
		onlyApp: alone.filter((x) => !wider(x)),
		expected: alone.filter(wider),
		onlySheet: [...sheet].filter((x) => !app.has(x)),
		appOnlyRules,
		sheetOnlyRules
	};
}

async function main() {
	const id = process.env.WORKBOOK_ID;
	if (!id) throw new Error('WORKBOOK_ID is not set');
	const { createServer } = await import('vite');
	const { JWT } = await import('google-auth-library');
	const vite = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
	try {
		const { fetchWorkbook, SCOPE } = await vite.ssrLoadModule('/src/lib/server/mirror/fetch.ts');
		const { readWorkbook } = await vite.ssrLoadModule('/src/lib/workbook/read.ts');
		const key = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '{}');
		const auth = new JWT({ email: key.client_email, key: key.private_key, scopes: [SCOPE] });
		const url = `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${encodeURIComponent("'Needs Attention'!A4:E")}`;
		const [fetched, tab] = await Promise.all([fetchWorkbook(id), auth.request({ url })]);
		if (!fetched.ok) throw new Error(`the workbook could not be read: ${fetched.kind}`);
		const read = readWorkbook(fetched.workbook);
		if (!read.ok) throw new Error('the workbook is missing a tab or a heading');
		const attention = /** @type {{ values?: unknown[][] }} */ (tab.data).values ?? [];
		if (attention.some((r) => /^#(REF|N\/A|ERROR|VALUE|NAME)/.test(String(r[0])))) throw new Error('Needs Attention shows an error');
		const r = compareRowsToFix(read.problems, attention);
		const show = (/** @type {string} */ title, /** @type {string[]} */ list) => console.log(`${title}: ${list.length}${list.map((x) => `\n  ${x}`).join('')}`);
		show('On both lists', r.both);
		show('Only in the app', r.onlyApp);
		show('Only on Needs Attention', r.onlySheet);
		show('Only in the app, on purpose', r.expected);
		console.log('Rules only the app has:', r.appOnlyRules);
		console.log('Rows under rules only Needs Attention has:', r.sheetOnlyRules);
		return r.onlyApp.length + r.onlySheet.length ? 1 : 0;
	} finally {
		await vite.close();
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().then((code) => process.exit(code), (e) => { console.error(`Could not compare: ${e.message}`); process.exit(2); });
}
