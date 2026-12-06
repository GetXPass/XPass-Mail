import { describe, expect, it } from 'vitest';
import { mailboxSummary } from '../src/service/shared-mailbox-service.js';

describe('mailboxSummary', () => {
	it('binds both the member and mailbox when calculating assigned counts', async () => {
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
												account_id: 42,
												email: 'support@getxpass.net',
												display_name: 'Support Mail',
												mailbox_type: 'shared',
												permissions: 'view',
											}],
										};
									},
									async first() {
										return { fresh: 1, mine: 1, open: 1, total: 1 };
									},
								};
							},
						};
					},
				},
			},
		};

		const result = await mailboxSummary(c, 7);

		expect(calls).toHaveLength(2);
		expect(calls[0].values).toEqual([7, 7]);
		expect(calls[1].values).toEqual([7, 42]);
		expect(result[0].counts.mine).toBe(1);
	});
});
