import {describe, expect, it, vi} from 'vitest';
import {notifyMailWs} from '../src/websocket/notify.js';

describe('mail websocket notifications', () => {
	it('includes safe message context and notifies the member plus all-mail hub', async () => {
		const notify = vi.fn().mockResolvedValue(undefined);
		const waitUntil = vi.fn(promise => promise);
		const env = {ws: {getByName: vi.fn(() => ({notify}))}};

		notifyMailWs(env, {waitUntil}, {
			emailId: 22,
			accountId: 4,
			userId: 7,
			subject: 'Customer needs help',
			sendEmail: 'customer@example.com',
		});
		await waitUntil.mock.calls[0][0];

		expect(env.ws.getByName).toHaveBeenCalledWith('7');
		expect(env.ws.getByName).toHaveBeenCalledWith('all-email');
		expect(notify).toHaveBeenCalledWith(expect.objectContaining({
			type: 'new_message', subject: 'Customer needs help', sender: 'customer@example.com'
		}));
	});
});
