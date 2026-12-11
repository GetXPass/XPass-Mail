<template>
  <el-scrollbar class="module-scroll">
    <div class="module-container">
      <div class="module-header">
        <div class="module-title">
          <div class="module-eyebrow">XPASS HQ / DOCUMENTS</div>
          <h1>{{ $t('documents') }}</h1>
        </div>
        <div class="module-actions">
          <el-input v-model="searchText" clearable placeholder="Search documents" class="document-search" @keyup.enter="reload" @clear="reload" />
          <el-button v-perm="'documents:add'" type="primary" icon="plus" @click="openUpload">{{ $t('upload') }}</el-button>
          <el-button v-perm="'documents:add'" icon="folder-add" @click="showFolderDialog = true">{{ $t('createFolder') }}</el-button>
          <el-button  @click="reload" text circle icon="refresh" :aria-label="$t('refresh')" :title="$t('refresh')" />
        </div>
      </div>

      <div class="docs-layout">
        <aside class="folder-panel">
          <div class="folder-panel-head">Library</div>
          <p class="folder-help">Folders are private to you. Sharing is set per document.</p>
          <button
            v-for="view in libraryViews"
            :key="view.id"
            class="folder-item"
            :class="{ 'is-active': activeScope === view.id && activeFolder === null }"
            type="button"
            @click="selectScope(view.id)"
          >{{ view.label }}</button>
          <div v-if="activeScope === 'all' || activeScope === 'mine'" class="folder-panel-head folder-heading">My folders</div>
          <template v-if="activeScope === 'all' || activeScope === 'mine'">
            <button
              v-for="folder in folders"
              :key="folder.id"
              class="folder-item"
              :class="{ 'is-active': activeFolder === folder.id }"
              type="button"
              @click="selectFolder(folder.id)"
            >
              <Icon icon="fluent:folder-20-regular" width="16" height="16" />
              <span>{{ folder.name }}</span>
            </button>
          </template>
        </aside>

        <el-card class="file-panel">
          <el-table v-if="documents.length" :data="documents" style="width: 100%">
            <el-table-column prop="name" :label="$t('fileName')" min-width="220" />
            <el-table-column :label="$t('crmOwner')" min-width="130">
              <template #default="scope">
                <span class="muted">{{ scope.row.owner_name || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="content_type" :label="$t('crmType')" min-width="140" />
            <el-table-column label="Access" min-width="130">
              <template #default="scope">
                <el-tag size="small" effect="plain" :type="visibilityType(scope.row.visibility)">
                    {{ visibilityLabel(scope.row.visibility, scope.row.share_count) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="$t('folder')" min-width="140">
              <template #default="scope">
                <el-tag v-if="folderLabel(scope.row.folder_id)" size="small" effect="plain" type="info">{{ folderLabel(scope.row.folder_id) }}</el-tag>
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('size')" min-width="100">
              <template #default="scope">{{ formatSize(scope.row.size_bytes) }}</template>
            </el-table-column>
            <el-table-column prop="create_time" :label="$t('crmCreated')" min-width="150">
              <template #default="scope">{{ scope.row.create_time ? scope.row.create_time.slice(0, 16) : '—' }}</template>
            </el-table-column>
            <el-table-column :label="$t('actions')" min-width="230" fixed="right">
              <template #default="scope">
                <el-button size="small" @click="downloadDoc(scope.row)">{{ $t('download') }}</el-button>
                <el-button v-if="scope.row.can_manage && !isTrash" v-perm="'documents:edit'" size="small" @click="openShare(scope.row)">Share</el-button>
                <el-button v-if="scope.row.can_edit && !isTrash" v-perm="'documents:edit'" size="small" @click="openEdit(scope.row)">Edit</el-button>
                <el-button v-if="isTrash && scope.row.can_manage" v-perm="'documents:edit'" size="small" @click="restoreDoc(scope.row.id)">Restore</el-button>
                <el-button v-if="scope.row.can_manage && !isTrash" v-perm="'documents:delete'" size="small" type="danger" @click="deleteDoc(scope.row.id)">{{ $t('delete') }}</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-else class="empty-state">
            <div class="empty-title">{{ emptyTitle }}</div>
            <p>{{ emptyDescription }}</p>
            <div class="empty-actions">
              <el-button v-perm="'documents:add'" type="primary" icon="plus" @click="openUpload">Upload a document</el-button>
              <el-button v-perm="'documents:add'" icon="folder" @click="showFolderDialog = true">Create a folder</el-button>
            </div>
          </div>
        </el-card>
      </div>

      <el-dialog v-model="showFolderDialog" :title="$t('createFolder')" width="min(400px, calc(100vw - 28px))">
        <el-input v-model="folderName" :placeholder="$t('folderName')" />
        <template #footer>
          <el-button @click="showFolderDialog = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" @click="createFolder">{{ $t('save') }}</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="showUpload" :title="$t('upload')" width="min(440px, calc(100vw - 28px))">
        <el-alert title="New uploads are private by default" type="info" :closable="false" show-icon />
        <el-upload
          drag
          :auto-upload="false"
          :limit="1"
          :on-change="onFileChange"
          :file-list="fileList"
        >
          <Icon icon="fluent:arrow-upload-20-regular" width="32" height="32" />
        </el-upload>
        <div class="upload-folder">
          <span class="upload-folder-label">{{ $t('folder') }}</span>
          <el-select v-model="uploadFolderId" placeholder="No folder" clearable style="flex: 1">
            <el-option v-for="folder in folders" :key="folder.id" :label="folder.name" :value="folder.id" />
          </el-select>
        </div>
        <template #footer>
          <el-button @click="showUpload = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :disabled="!pendingFile" @click="doUpload">{{ $t('upload') }}</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="showShareDialog" title="Share document" width="min(520px, calc(100vw - 28px))" destroy-on-close>
        <div v-if="shareDocument" class="share-document-name">{{ shareDocument.name }}</div>
        <el-form label-position="top">
          <el-form-item label="Who can access this document?">
            <el-select v-model="shareVisibility" style="width: 100%">
              <el-option label="Private — only you and document managers" value="private" />
              <el-option label="Specific members or Teams" value="shared" />
              <el-option label="Company-wide — members with Documents access" value="company" />
            </el-select>
          </el-form-item>
          <template v-if="shareVisibility === 'shared'">
            <el-form-item label="Members and Teams">
              <el-select v-model="shareTargets" multiple filterable collapse-tags collapse-tags-tooltip style="width: 100%" placeholder="Search members and Teams" @change="syncSharePermissions">
                <el-option-group label="XPass Team members">
                  <el-option v-for="member in shareOptions.members" :key="`member:${member.user_id}`" :label="member.name" :value="`member:${member.user_id}`" />
                </el-option-group>
                <el-option-group label="Teams">
                  <el-option v-for="team in shareOptions.teams" :key="`team:${team.team_id}`" :label="team.name" :value="`team:${team.team_id}`" />
                </el-option-group>
              </el-select>
            </el-form-item>
            <div v-for="grant in selectedShareGrants" :key="grant.key" class="selected-grant">
              <span>{{ grant.label }}</span>
              <el-select v-model="sharePermissions[grant.key]" size="small" :aria-label="`Access for ${grant.label}`">
                <el-option label="View — open and download" value="view" />
                <el-option label="Edit — rename and organize" value="edit" />
                <el-option label="Manage — edit and change sharing" value="manage" />
              </el-select>
            </div>
          </template>
        </el-form>
        <template #footer>
          <el-button @click="showShareDialog = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="savingShare" @click="saveShare">Save access</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="showEditDialog" title="Edit document" width="min(440px, calc(100vw - 28px))" destroy-on-close>
        <el-form label-position="top">
          <el-form-item label="File name">
            <el-input v-model="editName" maxlength="180" show-word-limit />
          </el-form-item>
          <el-form-item label="Folder">
            <el-select v-model="editFolderId" clearable style="width: 100%" placeholder="No folder">
              <el-option v-for="folder in folders" :key="folder.id" :label="folder.name" :value="folder.id" />
            </el-select>
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="showEditDialog = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="savingEdit" @click="saveEdit">{{ $t('save') }}</el-button>
        </template>
      </el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { useCreateIntent } from '@/composables/useCreateIntent.js'
import { useConfirm } from '@/composables/use-confirm.js'
import {
  documentFoldersList, documentFoldersCreate,
  documentsList, documentsUpload, documentsDelete, documentsRestore,
  documentsShareOptions, documentsShareGet, documentsShareUpdate, documentsUpdate
} from '@/request/documents.js'

const { confirm } = useConfirm()

const folders = ref([])
const documents = ref([])
const activeFolder = ref(null)
const activeScope = ref('all')
const searchText = ref('')
const libraryViews = [
  { id: 'all', label: 'All files' },
  { id: 'mine', label: 'My files' },
  { id: 'shared', label: 'Shared with me' },
  { id: 'company', label: 'Company files' },
  { id: 'trash', label: 'Trash' }
]
const isTrash = computed(() => activeScope.value === 'trash')
const emptyTitle = computed(() => ({
  all: 'No documents yet',
  mine: 'No files in My files',
  shared: 'Nothing shared with you yet',
  company: 'No company-wide files',
  trash: 'Trash is empty'
}[activeScope.value]))
const emptyDescription = computed(() => activeScope.value === 'all'
  ? 'New uploads are private by default. Share a document with specific members or Teams, or make it available company-wide.'
  : activeScope.value === 'trash'
    ? 'Trashed documents remain recoverable by their owner and document managers.'
    : 'Documents that match this view will appear here.')
const showFolderDialog = ref(false)
const showUpload = ref(false)
const showShareDialog = ref(false)
const showEditDialog = ref(false)
const savingShare = ref(false)
const savingEdit = ref(false)
const shareDocument = ref(null)
const shareVisibility = ref('private')
const shareTargets = ref([])
const sharePermissions = ref({})
const shareOptions = ref({ members: [], teams: [] })
const editDocument = ref(null)
const editName = ref('')
const editFolderId = ref(null)
useCreateIntent(query => { if (query.create === 'folder') showFolderDialog.value = true; else showUpload.value = true })
const folderName = ref('')
const pendingFile = ref(null)
const fileList = ref([])
const uploadFolderId = ref(null)

function openUpload() {
  uploadFolderId.value = activeFolder.value ?? null
  showUpload.value = true
}

function folderLabel(id) {
  if (id === undefined || id === null || id === '') return ''
  const folder = folders.value.find((f) => String(f.id) === String(id))
  return folder ? folder.name : ''
}

async function reload() {
  await Promise.all([loadFolders(), loadDocuments()])
}

async function loadFolders() {
  try {
    const resp = await documentFoldersList()
    folders.value = resp.list || []
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to load folders.', type: 'error', plain: true })
  }
}

async function loadDocuments() {
  try {
    const resp = await documentsList({
      scope: activeScope.value,
      folder_id: activeFolder.value,
      search: searchText.value || undefined,
      trash: isTrash.value || undefined
    })
    documents.value = resp.list || []
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to load documents.', type: 'error', plain: true })
  }
}

function selectFolder(id) {
  activeScope.value = 'all'
  activeFolder.value = id
  loadDocuments()
}

function selectScope(scope) {
  activeScope.value = scope
  activeFolder.value = null
  loadDocuments()
}

async function createFolder() {
  if (!folderName.value.trim()) return
  try {
    await documentFoldersCreate({ name: folderName.value })
    folderName.value = ''
    showFolderDialog.value = false
    await loadFolders()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to create folder.', type: 'error', plain: true })
  }
}

function onFileChange(file) {
  pendingFile.value = file.raw
  fileList.value = [file]
}

async function doUpload() {
  if (!pendingFile.value) return
  try {
    await documentsUpload(pendingFile.value, uploadFolderId.value)
    pendingFile.value = null
    fileList.value = []
    showUpload.value = false
    await loadDocuments()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to upload.', type: 'error', plain: true })
  }
}

function downloadDoc(row) {
  const base = import.meta.env.VITE_BASE_URL || ''
  window.open(`${base}/documents/${row.id}/download`, '_blank')
}

async function deleteDoc(id) {
  if (!await confirm('Move this document to Trash?')) return
  try {
    await documentsDelete(id)
    await loadDocuments()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to delete.', type: 'error', plain: true })
  }
}

async function restoreDoc(id) {
  try {
    await documentsRestore(id)
    await loadDocuments()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to restore document.', type: 'error', plain: true })
  }
}

function visibilityLabel(visibility, count) {
  if (visibility === 'company') return 'Company-wide'
  if (visibility === 'shared') return count ? `Shared · ${count}` : 'Shared'
  return 'Private'
}

function visibilityType(visibility) {
  return visibility === 'company' ? 'success' : visibility === 'shared' ? 'warning' : 'info'
}

const selectedShareGrants = computed(() => shareTargets.value.map(key => {
  const [type, id] = key.split(':')
  const subject = type === 'member'
    ? shareOptions.value.members.find(member => String(member.user_id) === id)
    : shareOptions.value.teams.find(team => String(team.team_id) === id)
  return { key, label: subject?.name || 'Unavailable member or Team' }
}))

function syncSharePermissions() {
  const next = { ...sharePermissions.value }
  for (const target of shareTargets.value) {
    if (!next[target]) next[target] = 'view'
  }
  sharePermissions.value = next
}

async function openShare(row) {
  shareDocument.value = row
  showShareDialog.value = true
  try {
    const [options, current] = await Promise.all([
      documentsShareOptions(),
      documentsShareGet(row.id)
    ])
    shareOptions.value = options
    shareVisibility.value = current.visibility || 'private'
    shareTargets.value = (current.grants || []).map(grant => `${grant.subject_type}:${grant.subject_id}`)
    sharePermissions.value = Object.fromEntries((current.grants || []).map(grant => [
      `${grant.subject_type}:${grant.subject_id}`,
      ({ 1: 'view', 2: 'edit', 3: 'manage' })[grant.permission_level] || 'view'
    ]))
    syncSharePermissions()
  } catch (error) {
    showShareDialog.value = false
    ElMessage({ message: error.message || 'Failed to load sharing settings.', type: 'error', plain: true })
  }
}

async function saveShare() {
  if (shareVisibility.value === 'shared' && shareTargets.value.length === 0) {
    ElMessage({ message: 'Select at least one member or Team, or choose Private.', type: 'warning', plain: true })
    return
  }
  savingShare.value = true
  try {
    const grants = shareVisibility.value === 'shared'
      ? shareTargets.value.map(key => {
          const [subject_type, subject_id] = key.split(':')
          return { subject_type, subject_id: Number(subject_id), permission: sharePermissions.value[key] || 'view' }
        })
      : []
    await documentsShareUpdate(shareDocument.value.id, { visibility: shareVisibility.value, grants })
    showShareDialog.value = false
    await loadDocuments()
    ElMessage({ message: 'Document access updated.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to update sharing.', type: 'error', plain: true })
  } finally {
    savingShare.value = false
  }
}

function openEdit(row) {
  editDocument.value = row
  editName.value = row.name
  editFolderId.value = row.folder_id ?? null
  showEditDialog.value = true
}

async function saveEdit() {
  if (!editName.value.trim()) {
    ElMessage({ message: 'Enter a file name.', type: 'warning', plain: true })
    return
  }
  savingEdit.value = true
  try {
    await documentsUpdate(editDocument.value.id, {
      name: editName.value.trim(),
      folder_id: editFolderId.value
    })
    showEditDialog.value = false
    await loadDocuments()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to update document.', type: 'error', plain: true })
  } finally {
    savingEdit.value = false
  }
}

function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

onMounted(reload)
</script>

<style scoped>
.module-scroll { height: 100%; background: var(--hq-page); }
.module-container { width: min(1240px, 100%); margin: 0 auto; padding: 28px clamp(20px, 3vw, 42px) 36px; color: var(--hq-text); }
.module-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
.module-eyebrow { color: var(--hq-muted); font-size: 11px; font-weight: 650; letter-spacing: .04em; text-transform: uppercase; }
.module-title h1 { margin: 4px 0 0; font-size: clamp(24px, 2.4vw, 30px); font-weight: 650; letter-spacing: -.035em; line-height: 1.2; }
.module-actions { display: flex; gap: 8px; align-items: center; }
.document-search { width: 190px; }
.docs-layout { display: grid; grid-template-columns: 220px 1fr; gap: 16px; }
.folder-panel { padding: 10px; border: 1px solid var(--hq-border); border-radius: 10px; background: var(--hq-surface); }
.folder-panel-head { padding: 6px 8px 10px; color: var(--hq-muted); font-size: 11px; font-weight: 650; text-transform: uppercase; }
.folder-help { margin: 0 8px 10px; color: var(--hq-muted); font-size: 11px; line-height: 1.4; }
.folder-item { display: flex; width: 100%; align-items: center; gap: 8px; padding: 8px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--hq-text-secondary); font-size: 13px; text-align: left; cursor: pointer; }
.folder-item:hover { background: var(--hq-hover); color: var(--hq-text); }
.folder-item.is-active { background: var(--hq-selected); color: var(--hq-accent-strong); font-weight: 600; }
.file-panel { min-width: 0; }
.empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; max-width: 520px; margin: 0 auto; padding: 56px 20px; text-align: center; color: var(--hq-text-secondary); }
.empty-title { color: var(--hq-text); font-size: 15px; font-weight: 650; }
.empty-state p { margin: 0; font-size: 13px; line-height: 1.55; }
.empty-actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; justify-content: center; }
.upload-folder { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.upload-folder-label { font-size: 12.5px; color: var(--hq-text-secondary); white-space: nowrap; }
.folder-heading { margin-top: 12px; }
.share-document-name { margin-bottom: 16px; color: var(--hq-text-secondary); font-size: 13px; overflow-wrap: anywhere; }
.selected-grant { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: -4px 0 12px; color: var(--hq-text-secondary); font-size: 13px; }
.selected-grant .el-select { width: 230px; }
.muted { color: var(--hq-muted); }
@media (max-width: 767px) {
  .docs-layout { grid-template-columns: 1fr; }
  .module-header { align-items: flex-start; flex-direction: column; gap: 14px; }
  .module-actions { width: 100%; flex-wrap: wrap; }
  .document-search { width: 100%; }
  .selected-grant { align-items: flex-start; flex-direction: column; }
  .selected-grant .el-select { width: 100%; }
}
</style>