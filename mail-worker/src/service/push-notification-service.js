import {buildPushPayload} from '@block65/webcrypto-web-push';

function vapidConfig(env) {
	const publicKey = String(env?.VAPID_PUBLIC_KEY || '').trim();
	const privateKey = String(env?.VAPID_PRIVATE_KEY || '').trim();
	const subject = String(env?.VAPID_SUBJECT || 'mailto:support@getxpass.net').trim();
	return {publicKey, privateKey, subject, configured: Boolean(publicKey && privateKey && subject)};
}

async function removeSubscription(env, endpoint) {
	await env.db.prepare(`DELETE FROM push_subscription WHERE endpoint = ?`).bind(endpoint).run();
}

export function pushPublicConfig(env) {
	const config = vapidConfig(env);
	return {configured: config.configured, publicKey: config.configured ? config.publicKey : ''};
}

export async function savePushSubscription(env, userId, subscription, userAgent = '') {
	const endpoint = String(subscription?.endpoint || '').trim();
	const p256dh = String(subscription?.keys?.p256dh || '').trim();
	const auth = String(subscription?.keys?.auth || '').trim();
	if (!endpoint.startsWith('https://') || !p256dh || !auth) throw new Error('Invalid push subscription.');
	await env.db.prepare(`
		INSERT INTO push_subscription (user_id, endpoint, expiration_time, p256dh, auth, user_agent, update_time)
		VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, expiration_time = excluded.expiration_time,
		p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, update_time = CURRENT_TIMESTAMP
	`).bind(userId, endpoint, subscription.expirationTime ?? null, p256dh, auth, String(userAgent).slice(0, 500)).run();
}

export async function deletePushSubscription(env, userId, endpoint) {
	await env.db.prepare(`DELETE FROM push_subscription WHERE user_id = ? AND endpoint = ?`).bind(userId, endpoint).run();
}

export async function sendMailPush(env, emailRow) {
	const userId = Number(emailRow?.userId || emailRow?.user_id || 0);
	if (!userId) return;
	return sendPushNotification(env, userId, {
		title: 'New mail in XPass HQ',
		body: [emailRow?.sendEmail || emailRow?.send_email, emailRow?.subject].filter(Boolean).join(' — ') || 'A new message has arrived.',
		url: '/email',
		tag: `mail-${emailRow?.emailId || emailRow?.email_id || Date.now()}`,
	});
}

export async function sendPushNotification(env, userId, notification) {
	const config = vapidConfig(env);
	if (!userId || !config.configured) return;
	const rows = await env.db.prepare(`SELECT endpoint, expiration_time, p256dh, auth FROM push_subscription WHERE user_id = ?`).bind(userId).all();
	const payload = JSON.stringify(notification);
	await Promise.allSettled((rows.results || []).map(async row => {
		const subscription = {endpoint: row.endpoint, expirationTime: row.expiration_time, keys: {p256dh: row.p256dh, auth: row.auth}};
		try {
			const request = await buildPushPayload({data: payload, options: {ttl: 86400, urgency: 'high', topic: String(notification?.tag || 'xpass-alert').slice(0, 32)}}, subscription, config);
			const response = await fetch(subscription.endpoint, request);
			if (response.status === 404 || response.status === 410) await removeSubscription(env, subscription.endpoint);
		} catch (error) {
			console.error('mail push failed', error?.message || error);
		}
	}));
}

export function queueMailPush(env, ctx, emailRow) {
	const task = sendMailPush(env, emailRow).catch(error => console.error('mail push failed', error?.message || error));
	if (ctx?.waitUntil) ctx.waitUntil(task);
	else void task;
}
