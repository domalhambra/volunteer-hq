// One-time backfill for the pickup link (Dom, 2026-12-06): a pickup names the booking whose
// signatures it collects, and the drop-off that brought that booking its sheets.
// Runs after the migrations in scripts/migrate.mjs, under the same gate. Safe to run again:
// it reads only pickups with no booking yet, so a linked row is never touched twice.
// A pickup is linked only when exactly one booking fits; with none or several it stays
// unlinked and the app reads it by the old date rule. Logs counts only, never a value.

/** A pickup's candidates: the person's held shifts on or before its day, after the person's previous pickup. */
const CANDIDATES = `
with p as (
	select r.id, r.org_id, r.person_key, r.date,
		(select max(o.date) from sheet_run o
			where o.org_id = r.org_id and o.person_key = r.person_key and o.kind = 'pickup' and o.id <> r.id and o.date < r.date) as after
	from sheet_run r
	where r.kind = 'pickup' and r.booking_key is null
),
cand as (
	select p.id, b.source_key as booking_key, s.date as shift_date, p.org_id, p.person_key
	from p
	join booking b on b.org_id = p.org_id and b.person_key = p.person_key and b.state in ('pencilled', 'booked', 'confirmed')
	join shift s on s.org_id = b.org_id and s.source_key = b.shift_key
	where s.date <= p.date and (p.after is null or s.date > p.after)
),
counted as (
	select p.id, count(cand.id)::int as n from p left join cand on cand.id = p.id group by p.id
)`;

const COUNTS = `${CANDIDATES}
select
	count(*) filter (where n = 1)::int as linked,
	count(*) filter (where n > 1)::int as ambiguous,
	count(*) filter (where n = 0)::int as none
from counted`;

/** The drop-off: the person's one delivery with a runner, on or before the shift's day and after the shift held before it. */
const LINK = `${CANDIDATES},
one as (
	select cand.* from cand join counted on counted.id = cand.id where counted.n = 1
),
drops as (
	select one.id, d.id as drop_id
	from one
	join sheet_run d on d.org_id = one.org_id and d.person_key = one.person_key and d.kind = 'delivery'
		and coalesce(d.flag, '') not in ('cancelled', 'cancelled-kept', 'replaced')
		and trim(coalesce(d.runner, '')) <> ''
		and d.date <= one.shift_date
		and d.date > coalesce((
			select max(s2.date) from booking b2 join shift s2 on s2.org_id = b2.org_id and s2.source_key = b2.shift_key
			where b2.org_id = one.org_id and b2.person_key = one.person_key and b2.state in ('pencilled', 'booked', 'confirmed') and s2.date < one.shift_date
		), '0001-01-01'::date)
),
drop_one as (
	select id, min(drop_id::text)::uuid as drop_id from drops group by id having count(*) = 1
)
update sheet_run r
set booking_key = one.booking_key, closes_run = drop_one.drop_id
from one left join drop_one on drop_one.id = one.id
where r.id = one.id and r.booking_key is null
returning r.id`;

/**
 * @param {(text: string) => Promise<{ rows: Record<string, unknown>[] }>} query
 * @returns {Promise<{ linked: number, ambiguous: number, none: number }>}
 */
export async function backfillPickupLinks(query) {
	const counts = (await query(COUNTS)).rows[0] ?? {};
	const linked = (await query(LINK)).rows.length;
	return { linked, ambiguous: Number(counts.ambiguous ?? 0), none: Number(counts.none ?? 0) };
}

/** @param {{ linked: number, ambiguous: number, none: number }} c */
export const backfillLine = (c) => `pickup links: ${c.linked} linked, ${c.ambiguous} ambiguous, ${c.none} none`;
