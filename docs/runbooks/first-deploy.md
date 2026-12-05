# First deploy

Status: current

Use this runbook once, to put Volunteer HQ on the internet for the first time. Nobody has followed it yet. It makes four accounts' worth of settings: Neon, Google Cloud, Netlify and the address. It ends with a signed-in check.

Read first: `architecture.md` section "Delivery" and `.env.example`.

## Rules

- Never write a secret in a file. Never paste a secret in chat.
- A secret lives in two places only: Netlify environment settings and the macOS login Keychain.
- After each paste of a secret, clear the clipboard: copy something harmless.
- The app reads the workbook with a read-only scope. Nothing here lets the app write to a sheet.

## What you need

- A Mac with Node 22 (run `nvm use`) and a clone of this repo.
- A Google account that owns the Google Cloud project.
- A Neon account and a Netlify account.
- Your Google address. It goes in `OPERATOR_EMAILS`.

## The six values

Four of the six are secrets and live in Keychain. `OPERATOR_EMAILS` and `ORIGIN` are not secrets: type them.

| Name | Where it comes from | In Keychain as |
|---|---|---|
| `DATABASE_URL` | Part 1, Neon pooled connection string | `vhq-database-url` |
| `GOOGLE_CLIENT_ID` | Part 2, OAuth client | `vhq-google-client-id` |
| `GOOGLE_CLIENT_SECRET` | Part 2, OAuth client | `vhq-google-client-secret` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Part 2, service account key, the whole JSON | `vhq-service-account-json` |
| `OPERATOR_EMAILS` | Your Google address. Use commas between more than one. | Not a secret |
| `ORIGIN` | Part 0, the address, such as `https://volunteers.plateworks.org` | Not a secret |

One more Keychain item, `vhq-database-url-direct`, holds Neon's direct connection string. Part 3 sets it in Netlify's production context, where the build uses it to run the migrations. Part 4's Mac command is the fallback.

### Adding a Keychain item

In Keychain Access, select "File", then "New Password Item". The form has three fields:

- **Keychain Item Name**: the name in the table, such as `vhq-database-url`. The commands in this runbook find the item by this name.
- **Account Name**: type `volunteer-hq`. Keychain needs a value here; the commands do not read it.
- **Password**: paste the secret.

Then clear the clipboard: copy something harmless.

## Part 0. Pick the address

1. Pick a `plateworks.org` subdomain. Write it as a full address with `https://` and no slash at the end. This is `ORIGIN`.
2. Keep it. Parts 2 and 3 use it exactly as written.

## Part 1. Neon

1. Sign in to Neon. Make a project. Name it `volunteer-hq`.
2. Keep the default database. Note its name.
3. Open the connection details. Turn on "Pooled connection".
4. Copy the connection string. It starts with `postgresql://`, and its host has `-pooler` in it.
5. Add a Keychain item named `vhq-database-url` (see "Adding a Keychain item"). Paste the string as the password. Clear the clipboard.
6. Turn off "Pooled connection". Copy the string again. This is the direct connection: its host has no `-pooler`.
7. Add a Keychain item named `vhq-database-url-direct`. Paste the string as the password. Clear the clipboard.

Why two strings: the app uses the pooled one, which suits many short connections. The migrations change the schema, and Neon advises a direct connection for that. The pooler runs in transaction mode, which can refuse some statements a migration tool may send. Nobody has run these migrations through the pooler, so the migrations use the direct string.

## Part 2. Google Cloud

### The project

1. Open Google Cloud console. Make one project. Name it `volunteer-hq`.
2. Select the project.

### The Sheets API

1. Open "APIs and services", then "Library".
2. Search for "Google Sheets API". Open it.
3. Select "Enable".

### The sign-in screen

1. Open "APIs and services", then "OAuth consent screen".
2. Choose the audience "External". Fill in the app name and your address.
3. Add the scopes `openid` and `email`. Add no other scope.
4. Save.
5. If Google shows "Testing", add your address as a test user. Publish the app before real organizers sign in.

### The sign-in client

1. Open "APIs and services", then "Credentials".
2. Select "Create credentials", then "OAuth client ID".
3. Choose the type "Web application".
4. Under "Authorized redirect URIs", add `{ORIGIN}/sign-in/callback`. Replace `{ORIGIN}` with your address from Part 0.
5. Create the client.
6. Copy the client ID into a Keychain item named `vhq-google-client-id`. Clear the clipboard.
7. Copy the client secret into a Keychain item named `vhq-google-client-secret`. Clear the clipboard.

### The service account

1. Open "IAM and admin", then "Service accounts".
2. Select "Create service account". Name it `volunteer-hq-reader`.
3. Grant it no roles. Skip the role step.
4. Open the new account. Open "Keys".
5. Select "Add key", then "Create new key", then "JSON".
6. A JSON file downloads. Open it. Copy the whole content, braces included.
7. Add a Keychain item named `vhq-service-account-json`. Paste the whole JSON as the password, as it is. It may be one line or several lines: the app parses both. Clear the clipboard.
8. Note the `client_email` in the file. It ends in `.iam.gserviceaccount.com`. The connect screen in the app shows it later, so organizers can share their workbook with it.
9. Delete the key file from Downloads. Empty the Trash.

## Part 3. Netlify

1. Sign in to Netlify. Select "Add new project", then "Import an existing project".
2. Choose GitHub. Choose the GitHub repo named `volunteer-hq`, under the account `domalhambra`.
3. Set the branch to deploy to `main`. Netlify reads the build command and Node 22 from `netlify.toml`.
4. Open "Project configuration", then "Environment variables".
5. Add each of the six values from the table above. Leave out quotes.
   - For the four secrets, read each one from Keychain (open the item, select "Show password", copy it), paste it in, then clear the clipboard before the next one.
   - Type `OPERATOR_EMAILS` and `ORIGIN`. They are not in Keychain.
   - Add `DATABASE_URL_DIRECT` from `vhq-database-url-direct`, in the production context only. The app does not read it; the build uses it to run the migrations.
6. Add the custom domain from Part 0. Follow Netlify's DNS step for `plateworks.org`.
7. Wait for the certificate. Open `ORIGIN` in a browser. The home page loads over https.

## Part 4. Run the migrations

The production build now runs the migrations before `vite build` (`scripts/migrate.mjs`), using `DATABASE_URL_DIRECT` from Part 3. Other Netlify contexts, such as deploy previews, skip them. A production build with no database address fails, and the deploy does not go live. Nothing in this part is needed when Part 3 is done.

The Mac command below is the fallback. Run it on the Mac, from the repo root. It reads the direct connection string from Keychain and writes it to no file. `MIGRATE=1` is needed off Netlify; without it the script skips.

```bash
nvm use
npm install
MIGRATE=1 DATABASE_URL="$(security find-generic-password -s vhq-database-url-direct -w)" node scripts/migrate.mjs
```

The script connects with `@neondatabase/serverless` over a websocket and prints one line, such as `migrations: 18 applied, 0 already there`. It never prints the address. The migrations come from the folder `drizzle/`.

## Part 5. Deploy and check the schedule

1. In Netlify, open "Deploys". Select "Trigger deploy", then "Deploy project without cache".
2. Wait for "Published".
3. Open "Logs", then "Functions". Find `read-workbooks`.
4. Check that it shows the schedule `*/15 0-4,11-23 * * *`, which means every 15 minutes from 6 am to midnight Eastern.
5. If the function is missing, read the deploy log for the error. Fix it before you go on.

## Part 6. Record the property

This step is outside this repo. In Plateworks OS, open `00-09 System/01 Docs/properties.md`. Add a row for this property: the host, the redirects and the repo `volunteer-hq`.

## Check

1. Open `ORIGIN` in a browser. Select "Sign in with Google".
2. Sign in with an address in `OPERATOR_EMAILS`.
3. The app opens `/admin`. If your address is also a member of a group, the app opens `/home` instead. Open `/admin` by hand.
4. Select "Create group" and make the first group. Give it a name and a time zone such as America/New_York.
5. Check that the group appears in the list on `/admin`.

If the sign-in fails, check these in order:

1. `ORIGIN` matches the address in the browser, letter for letter.
2. The redirect in the OAuth client is `{ORIGIN}/sign-in/callback`.
3. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are the pair from the same client.

If `/admin` answers "Not found", your address is not in `OPERATOR_EMAILS`. Add it in Netlify. Deploy again.

## After this

Add the organizer on `/admin` with "Add person". Then follow `rehearse-a-workbook.md` before any real workbook is connected.
