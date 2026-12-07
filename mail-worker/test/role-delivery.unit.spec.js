import { describe, expect, it } from 'vitest';
import roleService from '../src/service/role-service.js';

describe('recipient role delivery policy', () => {
	it('returns the flat role fields consumed by internal email delivery', async () => {
		const calls = [];
		const c = {
			env: {
				db: {
					prepare(sql) {
						return {
							bind(...values) {
								calls.push({ sql, values });
								return {
									async all() {
										return {
											results: [{
												user_id: 17,
												ban_email: '',
												avail_domain: 'getxpass.net',
												data_scope: 'company',
											}],
										};
									},
								};
							},
						};
					},
				},
			},
		};

		const rows = await roleService.selectByUserIds(c, [17]);

		expect(calls[0].values).toEqual([17]);
		expect(rows).toEqual([{
			userId: 17,
			banEmail: '',
			availDomain: 'getxpass.net',
			dataScope: 'company',
		}]);
		expect(roleService.hasAvailDomainPerm(rows[0].availDomain, 'lemaron@getxpass.net')).toBe(true);
	});
});
