import {describe, expect, it, vi} from 'vitest';
import {resolveScope} from '../src/service/scope-service.js';

function context(row, admin = 'admin@example.com') {
	return {
		env: {
			admin,
			db: {
				prepare: vi.fn(() => ({bind: vi.fn(() => ({first: vi.fn().mockResolvedValue(row)}))}))
			}
		}
	};
}

describe('record scope resolution', () => {
	it.each(['rodney@getxpass.net', 'admin@getxpass.net', 'lemaron@getxpass.net'])(
		'gives control account %s company scope despite stale stored scope',
		async email => expect(await resolveScope(context({email, user_scope: 'own', role_scope: 'own'}), 1)).toBe('company')
	);

	it('keeps the ordinary member scope policy', async () => {
		expect(await resolveScope(context({email: 'member@getxpass.net', user_scope: null, role_scope: 'team'}), 2)).toBe('team');
	});
});
