-- The "A spot opened up" email went on 2026-12-10, and its one-use ask links with it.
-- token.kind and booking.state are text columns whose allowed words live in schema.ts
-- (no Postgres enum type), so dropping a word is a data change: no type to replace.
DELETE FROM "token" WHERE "kind" = 'ask';--> statement-breakpoint
-- The Pencil-in lapse went on 2026-12-09: a lapsed booking reads as declined (its Shifts row was cleared, as for a no).
UPDATE "booking" SET "state" = 'declined' WHERE "state" = 'lapsed';--> statement-breakpoint
-- Unused since Shifts Caller went on 2026-12-09 (always blank).
ALTER TABLE "booking" DROP COLUMN "deliverer";
