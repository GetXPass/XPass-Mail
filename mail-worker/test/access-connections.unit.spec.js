import {describe, expect, it} from 'vitest';
import {pathToResourcePerm} from '../src/security/security.js';
import connectionService from '../src/service/connection-service.js';
import {isControlEmail} from '../src/service/perm-service.js';

describe('XPass access and integration readiness', () => {
	it('separates each WhatsApp action permission', () => {
		expect(pathToResourcePerm('/whatsapp/conversations', ['whatsapp:query'], 'query')).toBe(true);
		expect(pathToResourcePerm('/whatsapp/send', ['whatsapp:query'], 'add')).toBe(false);
		expect(pathToResourcePerm('/whatsapp/send', ['whatsapp:send'], 'add')).toBe(true);
		expect(pathToResourcePerm('/whatsapp/conversations/4/assign', ['whatsapp:send'], 'edit')).toBe(false);
		expect(pathToResourcePerm('/whatsapp/conversations/4/assign', ['whatsapp:assign'], 'edit')).toBe(true);
		expect(pathToResourcePerm('/whatsapp/conversations/4/state', ['whatsapp:manage'], 'edit')).toBe(true);
		expect(pathToResourcePerm('/whatsapp/conversations/4/state', ['whatsapp:assign'], 'edit')).toBe(false);
	});

	it('recognizes every protected XPass control account case-insensitively', () => {
		expect(isControlEmail({}, 'Lemaron@GetXPass.Net')).toBe(true);
		expect(isControlEmail({admin: 'owner@example.com'}, 'owner@example.com')).toBe(true);
		expect(isControlEmail({}, 'member@getxpass.net')).toBe(false);
	});

	it('reports managed providers from deployment configuration without exposing secrets', () => {
		const whatsapp = connectionService.find('whatsapp');
		const push = connectionService.find('push_notifications');
		const reacher = connectionService.find('email_verification');
		const env = {
			WHATSAPP_ACCESS_TOKEN: 'wa-access-value-91', WHATSAPP_APP_SECRET: 'wa-app-value-92',
			WHATSAPP_VERIFY_TOKEN: 'wa-verify-value-93', WHATSAPP_PHONE_NUMBER_ID: '123456789',
			VAPID_PUBLIC_KEY: 'vapid-public-value-94', VAPID_PRIVATE_KEY: 'vapid-private-value-95', VAPID_SUBJECT: 'mailto:support@getxpass.net',
			REACHER_URL: 'https://reacher.internal'
		};
		const c = {env};
		const items = [whatsapp, push, reacher].map(def => connectionService.toPublic(c, def, null));
		expect(items.every(item => item.status === 'connected')).toBe(true);
		const publicPayload = JSON.stringify(items);
		for (const privateValue of ['wa-access-value-91', 'wa-app-value-92', 'wa-verify-value-93', 'vapid-public-value-94', 'vapid-private-value-95']) {
			expect(publicPayload).not.toContain(privateValue);
		}
	});
});
