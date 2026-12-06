import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import BizError from '../error/biz-error';

const STATUSES = new Set(['idea', 'draft', 'ready', 'published', 'cancelled']);
const PLATFORMS = new Set(['instagram', 'facebook', 'x', 'linkedin', 'tiktok', 'youtube']);

function normalizePlatforms(value) {
	let list = value;
	if (typeof value === 'string') {
		try { list = JSON.parse(value); } catch { list = value.split(','); }
	}
	if (!Array.isArray(list)) return [];
	return [...new Set(list.map(item => String(item).trim().toLowerCase()).filter(item => PLATFORMS.has(item)))];
}

function normalizeStatus(value) {
	return STATUSES.has(value) ? value : 'idea';
}

function mapRow(row) {
	if (!row) return row;
	let platforms = [];
	try { platforms = JSON.parse(row.platforms || '[]'); } catch { platforms = []; }
	return {...row, platforms};
}

app.get('/social-content', async (c) => {
	const {status, from, to} = c.req.query();
	const where = ['p.is_del = 0'];
	const params = [];
	if (status) { where.push('p.status = ?'); params.push(normalizeStatus(status)); }
	if (from) { where.push('p.scheduled_at >= ?'); params.push(from); }
	if (to) { where.push('p.scheduled_at <= ?'); params.push(to); }
	const rows = await c.env.db.prepare(`
		SELECT p.*, u.display_name AS owner_name, u.email AS owner_email
		FROM social_content_plan p
		LEFT JOIN user u ON u.user_id = p.owner_id
		WHERE ${where.join(' AND ')}
		ORDER BY CASE WHEN p.scheduled_at IS NULL THEN 1 ELSE 0 END, p.scheduled_at ASC, p.id DESC
	`).bind(...params).all();
	return c.json(result.ok((rows.results || []).map(mapRow)));
});

app.post('/social-content', async (c) => {
	const actorId = userContext.getUserId(c);
	const body = await c.req.json().catch(() => ({}));
	if (!String(body.title || '').trim()) throw new BizError('Post title is required.', 400);
	if (!String(body.content || '').trim()) throw new BizError('Planned content is required.', 400);
	const platforms = normalizePlatforms(body.platforms);
	if (!platforms.length) throw new BizError('Choose at least one social channel.', 400);
	const ownerId = body.owner_id === null || body.owner_id === '' || body.owner_id === undefined ? actorId : Number(body.owner_id);
	const created = await c.env.db.prepare(`
		INSERT INTO social_content_plan
		(title, content, platforms, scheduled_at, asset_url, status, owner_id, created_by, create_time, update_time)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).bind(
		String(body.title).trim(), String(body.content).trim(), JSON.stringify(platforms),
		body.scheduled_at || null, String(body.asset_url || '').trim(), normalizeStatus(body.status), ownerId, actorId
	).run();
	return c.json(result.ok({id: created.meta.last_row_id}));
});

app.put('/social-content/:id', async (c) => {
	const id = Number(c.req.param('id'));
	const body = await c.req.json().catch(() => ({}));
	const current = await c.env.db.prepare(`SELECT * FROM social_content_plan WHERE id = ? AND is_del = 0`).bind(id).first();
	if (!current) throw new BizError('Planned post not found.', 404);
	const title = body.title === undefined ? current.title : String(body.title || '').trim();
	const content = body.content === undefined ? current.content : String(body.content || '').trim();
	if (!title || !content) throw new BizError('Title and planned content are required.', 400);
	const platforms = body.platforms === undefined ? normalizePlatforms(current.platforms) : normalizePlatforms(body.platforms);
	if (!platforms.length) throw new BizError('Choose at least one social channel.', 400);
	await c.env.db.prepare(`
		UPDATE social_content_plan SET title = ?, content = ?, platforms = ?, scheduled_at = ?, asset_url = ?,
		status = ?, owner_id = ?, update_time = CURRENT_TIMESTAMP WHERE id = ?
	`).bind(
		title, content, JSON.stringify(platforms),
		body.scheduled_at === undefined ? current.scheduled_at : (body.scheduled_at || null),
		body.asset_url === undefined ? current.asset_url : String(body.asset_url || '').trim(),
		body.status === undefined ? current.status : normalizeStatus(body.status),
		body.owner_id === undefined ? current.owner_id : (body.owner_id || null), id
	).run();
	return c.json(result.ok({id}));
});

app.delete('/social-content/:id', async (c) => {
	const id = Number(c.req.param('id'));
	await c.env.db.prepare(`UPDATE social_content_plan SET is_del = 1, update_time = CURRENT_TIMESTAMP WHERE id = ?`).bind(id).run();
	return c.json(result.ok({id}));
});
