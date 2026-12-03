/**
 * The one guard for a form-posted "back" path. It accepts a same-origin
 * relative path and returns `fallback` for anything else.
 *
 * Browsers read a backslash as a slash, so `/\example.org` lands on
 * `//example.org`. A tab or newline anywhere is stripped by the URL parser,
 * so `/<tab>/example.org` does the same. Both are refused here.
 */
const CONTROL = /[\u0000-\u001f\u007f]/;
const PROBE = 'http://x.invalid';

export function safeBack(raw: unknown, fallback: string): string {
	if (typeof raw !== 'string') return fallback;
	if (raw[0] !== '/') return fallback;
	if (raw[1] === '/' || raw[1] === '\\') return fallback;
	if (raw.includes('\\') || CONTROL.test(raw)) return fallback;
	try {
		if (new URL(raw, PROBE).origin !== PROBE) return fallback;
	} catch {
		return fallback;
	}
	return raw;
}
