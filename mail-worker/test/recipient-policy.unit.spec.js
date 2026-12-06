import {describe, expect, it} from 'vitest';
import {allRecipientsAreInternal, recipientEnvelope} from '../src/utils/recipient-policy.js';

const domain = address => String(address).split('@').pop();

describe('recipient policy', () => {
	it('counts to, cc and bcc recipients in one envelope', () => {
		expect(recipientEnvelope(['to@xpass.net'], ['cc@xpass.net'], ['bcc@xpass.net'])).toEqual([
			'to@xpass.net', 'cc@xpass.net', 'bcc@xpass.net'
		]);
	});

	it('does not treat external cc or bcc as internal mail', () => {
		expect(allRecipientsAreInternal(
			['to@getxpass.net'], ['outside@example.com'], [], ['@getxpass.net'], domain
		)).toBe(false);
		expect(allRecipientsAreInternal(
			['to@getxpass.net'], [], ['hidden@example.com'], ['@getxpass.net'], domain
		)).toBe(false);
	});

	it('accepts a fully internal envelope', () => {
		expect(allRecipientsAreInternal(
			['to@getxpass.net'], ['cc@getxpass.net'], ['bcc@getxpass.net'], ['@getxpass.net'], domain
		)).toBe(true);
	});
});
