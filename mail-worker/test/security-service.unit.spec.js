import {afterEach, describe, expect, it, vi} from 'vitest';
import securityService from '../src/service/security-service.js';

function context(initialRow, beforeUpdate) {
	const row = {...initialRow};
	const updates = [];

	return {
		row,
		updates,
		env: {
			db: {
				prepare(sql) {
					return {
						bind(...values) {
							if (sql.trimStart().startsWith('SELECT')) {
								return {first: async () => ({...row})};
							}

							return {
								run: async () => {
									updates.push(values);
									beforeUpdate?.(row, values);
									const [encrypted, userId, previousSecret] = values;
									if (
										row.user_id === userId
										&& Number(row.mfa_enabled) === 0
										&& (row.mfa_secret_enc ?? null) === previousSecret
									) {
										row.mfa_secret_enc = encrypted;
										return {meta: {changes: 1}};
									}
									return {meta: {changes: 0}};
								}
							};
						}
					};
				}
			}
		}
	};
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('authenticator enrollment', () => {
	it('returns the same pending secret after a setup retry', async () => {
		const c = context({user_id: 17, mfa_enabled: 0, mfa_secret_enc: null});
		vi.spyOn(securityService, 'encrypt').mockImplementation(async (_context, secret) => `encrypted:${secret}`);
		vi.spyOn(securityService, 'decrypt').mockImplementation(async (_context, value) => value?.slice(10) || null);

		const first = await securityService.beginEnrolment(c, 17, 'admin@example.com');
		const retry = await securityService.beginEnrolment(c, 17, 'admin@example.com');

		expect(retry).toEqual(first);
		expect(c.updates).toHaveLength(1);
	});

	it('returns the winning pending secret when concurrent setup writes race', async () => {
		const c = context(
			{user_id: 17, mfa_enabled: 0, mfa_secret_enc: null},
			row => { row.mfa_secret_enc = 'encrypted:winning-secret'; }
		);
		vi.spyOn(securityService, 'encrypt').mockResolvedValue('encrypted:losing-secret');
		vi.spyOn(securityService, 'decrypt').mockImplementation(async (_context, value) => value?.slice(10) || null);

		const result = await securityService.beginEnrolment(c, 17, 'admin@example.com');

		expect(result.secret).toBe('winning-secret');
		expect(c.row.mfa_secret_enc).toBe('encrypted:winning-secret');
	});

	it('does not replace an authenticator that is already enrolled', async () => {
		const c = context({user_id: 17, mfa_enabled: 1, mfa_secret_enc: 'encrypted:active-secret'});

		await expect(securityService.beginEnrolment(c, 17, 'admin@example.com'))
			.rejects.toThrow('An authenticator is already enrolled.');

		expect(c.updates).toHaveLength(0);
	});
});
