import {afterEach, describe, expect, it, vi} from 'vitest';
import jwtUtils from '../src/utils/jwt-utils.js';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('JWT verification', () => {
	it.each([undefined, null, '', 'undefined', 'null'])('rejects a missing token (%s) without logging an error', async token => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});

		await expect(jwtUtils.verifyToken({env: {jwt_secret: 'test'}}, token)).resolves.toBeNull();
		expect(log).not.toHaveBeenCalled();
	});
});
