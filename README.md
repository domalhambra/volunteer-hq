# Volunteer HQ

Volunteer HQ is a web app that schedules volunteers. It is for an organizer who finds a spreadsheet overwhelming: one thing to do next, plain words, large type, and an Undo after every save. It replaces the Volunteer HQ workbook that one campaign uses today.

It starts as a mirror. The app reads the organizer's Google workbook every 15 minutes through the day and shows it in a clearer form. The workbook stays the place to edit until the organizer moves over. SvelteKit on Netlify, Postgres on Neon. The app sends no email and no text.

No real volunteer data may enter this repo. That covers code, specs, tests, fixtures, logs and commit messages. Every name and number in a fixture is made up.

## Run it

Use Node 22. The repo has `.nvmrc`, so `nvm use` picks it.

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env` and fill in the values. The names are listed there. Real values live in Netlify environment settings and the macOS login Keychain.

## Prove a change

```bash
npm test && npm run check && npm run build
```

All three must pass. The tests include the docs check.

## Ship it

Not set up yet. The Netlify site, the Neon database and the Google Cloud client are not made. Follow `docs/runbooks/first-deploy.md`, then `docs/runbooks/rehearse-a-workbook.md`.

## Where to go next

| You want | Read |
|---|---|
| What the app is for and how done is judged | `PROJECT_CHARTER.md` |
| The index of every document | `docs/README.md` |
| The design for version 1 | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` |
| Why a choice was made | `docs/decisions.md` |
| How to change something | `docs/changing-things.md` |
