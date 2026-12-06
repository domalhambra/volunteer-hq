#!/bin/bash
# usage: next.sh N  -> writes brief, prints BASE
cd /home/user/volunteer-hq
S=/root/.claude/plugins/synced/ad05e431-84b9-4d7e-ab09-15e084331534_5f6b8e61-ac4c-4515-b7b4-95d92078a3db/6ba53849-2ee0-4cf0-957e-31c122ea1dd1/skills/subagent-driven-development
bash $S/scripts/task-brief $PWD/docs/superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md $1
B=$(git rev-parse --short HEAD); echo "BASE $B"; echo "Task $1: dispatched (BASE $B)" >> .superpowers/sdd/2026-12-05-sheets-at-sign-up-and-after-event-report/progress.md
