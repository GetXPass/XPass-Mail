import { describe, expect, it } from 'vitest';
import verifyUtils from '../src/utils/verify-utils.js';
import { parseEmailAddressList } from '../src/utils/email-address-list.js';

describe('parseEmailAddressList', () => {
	it('normalizes and deduplicates array recipients', () => {
		const result = parseEmailAddressList([
			' Person@Example.com ',
			'person@example.com',
			'other@example.com',
		], verifyUtils.isEmail);

		expect(result).toEqual({
			addresses: ['person@example.com', 'other@example.com'],
			invalid: null,
		});
	});

	it('accepts comma and semicolon separated recipient strings', () => {
		const result = parseEmailAddressList(
			'first@example.com; second@example.com,third@example.com',
			verifyUtils.isEmail,
		);

		expect(result.addresses).toEqual([
			'first@example.com',
			'second@example.com',
			'third@example.com',
		]);
		expect(result.invalid).toBeNull();
	});

	it('returns the invalid address without keeping a partial list', () => {
		const result = parseEmailAddressList(
			['valid@example.com', 'not-an-email', 'later@example.com'],
			verifyUtils.isEmail,
		);

		expect(result).toEqual({ addresses: [], invalid: 'not-an-email' });
	});

	it('treats an omitted optional recipient list as empty', () => {
		expect(parseEmailAddressList(undefined, verifyUtils.isEmail)).toEqual({
			addresses: [],
			invalid: null,
		});
	});
});
