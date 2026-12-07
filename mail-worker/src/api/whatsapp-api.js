import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import BizError from '../error/biz-error';
import {
	processWebhook,
	sendWhatsAppText,
	validWebhookSignature,
	verifyTokenFor,
	whatsappStatus
} from '../service/whatsapp-service.js';
import permService from '../service/perm-service';
import {sendPushNotification} from '../service/push-notification-service.js';

const normalizeTags = (value) => [...new Set((Array.isArray(value) ? value : [])
	.map(tag => String(tag || '').trim().slice(0, 30))
	.filter(Boolean))].slice(0, 12);

const parseTags = (value) => {
	try { return normalizeTags(JSON.parse(value || '[]')); } catch { return []; }
};

async function loadConversation(c, id) {
	const row = await c.env.db.prepare(`
		SELECT wc.*, u.display_name AS assignee_name, u.email AS assignee_email,
			cc.name AS crm_contact_name
		FROM whatsapp_conversations wc
		LEFT JOIN user u ON u.user_id = wc.assigned_to
		LEFT JOIN crm_contacts cc ON cc.id = wc.crm_contact_id AND cc.is_del = 0
		WHERE wc.id = ? AND wc.is_del = 0
	`).bind(id).first();
	if (!row) throw new BizError('Conversation not found.', 404);
	return {...row, tags: parseTags(row.tags)};
}

app.get('/whatsapp/webhook', c => {
	const q = c.req.query();
	if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === verifyTokenFor(c.env)) {
		return c.text(q['hub.challenge'] || '');
	}
	return c.text('Verification failed', 403);
});

app.post('/whatsapp/webhook', async c => {
	const raw = await c.req.text();
	if (!await validWebhookSignature(raw, c.req.header('x-hub-signature-256'), c.env.WHATSAPP_APP_SECRET)) {
		return c.text('Invalid signature', 401);
	}
	let payload;
	try { payload = JSON.parse(raw); } catch { return c.text('Invalid payload', 400); }

	const incoming = await processWebhook(c.env, payload);
	if (incoming.length) {
		const item = incoming[0];
		const realtime = {
			type: 'new_whatsapp', count: incoming.length,
			contact: item.contactName || item.from, body: item.body,
			conversationId: item.conversationId
		};
		if (c.env.ws) {
			c.executionCtx.waitUntil(c.env.ws.getByName('all-email').notify(realtime)
				.catch(error => console.error('WhatsApp websocket notify failed', error)));
		}
		const notify = async () => {
			const users = await c.env.db.prepare(
				`SELECT user_id FROM user WHERE COALESCE(is_del,0)=0 AND COALESCE(status,0)=0`
			).all();
			for (const user of users.results || []) {
				const keys = await permService.userPermKeys(c, user.user_id);
				if (!keys.includes('whatsapp:query') && !keys.includes('*')) continue;
				if (c.env.ws) await c.env.ws.getByName(String(user.user_id)).notify(realtime);
				const eventKey = `whatsapp:${item.metaMessageId}`;
				const existing = await c.env.db.prepare(
					`SELECT id FROM notifications WHERE user_id = ? AND event_key = ? LIMIT 1`
				).bind(user.user_id, eventKey).first();
				if (!existing) {
					await c.env.db.prepare(`
						INSERT INTO notifications (user_id,type,title,body,link,event_key,create_time)
						VALUES (?,'whatsapp','New WhatsApp message',?,'/whatsapp',?,CURRENT_TIMESTAMP)
					`).bind(user.user_id, `${item.contactName || item.from}: ${item.body}`, eventKey).run();
				}
				await sendPushNotification(c.env, user.user_id, {
					title: 'New WhatsApp message', body: `${item.contactName || item.from} — ${item.body}`,
					url: `/whatsapp?conversation=${item.conversationId}`, tag: `wa-${item.metaMessageId}`
				});
			}
		};
		c.executionCtx.waitUntil(notify().catch(error => console.error('WhatsApp notification failed', error)));
	}
	return c.text('EVENT_RECEIVED');
});

app.get('/whatsapp/status', c => c.json(result.ok(whatsappStatus(c.env, c.req.url))));

app.get('/whatsapp/assignees', async c => {
	const rows = await c.env.db.prepare(`
		SELECT user_id, display_name, username, email, avatar_key
		FROM user WHERE COALESCE(is_del,0)=0 AND COALESCE(status,0)=0
		ORDER BY COALESCE(display_name,email) COLLATE NOCASE
	`).all();
	return c.json(result.ok(rows.results || []));
});

app.get('/whatsapp/conversations', async c => {
	const page = Math.max(1, Number(c.req.query('page') || 1));
	const pageSize = Math.min(100, Math.max(1, Number(c.req.query('pageSize') || 50)));
	const status = String(c.req.query('status') || '').trim();
	const assigned = String(c.req.query('assigned') || '').trim();
	const search = String(c.req.query('q') || '').trim();
	const actorId = userContext.getUserId(c);
	const clauses = ['wc.is_del = 0'];
	const params = [];
	if (['open', 'closed'].includes(status)) { clauses.push('wc.status = ?'); params.push(status); }
	if (assigned === 'me') { clauses.push('wc.assigned_to = ?'); params.push(actorId); }
	else if (assigned === 'unassigned') clauses.push('wc.assigned_to IS NULL');
	if (search) {
		clauses.push('(wc.contact_name LIKE ? OR wc.contact_phone LIKE ? OR wc.last_message LIKE ?)');
		params.push(`%${search}%`, `%${search}%`, `%${search}%`);
	}
	const where = clauses.join(' AND ');
	const count = await c.env.db.prepare(`SELECT COUNT(*) AS cnt FROM whatsapp_conversations wc WHERE ${where}`)
		.bind(...params).first();
	const rows = await c.env.db.prepare(`
		SELECT wc.*, u.display_name AS assignee_name, u.email AS assignee_email,
			cc.name AS crm_contact_name
		FROM whatsapp_conversations wc
		LEFT JOIN user u ON u.user_id = wc.assigned_to
		LEFT JOIN crm_contacts cc ON cc.id = wc.crm_contact_id AND cc.is_del = 0
		WHERE ${where}
		ORDER BY wc.last_message_at DESC, wc.id DESC LIMIT ? OFFSET ?
	`).bind(...params, pageSize, (page - 1) * pageSize).all();
	const list = (rows.results || []).map(row => ({...row, tags: parseTags(row.tags)}));
	return c.json(result.ok({list, total: Number(count?.cnt || 0)}));
});

app.get('/whatsapp/messages/:conversationId', async c => {
	const id = Number(c.req.param('conversationId'));
	const conversation = await loadConversation(c, id);
	const rows = await c.env.db.prepare(
		`SELECT * FROM whatsapp_messages WHERE conversation_id = ? AND is_del = 0 ORDER BY create_time ASC,id ASC`
	).bind(id).all();
	await c.env.db.prepare(
		`UPDATE whatsapp_conversations SET unread_count = 0,update_time=CURRENT_TIMESTAMP WHERE id = ?`
	).bind(id).run();
	return c.json(result.ok({conversation, list: rows.results || []}));
});

app.put('/whatsapp/conversations/:id/assign', async c => {
	const id = Number(c.req.param('id'));
	await loadConversation(c, id);
	const body = await c.req.json().catch(() => ({}));
	const assigneeId = body.assigned_to === null || body.assigned_to === '' ? null : Number(body.assigned_to);
	if (assigneeId) {
		const assignee = await c.env.db.prepare(
			`SELECT user_id FROM user WHERE user_id = ? AND COALESCE(is_del,0)=0 AND COALESCE(status,0)=0`
		).bind(assigneeId).first();
		if (!assignee) throw new BizError('Choose an active XPass team member.', 400);
	}
	await c.env.db.prepare(
		`UPDATE whatsapp_conversations SET assigned_to = ?, update_time=CURRENT_TIMESTAMP WHERE id = ?`
	).bind(assigneeId, id).run();
	return c.json(result.ok(await loadConversation(c, id)));
});

app.put('/whatsapp/conversations/:id/state', async c => {
	const id = Number(c.req.param('id'));
	await loadConversation(c, id);
	const body = await c.req.json().catch(() => ({}));
	const status = String(body.status || '').trim();
	if (!['open', 'closed'].includes(status)) throw new BizError('Status must be open or closed.', 400);
	await c.env.db.prepare(
		`UPDATE whatsapp_conversations SET status = ?, update_time=CURRENT_TIMESTAMP WHERE id = ?`
	).bind(status, id).run();
	return c.json(result.ok(await loadConversation(c, id)));
});

app.put('/whatsapp/conversations/:id/details', async c => {
	const id = Number(c.req.param('id'));
	await loadConversation(c, id);
	const body = await c.req.json().catch(() => ({}));
	const contactName = String(body.contact_name || '').trim().slice(0, 120);
	const tags = normalizeTags(body.tags);
	const crmContactId = body.crm_contact_id === null || body.crm_contact_id === '' ? null : Number(body.crm_contact_id);
	if (crmContactId) {
		const contact = await c.env.db.prepare(`SELECT id FROM crm_contacts WHERE id = ? AND is_del = 0`).bind(crmContactId).first();
		if (!contact) throw new BizError('CRM contact not found.', 400);
	}
	await c.env.db.prepare(`
		UPDATE whatsapp_conversations SET contact_name = ?, tags = ?, crm_contact_id = ?, update_time=CURRENT_TIMESTAMP
		WHERE id = ?
	`).bind(contactName, JSON.stringify(tags), crmContactId, id).run();
	return c.json(result.ok(await loadConversation(c, id)));
});

app.post('/whatsapp/send', async c => {
	const actorId = userContext.getUserId(c);
	const body = await c.req.json().catch(() => ({}));
	if (body.human_approved !== true) throw new BizError('Review the message and confirm before sending.', 403);
	const conversation = await loadConversation(c, Number(body.conversation_id));
	const text = String(body.message || '').trim();
	const sent = await sendWhatsAppText(c.env, conversation.external_contact_id || conversation.contact_phone, text);
	const created = await c.env.db.prepare(`
		INSERT INTO whatsapp_messages
		(user_id,conversation_id,direction,body,message_type,meta_message_id,delivery_status,human_approved,sent_at,create_time)
		VALUES (?,?,'outbound',?,'text',?,'accepted',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
	`).bind(actorId, conversation.id, text, sent.metaMessageId).run();
	await c.env.db.prepare(`
		UPDATE whatsapp_conversations SET last_message=?,last_message_at=CURRENT_TIMESTAMP,update_time=CURRENT_TIMESTAMP WHERE id=?
	`).bind(text, conversation.id).run();
	return c.json(result.ok({id: created.meta.last_row_id, metaMessageId: sent.metaMessageId, sent: true}));
});
