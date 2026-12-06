import {describe, expect, it} from 'vitest';
import {pushPublicConfig, savePushSubscription} from '../src/service/push-notification-service.js';

describe('mail push notification configuration', () => {
	it('never exposes the private VAPID key', () => {
		const config = pushPublicConfig({
			VAPID_PUBLIC_KEY: 'public-value',
			VAPID_PRIVATE_KEY: 'private-value',
			VAPID_SUBJECT: 'mailto:support@getxpass.net'
		});
		expect(config).toEqual({configured: true, publicKey: 'public-value'});
		expect(JSON.stringify(config)).not.toContain('private-value');
	});

	it('rejects malformed subscriptions before touching the database', async () => {
		await expect(savePushSubscription({}, 7, {
			endpoint: 'http://insecure.example.test',
			keys: {p256dh: 'key', auth: 'auth'}
		})).rejects.toThrow('Invalid push subscription.');
	});
});
