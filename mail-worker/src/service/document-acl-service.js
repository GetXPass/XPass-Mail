import BizError from '../error/biz-error';
import permService from './perm-service';

const ACCESS_LEVEL = Object.freeze({ none: 0, view: 1, edit: 2, manage: 3 });
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
const FILE_TYPES = Object.freeze({
  pdf: { mime: 'application/pdf', signature: '%PDF-' },
  png: { mime: 'image/png', signature: '\x89PNG\r\n\x1a\n' },
  jpg: { mime: 'image/jpeg', signature: '\xff\xd8\xff' },
  jpeg: { mime: 'image/jpeg', signature: '\xff\xd8\xff' },
  gif: { mime: 'image/gif', signatures: ['GIF87a', 'GIF89a'] },
  webp: { mime: 'image/webp', riff: true },
  txt: { mime: 'text/plain', text: true },
  csv: { mime: 'text/csv', text: true }
});

function hasKey(keys, key) {
  return keys.includes('*') || keys.includes(key);
}

function levelName(level) {
  return level >= ACCESS_LEVEL.manage ? 'manage'
    : level >= ACCESS_LEVEL.edit ? 'edit'
      : level >= ACCESS_LEVEL.view ? 'view' : 'none';
}

function normalizeFilename(value) {
  const name = String(value || '')
    .normalize('NFC')
    .replace(/[\\/\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 180);
  if (!name || name === '.' || name === '..') {
    throw new BizError('Enter a safe file name.');
  }
  return name;
}

function startsWithBytes(bytes, signature) {
  const expected = [...signature].map(character => character.charCodeAt(0));
  return expected.every((value, index) => bytes[index] === value);
}

export function validateDocumentUpload(file, buffer) {
  if (!file || !buffer?.byteLength) {
    throw new BizError('Choose a non-empty file.');
  }
  if (file.size > MAX_DOCUMENT_BYTES || buffer.byteLength > MAX_DOCUMENT_BYTES) {
    throw new BizError('Documents must be 25 MB or smaller.');
  }

  const name = normalizeFilename(file.name);
  const extension = name.split('.').pop()?.toLowerCase();
  const type = FILE_TYPES[extension];
  if (!type) {
    throw new BizError('Upload a PDF, PNG, JPEG, GIF, WebP, TXT, or CSV file.');
  }
  if (file.type && file.type.toLowerCase() !== type.mime) {
    throw new BizError('The file type does not match its extension.');
  }

  const bytes = new Uint8Array(buffer);
  if (type.signature && !startsWithBytes(bytes, type.signature)) {
    throw new BizError('The file content does not match its extension.');
  }
  if (type.signatures && !type.signatures.some(signature => startsWithBytes(bytes, signature))) {
    throw new BizError('The file content does not match its extension.');
  }
  if (type.riff && (!startsWithBytes(bytes, 'RIFF') || !startsWithBytes(bytes.slice(8), 'WEBP'))) {
    throw new BizError('The file content does not match its extension.');
  }
  if (type.text && bytes.includes(0)) {
    throw new BizError('Text documents cannot contain binary data.');
  }

  return { name, contentType: type.mime };
}

export async function getDocument(c, documentId, { includeTrashed = false } = {}) {
  const trashedClause = includeTrashed ? '' : 'AND is_del = 0';
  return c.env.db.prepare(
    `SELECT id, user_id, folder_id, name, storage_key, content_type, size_bytes,
            visibility, create_time, update_time, is_del
     FROM documents WHERE id = ? ${trashedClause} LIMIT 1`
  ).bind(Number(documentId)).first();
}

export async function resolveDocumentAccess(c, userId, document) {
  const keys = await permService.userPermKeys(c, userId);
  const moduleAccess = hasKey(keys, 'documents:query') || hasKey(keys, 'documents:manage');
  const isOwner = Number(document.user_id) === Number(userId);
  const isManager = hasKey(keys, 'documents:manage');
  if (!moduleAccess) {
    return { level: ACCESS_LEVEL.none, isOwner, isManager: false, keys };
  }
  if (isOwner || isManager) {
    return { level: ACCESS_LEVEL.manage, isOwner, isManager, keys };
  }
  if (document.visibility === 'company') {
    return { level: ACCESS_LEVEL.view, isOwner, isManager: false, keys };
  }
  if (document.visibility !== 'shared') {
    return { level: ACCESS_LEVEL.none, isOwner, isManager: false, keys };
  }

  const { results } = await c.env.db.prepare(`
    SELECT MAX(g.permission_level) AS access_level
    FROM document_acl_grant g
    WHERE g.document_id = ?
      AND (
        (g.subject_type = 'member' AND g.subject_id = ?)
        OR (
          g.subject_type = 'team'
          AND EXISTS (
            SELECT 1 FROM user_team ut
            JOIN team t ON t.team_id = ut.team_id AND t.is_active = 1
            WHERE ut.user_id = ? AND ut.team_id = g.subject_id
          )
        )
      )
  `).bind(document.id, userId, userId).all();

  const level = Number(results?.[0]?.access_level || ACCESS_LEVEL.none);
  return { level, isOwner, isManager: false, keys };
}

export async function requireDocumentAccess(c, userId, document, action = 'view') {
  if (!document) {
    throw new BizError('Document not found.', 404);
  }
  const access = await resolveDocumentAccess(c, userId, document);
  const allowed = action === 'view'
    ? access.level >= ACCESS_LEVEL.view
    : action === 'edit'
      ? access.level >= ACCESS_LEVEL.edit && (access.isOwner || access.isManager || hasKey(access.keys, 'documents:edit'))
      : action === 'manage'
        ? access.level >= ACCESS_LEVEL.manage && (access.isOwner || access.isManager || hasKey(access.keys, 'documents:edit'))
        : false;

  if (!allowed) {
    throw new BizError('Document not found.', 404);
  }
  return { ...access, access: levelName(access.level) };
}

export async function listDocuments(c, userId, { scope = 'all', search = '', folderId = null, trash = false } = {}) {
  const keys = await permService.userPermKeys(c, userId);
  const isManager = hasKey(keys, 'documents:manage');
  if (!hasKey(keys, 'documents:query') && !isManager) return [];

  const params = [
    userId, userId,
    userId, isManager ? 1 : 0,
    userId, isManager ? 1 : 0,
    userId, isManager ? 1 : 0,
    userId, isManager ? 1 : 0
  ];
  let where = trash
    ? `d.is_del = 1 AND (d.user_id = ? OR ? = 1)`
    : `d.is_del = 0 AND (
         d.user_id = ? OR ? = 1 OR d.visibility = 'company' OR g.document_id IS NOT NULL
       )`;

  if (scope === 'mine') {
    where += ` AND d.user_id = ?`;
    params.push(userId);
  } else if (scope === 'shared') {
    where += ` AND d.user_id <> ? AND d.visibility = 'shared' AND g.document_id IS NOT NULL`;
    params.push(userId);
  } else if (scope === 'company') {
    where += ` AND d.visibility = 'company'`;
  }

  if (folderId !== null && folderId !== undefined && folderId !== '') {
    const folder = await c.env.db.prepare(
      `SELECT user_id FROM document_folders WHERE id = ? AND is_del = 0`
    ).bind(Number(folderId)).first();
    if (!folder || (Number(folder.user_id) !== Number(userId) && !isManager)) {
      throw new BizError('Folder not found.', 404);
    }
    where += ` AND d.folder_id = ?`;
    params.push(Number(folderId));
  }
  if (search) {
    where += ` AND d.name LIKE ?`;
    params.push(`%${String(search).slice(0, 120)}%`);
  }

  const { results } = await c.env.db.prepare(`
    WITH my_teams AS (
      SELECT ut.team_id FROM user_team ut
      JOIN team t ON t.team_id = ut.team_id AND t.is_active = 1
      WHERE ut.user_id = ?
    ),
    grants AS (
      SELECT g.document_id, MAX(g.permission_level) AS access_level
      FROM document_acl_grant g
      WHERE (g.subject_type = 'member' AND g.subject_id = ?)
        OR (g.subject_type = 'team' AND g.subject_id IN (SELECT team_id FROM my_teams))
      GROUP BY g.document_id
    )
    SELECT d.id, d.user_id, d.name, d.content_type, d.size_bytes,
           d.create_time, d.update_time, d.visibility,
           CASE WHEN f.user_id = ? OR ? = 1 THEN d.folder_id ELSE NULL END AS folder_id,
           u.display_name AS owner_name,
           CASE WHEN d.user_id = ? OR ? = 1 THEN 'manage'
                WHEN g.access_level >= 3 THEN 'manage'
                WHEN g.access_level = 2 THEN 'edit'
                WHEN g.access_level = 1 THEN 'view'
                WHEN d.visibility = 'company' THEN 'view'
                ELSE 'none' END AS access,
           CASE WHEN d.user_id = ? OR ? = 1 THEN
                (SELECT COUNT(*) FROM document_acl_grant count_grants WHERE count_grants.document_id = d.id)
                ELSE NULL END AS share_count
    FROM documents d
    LEFT JOIN grants g ON g.document_id = d.id
    LEFT JOIN document_folders f ON f.id = d.folder_id AND f.is_del = 0
    LEFT JOIN user u ON u.user_id = d.user_id
    WHERE ${where}
    ORDER BY d.create_time DESC
    LIMIT 200
  `).bind(
    ...params
  ).all();

  return (results || []).map(row => ({
    ...row,
    can_edit: row.access === 'manage'
      ? Number(row.user_id) === Number(userId) || isManager || hasKey(keys, 'documents:edit')
      : row.access === 'edit' && hasKey(keys, 'documents:edit'),
    can_manage: row.access === 'manage'
      && (Number(row.user_id) === Number(userId) || isManager || hasKey(keys, 'documents:edit'))
  }));
}

export async function recordDocumentAudit(c, documentId, actorId, action, detail = '') {
  await c.env.db.prepare(
    `INSERT INTO document_audit_event (document_id, actor_id, action, detail) VALUES (?, ?, ?, ?)`
  ).bind(documentId, actorId, action, String(detail).slice(0, 240)).run();
}

export function documentAccessLevel(value) {
  return ACCESS_LEVEL[String(value || '').toLowerCase()] ?? null;
}

export function safeDocumentFilename(value) {
  return normalizeFilename(value);
}
