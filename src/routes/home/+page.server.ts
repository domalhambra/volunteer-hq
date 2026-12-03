import type { PageServerLoad } from './$types';
import { requireMember } from '../../lib/server/auth/google';

export const load: PageServerLoad = (event) => {
	const { member, org } = requireMember(event);
	return { orgName: org.name, role: member.role };
};
