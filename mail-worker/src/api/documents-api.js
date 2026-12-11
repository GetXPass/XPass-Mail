import app from '../hono/hono';
import result from '../model/result';
import BizError from '../error/biz-error';
import userContext from '../security/user-context';
import r2Service from '../service/r2-service';
import permService from '../service/perm-service';
import {
  documentAccessLevel,
  getDocument,
  listDocuments,
  MAX_DOCUMENT_BYTES,
  recordDocumentAudit,
  requireDocumentAccess,
  safeDocumentFilename,
  validateDocumentUpload
} from '../service/document-acl-service';

async function permissionKeys(c, userId) {
  return permService.userPermKeys(c, userId);
}

function hasKey(keys, key) {
  return keys.includes('*') || keys.includes(key);
}

function safeFolderName(value) {
  const name = safeDocumentFilename(value);
  if (name.length > 100) throw new BizError('Folder names must be 100 characters or fewer.');
  return name;
}

async function ownedFolder(c, userId, folderId) {
  if (folderId === null || folderId === undefined || folderId === '') return null;
  const folder = await c.env.db.prepare(
    `SELECT id, user_id FROM document_folders WHERE id = ? AND is_del = 0`
  ).bind(Number(folderId)).first();
  const keys = await permissionKeys(c, userId);
  if (!folder || (Number(folder.user_id) !== Number(userId) && !hasKey(keys, 'documents:manage'))) {
    throw new BizError('Folder not found.', 404);
  }
  return folder;
}

async function serveDocument(c, preview) {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  await requireDocumentAccess(c, userId, document, 'view');

  const response = await r2Service.toObjResp(c, document.storage_key);
  if (!response) return c.notFound();

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Vary', 'Authorization');
  headers.set('Content-Type', document.content_type || 'application/octet-stream');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
  const disposition = preview ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(document.name).replace(/['()*]/g, character =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  headers.set(
    'Content-Disposition',
    `${disposition}; filename="document"; filename*=UTF-8''${encodedName}`
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

app.get('/documents/folders', async (c) => {
  const userId = userContext.getUserId(c);
  const keys = await permissionKeys(c, userId);
  const { results } = await c.env.db.prepare(`
    SELECT id, user_id, name, parent_id, create_time
    FROM document_folders
    WHERE is_del = 0 AND (user_id = ? OR ? = 1)
    ORDER BY name ASC
  `).bind(userId, hasKey(keys, 'documents:manage') ? 1 : 0).all();
  return c.json(result.ok({ list: results || [] }));
});

app.post('/documents/folders', async (c) => {
  const userId = userContext.getUserId(c);
  const body = await c.req.json();
  const name = safeFolderName(body.name);
  const parent = await ownedFolder(c, userId, body.parent_id);
  const { meta } = await c.env.db.prepare(
    `INSERT INTO document_folders (user_id, name, parent_id, create_time) VALUES (?, ?, ?, CURRENT_TIMESTAMP)`
  ).bind(userId, name, parent?.id ?? null).run();
  return c.json(result.ok({ id: meta.last_row_id }));
});

app.put('/documents/folders/:id', async (c) => {
  const userId = userContext.getUserId(c);
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const folder = await c.env.db.prepare(
    `SELECT id, user_id FROM document_folders WHERE id = ? AND is_del = 0`
  ).bind(id).first();
  const keys = await permissionKeys(c, userId);
  if (!folder || (Number(folder.user_id) !== Number(userId) && !hasKey(keys, 'documents:manage'))) {
    throw new BizError('Folder not found.', 404);
  }
  const parent = body.parent_id === undefined ? null : await ownedFolder(c, userId, body.parent_id);
  if (parent && Number(parent.id) === id) throw new BizError('A folder cannot contain itself.');
  await c.env.db.prepare(`
    UPDATE document_folders
    SET name = COALESCE(?, name), parent_id = CASE WHEN ? = 1 THEN ? ELSE parent_id END
    WHERE id = ? AND is_del = 0
  `).bind(
    body.name === undefined ? null : safeFolderName(body.name),
    body.parent_id === undefined ? 0 : 1,
    parent?.id ?? null,
    id
  ).run();
  return c.json(result.ok());
});

app.delete('/documents/folders/:id', async (c) => {
  const userId = userContext.getUserId(c);
  const id = Number(c.req.param('id'));
  const folder = await c.env.db.prepare(
    `SELECT id, user_id FROM document_folders WHERE id = ? AND is_del = 0`
  ).bind(id).first();
  const keys = await permissionKeys(c, userId);
  if (!folder || (Number(folder.user_id) !== Number(userId) && !hasKey(keys, 'documents:manage'))) {
    throw new BizError('Folder not found.', 404);
  }
  await c.env.db.prepare(
    `UPDATE documents SET folder_id = NULL, update_time = CURRENT_TIMESTAMP WHERE folder_id = ? AND is_del = 0`
  ).bind(id).run();
  await c.env.db.prepare(`UPDATE document_folders SET is_del = 1 WHERE id = ?`).bind(id).run();
  return c.json(result.ok());
});

app.get('/documents', async (c) => {
  const userId = userContext.getUserId(c);
  const { folder_id, search, scope, trash } = c.req.query();
  const list = await listDocuments(c, userId, {
    folderId: folder_id,
    search,
    scope,
    trash: trash === 'true'
  });
  return c.json(result.ok({ list, total: list.length }));
});

app.get('/documents/share-options', async (c) => {
  const [members, teams] = await Promise.all([
    c.env.db.prepare(`
      SELECT user_id, COALESCE(NULLIF(display_name, ''), username, email) AS name
      FROM user WHERE COALESCE(is_del, 0) = 0 AND COALESCE(status, 0) = 0
      ORDER BY name ASC LIMIT 500
    `).all(),
    c.env.db.prepare(`
      SELECT team_id, name FROM team
      WHERE is_active = 1 ORDER BY sort ASC, name ASC LIMIT 250
    `).all()
  ]);
  return c.json(result.ok({
    members: members.results || [],
    teams: teams.results || []
  }));
});

app.post('/documents/upload', async (c) => {
  const userId = userContext.getUserId(c);
  const formData = await c.req.formData();
  const file = formData.get('file');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return c.json(result.fail('No file provided.', 400), 400);
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new BizError('Documents must be 25 MB or smaller.', 413);
  }

  const folder = await ownedFolder(c, userId, formData.get('folder_id'));
  const buffer = await file.arrayBuffer();
  const { name, contentType } = validateDocumentUpload(file, buffer);
  const storageKey = `documents/${userId}/${Date.now()}-${crypto.randomUUID()}`;

  await r2Service.putObj(c, storageKey, buffer, { contentType });
  let documentId;
  try {
    const { meta } = await c.env.db.prepare(`
      INSERT INTO documents (
        user_id, folder_id, name, storage_key, content_type, size_bytes, visibility,
        create_time, update_time
      ) VALUES (?, ?, ?, ?, ?, ?, 'private', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).bind(userId, folder?.id ?? null, name, storageKey, contentType, buffer.byteLength).run();
    documentId = meta.last_row_id;
  } catch (error) {
    await r2Service.delete(c, storageKey);
    throw error;
  }
  await recordDocumentAudit(c, documentId, userId, 'uploaded');
  return c.json(result.ok({ id: documentId, name, size_bytes: buffer.byteLength }));
});

app.get('/documents/:id/metadata', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  const access = await requireDocumentAccess(c, userId, document, 'view');
  return c.json(result.ok({
    id: document.id,
    name: document.name,
    content_type: document.content_type,
    size_bytes: document.size_bytes,
    visibility: document.visibility,
    folder_id: Number(document.user_id) === Number(userId) || access.isManager ? document.folder_id : null,
    owner_name: (await c.env.db.prepare(
      `SELECT display_name FROM user WHERE user_id = ?`
    ).bind(document.user_id).first())?.display_name || null,
    access: access.access
  }));
});

app.get('/documents/:id/share', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  await requireDocumentAccess(c, userId, document, 'manage');
  const { results } = await c.env.db.prepare(`
    SELECT g.subject_type, g.subject_id, g.permission_level,
           CASE WHEN g.subject_type = 'member' THEN u.display_name ELSE t.name END AS subject_name
    FROM document_acl_grant g
    LEFT JOIN user u ON g.subject_type = 'member' AND u.user_id = g.subject_id
    LEFT JOIN team t ON g.subject_type = 'team' AND t.team_id = g.subject_id
    WHERE g.document_id = ?
    ORDER BY g.subject_type, subject_name
  `).bind(document.id).all();
  return c.json(result.ok({ visibility: document.visibility, grants: results || [] }));
});

app.put('/documents/:id/share', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  await requireDocumentAccess(c, userId, document, 'manage');
  const body = await c.req.json();
  const visibility = body.visibility;
  if (!['private', 'shared', 'company'].includes(visibility)) {
    throw new BizError('Choose Private, Specific people/teams, or Company-wide.');
  }
  if (visibility !== 'private' && body.grants !== undefined && !Array.isArray(body.grants)) {
    throw new BizError('The sharing selection is invalid.');
  }
  const grants = visibility === 'private' ? [] : Array.isArray(body.grants) ? body.grants : [];
  if (grants.length > 100) throw new BizError('Share with no more than 100 people or teams.');

  const validated = [];
  for (const grant of grants) {
    const subjectType = grant.subject_type;
    const subjectId = Number(grant.subject_id);
    const permissionLevel = documentAccessLevel(grant.permission);
    if (!['member', 'team'].includes(subjectType) || !Number.isSafeInteger(subjectId) || subjectId <= 0
      || permissionLevel < 1 || permissionLevel > 3) {
      throw new BizError('The sharing selection is invalid.');
    }
    const subject = subjectType === 'member'
      ? await c.env.db.prepare(`
          SELECT user_id FROM user
          WHERE user_id = ? AND COALESCE(is_del, 0) = 0 AND COALESCE(status, 0) = 0
        `).bind(subjectId).first()
      : await c.env.db.prepare(`SELECT team_id FROM team WHERE team_id = ? AND is_active = 1`).bind(subjectId).first();
    if (!subject) throw new BizError('A selected member or Team is no longer available.');
    validated.push({ subjectType, subjectId, permissionLevel });
  }

  const statements = [c.env.db.prepare(
    `DELETE FROM document_acl_grant WHERE document_id = ?`
  ).bind(document.id)];
  for (const grant of validated) {
    statements.push(c.env.db.prepare(`
      INSERT INTO document_acl_grant
        (document_id, subject_type, subject_id, permission_level, created_by)
      VALUES (?, ?, ?, ?, ?)
    `).bind(document.id, grant.subjectType, grant.subjectId, grant.permissionLevel, userId));
  }
  statements.push(c.env.db.prepare(
    `UPDATE documents SET visibility = ?, update_time = CURRENT_TIMESTAMP WHERE id = ?`
  ).bind(visibility, document.id));
  statements.push(c.env.db.prepare(
    `INSERT INTO document_audit_event (document_id, actor_id, action, detail) VALUES (?, ?, ?, ?)`
  ).bind(document.id, userId, 'sharing changed', `${visibility}; ${validated.length} grants`));
  await c.env.db.batch(statements);
  return c.json(result.ok());
});

app.put('/documents/:id', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  await requireDocumentAccess(c, userId, document, 'edit');
  const body = await c.req.json();
  if (body.visibility !== undefined) throw new BizError('Use sharing settings to change document access.');
  const folder = body.folder_id === undefined ? null : await ownedFolder(c, userId, body.folder_id);
  const updates = {
    name: body.name === undefined ? null : safeDocumentFilename(body.name),
    folderId: body.folder_id === undefined ? document.folder_id : folder?.id ?? null
  };
  await c.env.db.prepare(`
    UPDATE documents
    SET name = COALESCE(?, name), folder_id = ?, update_time = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(updates.name, updates.folderId, document.id).run();
  return c.json(result.ok());
});

app.get('/documents/:id/preview', async (c) => serveDocument(c, true));
app.get('/documents/:id/download', async (c) => serveDocument(c, false));

app.put('/documents/:id/restore', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'), { includeTrashed: true });
  await requireDocumentAccess(c, userId, document, 'manage');
  if (!document.is_del) throw new BizError('Document is not in Trash.');
  if (document.folder_id) {
    const folder = await c.env.db.prepare(
      `SELECT id FROM document_folders WHERE id = ? AND is_del = 0`
    ).bind(document.folder_id).first();
    if (!folder) {
      await c.env.db.prepare(
        `UPDATE documents SET folder_id = NULL WHERE id = ?`
      ).bind(document.id).run();
    }
  }
  await c.env.db.prepare(
    `UPDATE documents SET is_del = 0, update_time = CURRENT_TIMESTAMP WHERE id = ?`
  ).bind(document.id).run();
  await recordDocumentAudit(c, document.id, userId, 'restored');
  return c.json(result.ok());
});

app.delete('/documents/:id', async (c) => {
  const userId = userContext.getUserId(c);
  const document = await getDocument(c, c.req.param('id'));
  await requireDocumentAccess(c, userId, document, 'manage');
  await c.env.db.prepare(
    `UPDATE documents SET is_del = 1, update_time = CURRENT_TIMESTAMP WHERE id = ?`
  ).bind(document.id).run();
  await recordDocumentAudit(c, document.id, userId, 'trashed');
  return c.json(result.ok());
});
