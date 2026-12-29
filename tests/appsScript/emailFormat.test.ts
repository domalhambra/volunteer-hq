import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';
import { LINK_RE, renderTemplate } from '../../src/lib/schedule/templates';

/* The email formatter in apps-script/welcome/Core.js, run in Node. Made-up values only. */

const CORE = readFileSync('apps-script/welcome/Core.js', 'utf8');

type FormatterCore = {
	emailFormat(
		template: string,
		valueOf: (name: string) => string | undefined
	): { text: string; html: string };
	emailStripMarks(text: string): string;
	emailHeldLine_(line: string): boolean;
	fillWelcome(subject: string, body: string, person: { name: string; link: string }): { subject: string; body: string; html: string };
	EMAIL_TYPED_LINK_RE_: RegExp;
};

function load(): FormatterCore {
	const ctx = vm.createContext({ console: { log: () => {} } });
	vm.runInContext(CORE, ctx, { filename: 'Core.js' });
	return ctx as unknown as FormatterCore;
}

const core = load();

describe('emailFormat', () => {
	test('bold', () => {
		const out = core.emailFormat('Hi **there**.', () => undefined);
		expect(out).toEqual({
			text: 'Hi there.',
			html: '<p>Hi <strong>there</strong>.</p>'
		});
	});

	test('italic at word edges', () => {
		const out = core.emailFormat('See _this_, now and (_that_).', () => undefined);
		expect(out).toEqual({
			text: 'See this, now and (that).',
			html: '<p>See <em>this</em>, now and (<em>that</em>).</p>'
		});
	});

	test('underscore inside a word stays', () => {
		const out = core.emailFormat('first_name and snake_case', () => undefined);
		expect(out).toEqual({
			text: 'first_name and snake_case',
			html: '<p>first_name and snake_case</p>'
		});
	});

	test('bullets make one ul with li items and text keeps - lines', () => {
		const out = core.emailFormat('- Bring water\n- Wear comfortable shoes\n- Smile **often**', () => undefined);
		expect(out).toEqual({
			text: '- Bring water\n- Wear comfortable shoes\n- Smile often',
			html: '<ul><li>Bring water</li><li>Wear comfortable shoes</li><li>Smile <strong>often</strong></li></ul>'
		});
	});

	test('escapes render literal star and underscore', () => {
		const out = core.emailFormat('5 \\* 3 and \\_x\\_', () => undefined);
		expect(out).toEqual({
			text: '5 * 3 and _x_',
			html: '<p>5 * 3 and _x_</p>'
		});
	});

	test('link with underscores or stars stays intact in text and wraps in a href in html', () => {
		const out = core.emailFormat(
			'Form: https://forms.gle/a_b_c and query https://example.com/x?y=**z**.',
			() => undefined
		);
		expect(out).toEqual({
			text: 'Form: https://forms.gle/a_b_c and query https://example.com/x?y=**z**.',
			html:
				'<p>Form: <a href="https://forms.gle/a_b_c">https://forms.gle/a_b_c</a> and query ' +
				'<a href="https://example.com/x?y=**z**">https://example.com/x?y=**z**</a>.</p>'
		});
	});

	test('bolded or italicised links keep closing marks outside the href and format the link', () => {
		expect(core.emailFormat('Tap **https://forms.gle/abc_def** now', () => undefined)).toEqual({
			text: 'Tap https://forms.gle/abc_def now',
			html: '<p>Tap <strong><a href="https://forms.gle/abc_def">https://forms.gle/abc_def</a></strong> now</p>'
		});
		expect(core.emailFormat('See _https://x.com/a_ ok', () => undefined)).toEqual({
			text: 'See https://x.com/a ok',
			html: '<p>See <em><a href="https://x.com/a">https://x.com/a</a></em> ok</p>'
		});
		expect(core.emailFormat('(_https://x.com/a_) and **https://x.com/b**.', () => undefined)).toEqual({
			text: '(https://x.com/a) and https://x.com/b.',
			html:
				'<p>(<em><a href="https://x.com/a">https://x.com/a</a></em>) and ' +
				'<strong><a href="https://x.com/b">https://x.com/b</a></strong>.</p>'
		});
		expect(core.emailFormat('_**https://x.com/a**_', () => undefined)).toEqual({
			text: 'https://x.com/a',
			html: '<p><em><strong><a href="https://x.com/a">https://x.com/a</a></strong></em></p>'
		});
	});

	test('link fill-ins starting with http:// or https:// become escaped anchors; other values stay escaped text', () => {
		const vals: Record<string, string> = {
			'your link': 'https://volunteer.example.org/v/abc_def',
			'report link': 'http://volunteer.example.org/v/abc_def/report?x=1&y="2"',
			'form link': 'volunteer.example.org/v/no_scheme_<tag>',
			'first name': 'https://not-a-link-fill-in.example.org'
		};
		const out = core.emailFormat(
			'Hi {first name}, tap {your link} or {report link} or {form link}.',
			(n) => vals[n]
		);
		expect(out).toEqual({
			text:
				'Hi https://not-a-link-fill-in.example.org, tap https://volunteer.example.org/v/abc_def or ' +
				'http://volunteer.example.org/v/abc_def/report?x=1&y="2" or volunteer.example.org/v/no_scheme_<tag>.',
			html:
				'<p>Hi https://not-a-link-fill-in.example.org, tap ' +
				'<a href="https://volunteer.example.org/v/abc_def">https://volunteer.example.org/v/abc_def</a> or ' +
				'<a href="http://volunteer.example.org/v/abc_def/report?x=1&amp;y=&quot;2&quot;">http://volunteer.example.org/v/abc_def/report?x=1&amp;y="2"</a> or ' +
				'volunteer.example.org/v/no_scheme_&lt;tag&gt;.</p>'
		});
	});

	test('email with underscores or stars stays unchanged and unformatted', () => {
		const out = core.emailFormat('Write first_last@example.com or a*b@example.com.', () => undefined);
		expect(out).toEqual({
			text: 'Write first_last@example.com or a*b@example.com.',
			html: '<p>Write first_last@example.com or a*b@example.com.</p>'
		});
	});

	test('fill-ins go in last, normalized, unknown becomes empty, and html-escaped without formatting', () => {
		const seen: string[] = [];
		const out = core.emailFormat('Hi { First Name } and {unknown}', (name) => {
			seen.push(name);
			return name === 'first name' ? 'A*B <Co> & Sons' : undefined;
		});
		expect(seen).toEqual(['first name', 'unknown']);
		expect(out).toEqual({
			text: 'Hi A*B <Co> & Sons and ',
			html: '<p>Hi A*B &lt;Co&gt; &amp; Sons and </p>'
		});
	});

	test('multi-line fill-in inside a paragraph and inside a bullet uses br in the same element', () => {
		const para = core.emailFormat('Your shift:\n{shift}', (n) => (n === 'shift' ? 'Sat\n1 to 3 pm' : undefined));
		expect(para).toEqual({
			text: 'Your shift:\nSat\n1 to 3 pm',
			html: '<p>Your shift:<br>Sat<br>1 to 3 pm</p>'
		});

		const bullet = core.emailFormat('- {shift}\n- Bring a pen', (n) => (n === 'shift' ? 'Sat\n1 to 3 pm' : undefined));
		expect(bullet).toEqual({
			text: '- Sat\n1 to 3 pm\n- Bring a pen',
			html: '<ul><li>Sat<br>1 to 3 pm</li><li>Bring a pen</li></ul>'
		});
	});

	test('blank lines make paragraphs and paragraph before bullets splits cleanly', () => {
		const out = core.emailFormat('Hi there.\n\nBefore your shift:\n- One\n- Two\n\nThanks,\nGroup', () => undefined);
		expect(out).toEqual({
			text: 'Hi there.\n\nBefore your shift:\n- One\n- Two\n\nThanks,\nGroup',
			html: '<p>Hi there.</p>\n<p>Before your shift:</p>\n<ul><li>One</li><li>Two</li></ul>\n<p>Thanks,<br>Group</p>'
		});
	});

	test('stray single star stays', () => {
		const out = core.emailFormat('a * b', () => undefined);
		expect(out).toEqual({
			text: 'a * b',
			html: '<p>a * b</p>'
		});
	});

	test('edge cases: empty, multiple spans, non-word-edge underscores, escaped chars inside marks, and & in links', () => {
		expect(core.emailFormat('', () => undefined)).toEqual({ text: '', html: '' });
		expect(core.emailFormat('**a** and **b**; _one_ _two_; _a_ _b_; _my snake_case_', () => undefined)).toEqual({
			text: 'a and b; one two; a b; my snake_case',
			html: '<p><strong>a</strong> and <strong>b</strong>; <em>one</em> <em>two</em>; <em>a</em> <em>b</em>; <em>my snake_case</em></p>'
		});
		expect(core.emailFormat('__keep__ a_b_ _a_b a _b', () => undefined)).toEqual({
			text: '__keep__ a_b_ _a_b a _b',
			html: '<p>__keep__ a_b_ _a_b a _b</p>'
		});
		expect(core.emailFormat('**5 \\* 3** and _a \\_b\\_ c_', () => undefined)).toEqual({
			text: '5 * 3 and a _b_ c',
			html: '<p><strong>5 * 3</strong> and <em>a _b_ c</em></p>'
		});
		expect(core.emailFormat('https://example.com/a?x=1&y=**z**', () => undefined)).toEqual({
			text: 'https://example.com/a?x=1&y=**z**',
			html: '<p><a href="https://example.com/a?x=1&amp;y=**z**">https://example.com/a?x=1&amp;y=**z**</a></p>'
		});
	});
});

describe('emailStripMarks', () => {
	test('strips bold, word-edge italics, and escapes while preserving links, emails, fill-ins, and snake_case', () => {
		expect(
			core.emailStripMarks(
				'Hi **{first name}**, _please_ check snake_case 5 \\* 3 \\_x\\_ https://forms.gle/a_b_c first_last@example.com'
			)
		).toBe('Hi {first name}, please check snake_case 5 * 3 _x_ https://forms.gle/a_b_c first_last@example.com');
	});
});

describe('typed links, [words](address)', () => {
	const none = () => undefined;
	const PAGE = 'https://volunteer.example.org/v/abc_def';
	const vals = (n: string) => ({ 'your link': PAGE, 'first name': 'Jo_an *<b>*', place: 'Fixture Park' })[n];

	test('a web address becomes a link on the words, and the plain copy shows both', () => {
		expect(core.emailFormat('Please [pick a shift](https://example.org/a_b?x=1&y=2).', none)).toEqual({
			text: 'Please pick a shift (https://example.org/a_b?x=1&y=2).',
			html: '<p>Please <a href="https://example.org/a_b?x=1&amp;y=2">pick a shift</a>.</p>'
		});
	});

	test('https:// may be left off', () => {
		expect(core.emailFormat('[Pick a shift](bit.ly/made-up)', none)).toEqual({
			text: 'Pick a shift (bit.ly/made-up)',
			html: '<p><a href="https://bit.ly/made-up">Pick a shift</a></p>'
		});
	});

	test('an email address opens a new email, with or without mailto:', () => {
		for (const to of ['first_last@example.com', 'mailto:first_last@example.com']) {
			expect(core.emailFormat(`[Email us](${to})`, none)).toEqual({
				text: 'Email us (first_last@example.com)',
				html: '<p><a href="mailto:first_last@example.com">Email us</a></p>'
			});
		}
	});

	test('a link fill-in works as the address, and other fill-ins work in the words', () => {
		expect(core.emailFormat('[Your page, {first name}]({ Your Link })', vals)).toEqual({
			text: `Your page, Jo_an *<b>* (${PAGE})`,
			html: `<p><a href="${PAGE}">Your page, Jo_an *&lt;b&gt;*</a></p>`
		});
		expect(core.emailFormat('[Your page]({your link})', () => 'volunteer.example.org/v/abc').html).toBe(
			'<p><a href="https://volunteer.example.org/v/abc">Your page</a></p>'
		);
	});

	test('a fill-in value that is not an address never becomes a link', () => {
		expect(core.emailFormat('[Your page]({your link})', () => 'javascript:alert(1)').html).toBe('<p>Your page</p>');
		expect(core.emailFormat('[Your page]({your link})', none)).toEqual({ text: 'Your page', html: '<p>Your page</p>' });
	});

	test('bold and italics work around the link and in its words', () => {
		const a = '<a href="https://x.org">';
		expect(core.emailFormat('**[Go](x.org)**', none)).toEqual({ text: 'Go (x.org)', html: `<p><strong>${a}Go</a></strong></p>` });
		expect(core.emailFormat('_[Go](x.org)_', none)).toEqual({ text: 'Go (x.org)', html: `<p><em>${a}Go</a></em></p>` });
		expect(core.emailFormat('[**Go** _now_](x.org)', none)).toEqual({
			text: 'Go now (x.org)',
			html: `<p>${a}<strong>Go</strong> <em>now</em></a></p>`
		});
		expect(core.emailFormat('**[Go** on](x.org)', none).html).toBe(`<p>**${a}Go** on</a></p>`);
	});

	test('several on a line, in a bullet, next to a bare address, and with round brackets in the address', () => {
		expect(core.emailFormat('- [A](a.org) or [B](https://b.org/x_(y)), not https://c.org.', none)).toEqual({
			text: '- A (a.org) or B (https://b.org/x_(y)), not https://c.org.',
			html:
				'<ul><li><a href="https://a.org">A</a> or <a href="https://b.org/x_(y)">B</a>, not ' +
				'<a href="https://c.org">https://c.org</a>.</li></ul>'
		});
	});

	test('an address as its own words is written once, and never holds a link in a link', () => {
		expect(core.emailFormat('[https://x.org](https://x.org/)', none)).toEqual({
			text: 'https://x.org/',
			html: '<p><a href="https://x.org/">https://x.org</a></p>'
		});
		expect(core.emailFormat('[a@b.org](a@b.org)', none).html).toBe('<p><a href="mailto:a@b.org">a@b.org</a></p>');
	});

	test('a subject keeps the words only', () => {
		expect(core.emailStripMarks('**Now**: [pick a shift](x.org), {first name}')).toBe('Now: pick a shift, {first name}');
	});

	test('a line with only typed links goes out; a note, or a link that is not finished, holds its line', () => {
		for (const line of ['[Go](x.org)', 'See [a](x.org) and [b]({report link}).', 'No brackets']) {
			expect(core.emailHeldLine_(line), line).toBe(false);
		}
		for (const line of [
			'[note]',
			'[Go](x.org) [note]',
			'[Lea: add [this](x.org) later]',
			'[Go] (x.org)',
			'[Go]()',
			'[Go](soon)',
			'[Go](htps://x.org)',
			'[Go](https://x.org/a?b=[c])',
			'[Go](javascript:alert)',
			'[Go]({first name})',
			'[ ](x.org)'
		]) {
			expect(core.emailHeldLine_(line), line).toBe(true);
		}
	});

	test('the app has the same pattern and writes the same plain text', () => {
		expect(LINK_RE.source).toBe(core.EMAIL_TYPED_LINK_RE_.source);
		expect(LINK_RE.flags).toBe(core.EMAIL_TYPED_LINK_RE_.flags);
		const subject = '[Hi](x.org) **{first name}**';
		const body =
			'Hi {first name}.\n[note]\n[Go] (x.org)\n**[Your _page_]({your link})** or [x.org](https://x.org)\n' +
			'- [Email us](mailto:a_b@example.com), [**5 \\* 3**](bit.ly/a_b)\nLast https://c.org/_x_.';
		const app = renderTemplate({ subject, body }, { 'first name': 'Sam', 'your link': PAGE })!;
		const ours = core.fillWelcome(subject, body, { name: 'Sam Rivera', link: PAGE });
		expect({ subject: ours.subject, body: ours.body }).toEqual({ subject: app.subject, body: app.body });
		expect(ours.subject).toBe('Hi Sam');
		expect(ours.body).toBe(
			`Hi Sam.\nYour page (${PAGE}) or https://x.org\n- Email us (a_b@example.com), 5 * 3 (bit.ly/a_b)\nLast https://c.org/_x_.`
		);
	});
});
