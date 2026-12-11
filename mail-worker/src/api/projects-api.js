import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';

const projectAccessSql = `(
	p.user_id = ? OR p.owner_id = ? OR EXISTS (
		SELECT 1 FROM project_members pm
		WHERE pm.project_id = p.id AND pm.user_id = ? AND pm.is_del = 0
	)
)`;

async function accessibleProject(c, userId, projectId) {
	return c.env.db.prepare(`
		SELECT p.* FROM projects p
		WHERE p.id = ? AND p.is_del = 0 AND ${projectAccessSql}
	`).bind(projectId, userId, userId, userId).first();
}

app.get('/projects', async (c) => {
	const userId = userContext.getUserId(c);
	const { page = 1, pageSize = 50, status } = c.req.query();

	let sql = `SELECT p.* FROM projects p WHERE p.is_del = 0 AND ${projectAccessSql}`;
	const params = [userId, userId, userId];

	if (status) {
		sql += ` AND status = ?`;
		params.push(status);
	}

	sql += ` ORDER BY update_time DESC LIMIT ? OFFSET ?`;
	params.push(Number(pageSize), (Number(page) - 1) * Number(pageSize));

	const { results } = await c.env.db.prepare(sql).bind(...params).all();
	const countRow = await c.env.db.prepare(
		`SELECT COUNT(*) as cnt FROM projects p WHERE p.is_del = 0 AND ${projectAccessSql}${status ? ' AND p.status = ?' : ''}`
	).bind(...params.filter((_, i) => i < params.length - 2)).first();

	return c.json(result.ok({ list: results, total: countRow?.cnt ?? 0 }));
});

app.get('/projects/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const project = await accessibleProject(c, userId, c.req.param('id'));
	if (!project) return c.json(result.fail('Project not found', 404), 404);
	return c.json(result.ok(project));
});

app.get('/projects/:id/tasks', async (c) => {
	const userId = userContext.getUserId(c);
	const project = await accessibleProject(c, userId, c.req.param('id'));
	if (!project) return c.json(result.fail('Project not found', 404), 404);
	const { results } = await c.env.db.prepare(`
		SELECT t.*, COALESCE(NULLIF(u.display_name, ''), u.email) AS assignee_name
		FROM project_tasks t
		LEFT JOIN user u ON u.user_id = t.assignee_id
		WHERE t.project_id = ? AND t.is_del = 0
		ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'todo' THEN 1 WHEN 'blocked' THEN 2 ELSE 3 END,
			CASE WHEN t.due_date IS NULL OR t.due_date = '' THEN 1 ELSE 0 END, t.due_date ASC, t.id DESC
	`).bind(project.id).all();
	return c.json(result.ok({ list: results || [] }));
});

app.post('/projects/:id/tasks', async (c) => {
	const userId = userContext.getUserId(c);
	const project = await accessibleProject(c, userId, c.req.param('id'));
	if (!project) return c.json(result.fail('Project not found', 404), 404);
	const body = await c.req.json();
	const title = String(body.title || '').trim();
	if (!title) return c.json(result.fail('Task title is required', 400), 400);
	const { meta } = await c.env.db.prepare(`
		INSERT INTO project_tasks
			(project_id, user_id, title, description, status, priority, due_date, assignee_id, create_time, update_time)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).bind(
		project.id, userId, title, String(body.description || '').trim(),
		body.status || 'todo', body.priority || 'normal', body.due_date || null,
		body.assignee_id || null
	).run();
	return c.json(result.ok({ id: meta.last_row_id }));
});

app.put('/projects/:id/tasks/:taskId', async (c) => {
	const userId = userContext.getUserId(c);
	const project = await accessibleProject(c, userId, c.req.param('id'));
	if (!project) return c.json(result.fail('Project not found', 404), 404);
	const taskId = c.req.param('taskId');
	const current = await c.env.db.prepare(
		`SELECT * FROM project_tasks WHERE id = ? AND project_id = ? AND is_del = 0`
	).bind(taskId, project.id).first();
	if (!current) return c.json(result.fail('Task not found', 404), 404);
	const body = await c.req.json();
	const title = Object.hasOwn(body, 'title') ? String(body.title || '').trim() : current.title;
	if (!title) return c.json(result.fail('Task title is required', 400), 400);
	await c.env.db.prepare(`
		UPDATE project_tasks SET title = ?, description = ?, status = ?, priority = ?,
			due_date = ?, assignee_id = ?, update_time = CURRENT_TIMESTAMP
		WHERE id = ? AND project_id = ? AND is_del = 0
	`).bind(
		title,
		body.description === undefined ? current.description : String(body.description || '').trim(),
		body.status ?? current.status,
		body.priority ?? current.priority,
		body.due_date === undefined ? current.due_date : (body.due_date || null),
		body.assignee_id === undefined ? current.assignee_id : (body.assignee_id || null),
		taskId, project.id
	).run();
	return c.json(result.ok());
});

app.delete('/projects/:id/tasks/:taskId', async (c) => {
	const userId = userContext.getUserId(c);
	const project = await accessibleProject(c, userId, c.req.param('id'));
	if (!project) return c.json(result.fail('Project not found', 404), 404);
	await c.env.db.prepare(
		`UPDATE project_tasks SET is_del = 1, update_time = CURRENT_TIMESTAMP WHERE id = ? AND project_id = ?`
	).bind(c.req.param('taskId'), project.id).run();
	return c.json(result.ok());
});

app.post('/projects', async (c) => {
	const userId = userContext.getUserId(c);
	const body = await c.req.json();
	const name = typeof body.name === 'string' ? body.name.trim() : '';
	if (!name) return c.json(result.fail('Project name is required', 400), 400);
	if (name.length > 120) return c.json(result.fail('Project name must be 120 characters or fewer', 400), 400);
	const { description, status, priority, due_date, owner_id } = body;

	const { meta } = await c.env.db.prepare(
		`INSERT INTO projects (user_id, name, description, status, priority, due_date, owner_id, create_time, update_time) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`
	).bind(userId, name, description ?? '', status ?? 'active', priority ?? 'normal', due_date || null, owner_id ?? null).run();

	return c.json(result.ok({ id: meta.last_row_id }));
});

app.put('/projects/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');
	const body = await c.req.json();
	const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
	const name = typeof body.name === 'string' ? body.name.trim() : body.name;
	if (hasName && (typeof name !== 'string' || !name)) {
		return c.json(result.fail('Project name is required', 400), 400);
	}
	if (typeof name === 'string' && name.length > 120) {
		return c.json(result.fail('Project name must be 120 characters or fewer', 400), 400);
	}
	const { description, status, priority, due_date, owner_id } = body;
	const hasDueDate = Object.prototype.hasOwnProperty.call(body, 'due_date');

	await c.env.db.prepare(
		`UPDATE projects SET name = COALESCE(?, name), description = COALESCE(?, description), status = COALESCE(?, status), priority = COALESCE(?, priority), due_date = CASE WHEN ? = 1 THEN ? ELSE due_date END, owner_id = COALESCE(?, owner_id), update_time = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? AND is_del = 0`
	).bind(name ?? null, description ?? null, status ?? null, priority ?? null, hasDueDate ? 1 : 0, due_date || null, owner_id ?? null, id, userId).run();

	return c.json(result.ok());
});

app.delete('/projects/:id', async (c) => {
	const userId = userContext.getUserId(c);
	const id = c.req.param('id');

	await c.env.db.prepare(`UPDATE projects SET is_del = 1 WHERE id = ? AND user_id = ?`).bind(id, userId).run();

	return c.json(result.ok());
});
