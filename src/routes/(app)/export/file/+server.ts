import type { RequestHandler } from './$types';
import { getDb } from '../../../../lib/server/db/client';
import { organizer } from '../../../../lib/server/app/guard';
import { exportWorkbook } from '../../../../lib/server/app/exportBook';
import { todayIn } from '../../../../lib/schedule/dates';

export const GET: RequestHandler = async (event) => {
	const { org } = organizer(event);
	const file = await exportWorkbook(getDb(), org.id, org.time_zone);
	return new Response(new Uint8Array(file), {
		headers: {
			'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'content-disposition': `attachment; filename="volunteer-hq-${todayIn(org.time_zone)}.xlsx"`,
			'cache-control': 'no-store'
		}
	});
};
