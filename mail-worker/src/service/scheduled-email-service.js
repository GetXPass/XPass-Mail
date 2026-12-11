import BizError from '../error/biz-error';
import emailService from './email-service';
import sharedMailboxService from './shared-mailbox-service';

const MAX_PAYLOAD_BYTES = 1_500_000;
const validStatuses = new Set(['queued', 'sending', 'sent', 'failed', 'cancelled']);

function normalizeDate(value) {
	const date = new Date(value);
	if (!value || Number.isNaN(date.getTime())) throw new BizError('Choose a valid send date and time.', 400);
	if (date.getTime() < Date.now() + 30_000) throw new BizError('Scheduled time must be at least 30 seconds from now.', 400);
	if (date.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) throw new BizError('Scheduled time must be within one year.', 400);
	return date.toISOString().replace('T', ' ').replace('Z', '');
}

function recipientsOf(payload) {
	return [...(payload.receiveEmail || []), ...(payload.ccEmail || []), ...(payload.bccEmail || [])]
		.map(value => String(value || '').trim().toLowerCase()).filter(Boolean);
}

async function assertSender(c, userId, accountId) {
	const account = await c.env.db.prepare(
		`SELECT account_id, user_id, email FROM account WHERE account_id = ? AND is_del = 0 AND status = 0`
	).bind(accountId).first();
	if (!account) throw new BizError('Sender account is not available.', 400);
	if (Number(account.user_id) !== Number(userId)) {
		await sharedMailboxService.assertAccess(c, userId, accountId, 'send');
	}
	return account;
}

function serializePayload(payload) {
	const value = JSON.stringify(payload);
	if (new TextEncoder().encode(value).length > MAX_PAYLOAD_BYTES) {
		throw new BizError('This scheduled message is too large. Remove large attachments and try again.', 400);
	}
	return value;
}

const scheduledEmailService = {
	async get(c, userId, id) {
		const row = await c.env.db.prepare(`
			SELECT id, account_id, subject, recipients, payload, timezone, scheduled_at, status,
				last_error, attempt_count, create_time, update_time, sent_at
			FROM scheduled_email WHERE id = ? AND user_id = ?
		`).bind(id, userId).first();
		if (!row) throw new BizError('Scheduled message was not found.', 404);
		return {
			...row,
			recipients: JSON.parse(row.recipients || '[]'),
			message: JSON.parse(row.payload || '{}')
		};
	},

	async list(c, userId, status = '') {
		const params = [userId];
		let sql = `SELECT id, account_id, subject, recipients, timezone, scheduled_at, status, last_error,
			attempt_count, create_time, update_time, sent_at FROM scheduled_email WHERE user_id = ?`;
		if (status && validStatuses.has(status)) { sql += ' AND status = ?'; params.push(status); }
		sql += ' ORDER BY scheduled_at ASC, id ASC LIMIT 200';
		const { results } = await c.env.db.prepare(sql).bind(...params).all();
		return (results || []).map(row => ({ ...row, recipients: JSON.parse(row.recipients || '[]') }));
	},

	async create(c, userId, body) {
		const payload = body.message || body.payload || {};
		const accountId = Number(payload.accountId);
		await assertSender(c, userId, accountId);
		const recipients = recipientsOf(payload);
		if (!recipients.length) throw new BizError('Add at least one recipient.', 400);
		const scheduledAt = normalizeDate(body.scheduledAt || body.scheduled_at);
		const timezone = String(body.timezone || 'Africa/Nairobi').slice(0, 80);
		const serialized = serializePayload(payload);
		const { meta } = await c.env.db.prepare(`
			INSERT INTO scheduled_email
				(user_id, account_id, subject, recipients, payload, timezone, scheduled_at, status)
			VALUES (?, ?, ?, ?, ?, ?, ?, 'queued')
		`).bind(userId, accountId, String(payload.subject || ''), JSON.stringify(recipients), serialized, timezone, scheduledAt).run();
		return { id: meta.last_row_id, scheduledAt, timezone };
	},

	async update(c, userId, id, body) {
		const row = await c.env.db.prepare(
			`SELECT * FROM scheduled_email WHERE id = ? AND user_id = ? AND status IN ('queued','failed')`
		).bind(id, userId).first();
		if (!row) throw new BizError('Scheduled message is no longer editable.', 409);
		const payload = body.message || body.payload || JSON.parse(row.payload);
		const accountId = Number(payload.accountId || row.account_id);
		await assertSender(c, userId, accountId);
		const recipients = recipientsOf(payload);
		if (!recipients.length) throw new BizError('Add at least one recipient.', 400);
		const scheduledAt = body.scheduledAt || body.scheduled_at ? normalizeDate(body.scheduledAt || body.scheduled_at) : row.scheduled_at;
		const timezone = String(body.timezone || row.timezone || 'Africa/Nairobi').slice(0, 80);
		await c.env.db.prepare(`
			UPDATE scheduled_email SET account_id = ?, subject = ?, recipients = ?, payload = ?, timezone = ?,
				scheduled_at = ?, status = 'queued', last_error = '', update_time = CURRENT_TIMESTAMP
			WHERE id = ? AND user_id = ?
		`).bind(accountId, String(payload.subject || ''), JSON.stringify(recipients), serializePayload(payload), timezone, scheduledAt, id, userId).run();
		return { id: Number(id), scheduledAt, timezone };
	},

	async cancel(c, userId, id) {
		const update = await c.env.db.prepare(`
			UPDATE scheduled_email SET status = 'cancelled', update_time = CURRENT_TIMESTAMP
			WHERE id = ? AND user_id = ? AND status IN ('queued','failed')
		`).bind(id, userId).run();
		if (!update?.meta?.changes) throw new BizError('Scheduled message is no longer cancellable.', 409);
	},

	async processDue(env, origin = 'https://mail.getxpass.net') {
		const { results } = await env.db.prepare(`
			SELECT * FROM scheduled_email
			WHERE status = 'queued' AND scheduled_at <= CURRENT_TIMESTAMP
			ORDER BY scheduled_at ASC LIMIT 20
		`).all();
		for (const row of results || []) {
			const claimed = await env.db.prepare(`
				UPDATE scheduled_email SET status = 'sending', attempt_count = attempt_count + 1, update_time = CURRENT_TIMESTAMP
				WHERE id = ? AND status = 'queued'
			`).bind(row.id).run();
			if (!claimed?.meta?.changes) continue;
			try {
				const user = await env.db.prepare(
					`SELECT user_id FROM user WHERE user_id = ? AND status = 0 AND COALESCE(is_del,0) = 0`
				).bind(row.user_id).first();
				if (!user) throw new Error('The scheduling member is no longer active.');
				await emailService.send({ env, req: { url: origin } }, JSON.parse(row.payload), row.user_id);
				await env.db.prepare(`
					UPDATE scheduled_email SET status = 'sent', sent_at = CURRENT_TIMESTAMP,
						last_error = '', update_time = CURRENT_TIMESTAMP WHERE id = ?
				`).bind(row.id).run();
			} catch (error) {
				const retry = Number(row.attempt_count || 0) + 1 < 3;
				await env.db.prepare(`
					UPDATE scheduled_email SET status = ?, last_error = ?, update_time = CURRENT_TIMESTAMP WHERE id = ?
				`).bind(retry ? 'queued' : 'failed', String(error?.message || 'Send failed').slice(0, 500), row.id).run();
			}
		}
		return { processed: (results || []).length };
	}
};

export default scheduledEmailService;
