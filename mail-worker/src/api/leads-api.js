import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import BizError from '../error/biz-error';
import scopeService from '../service/scope-service';
import permService from '../service/perm-service';
import {verifyEmailAddress} from '../service/email-verification-service.js';

function assigneeLabel(row) {
	if (!row || !row.assignee_id) return null;
	const name = row.assignee_name || row.assignee_email || '';
	const handle = row.assignee_username ? ` (@${row.assignee_username})` : '';
	return `${name}${handle}`;
}

const ASSIGNEE_SELECT = `
	, u.display_name AS assignee_name
	, u.username AS assignee_username
	, u.email AS assignee_email
`;

const ASSIGNEE_JOIN = `LEFT JOIN user u ON u.user_id = crm_leads.assignee_id`;

app.post('/crm/leads/verify-email', async c => {
	const body = await c.req.json().catch(() => ({}));
	return c.json(result.ok(await verifyEmailAddress(c.env, body.email)));
});

app.get('/crm/leads', async (c) => {
	const userId = userContext.getUserId(c);
	const { page = 1, pageSize = 50, status, search, assignee } = c.req.query();

	const scope = await scopeService.resolveScope(c, userId);
	const filter = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assignee_id',
		table: 'crm_leads',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});

	let sql = `SELECT crm_leads.* ${ASSIGNEE_SELECT} FROM crm_leads ${ASSIGNEE_JOIN} WHERE crm_leads.is_del = 0`;
	const params = [];
	if (filter.clause) { sql += ` AND ${filter.clause}`; params.push(...filter.params); }

	if (status) { sql += ` AND crm_leads.status = ?`; params.push(status); }
	if (assignee === 'me') { sql += ` AND crm_leads.assignee_id = ?`; params.push(userId); }
	else if (assignee === 'unassigned') { sql += ` AND crm_leads.assignee_id IS NULL`; }
	else if (assignee) { sql += ` AND crm_leads.assignee_id = ?`; params.push(Number(assignee)); }

	if (search) {
		sql += ` AND (crm_leads.name LIKE ? OR crm_leads.email LIKE ? OR crm_leads.phone LIKE ? OR crm_leads.company LIKE ?)`;
		const like = `%${search}%`;
		params.push(like, like, like, like);
	}

	sql += ` ORDER BY crm_leads.update_time DESC LIMIT ? OFFSET ?`;
	const listParams = [...params, Number(pageSize), (Number(page) - 1) * Number(pageSize)];
	const { results } = await c.env.db.prepare(sql).bind(...listParams).all();

	let countSql = `SELECT COUNT(*) as cnt FROM crm_leads crm_leads ${ASSIGNEE_JOIN} WHERE crm_leads.is_del = 0`;
	const countParams = [...filter.params];
	if (filter.clause) countSql += ` AND ${filter.clause}`;
	if (status) { countSql += ` AND crm_leads.status = ?`; countParams.push(status); }
	if (assignee === 'me') { countSql += ` AND crm_leads.assignee_id = ?`; countParams.push(userId); }
	else if (assignee === 'unassigned') { countSql += ` AND crm_leads.assignee_id IS NULL`; }
	else if (assignee) { countSql += ` AND crm_leads.assignee_id = ?`; countParams.push(Number(assignee)); }
	if (search) {
		countSql += ` AND (crm_leads.name LIKE ? OR crm_leads.email LIKE ? OR crm_leads.phone LIKE ? OR crm_leads.company LIKE ?)`;
		const like = `%${search}%`;
		countParams.push(like, like, like, like);
	}
	const countRow = await c.env.db.prepare(countSql).bind(...countParams).first();

	const list = (results || []).map(row => ({ ...row, assignee: assigneeLabel(row) }));
	return c.json(result.ok({ list, total: countRow?.cnt ?? 0 }));
});

app.get('/crm/followups', async (c) => {
	const userId = userContext.getUserId(c);
	const { bucket = 'open', assignee } = c.req.query();
	const scope = await scopeService.resolveScope(c, userId);
	const filter = leadScopeFilter(scope, userId);
	const conditions = ['crm_leads.is_del = 0'];
	const params = [];
	if (filter.clause) { conditions.push(filter.clause); params.push(...filter.params); }

	if (bucket === 'today') conditions.push(`f.status = 'open' AND f.due_date = date('now', 'localtime')`);
	else if (bucket === 'overdue') conditions.push(`f.status = 'open' AND f.due_date < date('now', 'localtime')`);
	else if (bucket === 'upcoming') conditions.push(`f.status = 'open' AND f.due_date > date('now', 'localtime')`);
	else if (bucket === 'completed') conditions.push(`f.status = 'completed'`);
	else if (bucket !== 'all') conditions.push(`f.status = 'open'`);
	if (assignee === 'me') { conditions.push('f.assigned_to = ?'); params.push(userId); }

	const rows = await c.env.db.prepare(`
		SELECT f.*, crm_leads.name AS lead_name, crm_leads.company, crm_leads.status AS lead_status,
			u.display_name AS assignee_name, u.email AS assignee_email
		FROM crm_followup f
		JOIN crm_leads crm_leads ON crm_leads.id = f.lead_id
		LEFT JOIN user u ON u.user_id = f.assigned_to
		WHERE ${conditions.join(' AND ')}
		ORDER BY CASE f.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
			CASE WHEN f.status = 'open' THEN f.due_date END ASC, f.update_time DESC
		LIMIT 300
	`).bind(...params).all();
	return c.json(result.ok(rows.results || []));
});

// Assignment needs the explicit assign permission; view or edit rights are not
// enough to hand a lead to another member.
app.put('/crm/leads/:id/assignee', async (c) => {
	const keys = await permService.userPermKeys(c, userContext.getUserId(c));
	if (!keys.includes('leads:assign') && !keys.includes('*')) {
		throw new BizError('Unauthorized', 403);
	}
	const actorId = userContext.getUserId(c);
	const id = c.req.param('id');
	const body = await c.req.json().catch(() => ({}));
	const assigneeId = body.assignee_id === null || body.assignee_id === '' || body.assignee_id === undefined
		? null
		: Number(body.assignee_id);

	const lead = await c.env.db.prepare(
		`SELECT id, user_id, assignee_id, name FROM crm_leads WHERE id = ? AND is_del = 0`
	).bind(id).first();
	if (!lead) return c.json(result.fail('Lead not found', 404));

	if (assigneeId !== null) {
		const target = await c.env.db.prepare(
			`SELECT user_id FROM user WHERE user_id = ? AND COALESCE(is_del, 0) = 0`
		).bind(assigneeId).first();
		if (!target) throw new BizError('That team member cannot be assigned work.', 400);
	}

	await c.env.db.prepare(
		`UPDATE crm_leads SET assignee_id = ?, update_time = CURRENT_TIMESTAMP WHERE id = ?`
	).bind(assigneeId, id).run();

	const label = async (memberId) => {
		if (!memberId) return 'nobody';
		const row = await c.env.db.prepare(`SELECT display_name, username, email FROM user WHERE user_id = ?`).bind(memberId).first();
		if (!row) return `member ${memberId}`;
		return row.username ? `${row.display_name || row.email} (@${row.username})` : (row.display_name || row.email);
	};
	const [fromLabel, toLabel] = await Promise.all([label(lead.assignee_id ?? null), label(assigneeId)]);

	await c.env.db.prepare(
		`INSERT INTO crm_activities (user_id, entity_type, entity_id, activity_type, subject, description, create_time)
		 VALUES (?, 'lead', ?, 'assign', ?, ?, CURRENT_TIMESTAMP)`
	).bind(actorId, id, `Assigned lead ${lead.name || ''} to ${toLabel}`, `${fromLabel} -> ${toLabel}`).run();

	return c.json(result.ok({ id: Number(id), assignee_id: assigneeId }));
});

// Detail read, resolved through the same scope predicate as the list so a lead
// assigned to a member is readable by them even when somebody else created it.
function leadScopeFilter(scope, userId) {
	return scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assignee_id',
		table: 'crm_leads',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});
}

function cleanText(value, max = 500) {
	return String(value ?? '').trim().slice(0, max);
}

function normaliseContacts(value) {
	if (!Array.isArray(value)) return [];
	return value.slice(0, 20).map((contact, index) => ({
		name: cleanText(contact?.name, 160),
		role_title: cleanText(contact?.role_title, 120),
		email: cleanText(contact?.email, 254),
		phone: cleanText(contact?.phone, 80),
		is_primary: contact?.is_primary || index === 0 ? 1 : 0,
	})).filter(contact => contact.name || contact.email || contact.phone);
}

function normaliseSocials(value) {
	if (!Array.isArray(value)) return [];
	return value.slice(0, 12).map(social => ({
		network: cleanText(social?.network, 80),
		url: cleanText(social?.url, 500),
	})).filter(social => social.network || social.url);
}

async function replaceLeadRelations(c, leadId, contacts, socials) {
	const statements = [
		c.env.db.prepare(`DELETE FROM crm_lead_contact WHERE lead_id = ?`).bind(leadId),
		c.env.db.prepare(`DELETE FROM crm_lead_social WHERE lead_id = ?`).bind(leadId),
	];
	for (const contact of normaliseContacts(contacts)) {
		statements.push(c.env.db.prepare(
			`INSERT INTO crm_lead_contact (lead_id, name, role_title, email, phone, is_primary) VALUES (?, ?, ?, ?, ?, ?)`
		).bind(leadId, contact.name, contact.role_title, contact.email, contact.phone, contact.is_primary));
	}
	for (const social of normaliseSocials(socials)) {
		statements.push(c.env.db.prepare(
			`INSERT INTO crm_lead_social (lead_id, network, url) VALUES (?, ?, ?)`
		).bind(leadId, social.network, social.url));
	}
	await c.env.db.batch(statements);
}

async function leadDetail(c, row) {
	const [contacts, socials, followups, activities] = await Promise.all([
		c.env.db.prepare(`SELECT id, name, role_title, email, phone, is_primary FROM crm_lead_contact WHERE lead_id = ? ORDER BY is_primary DESC, id ASC`).bind(row.id).all(),
		c.env.db.prepare(`SELECT id, network, url FROM crm_lead_social WHERE lead_id = ? ORDER BY id ASC`).bind(row.id).all(),
		c.env.db.prepare(`SELECT f.*, u.display_name AS assignee_name, u.email AS assignee_email FROM crm_followup f LEFT JOIN user u ON u.user_id = f.assigned_to WHERE f.lead_id = ? ORDER BY CASE WHEN f.status = 'open' THEN 0 ELSE 1 END, f.due_date ASC, f.due_time ASC, f.id DESC`).bind(row.id).all(),
		c.env.db.prepare(`SELECT id, activity_type, subject, description, COALESCE(NULLIF(occurred_at, ''), create_time) AS occurred_at FROM crm_activities WHERE entity_type = 'lead' AND entity_id = ? AND is_del = 0 ORDER BY occurred_at DESC LIMIT 50`).bind(row.id).all(),
	]);
	return {
		...row,
		assignee: assigneeLabel(row),
		contacts: contacts.results || [],
		socials: socials.results || [],
		followups: followups.results || [],
		activities: activities.results || [],
	};
}

app.get('/crm/leads/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');

	const scope = await scopeService.resolveScope(c, userId);
	const filter = scopeService.scopePredicate(scope, userId, 'user_id', {
		assigneeColumn: 'assignee_id',
		table: 'crm_leads',
		teamJoin: 'SELECT team_id FROM user_team WHERE user_id = ?'
	});

	const where = filter.clause
		? `crm_leads.id = ? AND crm_leads.is_del = 0 AND ${filter.clause}`
		: 'crm_leads.id = ? AND crm_leads.is_del = 0';

	const row = await c.env.db.prepare(
		`SELECT crm_leads.* ${ASSIGNEE_SELECT} FROM crm_leads ${ASSIGNEE_JOIN} WHERE ${where}`
	).bind(id, ...filter.params).first();

	if (!row) {
		return c.json(result.fail('Lead not found', 404));
	}

	return c.json(result.ok(await leadDetail(c, row)));
});

app.post('/crm/leads', async (c) => {
	const userId = userContext.getUserId(c);
	const body = await c.req.json();
	const { name, email, phone, company, source, status, value_cents, currency, notes, assignee_id, contacts, socials, next_action, followup_date, followup_time, lead_type, event_category, research_notes } = body;
	if (!String(name || '').trim()) throw new BizError('Lead name is required.', 400);
	const assigneeId = assignee_id === null || assignee_id === '' || assignee_id === undefined
		? userId
		: Number(assignee_id);

	const { meta } = await c.env.db.prepare(
		`INSERT INTO crm_leads (user_id, name, email, phone, company, source, status, value_cents, currency, notes, assignee_id, lead_type, event_category, research_notes, update_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, String(name).trim(), email ?? null, phone ?? null, company ?? null, source ?? 'manual', status ?? 'new', value_cents ?? 0, currency ?? 'KES', notes ?? '', assigneeId, cleanText(lead_type, 80) || 'organization', cleanText(event_category, 120), cleanText(research_notes, 5000)).run();

	const leadId = meta.last_row_id;
	await replaceLeadRelations(c, leadId, contacts, socials);
	if (cleanText(next_action, 500) && cleanText(followup_date, 20)) {
		await c.env.db.prepare(
			`INSERT INTO crm_followup (lead_id, due_date, due_time, assigned_to, next_action, note, status, created_by) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
		).bind(leadId, cleanText(followup_date, 20), cleanText(followup_time, 20), assigneeId, cleanText(next_action, 500), cleanText(notes, 2000), userId).run();
	}
	await c.env.db.prepare(
		`INSERT INTO crm_activities (user_id, entity_type, entity_id, activity_type, subject, description, create_time) VALUES (?, 'lead', ?, 'create', ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, leadId, `Created lead ${String(name).trim()}`, cleanText(company, 200)).run();

	return c.json(result.ok({ id: leadId }));
});

app.put('/crm/leads/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');
	const body = await c.req.json();
	const { name, email, phone, company, source, status, value_cents, currency, notes, assignee_id, contacts, socials, lead_type, event_category, research_notes } = body;
	if (name !== undefined && !String(name || '').trim()) throw new BizError('Lead name is required.', 400);

	const scope = await scopeService.resolveScope(c, userId);
	const filter = leadScopeFilter(scope, userId);
	const where = filter.clause
		? `crm_leads.id = ? AND crm_leads.is_del = 0 AND ${filter.clause}`
		: 'crm_leads.id = ? AND crm_leads.is_del = 0';
	const existing = await c.env.db.prepare(`SELECT id, name FROM crm_leads crm_leads WHERE ${where}`)
		.bind(id, ...filter.params).first();

	if (!existing) {
		return c.json(result.fail('Lead not found', 404));
	}

	await c.env.db.prepare(
		`UPDATE crm_leads SET name = COALESCE(?, name), email = COALESCE(?, email), phone = COALESCE(?, phone), company = COALESCE(?, company), source = COALESCE(?, source), status = COALESCE(?, status), value_cents = COALESCE(?, value_cents), currency = COALESCE(?, currency), notes = COALESCE(?, notes), assignee_id = COALESCE(?, assignee_id), lead_type = COALESCE(?, lead_type), event_category = COALESCE(?, event_category), research_notes = COALESCE(?, research_notes), update_time = CURRENT_TIMESTAMP WHERE id = ?`
	).bind(name === undefined ? null : String(name).trim(), email ?? null, phone ?? null, company ?? null, source ?? null, status ?? null, value_cents ?? null, currency ?? null, notes ?? null, assignee_id ?? null, lead_type ?? null, event_category ?? null, research_notes ?? null, id).run();
	if (contacts !== undefined || socials !== undefined) {
		const current = await leadDetail(c, { id: Number(id) });
		await replaceLeadRelations(c, id, contacts ?? current.contacts, socials ?? current.socials);
	}

	await c.env.db.prepare(
		`INSERT INTO crm_activities (user_id, entity_type, entity_id, activity_type, subject, description, create_time)
		 VALUES (?, 'lead', ?, 'edit', ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, id, `Updated lead ${name ?? existing.name ?? ''}`, '').run();

	return c.json(result.ok());
});

app.put('/crm/leads/:id/followups', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');
	const body = await c.req.json().catch(() => ({}));
	const dueDate = cleanText(body.due_date, 20);
	const nextAction = cleanText(body.next_action, 500);
	if (!dueDate) throw new BizError('Follow-up date is required.', 400);
	if (!nextAction) throw new BizError('Next action is required.', 400);

	const scope = await scopeService.resolveScope(c, userId);
	const filter = leadScopeFilter(scope, userId);
	const where = filter.clause ? `id = ? AND is_del = 0 AND ${filter.clause}` : 'id = ? AND is_del = 0';
	const lead = await c.env.db.prepare(`SELECT id, name, assignee_id FROM crm_leads crm_leads WHERE ${where}`).bind(id, ...filter.params).first();
	if (!lead) return c.json(result.fail('Lead not found', 404));

	const assigneeId = body.assigned_to === null || body.assigned_to === '' || body.assigned_to === undefined
		? (lead.assignee_id || userId)
		: Number(body.assigned_to);
	const { meta } = await c.env.db.prepare(
		`INSERT INTO crm_followup (lead_id, due_date, due_time, assigned_to, next_action, note, status, remind, created_by, priority) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`
	).bind(id, dueDate, cleanText(body.due_time, 20), assigneeId, nextAction, cleanText(body.note, 2000), body.remind === false ? 0 : 1, userId, ['high','low'].includes(body.priority) ? body.priority : 'normal').run();
	await c.env.db.prepare(
		`INSERT INTO crm_activities (user_id, entity_type, entity_id, activity_type, subject, description, create_time) VALUES (?, 'lead', ?, 'follow_up', ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, id, nextAction, `Due ${dueDate}${body.due_time ? ` ${cleanText(body.due_time, 20)}` : ''}`).run();
	return c.json(result.ok({ id: meta.last_row_id }));
});

app.put('/crm/leads/:leadId/followups/:followupId', async (c) => {
	const userId = userContext.getUserId(c);
	const leadId = c.req.param('leadId');
	const followupId = c.req.param('followupId');
	const body = await c.req.json().catch(() => ({}));
	const scope = await scopeService.resolveScope(c, userId);
	const filter = leadScopeFilter(scope, userId);
	const where = filter.clause ? `id = ? AND is_del = 0 AND ${filter.clause}` : 'id = ? AND is_del = 0';
	const lead = await c.env.db.prepare(`SELECT id FROM crm_leads crm_leads WHERE ${where}`).bind(leadId, ...filter.params).first();
	if (!lead) return c.json(result.fail('Lead not found', 404));

	const current = await c.env.db.prepare(`SELECT * FROM crm_followup WHERE id = ? AND lead_id = ?`).bind(followupId, leadId).first();
	if (!current) return c.json(result.fail('Follow-up not found', 404));
	const status = body.status === 'completed' ? 'completed' : (body.status === 'open' ? 'open' : current.status);
	await c.env.db.prepare(
		`UPDATE crm_followup SET due_date = ?, due_time = ?, assigned_to = ?, next_action = ?, note = ?, status = ?, remind = ?, completed_at = ?, priority = ?, update_time = CURRENT_TIMESTAMP WHERE id = ? AND lead_id = ?`
	).bind(
		body.due_date === undefined ? current.due_date : cleanText(body.due_date, 20),
		body.due_time === undefined ? current.due_time : cleanText(body.due_time, 20),
		body.assigned_to === undefined ? current.assigned_to : body.assigned_to,
		body.next_action === undefined ? current.next_action : cleanText(body.next_action, 500),
		body.note === undefined ? current.note : cleanText(body.note, 2000),
		status,
		body.remind === undefined ? current.remind : (body.remind ? 1 : 0),
		status === 'completed' ? new Date().toISOString() : null,
		body.priority === undefined ? current.priority : (['high','low'].includes(body.priority) ? body.priority : 'normal'),
		followupId, leadId
	).run();
	return c.json(result.ok({ id: Number(followupId), status }));
});

app.delete('/crm/leads/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');

	const scope = await scopeService.resolveScope(c, userId);
	const filter = leadScopeFilter(scope, userId);
	const where = filter.clause
		? `crm_leads.id = ? AND crm_leads.is_del = 0 AND ${filter.clause}`
		: 'crm_leads.id = ? AND crm_leads.is_del = 0';
	const existing = await c.env.db.prepare(`SELECT id, name FROM crm_leads crm_leads WHERE ${where}`)
		.bind(id, ...filter.params).first();

	if (!existing) {
		return c.json(result.fail('Lead not found', 404));
	}

	await c.env.db.prepare(`UPDATE crm_leads SET is_del = 1, update_time = CURRENT_TIMESTAMP WHERE id = ?`).bind(id).run();

	await c.env.db.prepare(
		`INSERT INTO crm_activities (user_id, entity_type, entity_id, activity_type, subject, description, create_time)
		 VALUES (?, 'lead', ?, 'delete', ?, ?, CURRENT_TIMESTAMP)`
	).bind(userId, id, `Archived lead ${existing.name ?? ''}`, '').run();

	return c.json(result.ok({ id: Number(id) }));
});
