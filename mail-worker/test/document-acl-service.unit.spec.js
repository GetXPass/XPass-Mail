import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/service/perm-service.js', () => ({
  default: { userPermKeys: vi.fn() }
}));

import permService from '../src/service/perm-service.js';
import {
  listDocuments,
  requireDocumentAccess,
  validateDocumentUpload
} from '../src/service/document-acl-service.js';

function context({ grantLevel = 0, listed = [] } = {}) {
  const statements = [];
  return {
    statements,
    env: {
      db: {
        prepare(sql) {
          statements.push({ sql, values: [] });
          return {
            bind(...values) {
              const statement = statements[statements.length - 1];
              statement.values = values;
              return {
                first: async () => null,
                all: async () => ({
                  results: sql.includes('MAX(g.permission_level)')
                    ? [{ access_level: grantLevel }]
                    : listed
                })
              };
            }
          };
        }
      }
    }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('document access control', () => {
  it('keeps private documents unavailable to other members', async () => {
    const c = context();
    vi.mocked(permService.userPermKeys).mockResolvedValue(['documents:query', 'documents:edit']);

    await expect(requireDocumentAccess(c, 22, {
      id: 8,
      user_id: 11,
      visibility: 'private'
    }, 'view')).rejects.toThrow('Document not found.');
  });

  it('allows a view grant without allowing metadata edits', async () => {
    const c = context({ grantLevel: 1 });
    vi.mocked(permService.userPermKeys).mockResolvedValue(['documents:query', 'documents:edit']);
    const document = { id: 8, user_id: 11, visibility: 'shared' };

    await expect(requireDocumentAccess(c, 22, document, 'view')).resolves.toMatchObject({ access: 'view' });
    await expect(requireDocumentAccess(c, 22, document, 'edit')).rejects.toThrow('Document not found.');
  });

  it('resolves Team grants from current membership and active Team state', async () => {
    const c = context({ grantLevel: 2 });
    vi.mocked(permService.userPermKeys).mockResolvedValue(['documents:query', 'documents:edit']);

    await expect(requireDocumentAccess(c, 22, {
      id: 8,
      user_id: 11,
      visibility: 'shared'
    }, 'edit')).resolves.toMatchObject({ access: 'edit' });
    expect(c.statements[0].sql).toMatch(/FROM\s+user_team ut/);
    expect(c.statements[0].sql).toContain('t.is_active = 1');
  });

  it('requires Documents module access even for company-wide files', async () => {
    const document = { id: 8, user_id: 11, visibility: 'company' };
    vi.mocked(permService.userPermKeys).mockResolvedValue(['documents:query']);
    await expect(requireDocumentAccess(context(), 22, document, 'view'))
      .resolves.toMatchObject({ access: 'view' });

    vi.mocked(permService.userPermKeys).mockResolvedValue([]);
    await expect(requireDocumentAccess(context(), 22, document, 'view'))
      .rejects.toThrow('Document not found.');
  });

  it('lists only authorized fields and binds member/team filters before search filters', async () => {
    const c = context({
      listed: [{
        id: 8,
        user_id: 11,
        name: 'Quarterly report.pdf',
        visibility: 'shared',
        access: 'view'
      }]
    });
    vi.mocked(permService.userPermKeys).mockResolvedValue(['documents:query']);

    const result = await listDocuments(c, 22, { search: 'quarterly', scope: 'shared' });
    const query = c.statements.find(statement => statement.sql.includes('WITH my_teams'));

    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('storage_key');
    expect(query.values.slice(0, 10)).toEqual([22, 22, 22, 0, 22, 0, 22, 0, 22, 0]);
    expect(query.values.slice(10)).toEqual([22, '%quarterly%']);
    expect(query.sql).not.toContain('storage_key');
  });
});

describe('document upload validation', () => {
  it('accepts a PDF only when its declared type and content signature match', () => {
    const bytes = new TextEncoder().encode('%PDF-1.7\nsafe');
    const file = { name: 'report.pdf', size: bytes.byteLength, type: 'application/pdf' };

    expect(validateDocumentUpload(file, bytes.buffer)).toEqual({
      name: 'report.pdf',
      contentType: 'application/pdf'
    });
    expect(() => validateDocumentUpload(
      { ...file, type: 'text/html' },
      bytes.buffer
    )).toThrow('does not match its extension');
  });

  it('rejects executable extensions, unsafe names, and binary text files', () => {
    expect(() => validateDocumentUpload(
      { name: '../payload.exe', size: 2, type: 'application/octet-stream' },
      new Uint8Array([0x4d, 0x5a]).buffer
    )).toThrow('Upload a PDF');
    expect(() => validateDocumentUpload(
      { name: 'notes.txt', size: 2, type: 'text/plain' },
      new Uint8Array([0x41, 0]).buffer
    )).toThrow('binary data');
  });
});
