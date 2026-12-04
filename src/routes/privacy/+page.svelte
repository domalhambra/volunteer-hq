<svelte:head>
	<title>Privacy | Volunteer HQ</title>
</svelte:head>

<main class="wrap narrow">
	<h1>Privacy</h1>
	<p class="quiet">Last changed December 4, 2026</p>

	<p>
		Volunteer HQ is run by Dom Alhambra. It helps a campaign's organizers schedule volunteers. This
		page says what it keeps, why, and how to have it deleted. Questions go to
		<a href="mailto:badwaterguidance@gmail.com">badwaterguidance@gmail.com</a>.
	</p>

	<h2>What it keeps</h2>
	<ul>
		<li>
			<strong>Organizers and viewers:</strong> the Google email address used to sign in, and the
			group and role it belongs to.
		</li>
		<li>
			<strong>Volunteers:</strong> what the organizer's workbook holds or a volunteer types into a
			sign-up page: name, email, phone, availability, shifts, places, notes and answers to sign-up
			questions.
		</li>
		<li>
			<strong>History:</strong> a record of each change made in the app, so a change can be undone.
		</li>
	</ul>

	<h2>Google sign-in</h2>
	<p>
		Signing in with Google gives the app one thing: your email address, and whether Google has
		checked it. The app uses it only to see whether you have been added to a group. It does not see
		your password, contacts, mail or files.
	</p>
	<p>
		Volunteer HQ's use of information received from Google APIs follows the
		<a href="https://developers.google.com/terms/api-services-user-data-policy"
			>Google API Services User Data Policy</a
		>, including the Limited Use requirements. Google user data is never sold, never used for
		advertising, and never shared except as this page describes.
	</p>

	<h2>The organizer's workbook</h2>
	<p>
		An organizer can connect a Google Sheet. The app reads it through its own Google account, which
		the organizer adds to that one file, and copies the rows into its database. While the group
		syncs, it writes changes back to rows in that same file. It never opens any other file.
	</p>

	<h2>Cookies</h2>
	<p>
		The app sets only the cookies it needs: ones that keep you signed in for up to 30 days, two
		that last only while you sign in, and one that shows the note after a change. There are no
		advertising or tracking cookies and no analytics.
	</p>

	<h2>Who else handles it</h2>
	<ul>
		<li><strong>Netlify</strong> runs the website.</li>
		<li><strong>Neon</strong> hosts the database.</li>
		<li><strong>Google</strong> provides sign-in and the organizer's workbook.</li>
	</ul>
	<p>
		Each handles the data only to provide that service. Nothing is sold or shared with anyone else.
		The app sends no email and no text messages.
	</p>

	<h2>How long it is kept</h2>
	<ul>
		<li>A sign-in lasts 30 days or until you sign out.</li>
		<li>
			When an organizer stops reading a workbook, the copied rows are deleted from the app. Records
			of each read are deleted after 7 days.
		</li>
		<li>Everything else is kept while the group uses the app, and deleted on request.</li>
	</ul>

	<h2>Seeing or deleting your information</h2>
	<p>
		To see what the app holds about you, correct it or have it deleted, write to
		<a href="mailto:badwaterguidance@gmail.com">badwaterguidance@gmail.com</a>. You will get an
		answer within 30 days. A volunteer can also ask the organizer, who can change or remove a row.
		You can remove the app's access to your Google account at any time from
		<a href="https://myaccount.google.com/permissions">your Google account's connections</a>.
	</p>

	<h2>Changes</h2>
	<p>A change to this page is shown by the date at the top.</p>

	<p><a href="/terms">Terms</a> · <a href="/">Volunteer HQ</a></p>
</main>
