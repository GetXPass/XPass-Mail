<template>
  <el-scrollbar class="module-scroll">
    <div class="module-container">
      <div class="module-header">
        <div class="module-title">
          <div class="module-eyebrow">XPASS HQ / PROJECTS</div>
          <h1>{{ $t('projects') }}</h1>
        </div>
        <div class="module-actions">
          <el-button v-perm="'projects:add'" type="primary" icon="plus" @click="openCreate">{{ $t('createProject') }}</el-button>
          <el-button  @click="loadProjects" text circle icon="refresh" :aria-label="$t('refresh')" :title="$t('refresh')" />
        </div>
      </div>

      <el-card v-loading="loading" class="module-card">
        <div v-if="loadError" class="empty-state" role="alert">
          <div class="empty-title">Projects could not be loaded</div>
          <p>{{ loadError }}</p>
          <el-button type="primary" @click="loadProjects">Retry</el-button>
        </div>
        <el-table v-else-if="projects.length" :data="projects" style="width: 100%">
          <el-table-column prop="name" :label="$t('projectName')" min-width="200">
            <template #default="scope">{{ scope.row.name }}</template>
          </el-table-column>
          <el-table-column prop="description" :label="$t('projectDescription')" min-width="250">
            <template #default="scope">{{ scope.row.description }}</template>
          </el-table-column>
          <el-table-column prop="status" :label="$t('status')" min-width="100">
            <template #default="scope">
              <el-tag size="small" :class="`status-${scope.row.status}`">{{ projectStatusLabel(scope.row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="priority" :label="$t('priority')" min-width="100">
            <template #default="scope">{{ projectPriorityLabel(scope.row.priority) }}</template>
          </el-table-column>
          <el-table-column prop="due_date" :label="$t('dueDate')" min-width="140">
            <template #default="scope">{{ scope.row.due_date ? scope.row.due_date.slice(0, 10) : '—' }}</template>
          </el-table-column>
          <el-table-column :label="$t('actions')" min-width="140" fixed="right">
            <template #default="scope">
              <el-button v-perm="'projects:edit'" size="small" @click="editProject(scope.row)">{{ $t('edit') }}</el-button>
              <el-button v-perm="'projects:delete'" size="small" type="danger" @click="deleteProject(scope.row.id)">{{ $t('delete') }}</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div v-else-if="!loading" class="empty-state">
          <div class="empty-title">No projects yet</div>
          <p>A project groups an owner, members, tasks, files and deadlines for one piece of company work — a launch, an event build, a website release.</p>
          <div class="empty-actions">
            <el-button v-perm="'projects:add'" type="primary" icon="plus" @click="openCreate">Create a project</el-button>
          </div>
        </div>
      </el-card>

      <el-dialog
        v-model="dialogVisible"
        :title="editingId ? $t('edit') : $t('createProject')"
        width="min(560px, calc(100vw - 32px))"
        :close-on-click-modal="false"
      >
        <el-form
          ref="projectFormRef"
          :model="form"
          :rules="formRules"
          label-position="top"
          @submit.prevent="saveProject"
        >
          <el-form-item :label="$t('projectName')" prop="name">
            <el-input v-model="form.name" maxlength="120" show-word-limit autocomplete="off" />
          </el-form-item>
          <el-form-item :label="$t('projectDescription')" prop="description">
            <el-input v-model="form.description" type="textarea" :rows="3" maxlength="2000" show-word-limit />
          </el-form-item>
          <div class="form-grid">
            <el-form-item :label="$t('status')" prop="status">
              <el-select v-model="form.status" style="width: 100%">
                <el-option v-for="status in projectStatuses" :key="status.value" :label="status.label" :value="status.value" />
              </el-select>
            </el-form-item>
            <el-form-item :label="$t('priority')" prop="priority">
              <el-select v-model="form.priority" style="width: 100%">
                <el-option v-for="priority in projectPriorities" :key="priority.value" :label="priority.label" :value="priority.value" />
              </el-select>
            </el-form-item>
          </div>
          <el-form-item :label="$t('dueDate')" prop="due_date">
            <el-date-picker
              v-model="form.due_date"
              type="date"
              value-format="YYYY-MM-DD"
              :placeholder="$t('dueDate')"
              clearable
              style="width: 100%"
            />
          </el-form-item>
        </el-form>
        <template #footer>
          <div class="dialog-footer">
            <el-button :disabled="saving" @click="closeDialog">{{ $t('cancel') }}</el-button>
            <el-button type="primary" :loading="saving" @click="saveProject">{{ $t('save') }}</el-button>
          </div>
        </template>
      </el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { projectsList, projectsCreate, projectsUpdate, projectsDelete } from '@/request/projects.js'
import { useCreateIntent } from '@/composables/useCreateIntent.js'

import { useConfirm } from '@/composables/use-confirm.js'

const { confirm } = useConfirm()
const projects = ref([])
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const dialogVisible = ref(false)
const projectFormRef = ref()
useCreateIntent(() => openCreate())
const editingId = ref(null)
const form = ref({ name: '', description: '', status: 'active', priority: 'normal', due_date: '', owner_id: '' })
const formRules = {
  name: [
    { required: true, message: 'Enter a project name.', trigger: 'blur' },
    { max: 120, message: 'Project names must be 120 characters or fewer.', trigger: 'blur' }
  ],
  description: [
    { max: 2000, message: 'Descriptions must be 2,000 characters or fewer.', trigger: 'blur' }
  ]
}
const projectStatuses = [
  { value: 'active', label: 'Active' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'on_hold', label: 'On hold' }
]
const projectPriorities = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' }
]

function projectStatusLabel(value) {
  return projectStatuses.find(status => status.value === value)?.label || value || 'Unknown'
}

function projectPriorityLabel(value) {
  return projectPriorities.find(priority => priority.value === value)?.label || value || 'Normal'
}

async function loadProjects() {
  loading.value = true
  loadError.value = ''
  try {
    const resp = await projectsList({ page: 1, pageSize: 100 })
    projects.value = resp.list || []
  } catch (error) {
    loadError.value = error.message || 'Failed to load projects.'
  } finally {
    loading.value = false
  }
}

function openCreate() {
  form.value = { name: '', description: '', status: 'active', priority: 'normal', due_date: '', owner_id: '' }
  editingId.value = null
  projectFormRef.value?.clearValidate()
  dialogVisible.value = true
}

function editProject(row) {
  form.value = {
    ...row,
    due_date: row.due_date ? String(row.due_date).slice(0, 10) : ''
  }
  editingId.value = row.id
  projectFormRef.value?.clearValidate()
  dialogVisible.value = true
}

function closeDialog() {
  dialogVisible.value = false
  projectFormRef.value?.clearValidate()
}

async function saveProject() {
  if (!projectFormRef.value || saving.value) return
  try {
    await projectFormRef.value.validate()
  } catch {
    return
  }

  saving.value = true
  try {
    if (editingId.value) {
      await projectsUpdate(editingId.value, form.value)
    } else {
      await projectsCreate(form.value)
    }
    closeDialog()
    await loadProjects()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to save project.', type: 'error', plain: true })
  } finally {
    saving.value = false
  }
}

async function deleteProject(id) {
  if (!await confirm('Delete this project?')) return
  try {
    await projectsDelete(id)
    await loadProjects()
  } catch (error) {
    ElMessage({ message: error.message || 'Failed to delete project.', type: 'error', plain: true })
  }
}

onMounted(loadProjects)
</script>

<style scoped>
.module-scroll {
  height: 100%;
  background: var(--hq-page);
}

.module-container {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: 28px clamp(20px, 3vw, 42px) 36px;
  color: var(--hq-text);
}

.module-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  gap: 12px;
}

.module-eyebrow {
  color: var(--hq-muted);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: .04em;
  text-transform: uppercase;
}

.module-title h1 {
  margin: 4px 0 0;
  font-size: clamp(24px, 2.4vw, 30px);
  font-weight: 650;
  letter-spacing: -.035em;
  line-height: 1.2;
}

.module-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.form-grid :deep(.el-form-item) {
  min-width: 0;
}

.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.module-card {
  min-width: 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  max-width: 540px;
  margin: 0 auto;
  padding: 56px 20px;
  text-align: center;
  color: var(--hq-text-secondary);
}

.empty-state p {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
}

.status-active { color: var(--el-color-success); }

@media (max-width: 600px) {
  .module-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .form-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
