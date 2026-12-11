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
        <el-table v-else-if="projects.length" :data="projects" class="project-table" style="width: 100%" @row-click="openProject">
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
              <el-button v-perm="'projects:edit'" size="small" @click.stop="editProject(scope.row)">{{ $t('edit') }}</el-button>
              <el-button v-perm="'projects:delete'" size="small" type="danger" @click.stop="deleteProject(scope.row.id)">{{ $t('delete') }}</el-button>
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

      <el-drawer v-model="detailVisible" size="min(720px, 100vw)" class="project-drawer" destroy-on-close>
        <template #header>
          <div class="project-detail-head">
            <span class="module-eyebrow">PROJECT</span>
            <h2>{{ activeProject?.name || 'Project' }}</h2>
            <p>{{ activeProject?.description || 'No description yet.' }}</p>
          </div>
        </template>

        <div v-if="detailLoading" class="project-detail-loading" role="status">Loading project…</div>
        <div v-else-if="detailError" class="empty-state" role="alert">
          <div class="empty-title">Project could not be opened</div>
          <p>{{ detailError }}</p>
          <el-button @click="openProject(activeProject)">Retry</el-button>
        </div>
        <div v-else-if="activeProject" class="project-detail">
          <section class="project-summary">
            <div><span>Status</span><strong>{{ projectStatusLabel(activeProject.status) }}</strong></div>
            <div><span>Priority</span><strong>{{ projectPriorityLabel(activeProject.priority) }}</strong></div>
            <div><span>Target date</span><strong>{{ activeProject.due_date ? String(activeProject.due_date).slice(0, 10) : 'Not set' }}</strong></div>
            <div><span>Progress</span><strong>{{ completedTasks }}/{{ tasks.length }} tasks</strong></div>
          </section>

          <section class="project-section">
            <div class="section-heading">
              <div>
                <span class="module-eyebrow">DELIVERY</span>
                <h3>Tasks & checklist</h3>
              </div>
              <el-button v-perm="'projects:edit'" type="primary" icon="plus" @click="openTaskDialog()">Add task</el-button>
            </div>

            <div v-if="tasksLoading" class="project-detail-loading" role="status">Loading tasks…</div>
            <div v-else-if="tasksError" class="inline-error" role="alert">
              {{ tasksError }} <button type="button" @click="loadTasks">Retry</button>
            </div>
            <div v-else-if="tasks.length" class="task-list">
              <article v-for="task in tasks" :key="task.id" class="task-item" :class="`is-${task.status}`">
                <button
                  v-perm="'projects:edit'"
                  type="button"
                  class="task-check"
                  :aria-label="task.status === 'done' ? `Reopen ${task.title}` : `Complete ${task.title}`"
                  @click="toggleTask(task)"
                >
                  <span v-if="task.status === 'done'">✓</span>
                </button>
                <button type="button" class="task-main" @click="openTaskDialog(task)">
                  <strong>{{ task.title }}</strong>
                  <span>{{ task.description || task.assignee_name || 'No extra details' }}</span>
                </button>
                <div class="task-meta">
                  <el-tag size="small" effect="plain">{{ task.priority || 'normal' }}</el-tag>
                  <time>{{ task.due_date ? String(task.due_date).slice(0, 10) : 'No date' }}</time>
                  <el-button v-perm="'projects:edit'" text icon="edit" :aria-label="`Edit ${task.title}`" @click="openTaskDialog(task)" />
                  <el-button v-perm="'projects:delete'" text type="danger" icon="delete" :aria-label="`Delete ${task.title}`" @click="removeTask(task)" />
                </div>
              </article>
            </div>
            <div v-else class="project-task-empty">
              <strong>No tasks yet</strong>
              <span>Add the next concrete action so this project can move.</span>
            </div>
          </section>
        </div>
      </el-drawer>

      <el-dialog v-model="taskDialogVisible" :title="editingTaskId ? 'Edit task' : 'Add task'" width="min(520px, calc(100vw - 28px))" :close-on-click-modal="false">
        <el-form :model="taskForm" label-position="top" @submit.prevent="saveTask">
          <el-form-item label="Task" required>
            <el-input v-model="taskForm.title" maxlength="160" show-word-limit autofocus />
          </el-form-item>
          <el-form-item label="Details">
            <el-input v-model="taskForm.description" type="textarea" :rows="3" maxlength="1200" show-word-limit />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="Status">
              <el-select v-model="taskForm.status" style="width:100%">
                <el-option label="To do" value="todo" />
                <el-option label="In progress" value="in_progress" />
                <el-option label="Blocked" value="blocked" />
                <el-option label="Done" value="done" />
              </el-select>
            </el-form-item>
            <el-form-item label="Priority">
              <el-select v-model="taskForm.priority" style="width:100%">
                <el-option v-for="priority in projectPriorities" :key="priority.value" :label="priority.label" :value="priority.value" />
              </el-select>
            </el-form-item>
          </div>
          <el-form-item label="Due date">
            <el-date-picker v-model="taskForm.due_date" type="date" value-format="YYYY-MM-DD" clearable style="width:100%" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="taskSaving" @click="taskDialogVisible = false">Cancel</el-button>
          <el-button type="primary" :loading="taskSaving" @click="saveTask">Save task</el-button>
        </template>
      </el-dialog>
    </div>
  </el-scrollbar>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue'
import { ElMessage } from 'element-plus'
import {
  projectsList, projectsCreate, projectsUpdate, projectsDelete,
  projectGet, projectTasks, projectTaskCreate, projectTaskUpdate, projectTaskDelete
} from '@/request/projects.js'
import { useCreateIntent } from '@/composables/useCreateIntent.js'

import { useConfirm } from '@/composables/use-confirm.js'

const { confirm } = useConfirm()
const projects = ref([])
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const dialogVisible = ref(false)
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const activeProject = ref(null)
const tasks = ref([])
const tasksLoading = ref(false)
const tasksError = ref('')
const taskDialogVisible = ref(false)
const taskSaving = ref(false)
const editingTaskId = ref(null)
const taskForm = ref({ title: '', description: '', status: 'todo', priority: 'normal', due_date: '' })
const completedTasks = computed(() => tasks.value.filter(task => task.status === 'done').length)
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

async function openProject(row) {
  if (!row?.id) return
  activeProject.value = row
  detailVisible.value = true
  detailLoading.value = true
  detailError.value = ''
  tasks.value = []
  try {
    activeProject.value = await projectGet(row.id)
    await loadTasks()
  } catch (error) {
    detailError.value = error.message || 'Failed to open project.'
  } finally {
    detailLoading.value = false
  }
}

async function loadTasks() {
  if (!activeProject.value?.id) return
  tasksLoading.value = true
  tasksError.value = ''
  try {
    const data = await projectTasks(activeProject.value.id)
    tasks.value = data.list || []
  } catch (error) {
    tasksError.value = error.message || 'Tasks could not be loaded.'
  } finally {
    tasksLoading.value = false
  }
}

function openTaskDialog(task = null) {
  editingTaskId.value = task?.id || null
  taskForm.value = task
    ? { title: task.title, description: task.description || '', status: task.status || 'todo', priority: task.priority || 'normal', due_date: task.due_date ? String(task.due_date).slice(0, 10) : '' }
    : { title: '', description: '', status: 'todo', priority: 'normal', due_date: '' }
  taskDialogVisible.value = true
}

async function saveTask() {
  const title = taskForm.value.title.trim()
  if (!title) {
    ElMessage({ message: 'Enter a task title.', type: 'warning', plain: true })
    return
  }
  taskSaving.value = true
  try {
    const payload = { ...taskForm.value, title }
    if (editingTaskId.value) await projectTaskUpdate(activeProject.value.id, editingTaskId.value, payload)
    else await projectTaskCreate(activeProject.value.id, payload)
    taskDialogVisible.value = false
    await loadTasks()
    ElMessage({ message: 'Task saved.', type: 'success', plain: true })
  } catch (error) {
    ElMessage({ message: error.message || 'Task could not be saved.', type: 'error', plain: true })
  } finally {
    taskSaving.value = false
  }
}

async function toggleTask(task) {
  try {
    await projectTaskUpdate(activeProject.value.id, task.id, { status: task.status === 'done' ? 'todo' : 'done' })
    await loadTasks()
  } catch (error) {
    ElMessage({ message: error.message || 'Task could not be updated.', type: 'error', plain: true })
  }
}

async function removeTask(task) {
  if (!await confirm(`Delete task "${task.title}"?`)) return
  try {
    await projectTaskDelete(activeProject.value.id, task.id)
    await loadTasks()
  } catch (error) {
    ElMessage({ message: error.message || 'Task could not be deleted.', type: 'error', plain: true })
  }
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

.project-table :deep(.el-table__row) { cursor: pointer; }
.project-table :deep(.el-table__row:hover td) { background: var(--hq-hover); }
.project-detail-head { min-width: 0; }
.project-detail-head h2 { margin: 3px 0 4px; font-size: 22px; line-height: 1.2; }
.project-detail-head p { margin: 0; color: var(--hq-muted); font-size: 12px; line-height: 1.5; }
.project-detail { display: grid; gap: 22px; }
.project-detail-loading { padding: 36px; text-align: center; color: var(--hq-muted); }
.project-summary { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 1px; overflow: hidden; border: 1px solid var(--hq-border); border-radius: 12px; background: var(--hq-border); }
.project-summary>div { display: grid; gap: 6px; padding: 14px; background: var(--hq-surface); }
.project-summary span { color: var(--hq-muted); font-size: 10px; text-transform: uppercase; letter-spacing: .05em; }
.project-summary strong { font-size: 13px; }
.project-section { border: 1px solid var(--hq-border); border-radius: 12px; background: var(--hq-surface); overflow: hidden; }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px; border-bottom: 1px solid var(--hq-border); }
.section-heading h3 { margin: 3px 0 0; font-size: 16px; }
.task-list { display: grid; }
.task-item { display: grid; grid-template-columns: 28px minmax(0,1fr) auto; gap: 10px; align-items: center; padding: 12px 14px; border-bottom: 1px solid var(--hq-border); }
.task-item:last-child { border-bottom: 0; }
.task-item.is-done .task-main strong { color: var(--hq-muted); text-decoration: line-through; }
.task-check { width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid var(--hq-border-strong); border-radius: 7px; background: var(--hq-page); color: #111; cursor: pointer; }
.is-done .task-check { border-color: var(--hq-accent); background: var(--hq-accent); }
.task-main { min-width: 0; display: grid; gap: 3px; padding: 0; border: 0; background: transparent; color: inherit; text-align: left; cursor: pointer; }
.task-main strong,.task-main span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.task-main strong { font-size: 13px; }
.task-main span { color: var(--hq-muted); font-size: 11px; }
.task-meta { display: flex; align-items: center; gap: 7px; color: var(--hq-muted); font-size: 10px; }
.task-meta :deep(.el-button) { margin: 0; }
.project-task-empty { display: grid; justify-items: center; gap: 5px; padding: 40px 18px; text-align: center; }
.project-task-empty strong { font-size: 13px; }
.project-task-empty span { color: var(--hq-muted); font-size: 11px; }
.inline-error { margin: 14px; padding: 11px; border: 1px solid rgba(255,92,92,.35); border-radius: 8px; color: #ff9b9b; font-size: 12px; }
.inline-error button { border: 0; background: transparent; color: var(--hq-text); text-decoration: underline; cursor: pointer; }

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

  .project-summary { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .task-item { grid-template-columns: 28px minmax(0,1fr); }
  .task-meta { grid-column: 2; justify-content: flex-start; flex-wrap: wrap; }
}
</style>
