/**
 * One press per form on the volunteer pages (A7, 2026-12-09). After the first
 * submit of a POST form, its submit buttons are disabled and a second submit is
 * stopped, so a double press sends one request. The buttons are disabled on the
 * next tick: the browser has already read the pressed button's name and value
 * into the form data by then, so the server still sees which key was pressed.
 * Without JavaScript nothing here runs, and the server treats a repeat as
 * harmless. A page shown again from the back/forward cache, or after a
 * client-side navigation, starts with its buttons live again.
 *
 * It also shows that the press was taken (Dennis, 2026-12-12: a slow page made a
 * press look ignored). The pressed button reads "Saving…" through its
 * `data-saving` attribute, drawn by CSS so its label and size stay as they are,
 * and `onBusy` tells the page to show its "Saving" line until the next page.
 */

const SENT = 'sent';
/** What the pressed button reads while its page loads. */
export const SAVING = 'Saving…';
/** Tells the page a guarded press is on its way (true) or over (false). */
export type OnBusy = (on: boolean) => void;

/** The parts of a form and its buttons the guard reads: duck-typed, so a test can pass plain objects. */
type Btn = { type: string; disabled: boolean; tagName: string; getAttribute(n: string): string | null; setAttribute(n: string, v: string): void; removeAttribute(n: string): void };
type Form = { tagName: string; dataset: Record<string, string | undefined>; elements: ArrayLike<unknown>; getAttribute(n: string): string | null };

/** Whether a submit of this form is guarded: POST forms only (GET forms are filters and links). */
export function guarded(form: Form, submitter: { getAttribute(n: string): string | null } | null): boolean {
	const method = (submitter?.getAttribute('formmethod') ?? form.getAttribute('method') ?? 'get').toLowerCase();
	return method === 'post';
}

/** The form's submit buttons, including ones outside it that join it by `form=`. */
function submitButtons(form: Form): Btn[] {
	return Array.from(form.elements as ArrayLike<Btn>).filter((e) => e?.tagName === 'BUTTON' && e.type === 'submit');
}

/** Handles one submit event: stops a second submit, and disables the buttons after the first. */
export function onSubmit(
	event: { defaultPrevented: boolean; target: unknown; submitter?: { getAttribute(n: string): string | null } | null; preventDefault(): void },
	later: (fn: () => void) => void = (fn) => setTimeout(fn, 0),
	onBusy: OnBusy = () => {}
): void {
	if (event.defaultPrevented) return;
	const form = event.target as Form | null;
	if (form?.tagName !== 'FORM') return;
	if (!guarded(form, event.submitter ?? null)) return;
	if (form.dataset[SENT]) {
		event.preventDefault();
		return;
	}
	form.dataset[SENT] = '1';
	const pressed = event.submitter ?? null;
	later(() => {
		const buttons = submitButtons(form);
		for (const b of buttons) {
			b.disabled = true;
			b.setAttribute('aria-busy', 'true');
		}
		// The pressed button, or the form's only button when it was sent by Enter.
		const shown = buttons.find((b) => b === pressed) ?? (buttons.length === 1 ? buttons[0] : undefined);
		shown?.setAttribute('data-saving', SAVING);
		onBusy(true);
	});
}

/** Makes every guarded form on the page live again. */
export function release(root: { querySelectorAll(s: string): ArrayLike<unknown> }, onBusy: OnBusy = () => {}): void {
	for (const form of Array.from(root.querySelectorAll('form[data-sent]') as ArrayLike<Form>)) {
		delete form.dataset[SENT];
		for (const b of submitButtons(form)) {
			b.disabled = false;
			b.removeAttribute('aria-busy');
			b.removeAttribute('data-saving');
		}
	}
	onBusy(false);
}

/** Starts the guard on a document; returns the function that stops it. */
export function submitOnce(doc: Document, win: Window, onBusy: OnBusy = () => {}): () => void {
	const submit = (e: Event) => onSubmit(e as SubmitEvent, undefined, onBusy);
	const shown = (e: PageTransitionEvent) => {
		if (e.persisted) release(doc, onBusy);
	};
	doc.addEventListener('submit', submit);
	win.addEventListener('pageshow', shown);
	return () => {
		doc.removeEventListener('submit', submit);
		win.removeEventListener('pageshow', shown);
	};
}
