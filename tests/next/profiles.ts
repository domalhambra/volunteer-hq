import type { Profile } from '../../src/lib/next/types';

export const MILO_PROFILE: Profile = {
	who: {
		key: 'trial:milo',
		name: 'Milo Oduya',
		href: '/next/people/trial%3Amilo',
		phone: '(303) 555-0140',
		email: 'milo@example.com'
	},
	quadrant: null,
	address: null,
	star: false,
	runner: false,
	step: 'needs_sheets',
	wards: 'Ward 4',
	canWork: 'Monday and Wednesday afternoons and evenings',
	next: [],
	waiting: 'Nothing for you to do. Omar Haddad is going to deliver 10 blank sheets to Milo Oduya by Friday, Jan 15, 10 am.',
	parts: [
		{
			id: 'steps',
			title: 'Steps and Contacts',
			summary: 'Step 3 of 8: Booked, But Needs Sheets',
			lines: [
				{ label: 'Step 1', value: 'Signed up by phone on Friday, Jan 8' },
				{ label: 'Step 2', value: 'Phone call on Saturday, Jan 9' },
				{ label: 'Step 3', value: 'Booked, waiting for blank sheets', open: true }
			]
		},
		{
			id: 'shift',
			title: 'Shift',
			summary: 'Booked for Friday, Jan 15, 10 am to 12 pm at Lakeview Library, and Friday, Jan 22, 10 am to 12 pm at Lakeview Library',
			lines: [
				{ label: 'Friday, Jan 15', value: '10 am to 12 pm at Lakeview Library' },
				{ label: 'Friday, Jan 22', value: '10 am to 12 pm at Lakeview Library' }
			]
		},
		{
			id: 'blank',
			title: 'Blank Sheets',
			summary: '2 shifts still need blank sheets',
			lines: [
				{ label: 'Friday, Jan 15', value: 'Omar Haddad is going to deliver 10 blank sheets by Friday, Jan 15, 10 am', open: true },
				{ label: 'Friday, Jan 22', value: 'Omar Haddad is going to deliver blank sheets', open: true }
			]
		},
		{
			id: 'report',
			title: 'After-Shift Report',
			summary: 'Opens when the shift on Friday, Jan 15, 10 am to 12 pm ends',
			lines: []
		},
		{
			id: 'completed',
			title: 'Completed Sheets',
			summary: 'Opens when an after-shift report is in',
			lines: []
		},
		{
			id: 'signatures',
			title: 'Signatures',
			summary: 'No signatures reported yet',
			lines: []
		},
		{
			id: 'emails',
			title: 'Emails',
			summary: '2 sent',
			lines: [
				{ label: 'Tuesday, Jan 12', value: 'Shift booked email sent' },
				{ label: 'Wednesday, Jan 13', value: 'Shift booked email sent' }
			]
		},
		{
			id: 'follow_up',
			title: 'Follow-Up Date',
			summary: 'No date set',
			lines: []
		}
	],
	notes: []
};

export const NELL_PROFILE: Profile = {
	who: {
		key: 'trial:nell',
		name: 'Nell Avery',
		href: '/next/people/trial%3Anell',
		phone: '(303) 555-0142',
		email: 'nell@example.com'
	},
	quadrant: 'NW',
	address: '214 Example Street, 00012',
	star: false,
	runner: false,
	step: 'new',
	wards: 'Wards 3 and 6',
	canWork: 'Friday evenings',
	next: [
		{
			id: 'call_new_nell',
			who: {
				key: 'trial:nell',
				name: 'Nell Avery',
				href: '/next/people/trial%3Anell',
				phone: '(303) 555-0142',
				email: 'nell@example.com'
			},
			title: 'New VHQ signup: Nell Avery',
			sub: 'Wednesday, Jan 13',
			step: 'new',
			action: 'Email or Book',
			finishes: false,
			facts: [
				{ label: 'Signed up', value: 'Wednesday, Jan 13' },
				{ label: 'First contact', value: 'Not made yet', open: true }
			],
			note: {
				text: 'I can do weekdays after 4 pm. Fridays are best.',
				from: 'Written on the signup form'
			},
			handOff: null
		}
	],
	waiting: null,
	parts: [
		{
			id: 'steps',
			title: 'Steps and Contacts',
			summary: 'Step 1 of 8: New VHQ Signup',
			lines: [
				{ label: 'Step 1', value: 'Signed up on the web form on Wednesday, Jan 13', open: true }
			]
		},
		{
			id: 'shift',
			title: 'Shift',
			summary: 'No shift booked yet',
			lines: []
		},
		{
			id: 'blank',
			title: 'Blank Sheets',
			summary: 'Opens when Nell Avery has a shift',
			lines: []
		},
		{
			id: 'report',
			title: 'After-Shift Report',
			summary: 'Opens after the first shift',
			lines: []
		},
		{
			id: 'completed',
			title: 'Completed Sheets',
			summary: 'Opens when an after-shift report is in',
			lines: []
		},
		{
			id: 'signatures',
			title: 'Signatures',
			summary: 'No signatures reported yet',
			lines: []
		},
		{
			id: 'emails',
			title: 'Emails',
			summary: 'Nothing sent yet',
			lines: []
		},
		{
			id: 'follow_up',
			title: 'Follow-Up Date',
			summary: 'No date set',
			lines: []
		}
	],
	notes: [
		{
			text: 'I can do weekdays after 4 pm. Fridays are best.',
			from: 'Written on the signup form, Wednesday, Jan 13'
		}
	]
};

export const TOVA_PROFILE: Profile = {
	who: {
		key: 'trial:tova',
		name: 'Tova Adler',
		href: '/next/people/trial%3Atova',
		phone: '(303) 555-0155',
		email: 'tova@example.com'
	},
	quadrant: 'SE',
	address: '406 Example Street, 00042',
	star: false,
	runner: false,
	step: 'sheets_coming',
	wards: 'Ward 6',
	canWork: null,
	next: [
		{
			id: 'receive_b_tova_wed13b',
			who: {
				key: 'trial:tova',
				name: 'Tova Adler',
				href: '/next/people/trial%3Atova',
				phone: '(303) 555-0155',
				email: 'tova@example.com'
			},
			title: 'Omar Haddad has Tova Adler’s completed sheets for you',
			sub: 'Tova Adler reported 38 signatures',
			step: 'sheets_coming',
			action: 'I Have the Sheets',
			finishes: true,
			facts: [
				{ label: 'Reported', value: '38 signatures' },
				{ label: 'Completed sheets', value: 'Omar Haddad has the sheets for you', open: true }
			],
			note: null,
			handOff: {
				sheets: 'completed',
				state: 'planned',
				from: 'Tova Adler',
				to: 'You',
				words: 'Omar Haddad picked up 4 completed sheets from Tova Adler on Wednesday, Jan 13.'
			}
		}
	],
	waiting: null,
	parts: [
		{
			id: 'steps',
			title: 'Steps and Contacts',
			summary: 'Step 6 of 8: Returning Sheets and Signatures to the Campaign',
			lines: [
				{ label: 'Step 1', value: 'Signed up on the web form on Saturday, Jan 9' },
				{ label: 'Step 5', value: 'Reported 38 signatures on Wednesday, Jan 13' },
				{ label: 'Step 6', value: 'Omar Haddad has completed sheets for you', open: true }
			]
		},
		{
			id: 'shift',
			title: 'Shift',
			summary: 'Completed shift on Wednesday, Jan 13, 5 pm to 7 pm at Harbor Station',
			lines: [
				{ label: 'Wednesday, Jan 13', value: '5 pm to 7 pm at Harbor Station' }
			]
		},
		{
			id: 'blank',
			title: 'Blank Sheets',
			summary: 'Tova Adler received blank sheets on Wednesday, Jan 13',
			lines: []
		},
		{
			id: 'report',
			title: 'After-Shift Report',
			summary: 'Received: 38 signatures',
			lines: [
				{ label: 'Reported', value: '38 signatures on Wednesday, Jan 13' }
			]
		},
		{
			id: 'completed',
			title: 'Completed Sheets',
			summary: 'Omar Haddad has the sheets for you',
			lines: [
				{ label: 'Carrier', value: 'Omar Haddad picked up 4 completed sheets on Wednesday, Jan 13', open: true }
			]
		},
		{
			id: 'signatures',
			title: 'Signatures',
			summary: '38 signatures reported from 1 shift',
			lines: [
				{ label: 'Wednesday, Jan 13, Harbor Station', value: 'Reported 38 signatures, counted not yet' }
			]
		},
		{
			id: 'emails',
			title: 'Emails',
			summary: '3 sent',
			lines: [
				{ label: 'Tuesday, Jan 12', value: 'Shift booked email sent' },
				{ label: 'Tuesday, Jan 12', value: 'Shift reminder email sent' },
				{ label: 'Wednesday, Jan 13', value: 'After-shift report email sent' }
			]
		},
		{
			id: 'follow_up',
			title: 'Follow-Up Date',
			summary: 'No date set',
			lines: []
		}
	],
	notes: []
};
